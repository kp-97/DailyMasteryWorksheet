import { create } from "zustand";
import {
  compileWorksheetCmd,
  createFolder,
  createWorksheet,
  deleteFolder,
  deleteWorksheet,
  duplicateWorksheet,
  getEngineStatus,
  getWorksheet,
  getWorkspaceInfo,
  importDmwJsonCmd,
  listFolders,
  listWorksheets,
  mountWorkspaceCmd,
  moveFolder,
  moveWorksheetToFolder,
  renameFolder,
  saveWorksheet,
  syncWorkspaceCmd,
} from "../lib/api";
import type {
  CompiledPreview,
  EngineStatus,
  ExportMode,
  Folder,
  WorksheetDocument,
  WorksheetSummary,
  WorkspaceInfo,
  WorkspaceSyncReport,
} from "../types/worksheet";

interface WorksheetState {
  summaries: WorksheetSummary[];
  folders: Folder[];
  activeDoc: WorksheetDocument | null;
  loadingLibrary: boolean;
  saving: boolean;
  compiling: boolean;
  exportMode: ExportMode;
  interactiveForms: boolean;
  preview: CompiledPreview | null;
  engineStatus: EngineStatus | null;
  workspaceInfo: WorkspaceInfo | null;
  syncingWorkspace: boolean;
  mcpSyncNotice: string | null;
  errorMessage: string | null;

  init: () => Promise<void>;
  refreshLibrary: () => Promise<void>;
  syncWorkspaceNow: () => Promise<WorkspaceSyncReport | null>;
  mountWorkspaceFolder: (
    targetDir: string | null,
    migrateExisting: boolean
  ) => Promise<WorkspaceSyncReport | null>;
  selectWorksheet: (id: string) => Promise<void>;
  createNewWorksheet: (title?: string, subject?: string) => Promise<void>;
  importWorksheetFromPath: (sourcePath: string) => Promise<void>;
  duplicateExisting: (id: string) => Promise<void>;
  deleteExisting: (id: string) => Promise<void>;
  createNewFolder: (name: string, parentId?: string | null) => Promise<Folder | null>;
  renameExistingFolder: (id: string, name: string) => Promise<void>;
  moveExistingFolder: (id: string, parentId: string | null) => Promise<void>;
  deleteExistingFolder: (id: string) => Promise<void>;
  moveWorksheet: (worksheetId: string, folderId: string | null) => Promise<void>;
  updateActiveDoc: (updater: (doc: WorksheetDocument) => WorksheetDocument) => void;
  setExportMode: (mode: ExportMode) => void;
  setInteractiveForms: (enabled: boolean) => void;
  setEngineStatus: (status: EngineStatus) => void;
  recompileNow: () => Promise<void>;
  pollForExternalUpdates: () => Promise<void>;
  dismissMcpNotice: () => void;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let compileSeq = 0;
let isLocalSaving = false;

const errMsg = (err: unknown, fallback: string) =>
  err instanceof Error ? err.message : fallback;

export const useWorksheetStore = create<WorksheetState>((set, get) => ({
  summaries: [],
  folders: [],
  activeDoc: null,
  loadingLibrary: false,
  saving: false,
  compiling: false,
  exportMode: "student",
  interactiveForms: true,
  preview: null,
  engineStatus: null,
  workspaceInfo: null,
  syncingWorkspace: false,
  mcpSyncNotice: null,
  errorMessage: null,

  init: async () => {
    set({ loadingLibrary: true, errorMessage: null });
    try {
      await syncWorkspaceCmd().catch(() => null);
      const [engineStatus, workspaceInfo, summaries, folders] = await Promise.all([
        getEngineStatus(),
        getWorkspaceInfo(),
        listWorksheets(),
        listFolders(),
      ]);
      set({ engineStatus, workspaceInfo, summaries, folders });

      if (summaries.length > 0) {
        await get().selectWorksheet(summaries[0].id);
      } else {
        const created = await createWorksheet(
          "Daily Mastery Worksheet",
          "Mathematics"
        );
        const updatedList = await listWorksheets();
        set({
          summaries: updatedList,
          activeDoc: created,
          interactiveForms: created.layout.interactive_forms,
        });
        await get().recompileNow();
      }
    } catch (err) {
      set({ errorMessage: errMsg(err, "Failed to initialize workspace.") });
    } finally {
      set({ loadingLibrary: false });
    }
  },

  refreshLibrary: async () => {
    try {
      const [summaries, folders] = await Promise.all([
        listWorksheets(),
        listFolders(),
      ]);
      set({ summaries, folders });
    } catch {
      // Non-fatal during background refresh.
    }
  },

  syncWorkspaceNow: async () => {
    set({ syncingWorkspace: true, errorMessage: null });
    try {
      const report = await syncWorkspaceCmd();
      await get().pollForExternalUpdates();
      const workspaceInfo = await getWorkspaceInfo();
      set({ workspaceInfo });
      return report;
    } catch (err) {
      set({ errorMessage: errMsg(err, "Failed to sync workspace folder.") });
      return null;
    } finally {
      set({ syncingWorkspace: false });
    }
  },

  mountWorkspaceFolder: async (targetDir, migrateExisting) => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    set({ syncingWorkspace: true, loadingLibrary: true, errorMessage: null });
    try {
      const report = await mountWorkspaceCmd(targetDir, migrateExisting);
      const [workspaceInfo, summaries, folders] = await Promise.all([
        getWorkspaceInfo(),
        listWorksheets(),
        listFolders(),
      ]);
      set({ workspaceInfo, summaries, folders, mcpSyncNotice: null });
      if (summaries.length > 0) {
        await get().selectWorksheet(summaries[0].id);
      } else {
        set({ activeDoc: null, preview: null });
      }
      return report;
    } catch (err) {
      set({ errorMessage: errMsg(err, "Failed to mount workspace folder.") });
      return null;
    } finally {
      set({ syncingWorkspace: false, loadingLibrary: false });
    }
  },

  selectWorksheet: async (id: string) => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    set({ errorMessage: null, mcpSyncNotice: null });
    try {
      const doc = await getWorksheet(id);
      set({
        activeDoc: doc,
        interactiveForms: doc.layout.interactive_forms,
      });
      await get().recompileNow();
    } catch (err) {
      set({ errorMessage: errMsg(err, `Failed to open worksheet ${id}.`) });
    }
  },

  createNewWorksheet: async (title?: string, subject?: string) => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    set({ errorMessage: null });
    try {
      const doc = await createWorksheet(title, subject);
      const summaries = await listWorksheets();
      set({
        summaries,
        activeDoc: doc,
        interactiveForms: doc.layout.interactive_forms,
        mcpSyncNotice: null,
      });
      await get().recompileNow();
    } catch (err) {
      set({ errorMessage: errMsg(err, "Failed to create worksheet.") });
    }
  },

