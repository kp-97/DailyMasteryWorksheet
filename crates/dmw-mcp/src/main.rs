//! Standalone MCP server binary for DailyMasteryWorksheet.
//!
//! Defaults to stdio JSON-RPC 2.0 transport. Pass `--http [port]` to run the
//! optional local Streamable HTTP transport bound strictly to `127.0.0.1`.

mod http;
mod server;

use std::env;
use std::io;
use std::process::ExitCode;

use dmw_core::paths::default_db_path;
use dmw_core::storage::WorksheetRepository;
use uuid::Uuid;

use crate::http::{run_http_server, DEFAULT_HTTP_PORT};
use crate::server::McpServer;

#[derive(Debug, PartialEq, Eq)]
enum CliMode {
    Stdio,
    Http { port: u16, token: Option<String> },
    Help,
}

fn parse_cli_args<I, S>(args: I) -> Result<CliMode, String>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    let mut iter = args.into_iter().map(|s| s.as_ref().to_string()).peekable();
    let mut use_http = false;
    let mut port = DEFAULT_HTTP_PORT;
    let mut token: Option<String> = None;

    while let Some(arg) = iter.next() {
        match arg.as_str() {
            "-h" | "--help" => return Ok(CliMode::Help),
            "--http" => {
                use_http = true;
                if let Some(next) = iter.peek() {
                    if !next.starts_with('-') {
                        let raw_port = iter.next().unwrap();
                        port = raw_port
                            .parse::<u16>()
                            .map_err(|_| format!("Invalid port for --http: '{raw_port}'"))?;
                    }
                }
            }
            "--token" => {
                let raw_token = iter
                    .next()
                    .ok_or_else(|| "Missing value for --token".to_string())?;
                if raw_token.trim().is_empty() {
                    return Err("--token value must not be empty".to_string());
                }
                token = Some(raw_token);
            }
            other => {
                if let Some(raw_port) = other.strip_prefix("--http=") {
                    use_http = true;
                    port = raw_port
                        .parse::<u16>()
                        .map_err(|_| format!("Invalid port for --http: '{raw_port}'"))?;
                } else if let Some(raw_token) = other.strip_prefix("--token=") {
                    if raw_token.trim().is_empty() {
                        return Err("--token value must not be empty".to_string());
                    }
                    token = Some(raw_token.to_string());
                } else {
                    return Err(format!("Unknown argument: '{other}'"));
                }
            }
        }
    }

    if use_http {
        Ok(CliMode::Http { port, token })
    } else if token.is_some() {
        Err("--token can only be used together with --http".to_string())
    } else {
        Ok(CliMode::Stdio)
    }
}

fn print_usage() {
    eprintln!(
        "Usage: dmw-mcp [--http [port]] [--token <token>]\n\
         \n\
         Options:\n\
           --http [port]    Run local Streamable HTTP transport on 127.0.0.1:<port> (default: {DEFAULT_HTTP_PORT})\n\
           --token <token>  Bearer token required on POST /mcp (default: random UUID v4)\n\
           -h, --help       Show this help message"
    );
}

fn main() -> ExitCode {
    let mode = match parse_cli_args(env::args().skip(1)) {
        Ok(m) => m,
        Err(err) => {
            eprintln!("dmw-mcp: {err}");
            print_usage();
            return ExitCode::FAILURE;
        }
    };

    if mode == CliMode::Help {
        print_usage();
        return ExitCode::SUCCESS;
    }

    let db_path = default_db_path();
    let repo = match WorksheetRepository::open(&db_path) {
        Ok(r) => r,
        Err(err) => {
            eprintln!(
                "dmw-mcp: failed to open worksheet database at '{}': {err}",
                db_path.display()
            );
            return ExitCode::FAILURE;
        }
    };

    let mcp = McpServer::new(repo);

    match mode {
        CliMode::Stdio => {
            let stdin = io::stdin();
            let stdout = io::stdout();

            if let Err(err) = mcp.run_stdio(stdin.lock(), stdout.lock()) {
                eprintln!("dmw-mcp: stdio loop error: {err}");
                return ExitCode::FAILURE;
            }
        }
        CliMode::Http { port, token } => {
            let bearer = token.unwrap_or_else(|| Uuid::new_v4().to_string());
            if let Err(err) = run_http_server(&mcp, port, &bearer) {
                eprintln!("dmw-mcp: http server error: {err}");
                return ExitCode::FAILURE;
            }
        }
        CliMode::Help => unreachable!(),
    }

    ExitCode::SUCCESS
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cli_arg_parsing() {
        assert_eq!(parse_cli_args::<[&str; 0], &str>([]), Ok(CliMode::Stdio));
        assert_eq!(
            parse_cli_args(["--http"]),
            Ok(CliMode::Http {
                port: DEFAULT_HTTP_PORT,
                token: None,
            })
        );
        assert_eq!(
            parse_cli_args(["--http", "4123"]),
            Ok(CliMode::Http {
                port: 4123,
                token: None,
            })
        );
        assert_eq!(
            parse_cli_args(["--http=4123", "--token=secret"]),
            Ok(CliMode::Http {
                port: 4123,
                token: Some("secret".to_string()),
            })
        );
        assert_eq!(
            parse_cli_args(["--http", "--token", "abc"]),
            Ok(CliMode::Http {
                port: DEFAULT_HTTP_PORT,
                token: Some("abc".to_string()),
            })
        );
        assert!(parse_cli_args(["--token", "abc"]).is_err());
        assert!(parse_cli_args(["--http", "notaport"]).is_err());
        assert!(parse_cli_args(["--unknown"]).is_err());
    }
}
