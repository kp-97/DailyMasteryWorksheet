//! Optional local Streamable HTTP/1.1 transport for the `dmw-mcp` server.
//!
//! Strictly binds to `127.0.0.1` and requires `Authorization: Bearer <token>` on
//! `POST /mcp`.

use std::collections::HashMap;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::time::Duration;

use serde_json::{json, Value};

use crate::server::{JsonRpcRequest, JsonRpcResponse, McpServer, ERR_PARSE, SERVER_NAME};

pub const DEFAULT_HTTP_PORT: u16 = 3847;

const MAX_BODY_BYTES: usize = 10 * 1024 * 1024;
const MAX_HEADER_COUNT: usize = 128;
const IO_TIMEOUT: Duration = Duration::from_secs(30);

struct HttpRequest {
    method: String,
    path: String,
    headers: HashMap<String, String>,
    body: Vec<u8>,
}

struct HttpResponse {
    status_code: u16,
    reason: &'static str,
    content_type: Option<&'static str>,
    extra_headers: Vec<(&'static str, &'static str)>,
    body: Vec<u8>,
}

impl HttpResponse {
    fn json(status_code: u16, reason: &'static str, body: String) -> Self {
        Self {
            status_code,
            reason,
            content_type: Some("application/json"),
            extra_headers: Vec::new(),
            body: body.into_bytes(),
        }
    }

    fn empty(status_code: u16, reason: &'static str) -> Self {
        Self {
            status_code,
            reason,
            content_type: None,
            extra_headers: Vec::new(),
            body: Vec::new(),
        }
    }

    fn with_header(mut self, name: &'static str, value: &'static str) -> Self {
        self.extra_headers.push((name, value));
        self
    }

    fn write_to<W: Write>(&self, mut writer: W) -> io::Result<()> {
        write!(writer, "HTTP/1.1 {} {}\r\n", self.status_code, self.reason)?;
        if let Some(ct) = self.content_type {
            write!(writer, "Content-Type: {ct}\r\n")?;
        }
        for (name, value) in &self.extra_headers {
            write!(writer, "{name}: {value}\r\n")?;
        }
        write!(
            writer,
            "Content-Length: {}\r\nConnection: close\r\n\r\n",
            self.body.len()
        )?;
        if !self.body.is_empty() {
            writer.write_all(&self.body)?;
        }
        writer.flush()
    }
}

/// Binds a TCP listener strictly on loopback `127.0.0.1:<port>`.
pub fn bind_loopback(port: u16) -> io::Result<TcpListener> {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    TcpListener::bind(addr)
}

/// Starts the local Streamable HTTP MCP server on `127.0.0.1:<port>`.
pub fn run_http_server(server: &McpServer, port: u16, token: &str) -> io::Result<()> {
    let listener = bind_loopback(port)?;
    let bound_addr = listener.local_addr()?;
    eprintln!("dmw-mcp: listening on http://{bound_addr}/mcp");
    eprintln!("dmw-mcp: health check at http://{bound_addr}/health");
    eprintln!("dmw-mcp: bearer token: {token}");
    serve_listener(&listener, server, token)
}

/// Accepts and serves HTTP/1.1 connections from `listener` until an unrecoverable error occurs.
pub fn serve_listener(listener: &TcpListener, server: &McpServer, token: &str) -> io::Result<()> {
    for stream_res in listener.incoming() {
        match stream_res {
            Ok(stream) => {
                if let Err(err) = handle_connection(stream, server, token) {
                    eprintln!("dmw-mcp: connection error: {err}");
                }
            }
            Err(err) => {
                eprintln!("dmw-mcp: accept error: {err}");
            }
        }
    }
    Ok(())
}

/// Handles a single HTTP/1.1 request/response cycle on `stream`.
pub fn handle_connection(mut stream: TcpStream, server: &McpServer, token: &str) -> io::Result<()> {
    let _ = stream.set_read_timeout(Some(IO_TIMEOUT));
    let _ = stream.set_write_timeout(Some(IO_TIMEOUT));

    let response = match read_http_request(&mut stream) {
        Ok(Some(req)) => dispatch_request(&req, server, token),
        Ok(None) => return Ok(()),
        Err(ParseError::PayloadTooLarge) => HttpResponse::json(
            413,
            "Payload Too Large",
            json!({ "error": "Request body exceeds maximum allowed size" }).to_string(),
        ),
        Err(ParseError::BadRequest(msg)) => {
            HttpResponse::json(400, "Bad Request", json!({ "error": msg }).to_string())
        }
        Err(ParseError::Io(err)) => return Err(err),
    };

    response.write_to(&mut stream)
}

