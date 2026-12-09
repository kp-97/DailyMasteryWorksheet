use dmw_core::schema::{Block, QuestionBlock, SectionBlock, WorksheetDocument, WorksheetMetadata};
use dmw_core::storage::{StorageError, WorksheetRepository};
use rusqlite::Connection;
use tempfile::tempdir;

fn make_doc(title: &str) -> WorksheetDocument {
    WorksheetDocument::new(
        WorksheetMetadata {
            title: title.to_string(),
            subtitle: None,
            subject: "Mathematics".to_string(),
            tags: vec!["algebra".to_string()],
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
        vec![],
    )
}

#[test]
fn crud_and_optimistic_concurrency() {
    let dir = tempdir().unwrap();
    let repo = WorksheetRepository::open(dir.path().join("test.db")).unwrap();

    let created = repo.create(&make_doc("Algebra Practice")).unwrap();
    assert_eq!(created.revision, 1);

    let updated = repo
        .add_blocks(
            &created.id,
            Some(1),
            vec![
                Block::Section(SectionBlock {
                    id: "sec_1".to_string(),
                    title: "Part I".to_string(),
                    description: None,
                    page_break_before: false,
                    diagrams: vec![],
                }),
                Block::Question(QuestionBlock {
                    id: "q_1".to_string(),
                    prompt: "Solve $2x + 3 = 7$.".to_string(),
                    parts: vec![],
                    difficulty: None,
                    points: Some(2),
                    workspace: None,
                    fillable: true,
                    page_break_before: false,
                    diagrams: vec![],
                }),
            ],
            None,
        )
        .unwrap();
    assert_eq!(updated.revision, 2);
    assert_eq!(updated.blocks.len(), 2);

    // Stale revision must fail
    let conflict = repo.delete_block(&created.id, Some(1), "q_1");
    assert!(matches!(
        conflict,
        Err(StorageError::RevisionConflict { .. })
    ));

    // Reorder succeeds on latest revision
    let reordered = repo
        .reorder_blocks(
            &created.id,
            Some(2),
            &["q_1".to_string(), "sec_1".to_string()],
        )
        .unwrap();
    assert_eq!(reordered.blocks[0].id(), "q_1");
    assert_eq!(reordered.revision, 3);

    // List & search
    let listed = repo.list(Some("algebra"), None, None, None).unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].block_count, 2);
    assert_eq!(listed[0].folder_id, None);
}

#[test]
fn folder_crud_and_worksheet_organization() {
    let dir = tempdir().unwrap();
    let repo = WorksheetRepository::open(dir.path().join("folders.db")).unwrap();

    assert!(repo.list_folders().unwrap().is_empty());

    let calc = repo.create_folder("Calculus", None).unwrap();
    let alg = repo.create_folder("Algebra", None).unwrap();
    assert!(calc.id.starts_with("fld_"));

    // Folders are returned sorted case-insensitively by name
    let folders = repo.list_folders().unwrap();
    assert_eq!(folders.len(), 2);
    assert_eq!(folders[0].name, "Algebra");
    assert_eq!(folders[1].name, "Calculus");

    // Rename folder
    let renamed = repo.rename_folder(&calc.id, "  AP Calculus  ").unwrap();
    assert_eq!(renamed.id, calc.id);
    assert_eq!(renamed.name, "AP Calculus");

    // Create worksheets and move one into the folder
    let ws1 = repo.create(&make_doc("Derivatives")).unwrap();
    let ws2 = repo.create(&make_doc("Integrals")).unwrap();

    repo.move_worksheet_to_folder(&ws1.id, Some(&calc.id))
        .unwrap();
    repo.move_worksheet_to_folder(&ws2.id, Some(&alg.id))
        .unwrap();

    let summaries = repo.list(None, None, None, None).unwrap();
    let s1 = summaries.iter().find(|s| s.id == ws1.id).unwrap();
    let s2 = summaries.iter().find(|s| s.id == ws2.id).unwrap();
    assert_eq!(s1.folder_id.as_deref(), Some(calc.id.as_str()));
    assert_eq!(s2.folder_id.as_deref(), Some(alg.id.as_str()));

    // Move worksheet back to root
    repo.move_worksheet_to_folder(&ws2.id, None).unwrap();
    let summaries = repo.list(None, None, None, None).unwrap();
    let s2 = summaries.iter().find(|s| s.id == ws2.id).unwrap();
    assert_eq!(s2.folder_id, None);

    // Moving to a nonexistent folder returns FolderNotFound
    let missing_folder = repo.move_worksheet_to_folder(&ws1.id, Some("fld_missing"));
    assert!(matches!(
        missing_folder,
        Err(StorageError::FolderNotFound(_))
    ));

    // Deleting a non-empty folder safely returns its worksheets to root without deleting them
    repo.delete_folder(&calc.id).unwrap();
    assert_eq!(repo.list_folders().unwrap().len(), 1);

    let summaries = repo.list(None, None, None, None).unwrap();
    assert_eq!(summaries.len(), 2);
    let s1 = summaries.iter().find(|s| s.id == ws1.id).unwrap();
    assert_eq!(s1.folder_id, None);

    // Deleting an already-deleted folder returns FolderNotFound
    assert!(matches!(
        repo.delete_folder(&calc.id),
        Err(StorageError::FolderNotFound(_))
    ));
}

