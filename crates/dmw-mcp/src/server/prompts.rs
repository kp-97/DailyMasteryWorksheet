use serde_json::{json, Value};

use super::args::PromptGetParams;
use super::protocol::{JsonRpcResponse, ERR_INVALID_PARAMS};
use super::McpServer;

impl McpServer {
    pub(super) fn handle_prompts_get(&self, id: Value, params: Option<Value>) -> JsonRpcResponse {
        let req: PromptGetParams = match params
            .ok_or_else(|| "Missing params for prompts/get".to_string())
            .and_then(|v| serde_json::from_value(v).map_err(|e| format!("Invalid params: {e}")))
        {
            Ok(p) => p,
            Err(msg) => return JsonRpcResponse::err(id, ERR_INVALID_PARAMS, msg, None),
        };

        let args = req.arguments.unwrap_or_default();
        match render_prompt(&req.name, &args) {
            Ok((description, text)) => JsonRpcResponse::ok(
                id,
                json!({
                    "description": description,
                    "messages": [
                        {
                            "role": "user",
                            "content": {
                                "type": "text",
                                "text": text,
                            }
                        }
                    ]
                }),
            ),
            Err(msg) => JsonRpcResponse::err(id, ERR_INVALID_PARAMS, msg, None),
        }
    }
}

pub(super) fn prompt_definitions() -> Vec<Value> {
    vec![
        json!({
            "name": "daily_mastery_drill",
            "description": "Generate a focused STEM daily mastery practice worksheet with paired questions and step-by-step answers.",
            "arguments": [
                {
                    "name": "topic",
                    "description": "Core STEM topic or learning objective for the drill (e.g., 'Integration by Parts', 'Stoichiometry').",
                    "required": true
                },
                {
                    "name": "subject",
                    "description": "Academic subject area (e.g., 'Mathematics', 'Physics', 'Chemistry'). Defaults to 'STEM'.",
                    "required": false
                },
                {
                    "name": "question_count",
                    "description": "Target number of practice questions to generate. Defaults to 6.",
                    "required": false
                },
                {
                    "name": "difficulty",
                    "description": "Difficulty profile (e.g., 'foundational', 'intermediate', 'challenging', or 'progressive'). Defaults to 'progressive'.",
                    "required": false
                }
            ]
        }),
        json!({
            "name": "worked_example_sheet",
            "description": "Generate a guided STEM worked-example study sheet pairing annotated solutions with follow-up practice.",
            "arguments": [
                {
                    "name": "topic",
                    "description": "Core STEM topic to teach through worked examples (e.g., 'Eigenvalues and Eigenvectors').",
                    "required": true
                },
                {
                    "name": "subject",
                    "description": "Academic subject area (e.g., 'Mathematics', 'Physics', 'Computer Science'). Defaults to 'STEM'.",
                    "required": false
                }
            ]
        }),
        json!({
            "name": "exam_review_set",
            "description": "Generate a timed STEM exam review problem set with point allocations, synthesis problems, and full answer keys.",
            "arguments": [
                {
                    "name": "topic",
                    "description": "Unit or exam coverage topic (e.g., 'Electromagnetism', 'Multivariable Calculus Midterm').",
                    "required": true
                },
                {
                    "name": "subject",
                    "description": "Academic subject area (e.g., 'Physics', 'Mathematics', 'Chemistry'). Defaults to 'STEM'.",
                    "required": false
                },
                {
                    "name": "duration",
                    "description": "Target completion time for the review set (e.g., '45 minutes', '60 minutes'). Defaults to '45 minutes'.",
                    "required": false
                }
            ]
        }),
    ]
}

fn prompt_arg(args: &serde_json::Map<String, Value>, key: &str) -> Option<String> {
    args.get(key).and_then(|v| match v {
        Value::String(s) => {
            let trimmed = s.trim();
            if trimmed.is_empty() {
                None
            } else {
                Some(trimmed.to_string())
            }
        }
        Value::Number(n) => Some(n.to_string()),
        Value::Bool(b) => Some(b.to_string()),
        _ => None,
    })
}