enum ParseError {
    BadRequest(String),
    PayloadTooLarge,
    Io(io::Error),
}

fn read_http_request(stream: &mut TcpStream) -> Result<Option<HttpRequest>, ParseError> {
    let mut reader = BufReader::new(stream);

    let mut request_line = String::new();
    let n = reader
        .read_line(&mut request_line)
        .map_err(ParseError::Io)?;
    if n == 0 {
        return Ok(None);
    }

    let trimmed = request_line.trim_end_matches(['\r', '\n']);
    let mut parts = trimmed.split_whitespace();
    let method = parts
        .next()
        .ok_or_else(|| ParseError::BadRequest("Missing HTTP method".to_string()))?
        .to_string();
    let raw_target = parts
        .next()
        .ok_or_else(|| ParseError::BadRequest("Missing HTTP request target".to_string()))?;
    let _version = parts
        .next()
        .ok_or_else(|| ParseError::BadRequest("Missing HTTP version".to_string()))?;

    let path = raw_target
        .split_once('?')
        .map_or(raw_target, |(p, _)| p)
        .to_string();

    let mut headers = HashMap::new();
    for _ in 0..MAX_HEADER_COUNT {
        let mut line = String::new();
        let read = reader.read_line(&mut line).map_err(ParseError::Io)?;
        if read == 0 {
            break;
        }
        let line = line.trim_end_matches(['\r', '\n']);
        if line.is_empty() {
            break;
        }
        if let Some((name, value)) = line.split_once(':') {
            headers.insert(name.trim().to_ascii_lowercase(), value.trim().to_string());
        } else {
            return Err(ParseError::BadRequest(format!(
                "Malformed HTTP header: {line}"
            )));
        }
    }

    let content_length: usize = match headers.get("content-length") {
        Some(raw) => raw
            .parse::<usize>()
            .map_err(|_| ParseError::BadRequest(format!("Invalid Content-Length header: {raw}")))?,
        None => 0,
    };

    if content_length > MAX_BODY_BYTES {
        return Err(ParseError::PayloadTooLarge);
    }

    let mut body = vec![0u8; content_length];
    if content_length > 0 {
        reader.read_exact(&mut body).map_err(ParseError::Io)?;
    }

    Ok(Some(HttpRequest {
        method,
        path,
        headers,
        body,
    }))
}

fn dispatch_request(req: &HttpRequest, server: &McpServer, token: &str) -> HttpResponse {
    match req.path.as_str() {
        "/health" => {
            if req.method != "GET" {
                return HttpResponse::json(
                    405,
                    "Method Not Allowed",
                    json!({ "error": "Method not allowed" }).to_string(),
                )
                .with_header("Allow", "GET");
            }
            HttpResponse::json(
                200,
                "OK",
                json!({ "status": "ok", "server": SERVER_NAME }).to_string(),
            )
        }
        "/mcp" => {
            if req.method != "POST" {
                return HttpResponse::json(
                    405,
                    "Method Not Allowed",
                    json!({ "error": "Method not allowed" }).to_string(),
                )
                .with_header("Allow", "POST");
            }

            if !is_authorized(&req.headers, token) {
                return HttpResponse::json(
                    401,
                    "Unauthorized",
                    json!({ "error": "Unauthorized" }).to_string(),
                )
                .with_header("WWW-Authenticate", "Bearer");
            }

            let rpc_req: JsonRpcRequest = match serde_json::from_slice(&req.body) {
                Ok(r) => r,
                Err(err) => {
                    let resp = JsonRpcResponse::err(
                        Value::Null,
                        ERR_PARSE,
                        format!("Invalid JSON: {err}"),
                        None,
                    );
                    let body = serde_json::to_string(&resp).unwrap_or_else(|_| "{}".to_string());
                    return HttpResponse::json(400, "Bad Request", body);
                }
            };

            match server.handle_request(rpc_req) {
                Some(resp) => {
                    let body = serde_json::to_string(&resp).unwrap_or_else(|_| "{}".to_string());
                    HttpResponse::json(200, "OK", body)
                }
                None => HttpResponse::empty(202, "Accepted"),
            }
        }
        _ => HttpResponse::json(
            404,
            "Not Found",
            json!({ "error": "Not Found" }).to_string(),
        ),
    }
}