  importWorksheetFromPath: async (sourcePath: string) => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    set({ errorMessage: null });
    try {
      const imported = await importDmwJsonCmd(sourcePath);
      await get().refreshLibrary();
      set({
        activeDoc: imported,
        interactiveForms: imported.layout.interactive_forms,
        mcpSyncNotice: null,
      });
      await get().recompileNow();
    } catch (err) {
      set({ errorMessage: errMsg(err, "Failed to import worksheet.") });
    }
  },

  duplicateExisting: async (id: string) => {
    set({ errorMessage: null });
    try {
      const copy = await duplicateWorksheet(id);
      const summaries = await listWorksheets();
      set({
        summaries,
        activeDoc: copy,
        interactiveForms: copy.layout.interactive_forms,
      });
      await get().recompileNow();
    } catch (err) {
      set({ errorMessage: errMsg(err, "Failed to duplicate worksheet.") });
    }
  },

  deleteExisting: async (id: string) => {
    set({ errorMessage: null });
    try {
      await deleteWorksheet(id);
      const summaries = await listWorksheets();
      const wasActive = get().activeDoc?.id === id;
      set({ summaries });
      if (wasActive) {
        if (summaries.length > 0) {
          await get().selectWorksheet(summaries[0].id);
        } else {
          set({ activeDoc: null, preview: null });
        }
      }
    } catch (err) {
      set({ errorMessage: errMsg(err, "Failed to delete worksheet.") });
    }
  },

  createNewFolder: async (name: string, parentId?: string | null) => {
    set({ errorMessage: null });
    try {
      const created = await createFolder(name, parentId ?? null);
      const folders = await listFolders();
      set({ folders });
      return created;
    } catch (err) {
      set({ errorMessage: errMsg(err, "Failed to create folder.") });
      return null;
    }
  },

  renameExistingFolder: async (id: string, name: string) => {
    set({ errorMessage: null });
    try {
      await renameFolder(id, name);
      const folders = await listFolders();
      set({ folders });
    } catch (err) {
      set({ errorMessage: errMsg(err, "Failed to rename folder.") });
    }
  },

  moveExistingFolder: async (id: string, parentId: string | null) => {
    set({ errorMessage: null });
    try {
      await moveFolder(id, parentId);
      const folders = await listFolders();
      set({ folders });
    } catch (err) {
      set({ errorMessage: errMsg(err, "Failed to move folder.") });
    }
  },

  deleteExistingFolder: async (id: string) => {
    set({ errorMessage: null });
    try {
      await deleteFolder(id);
      const [folders, summaries] = await Promise.all([
        listFolders(),
        listWorksheets(),
      ]);
      set({ folders, summaries });
    } catch (err) {
      set({ errorMessage: errMsg(err, "Failed to delete folder.") });
    }
  },

  moveWorksheet: async (worksheetId: string, folderId: string | null) => {
    set({ errorMessage: null });
    try {
      await moveWorksheetToFolder(worksheetId, folderId);
      const summaries = await listWorksheets();
      set({ summaries });
    } catch (err) {
      set({ errorMessage: errMsg(err, "Failed to move worksheet.") });
    }
  },

  updateActiveDoc: (updater) => {
    const current = get().activeDoc;
    if (!current) return;
    const next = updater(current);
    set({
      activeDoc: next,
      interactiveForms: next.layout.interactive_forms,
      errorMessage: null,
    });

    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void (async () => {
        const latestDoc = get().activeDoc;
        if (!latestDoc) return;
        isLocalSaving = true;
        set({ saving: true });
        try {
          const saved = await saveWorksheet(latestDoc);
          // Preserve any edits typed while save was in-flight; only update revision/timestamps if same doc
          set((state) => {
            if (!state.activeDoc || state.activeDoc.id !== saved.id) return state;
            return {
              activeDoc: {
                ...state.activeDoc,
                revision: saved.revision,
                updated_at: saved.updated_at,
              },
            };
          });
          await get().refreshLibrary();
        } catch (err) {
          set({
            errorMessage:
              err instanceof Error ? err.message : "Failed to save worksheet.",
          });
        } finally {
          isLocalSaving = false;
          set({ saving: false });
        }
        await get().recompileNow();
      })();
    }, 600);
  },

  setExportMode: (mode) => {
    set({ exportMode: mode });
    void get().recompileNow();
  },

  setInteractiveForms: (enabled) => {
    const current = get().activeDoc;
    if (current) {
      get().updateActiveDoc((doc) => ({
        ...doc,
        layout: {
          ...doc.layout,
          interactive_forms: enabled,
        },
      }));
    } else {
      set({ interactiveForms: enabled });
    }
  },

  setEngineStatus: (status) => set({ engineStatus: status }),

  recompileNow: async () => {
    const { activeDoc, exportMode, interactiveForms } = get();
    if (!activeDoc) return;
    const seq = ++compileSeq;
    set({ compiling: true });
    try {
      const result = await compileWorksheetCmd(
        activeDoc,
        exportMode,
        interactiveForms
      );
      if (seq === compileSeq) {
        set({ preview: result, compiling: false });
      }
    } catch (err) {
      if (seq === compileSeq) {
        set({
          compiling: false,
          errorMessage:
            err instanceof Error ? err.message : "Compilation failed.",
        });
      }
    }
  },

  pollForExternalUpdates: async () => {
    if (isLocalSaving || saveTimer !== null) return;
    try {
      const report = await syncWorkspaceCmd().catch(() => null);
      const [summaries, folders] = await Promise.all([
        listWorksheets(),
        listFolders(),
      ]);
      const { activeDoc } = get();
      set({ summaries, folders });

      if (!activeDoc) {
        if (summaries.length > 0 && report && report.added_worksheets > 0) {
          await get().selectWorksheet(summaries[0].id);
        }
        return;
      }
      const matching = summaries.find((s) => s.id === activeDoc.id);
      if (!matching) {
        if (summaries.length > 0) {
          await get().selectWorksheet(summaries[0].id);
        } else {
          set({ activeDoc: null, preview: null });
        }
        return;
      }
      if (matching.revision > activeDoc.revision) {
        const fresh = await getWorksheet(activeDoc.id);
        const fromFs =
          report && (report.updated_worksheets > 0 || report.moved_worksheets > 0);
        set({
          activeDoc: fresh,
          interactiveForms: fresh.layout.interactive_forms,
          mcpSyncNotice: fromFs ? "Synced from workspace folder" : "Updated by MCP agent",
        });
        await get().recompileNow();
      }
    } catch {
      // Ignore transient polling failures.
    }
  },

  dismissMcpNotice: () => set({ mcpSyncNotice: null }),
}));
