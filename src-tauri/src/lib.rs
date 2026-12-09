mod commands;
mod mcp_manager;
mod models;

#[cfg(test)]
mod tests;

use tauri::Manager as _;

use crate::mcp_manager::McpServerState;

pub use commands::export::{build_zip_bundle_bytes, parse_and_prepare_imported_doc};
pub use models::{
    AppInfo, CompiledPreview, EngineStatus, ExportBothResult, McpConfigInfo, McpServerStatus,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init());

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());

    builder
        .manage(McpServerState::default())
        .invoke_handler(tauri::generate_handler![
            commands::system::get_app_info,
            commands::system::get_engine_status,
            commands::system::get_app_settings,
            commands::system::save_app_settings,
            commands::system::clear_build_cache_cmd,
            mcp_manager::get_mcp_config_info,
            mcp_manager::get_mcp_server_status,
            mcp_manager::start_mcp_server,
            mcp_manager::stop_mcp_server,
            mcp_manager::test_mcp_connection_cmd,
            commands::worksheets::list_worksheets,
            commands::worksheets::get_worksheet,
            commands::worksheets::create_worksheet,
            commands::worksheets::duplicate_worksheet,
            commands::worksheets::delete_worksheet,
            commands::worksheets::list_folders,
            commands::worksheets::create_folder,
            commands::worksheets::rename_folder,
            commands::worksheets::move_folder,
            commands::worksheets::delete_folder,
            commands::worksheets::move_worksheet_to_folder,
            commands::worksheets::save_worksheet,
            commands::workspace::get_workspace_info_cmd,
            commands::workspace::sync_workspace_cmd,
            commands::workspace::mount_workspace_cmd,
            commands::assets::import_diagram_asset_cmd,
            commands::assets::save_diagram_asset_bytes_cmd,
            commands::assets::read_diagram_asset_preview_cmd,
            commands::library::list_library_blocks_cmd,
            commands::library::save_block_to_library_cmd,
            commands::library::delete_library_block_cmd,
            commands::library::prepare_library_block_insert_cmd,
            commands::export::validate_worksheet_cmd,
            commands::export::compile_worksheet_cmd,
            commands::export::export_worksheet_cmd,
            commands::export::export_both_pdfs_cmd,
            commands::export::export_zip_bundle_cmd,
            commands::export::export_dmw_json_cmd,
            commands::export::import_dmw_json_cmd,
        ])
        .build(tauri::generate_context!())
        .expect("error while building DailyMasteryWorksheet")
        .run(|app_handle, event| {
            if let tauri::RunEvent::Exit = event {
                if let Some(state) = app_handle.try_state::<McpServerState>() {
                    if let Ok(mut guard) = state.0.lock() {
                        McpServerState::stop_locked(&mut guard);
                    }
                }
            }
        });
}
