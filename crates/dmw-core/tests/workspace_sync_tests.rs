use std::thread;
use std::time::Duration;

use dmw_core::schema::{Block, QuestionBlock, WorksheetDocument, WorksheetMetadata};
use dmw_core::storage::WorksheetRepository;
use rusqlite::Connection;
use tempfile::tempdir;

fn make_doc(title: &str, subject: &str) -> WorksheetDocument {
    WorksheetDocument::new(
        WorksheetMetadata {
            title: title.to_string(),
            subtitle: None,
            subject: subject.to_string(),
            tags: vec!["sync".to_string()],
            author: None,
            date: None,
            show_student_header: true,
            duration: None,
            instructions: None,
            header_left: None,
            header_center: None,
            header_right: None,
            footer_left: None,
            footer_center: None,
            footer_right: None,
        },
        None,
        vec![Block::Question(QuestionBlock {
            id: "q_01".to_string(),
            prompt: "Evaluate $\\int_0^1 x^2\\,dx$.".to_string(),
            parts: vec![],
            difficulty: None,
            points: Some(3),
            workspace: None,
            fillable: true,
            page_break_before: false,
            diagrams: vec![],
        })],
    )
}

#[test]
fn folder_and_companion_file_set_mirror_1_to_1_on_filesystem() {
    let dir = tempdir().unwrap();
    let repo = WorksheetRepository::open(dir.path().join("worksheets.db")).unwrap();
    let ws_root = repo.workspace_root();

    // 1. Nested folders create real OS directories
    let calc = repo.create_folder("Calculus", None).unwrap();
    let unit1 = repo.create_folder("Unit 1", Some(&calc.id)).unwrap();
    assert!(ws_root.join("Calculus").join("Unit 1").is_dir());

    // 2. Creating a worksheet writes <slug>.dmw.json; attach companion .tex & .pdf
    let doc = repo
        .create(&make_doc("Chain Rule Drill", "Calculus"))
        .unwrap();
    assert!(ws_root.join("chain-rule-drill.dmw.json").is_file());

    let tex_path = repo.worksheet_companion_path(&doc.id, ".tex").unwrap();
    let pdf_path = repo.worksheet_companion_path(&doc.id, ".pdf").unwrap();
    std::fs::write(&tex_path, "% dummy tex").unwrap();
    std::fs::write(&pdf_path, b"%PDF-1.4 dummy").unwrap();

    // 3. Moving worksheet into nested folder moves the entire linked file set together
    repo.move_worksheet_to_folder(&doc.id, Some(&unit1.id))
        .unwrap();
    let unit1_dir = ws_root.join("Calculus").join("Unit 1");
    assert!(!ws_root.join("chain-rule-drill.dmw.json").exists());
    assert!(!ws_root.join("chain-rule-drill.tex").exists());
    assert!(!ws_root.join("chain-rule-drill.pdf").exists());
    assert!(unit1_dir.join("chain-rule-drill.dmw.json").is_file());
    assert!(unit1_dir.join("chain-rule-drill.tex").is_file());
    assert!(unit1_dir.join("chain-rule-drill.pdf").is_file());

    // 4. Updating the worksheet title renames the entire linked file set together
    let mut new_meta = doc.metadata.clone();
    new_meta.title = "Product and Chain Rule".to_string();
    repo.update_metadata(&doc.id, None, Some(new_meta), None)
        .unwrap();
    assert!(!unit1_dir.join("chain-rule-drill.dmw.json").exists());
    assert!(unit1_dir.join("product-and-chain-rule.dmw.json").is_file());
    assert!(unit1_dir.join("product-and-chain-rule.tex").is_file());
    assert!(unit1_dir.join("product-and-chain-rule.pdf").is_file());

    // 5. Renaming folder renames OS directory
    repo.rename_folder(&unit1.id, "Differentiation").unwrap();
    let diff_dir = ws_root.join("Calculus").join("Differentiation");
    assert!(!unit1_dir.exists());
    assert!(diff_dir.join("product-and-chain-rule.dmw.json").is_file());
    assert!(diff_dir.join("product-and-chain-rule.tex").is_file());
    assert!(diff_dir.join("product-and-chain-rule.pdf").is_file());

    // 6. Deleting folder promotes worksheet + companion file set to parent directory
    repo.delete_folder(&diff_dir_id(&repo, "Differentiation"))
        .unwrap();
    let calc_dir = ws_root.join("Calculus");
    assert!(!diff_dir.exists());
    assert!(calc_dir.join("product-and-chain-rule.dmw.json").is_file());
    assert!(calc_dir.join("product-and-chain-rule.tex").is_file());
    assert!(calc_dir.join("product-and-chain-rule.pdf").is_file());

    // 7. Deleting worksheet deletes the entire companion file set
    repo.delete(&doc.id).unwrap();
    assert!(!calc_dir.join("product-and-chain-rule.dmw.json").exists());
    assert!(!calc_dir.join("product-and-chain-rule.tex").exists());
    assert!(!calc_dir.join("product-and-chain-rule.pdf").exists());
}

fn diff_dir_id(repo: &WorksheetRepository, name: &str) -> String {
    repo.list_folders()
        .unwrap()
        .into_iter()
        .find(|f| f.name == name)
        .unwrap()
        .id
}