#[test]
fn migrates_existing_worksheets_table_without_folder_id() {
    let dir = tempdir().unwrap();
    let db_path = dir.path().join("legacy.db");

    // Simulate a pre-folder database without the folder_id column
    {
        let conn = Connection::open(&db_path).unwrap();
        conn.execute_batch(
            "CREATE TABLE worksheets (
                id          TEXT PRIMARY KEY,
                title       TEXT NOT NULL,
                subject     TEXT NOT NULL DEFAULT '',
                tags_json   TEXT NOT NULL DEFAULT '[]',
                revision    INTEGER NOT NULL DEFAULT 1,
                doc_json    TEXT NOT NULL,
                created_at  TEXT NOT NULL,
                updated_at  TEXT NOT NULL
            );",
        )
        .unwrap();
    }

    let repo = WorksheetRepository::open(&db_path).unwrap();
    let folder = repo.create_folder("Migrated Folder", None).unwrap();
    let ws = repo.create(&make_doc("Legacy Worksheet")).unwrap();
    repo.move_worksheet_to_folder(&ws.id, Some(&folder.id))
        .unwrap();

    let listed = repo.list(None, None, None, None).unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].folder_id.as_deref(), Some(folder.id.as_str()));
}

#[test]
fn nested_folders_cycle_prevention_and_promotion() {
    let dir = tempdir().unwrap();
    let repo = WorksheetRepository::open(dir.path().join("nested.db")).unwrap();

    let root = repo.create_folder("Math", None).unwrap();
    let child = repo.create_folder("Calculus", Some(&root.id)).unwrap();
    let grandchild = repo.create_folder("Integration", Some(&child.id)).unwrap();
    assert_eq!(child.parent_id.as_deref(), Some(root.id.as_str()));
    assert_eq!(grandchild.parent_id.as_deref(), Some(child.id.as_str()));

    // Cycle prevention: cannot move root into itself or into grandchild
    assert!(matches!(
        repo.move_folder(&root.id, Some(&root.id)),
        Err(StorageError::InvalidFolderMove(_))
    ));
    assert!(matches!(
        repo.move_folder(&root.id, Some(&grandchild.id)),
        Err(StorageError::InvalidFolderMove(_))
    ));

    // Moving grandchild to root works
    repo.move_folder(&grandchild.id, None).unwrap();
    let folders = repo.list_folders().unwrap();
    let gc = folders.iter().find(|f| f.id == grandchild.id).unwrap();
    assert_eq!(gc.parent_id, None);

    // Nest grandchild back under child, attach a worksheet to child, then delete child
    repo.move_folder(&grandchild.id, Some(&child.id)).unwrap();
    let ws = repo.create(&make_doc("IBP Drill")).unwrap();
    repo.move_worksheet_to_folder(&ws.id, Some(&child.id))
        .unwrap();

    repo.delete_folder(&child.id).unwrap();

    // Both grandchild folder and worksheet are promoted to `root`
    let folders = repo.list_folders().unwrap();
    let gc = folders.iter().find(|f| f.id == grandchild.id).unwrap();
    assert_eq!(gc.parent_id.as_deref(), Some(root.id.as_str()));
    let summaries = repo.list(None, None, None, None).unwrap();
    let s = summaries.iter().find(|x| x.id == ws.id).unwrap();
    assert_eq!(s.folder_id.as_deref(), Some(root.id.as_str()));
}

#[test]
fn reusable_block_library_crud_and_fresh_id_insert() {
    use dmw_core::storage::prepare_library_block_for_insert;

    let dir = tempdir().unwrap();
    let repo = WorksheetRepository::open(dir.path().join("test.db")).unwrap();

    let q_block = Block::Question(QuestionBlock {
        id: "q_01".to_string(),
        prompt: "Differentiate $f(x) = \\sin(x^2)$.".to_string(),
        parts: vec![],
        difficulty: None,
        points: Some(4),
        workspace: None,
        fillable: true,
        page_break_before: false,
        diagrams: vec![],
    });

    let saved = repo
        .save_library_block(
            "Chain Rule Sine",
            "Calculus",
            vec!["derivatives".to_string(), "chain-rule".to_string()],
            q_block,
            Some("ws_origin".to_string()),
        )
        .unwrap();
    assert_eq!(saved.block_type, "question");
    assert_eq!(saved.subject, "Calculus");

    let filtered = repo
        .list_library_blocks(Some("chain"), Some("Calculus"), Some("question"))
        .unwrap();
    assert_eq!(filtered.len(), 1);
    assert_eq!(filtered[0].id, saved.id);

    let prepared = prepare_library_block_for_insert(
        &saved,
        "ws_target",
        &["q_01".to_string(), "q_02".to_string()],
    );
    assert_eq!(prepared.id(), "q_03");

    repo.delete_library_block(&saved.id).unwrap();
    assert!(repo
        .list_library_blocks(None, None, None)
        .unwrap()
        .is_empty());
}