fn render_prompt(
    name: &str,
    args: &serde_json::Map<String, Value>,
) -> Result<(&'static str, String), String> {
    match name {
        "daily_mastery_drill" => {
            let topic = prompt_arg(args, "topic")
                .ok_or_else(|| "Missing required prompt argument: topic".to_string())?;
            let subject = prompt_arg(args, "subject").unwrap_or_else(|| "STEM".to_string());
            let question_count =
                prompt_arg(args, "question_count").unwrap_or_else(|| "6".to_string());
            let difficulty =
                prompt_arg(args, "difficulty").unwrap_or_else(|| "progressive".to_string());

            let text = format!(
                "Create a Daily Mastery Drill worksheet in DailyMasteryWorksheet using the MCP tools.\n\
                 \n\
                 Parameters:\n\
                 - Topic: {topic}\n\
                 - Subject: {subject}\n\
                 - Question count: {question_count}\n\
                 - Difficulty: {difficulty}\n\
                 \n\
                 Workflow:\n\
                 1. Call `create_worksheet` with clear metadata (title, subject, and relevant tags).\n\
                 2. Call `add_blocks_batch` to populate the worksheet with:\n\
                    - Logical `section` blocks grouping warm-up, core practice, and mastery check items.\n\
                    - {question_count} `question` blocks using valid LaTeX math delimiters (`$...$` for inline math, `$$...$$` for display math) and clear point values.\n\
                    - Matching `answer` blocks referencing each question's `question_id`, with concise `steps` and a clear `final_answer`.\n\
                 3. Call `validate_worksheet` and fix any diagnostics until `valid` is true.\n\
                 4. Call `render_worksheet_preview` (in `student` and/or `answer_key_inline` mode) to visually inspect the rendered pages and layout telemetry (`overflow_warnings`, `block_pages`, `bottom_whitespace_pct`). Fix any margin overflows, awkward page splits, or orphan trailing pages (e.g., via `page_break_before` or workspace heights) and re-verify."
            );

            Ok((
                "Focused STEM daily mastery practice drill with paired questions and step-by-step solutions.",
                text,
            ))
        }
        "worked_example_sheet" => {
            let topic = prompt_arg(args, "topic")
                .ok_or_else(|| "Missing required prompt argument: topic".to_string())?;
            let subject = prompt_arg(args, "subject").unwrap_or_else(|| "STEM".to_string());

            let text = format!(
                "Create a Worked Example Study Sheet in DailyMasteryWorksheet using the MCP tools.\n\
                 \n\
                 Parameters:\n\
                 - Topic: {topic}\n\
                 - Subject: {subject}\n\
                 \n\
                 Workflow:\n\
                 1. Call `create_worksheet` with clear metadata (title, subject, and relevant tags).\n\
                 2. Call `add_blocks_batch` to structure the sheet with:\n\
                    - A brief conceptual overview (`section` + instructional notes/formulas using valid LaTeX math delimiters `$...$` / `$$...$$`).\n\
                    - 2-3 fully worked examples showing step-by-step reasoning and highlighting common pitfalls.\n\
                    - 3-4 guided \"Try It Yourself\" `question` blocks paired with matching `answer` blocks (`question_id`, `steps`, `final_answer`).\n\
                 3. Call `validate_worksheet` and resolve any diagnostics until `valid` is true.\n\
                 4. Call `render_worksheet_preview` (in `student` and/or `answer_key_inline` mode) to visually inspect the rendered pages and layout telemetry (`overflow_warnings`, `block_pages`, `bottom_whitespace_pct`). Fix any margin overflows, awkward page splits, or orphan trailing pages and re-verify."
            );

            Ok((
                "Guided STEM worked-example study sheet pairing annotated solutions with follow-up practice.",
                text,
            ))
        }
        "exam_review_set" => {
            let topic = prompt_arg(args, "topic")
                .ok_or_else(|| "Missing required prompt argument: topic".to_string())?;
            let subject = prompt_arg(args, "subject").unwrap_or_else(|| "STEM".to_string());
            let duration = prompt_arg(args, "duration").unwrap_or_else(|| "45 minutes".to_string());

            let text = format!(
                "Create a timed Exam Review Set in DailyMasteryWorksheet using the MCP tools.\n\
                 \n\
                 Parameters:\n\
                 - Topic: {topic}\n\
                 - Subject: {subject}\n\
                 - Target duration: {duration}\n\
                 \n\
                 Workflow:\n\
                 1. Call `create_worksheet` with exam-style metadata (title, subject, tags, and duration context).\n\
                 2. Call `add_blocks_batch` to build a balanced review set calibrated for {duration}:\n\
                    - Organize into `section` blocks (e.g., Concept Check, Core Problem Solving, Synthesis & Application).\n\
                    - Assign realistic `points` to every `question` block so the total reflects the {duration} scope.\n\
                    - Include complete `answer` blocks linked via `question_id` with rubric-ready `steps` and `final_answer` using valid LaTeX math (`$...$` / `$$...$$`).\n\
                 3. Call `validate_worksheet` and resolve any diagnostics until `valid` is true.\n\
                 4. Call `render_worksheet_preview` (in `student` and/or `answer_key_inline` mode) to visually inspect the rendered pages and layout telemetry (`overflow_warnings`, `block_pages`, `bottom_whitespace_pct`). Fix any margin overflows, awkward page splits, or orphan trailing pages and re-verify."
            );

            Ok((
                "Timed STEM exam review problem set with point allocations and rubric-ready solutions.",
                text,
            ))
        }
        unknown => Err(format!("Unknown prompt: {unknown}")),
    }
}