fn is_authorized(headers: &HashMap<String, String>, expected_token: &str) -> bool {
    let Some(auth) = headers.get("authorization") else {
        return false;
    };
    let Some(provided) = auth.strip_prefix("Bearer ") else {
        return false;
    };
    constant_time_eq(provided.as_bytes(), expected_token.as_bytes())
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::thread;

    use dmw_core::storage::WorksheetRepository;
    use tempfile::tempdir;

    fn send_raw_http(addr: SocketAddr, raw_request: &str) -> (u16, String) {
        let mut stream = TcpStream::connect(addr).expect("connect to test HTTP server");
        stream.write_all(raw_request.as_bytes()).unwrap();
        stream.flush().unwrap();

        let mut response = String::new();
        stream.read_to_string(&mut response).unwrap();

        let (head, body) = response
            .split_once("\r\n\r\n")
            .expect("valid HTTP response with CRLFCRLF");
        let status_line = head.lines().next().expect("HTTP status line");
        let status_code: u16 = status_line
            .split_whitespace()
            .nth(1)
            .expect("HTTP status code")
            .parse()
            .expect("numeric status code");
        (status_code, body.to_string())
    }

    #[test]
    fn http_server_health_auth_and_mcp_endpoints() {
        let dir = tempdir().unwrap();
        let db_path = dir.path().join("http_test.db");
        let listener = bind_loopback(0).unwrap();
        let addr = listener.local_addr().unwrap();
        let token = "test-secret-token-123".to_string();
        let server_token = token.clone();

        // Handle exactly 6 requests in the background thread, then exit cleanly.
        let handle = thread::spawn(move || {
            let repo = WorksheetRepository::open(&db_path).unwrap();
            let server = McpServer::new(repo);
            for stream_res in listener.incoming().take(6) {
                let stream = stream_res.unwrap();
                handle_connection(stream, &server, &server_token).unwrap();
            }
        });

        // 1. GET /health -> 200 OK
        let (status, body) = send_raw_http(
            addr,
            &format!("GET /health HTTP/1.1\r\nHost: {addr}\r\n\r\n"),
        );
        assert_eq!(status, 200);
        let health: Value = serde_json::from_str(&body).unwrap();
        assert_eq!(health, json!({ "status": "ok", "server": "dmw-mcp" }));

        // 2. POST /mcp without Authorization header -> 401 Unauthorized
        let init_body = serde_json::to_string(&json!({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {}
        }))
        .unwrap();
        let (status, _) = send_raw_http(
            addr,
            &format!(
                "POST /mcp HTTP/1.1\r\nHost: {addr}\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{init_body}",
                init_body.len()
            ),
        );
        assert_eq!(status, 401);

        // 3. POST /mcp with wrong bearer token -> 401 Unauthorized
        let (status, _) = send_raw_http(
            addr,
            &format!(
                "POST /mcp HTTP/1.1\r\nHost: {addr}\r\nAuthorization: Bearer wrong-token\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{init_body}",
                init_body.len()
            ),
        );
        assert_eq!(status, 401);

        // 4. POST /mcp initialize with valid bearer token -> 200 OK
        let (status, body) = send_raw_http(
            addr,
            &format!(
                "POST /mcp HTTP/1.1\r\nHost: {addr}\r\nAuthorization: Bearer {token}\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{init_body}",
                init_body.len()
            ),
        );
        assert_eq!(status, 200);
        let init_resp: Value = serde_json::from_str(&body).unwrap();
        assert_eq!(init_resp["result"]["serverInfo"]["name"], json!("dmw-mcp"));
        assert!(init_resp["result"]["capabilities"]["prompts"].is_object());

        // 5. POST /mcp prompts/list with valid bearer token -> 200 OK
        let prompts_body = serde_json::to_string(&json!({
            "jsonrpc": "2.0",
            "id": 2,
            "method": "prompts/list"
        }))
        .unwrap();
        let (status, body) = send_raw_http(
            addr,
            &format!(
                "POST /mcp HTTP/1.1\r\nHost: {addr}\r\nAuthorization: Bearer {token}\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{prompts_body}",
                prompts_body.len()
            ),
        );
        assert_eq!(status, 200);
        let prompts_resp: Value = serde_json::from_str(&body).unwrap();
        let prompts = prompts_resp["result"]["prompts"].as_array().unwrap();
        assert_eq!(prompts.len(), 3);

        // 6. POST /mcp notification -> 202 Accepted with empty body
        let notif_body = serde_json::to_string(&json!({
            "jsonrpc": "2.0",
            "method": "notifications/initialized"
        }))
        .unwrap();
        let (status, body) = send_raw_http(
            addr,
            &format!(
                "POST /mcp HTTP/1.1\r\nHost: {addr}\r\nAuthorization: Bearer {token}\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{notif_body}",
                notif_body.len()
            ),
        );
        assert_eq!(status, 202);
        assert!(body.is_empty());

        handle.join().unwrap();
    }
}