#[test]
fn two_way_external_filesystem_sync_handles_add_edit_move_copy_corrupt_and_delete() {
    let dir = tempdir().unwrap();
    let repo = WorksheetRepository::open(dir.path().join("worksheets.db")).unwrap();
    let ws_root = repo.workspace_root();

    // External addition of a nested directory and `.dmw.json`
    let ext_dir = ws_root.join("Physics").join("Kinematics");
    std::fs::create_dir_all(&ext_dir).unwrap();
    let ext_doc = make_doc("Projectile Motion", "Physics");
    let ext_id = ext_doc.id.clone();
    let ext_file = ext_dir.join("projectile-motion.dmw.json");
    std::fs::write(&ext_file, serde_json::to_string_pretty(&ext_doc).unwrap()).unwrap();

    let r1 = repo.sync_workspace().unwrap();
    assert_eq!(r1.added_folders, 2);
    assert_eq!(r1.added_worksheets, 1);

    let loaded = repo.get(&ext_id).unwrap();
    assert_eq!(loaded.metadata.title, "Projectile Motion");

    // External edit bumps revision and updates DB
    thread::sleep(Duration::from_millis(15));
    let mut edited = loaded.clone();
    edited.metadata.subtitle = Some("2D Trajectories".to_string());
    std::fs::write(&ext_file, serde_json::to_string_pretty(&edited).unwrap()).unwrap();

    let r2 = repo.sync_workspace().unwrap();
    assert_eq!(r2.updated_worksheets, 1);
    let reloaded = repo.get(&ext_id).unwrap();
    assert_eq!(
        reloaded.metadata.subtitle.as_deref(),
        Some("2D Trajectories")
    );
    assert!(reloaded.revision > loaded.revision);

    // Corrupt / mid-write JSON on disk must NOT corrupt DB state
    thread::sleep(Duration::from_millis(15));
    std::fs::write(&ext_file, "{ partial cloud sync write...").unwrap();
    let _ = repo.sync_workspace().unwrap();
    let still_intact = repo.get(&ext_id).unwrap();
    assert_eq!(
        still_intact.metadata.subtitle.as_deref(),
        Some("2D Trajectories")
    );
    // Restore valid JSON
    std::fs::write(
        &ext_file,
        serde_json::to_string_pretty(&still_intact).unwrap(),
    )
    .unwrap();
    let _ = repo.sync_workspace().unwrap();

    // External move/rename into root preserves worksheet ID and brings orphaned companion files
    std::fs::write(ext_dir.join("projectile-motion.tex"), "% tex").unwrap();
    let moved_file = ws_root.join("01-projectiles.dmw.json");
    std::fs::rename(&ext_file, &moved_file).unwrap();

    let r3 = repo.sync_workspace().unwrap();
    assert_eq!(r3.moved_worksheets, 1);
    let summaries = repo.list(None, None, None, None).unwrap();
    let moved_summary = summaries.iter().find(|s| s.id == ext_id).unwrap();
    assert_eq!(moved_summary.folder_id, None);
    assert!(ws_root.join("01-projectiles.tex").is_file());

    // External copy-paste duplicate gets assigned a fresh unique ID
    let copy_file = ws_root.join("02-projectiles-copy.dmw.json");
    std::fs::copy(&moved_file, &copy_file).unwrap();
    let r4 = repo.sync_workspace().unwrap();
    assert_eq!(r4.added_worksheets, 1);
    assert_eq!(repo.list(None, None, None, None).unwrap().len(), 2);

    // External deletion prunes worksheet and deleted directory
    std::fs::remove_file(&copy_file).unwrap();
    std::fs::remove_dir_all(ws_root.join("Physics")).unwrap();
    let r5 = repo.sync_workspace().unwrap();
    assert_eq!(r5.removed_worksheets, 1);
    assert_eq!(r5.removed_folders, 2);
    assert_eq!(repo.list(None, None, None, None).unwrap().len(), 1);
}

#[test]
fn migrate_legacy_sqlite_worksheets_and_switch_mounted_workspace() {
    let dir = tempdir().unwrap();
    let db_path = dir.path().join("legacy_migrate.db");
    let repo = WorksheetRepository::open(&db_path).unwrap();

    // Simulate a legacy pre-sync worksheet row where `file_stem` is NULL
    let legacy_doc = make_doc("Legacy Linear Algebra", "Linear Algebra");
    {
        let conn = Connection::open(&db_path).unwrap();
        conn.execute(
            "INSERT INTO worksheets (id, title, subject, tags_json, revision, doc_json, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            rusqlite::params![
                legacy_doc.id,
                legacy_doc.metadata.title,
                legacy_doc.metadata.subject,
                serde_json::to_string(&legacy_doc.metadata.tags).unwrap(),
                legacy_doc.revision,
                serde_json::to_string(&legacy_doc).unwrap(),
                legacy_doc.created_at.to_rfc3339(),
                legacy_doc.updated_at.to_rfc3339(),
            ],
        )
        .unwrap();
    }

    // Mount a custom external directory with `migrate_existing = true`
    let custom_mount = dir.path().join("onedrive_worksheets");
    let report = repo.mount_workspace(Some(&custom_mount), true).unwrap();
    assert!(report.exported_worksheets >= 1);
    assert!(repo.workspace_info().is_custom);
    assert!(custom_mount
        .join("legacy-linear-algebra.dmw.json")
        .is_file());
    assert_eq!(repo.list(None, None, None, None).unwrap().len(), 1);

    // Switch to a clean second directory without migrating (`migrate_existing = false`)
    let clean_mount = dir.path().join("empty_semester_folder");
    repo.mount_workspace(Some(&clean_mount), false).unwrap();
    assert!(repo.list(None, None, None, None).unwrap().is_empty());

    // Switch back to `custom_mount` and verify the migrated worksheet reloads from disk
    repo.mount_workspace(Some(&custom_mount), false).unwrap();
    let reloaded = repo.list(None, None, None, None).unwrap();
    assert_eq!(reloaded.len(), 1);
    assert_eq!(reloaded[0].id, legacy_doc.id);
}
