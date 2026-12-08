import { useEffect, useMemo, useRef, useState } from "react";
import type { Folder, WorksheetSummary } from "../../types/worksheet";

interface UseSidebarFoldersOptions {
  folders: Folder[];
  filtered: WorksheetSummary[];
  isFilterActive: boolean;
  selectedSubject: string;
  selectedTags: string[];
  trimmedQuery: string;
  createNewFolder: (
    name: string,
    parentId?: string | null
  ) => Promise<Folder | null>;
  renameExistingFolder: (id: string, name: string) => Promise<void>;
  onCloseContextMenu: () => void;
}

export function useSidebarFolders({
  folders,
  filtered,
  isFilterActive,
  selectedSubject,
  selectedTags,
  trimmedQuery,
  createNewFolder,
  renameExistingFolder,
  onCloseContextMenu,
}: UseSidebarFoldersOptions) {
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<
    string | null
  >(null);
  const [collapsedFolders, setCollapsedFolders] = useState<
    Record<string, boolean>
  >({});

  // Inline create / rename folder state (`creatingFolderParent` is undefined when not creating,
  // null for root folder, or a folderId for an embedded subfolder)
  const [creatingFolderParent, setCreatingFolderParent] = useState<
    string | null | undefined
  >(undefined);
  const [newFolderName, setNewFolderName] = useState("");
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameFolderDraft, setRenameFolderDraft] = useState("");

  const newFolderInputRef = useRef<HTMLInputElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const createHandledRef = useRef(false);
  const renameHandledRef = useRef(false);

  const isCreatingFolder = creatingFolderParent !== undefined;

  useEffect(() => {
    if (isCreatingFolder) {
      newFolderInputRef.current?.focus();
    }
  }, [isCreatingFolder, creatingFolderParent]);

  useEffect(() => {
    if (renamingFolderId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renamingFolderId]);

  const folderById = useMemo(() => {
    const map = new Map<string, Folder>();
    for (const f of folders) map.set(f.id, f);
    return map;
  }, [folders]);

  const childFoldersByParent = useMemo(() => {
    const map = new Map<string | null, Folder[]>();
    map.set(null, []);
    for (const f of folders) {
      const parentKey =
        f.parent_id && folderById.has(f.parent_id) ? f.parent_id : null;
      const list = map.get(parentKey) ?? [];
      list.push(f);
      map.set(parentKey, list);
    }
    return map;
  }, [folders, folderById]);

  const worksheetsByFolder = useMemo(() => {
    const map = new Map<string, WorksheetSummary[]>();
    for (const f of folders) {
      map.set(f.id, []);
    }
    const unfiled: WorksheetSummary[] = [];
    for (const ws of filtered) {
      if (ws.folder_id && folderById.has(ws.folder_id)) {
        map.get(ws.folder_id)!.push(ws);
      } else {
        unfiled.push(ws);
      }
    }
    return { map, unfiled };
  }, [filtered, folders, folderById]);

  const isDescendantFolder = (
    ancestorId: string,
    candidateId: string | null
  ): boolean => {
    let cursor = candidateId;
    const visited = new Set<string>();
    while (cursor && !visited.has(cursor)) {
      if (cursor === ancestorId) return true;
      visited.add(cursor);
      cursor = folderById.get(cursor)?.parent_id ?? null;
    }
    return false;
  };

  const countSubtreeWorksheets = (folderId: string): number => {
    const visited = new Set<string>();
    const walk = (id: string): number => {
      if (visited.has(id)) return 0;
      visited.add(id);
      let total = (worksheetsByFolder.map.get(id) ?? []).length;
      for (const child of childFoldersByParent.get(id) ?? []) {
        total += walk(child.id);
      }
      return total;
    };
    return walk(folderId);
  };

  const folderMatchesSearch = (folderId: string): boolean => {
    if (!isFilterActive) return true;
    const hasFacetFilter = Boolean(selectedSubject || selectedTags.length > 0);
    const visited = new Set<string>();
    const walk = (id: string): boolean => {
      if (visited.has(id)) return false;
      visited.add(id);
      if (!hasFacetFilter && trimmedQuery) {
        const folder = folderById.get(id);
        if (folder && folder.name.toLowerCase().includes(trimmedQuery)) {
          return true;
        }
      }
      if ((worksheetsByFolder.map.get(id) ?? []).length > 0) return true;
      return (childFoldersByParent.get(id) ?? []).some((c) => walk(c.id));
    };
    return walk(folderId);
  };

  const rootFolders = useMemo(
    () =>
      (childFoldersByParent.get(null) ?? []).filter((f) =>
        folderMatchesSearch(f.id)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      childFoldersByParent,
      isFilterActive,
      selectedSubject,
      selectedTags,
      trimmedQuery,
      worksheetsByFolder,
    ]
  );

  const expandFolder = (folderId: string) => {
    setCollapsedFolders((prev) => ({ ...prev, [folderId]: false }));
  };

  const toggleFolder = (folderId: string) => {
    setCollapsedFolders((prev) => ({
      ...prev,
      [folderId]: !prev[folderId],
    }));
  };

  const collapseAllFolders = () => {
    const next: Record<string, boolean> = {};
    for (const folder of folders) {
      next[folder.id] = true;
    }
    setCollapsedFolders(next);
  };

  const hasExpandedFolders = useMemo(
    () => folders.some((folder) => !collapsedFolders[folder.id]),
    [folders, collapsedFolders]
  );

  const startCreateFolder = (parentId: string | null) => {
    onCloseContextMenu();
    setRenamingFolderId(null);
    createHandledRef.current = false;
    setNewFolderName("");
    if (parentId) {
      expandFolder(parentId);
    }
    setCreatingFolderParent(parentId);
  };

  const commitCreateFolder = async () => {
    if (createHandledRef.current) return;
    createHandledRef.current = true;
    const parentId = creatingFolderParent ?? null;
    const name = newFolderName.trim();
    setCreatingFolderParent(undefined);
    setNewFolderName("");
    if (!name) return;
    const created = await createNewFolder(name, parentId);
    if (created) {
      expandFolder(created.id);
    }
  };

  const cancelCreateFolder = () => {
    createHandledRef.current = true;
    setCreatingFolderParent(undefined);
    setNewFolderName("");
  };

  const startRenameFolder = (folder: Folder) => {
    onCloseContextMenu();
    setCreatingFolderParent(undefined);
    setConfirmDeleteFolderId(null);
    renameHandledRef.current = false;
    setRenamingFolderId(folder.id);
    setRenameFolderDraft(folder.name);
  };

  const commitRenameFolder = async () => {
    if (renameHandledRef.current) return;
    renameHandledRef.current = true;
    const id = renamingFolderId;
    const name = renameFolderDraft.trim();
    setRenamingFolderId(null);
    setRenameFolderDraft("");
    if (!id || !name) return;
    await renameExistingFolder(id, name);
  };

  const cancelRenameFolder = () => {
    renameHandledRef.current = true;
    setRenamingFolderId(null);
    setRenameFolderDraft("");
  };

  return {
    folderById,
    childFoldersByParent,
    worksheetsByFolder,
    rootFolders,
    isDescendantFolder,
    countSubtreeWorksheets,
    folderMatchesSearch,
    collapsedFolders,
    hasExpandedFolders,
    expandFolder,
    toggleFolder,
    collapseAllFolders,
    confirmDeleteFolderId,
    setConfirmDeleteFolderId,
    creatingFolderParent,
    isCreatingFolder,
    newFolderName,
    setNewFolderName,
    newFolderInputRef,
    startCreateFolder,
    commitCreateFolder,
    cancelCreateFolder,
    renamingFolderId,
    renameFolderDraft,
    setRenameFolderDraft,
    renameInputRef,
    startRenameFolder,
    commitRenameFolder,
    cancelRenameFolder,
  };
}
