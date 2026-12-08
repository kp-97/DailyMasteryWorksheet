import { isTauriRuntime } from "../releases";
import type { Folder } from "../../types/worksheet";
import { tauriInvoke } from "./invoke";
import { mockState, nowIso } from "./mock";

export async function listFolders(): Promise<Folder[]> {
  if (isTauriRuntime()) {
    return tauriInvoke<Folder[]>("list_folders");
  }
  return [...mockState.folders].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
  );
}

export async function createFolder(
  name: string,
  parentId?: string | null
): Promise<Folder> {
  if (isTauriRuntime()) {
    return tauriInvoke<Folder>("create_folder", {
      name,
      parentId: parentId ?? null,
    });
  }
  if (parentId && !mockState.folders.some((f) => f.id === parentId)) {
    throw new Error(`Folder '${parentId}' not found`);
  }
  const cleanName = name.trim() || "New Folder";
  const folder: Folder = {
    id: `fld_${Math.random().toString(36).slice(2, 10)}`,
    name: cleanName,
    parent_id: parentId ?? null,
    created_at: nowIso(),
  };
  mockState.folders = [...mockState.folders, folder];
  return structuredClone(folder);
}

export async function renameFolder(id: string, name: string): Promise<Folder> {
  if (isTauriRuntime()) {
    return tauriInvoke<Folder>("rename_folder", { id, name });
  }
  const cleanName = name.trim() || "Untitled Folder";
  const idx = mockState.folders.findIndex((f) => f.id === id);
  if (idx < 0) throw new Error(`Folder '${id}' not found`);
  const updated: Folder = { ...mockState.folders[idx], name: cleanName };
  mockState.folders[idx] = updated;
  return structuredClone(updated);
}

export async function moveFolder(
  id: string,
  parentId: string | null
): Promise<void> {
  if (isTauriRuntime()) {
    await tauriInvoke<void>("move_folder", { id, parentId });
    return;
  }
  const idx = mockState.folders.findIndex((f) => f.id === id);
  if (idx < 0) throw new Error(`Folder '${id}' not found`);
  if (parentId !== null) {
    if (parentId === id) {
      throw new Error("Cannot move a folder into itself.");
    }
    if (!mockState.folders.some((f) => f.id === parentId)) {
      throw new Error(`Folder '${parentId}' not found`);
    }
    let cursor: string | null | undefined = parentId;
    while (cursor) {
      if (cursor === id) {
        throw new Error("Cannot move a folder into one of its own subfolders.");
      }
      cursor =
        mockState.folders.find((f) => f.id === cursor)?.parent_id ?? null;
    }
  }
  mockState.folders[idx] = { ...mockState.folders[idx], parent_id: parentId };
}

export async function deleteFolder(id: string): Promise<void> {
  if (isTauriRuntime()) {
    await tauriInvoke<void>("delete_folder", { id });
    return;
  }
  const target = mockState.folders.find((f) => f.id === id);
  if (!target) throw new Error(`Folder '${id}' not found`);
  const promotedParent = target.parent_id ?? null;
  mockState.folders = mockState.folders
    .filter((f) => f.id !== id)
    .map((f) =>
      f.parent_id === id ? { ...f, parent_id: promotedParent } : f
    );
  for (const [wsId, fId] of mockState.worksheetFolders.entries()) {
    if (fId === id) {
      if (promotedParent) {
        mockState.worksheetFolders.set(wsId, promotedParent);
      } else {
        mockState.worksheetFolders.delete(wsId);
      }
    }
  }
}

export async function moveWorksheetToFolder(
  worksheetId: string,
  folderId: string | null
): Promise<void> {
  if (isTauriRuntime()) {
    await tauriInvoke<void>("move_worksheet_to_folder", {
      worksheetId,
      folderId,
    });
    return;
  }
  if (folderId !== null && !mockState.folders.some((f) => f.id === folderId)) {
    throw new Error(`Folder '${folderId}' not found`);
  }
  if (!mockState.worksheets.some((w) => w.id === worksheetId)) {
    throw new Error(`Worksheet '${worksheetId}' not found`);
  }
  if (folderId === null) {
    mockState.worksheetFolders.delete(worksheetId);
  } else {
    mockState.worksheetFolders.set(worksheetId, folderId);
  }
}
