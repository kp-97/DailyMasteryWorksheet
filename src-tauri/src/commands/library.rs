use dmw_core::schema::{Block, LibraryBlock};
use dmw_core::storage::prepare_library_block_for_insert;

use super::worksheets::open_repo;

#[tauri::command]
pub fn list_library_blocks_cmd(
    query: Option<String>,
    subject: Option<String>,
    block_type: Option<String>,
) -> Result<Vec<LibraryBlock>, String> {
    let repo = open_repo()?;
    repo.list_library_blocks(query.as_deref(), subject.as_deref(), block_type.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_block_to_library_cmd(
    title: String,
    subject: String,
    tags: Vec<String>,
    block: Block,
    source_worksheet_id: Option<String>,
) -> Result<LibraryBlock, String> {
    let repo = open_repo()?;
    repo.save_library_block(&title, &subject, tags, block, source_worksheet_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_library_block_cmd(id: String) -> Result<(), String> {
    let repo = open_repo()?;
    repo.delete_library_block(&id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn prepare_library_block_insert_cmd(
    library_block_id: String,
    target_worksheet_id: String,
    existing_block_ids: Vec<String>,
) -> Result<Block, String> {
    let repo = open_repo()?;
    let item = repo
        .get_library_block(&library_block_id)
        .map_err(|e| e.to_string())?;
    Ok(prepare_library_block_for_insert(
        &item,
        &target_worksheet_id,
        &existing_block_ids,
    ))
}
