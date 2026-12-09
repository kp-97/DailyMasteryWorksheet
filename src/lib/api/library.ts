import { isTauriRuntime } from "../releases";
import type { Block, LibraryBlock } from "../../types/worksheet";
import { tauriInvoke } from "./invoke";
import { nowIso } from "./mock";

let mockLibraryBlocks: LibraryBlock[] = [];

export async function listLibraryBlocks(
  query?: string,
  subject?: string,
  blockType?: string
): Promise<LibraryBlock[]> {
  if (isTauriRuntime()) {
    return tauriInvoke<LibraryBlock[]>("list_library_blocks_cmd", {
      query: query?.trim() || null,
      subject: subject?.trim() || null,
      blockType: blockType?.trim() || null,
    });
  }
  const q = query?.trim().toLowerCase() ?? "";
  const subj = subject?.trim().toLowerCase() ?? "";
  const bt = blockType?.trim().toLowerCase() ?? "";
  return mockLibraryBlocks
    .filter((item) => {
      if (subj && item.subject.toLowerCase() !== subj) return false;
      if (bt && item.block_type.toLowerCase() !== bt) return false;
      if (q) {
        const hay = `${item.title} ${item.subject} ${item.tags.join(" ")} ${JSON.stringify(item.block)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .map((x) => structuredClone(x));
}

export async function saveBlockToLibrary(
  title: string,
  subject: string,
  tags: string[],
  block: Block,
  sourceWorksheetId?: string | null
): Promise<LibraryBlock> {
  if (isTauriRuntime()) {
    return tauriInvoke<LibraryBlock>("save_block_to_library_cmd", {
      title,
      subject,
      tags,
      block,
      sourceWorksheetId: sourceWorksheetId ?? null,
    });
  }
  const ts = nowIso();
  const item: LibraryBlock = {
    id: `lib_${Math.random().toString(36).slice(2, 10)}`,
    title: title.trim() || `Saved ${block.type}`,
    subject: subject.trim(),
    tags: tags.map((t) => t.trim()).filter(Boolean),
    block_type: block.type,
    block: structuredClone(block),
    source_worksheet_id: sourceWorksheetId ?? null,
    created_at: ts,
    updated_at: ts,
  };
  mockLibraryBlocks = [item, ...mockLibraryBlocks];
  return structuredClone(item);
}

export async function deleteLibraryBlock(id: string): Promise<void> {
  if (isTauriRuntime()) {
    return tauriInvoke<void>("delete_library_block_cmd", { id });
  }
  mockLibraryBlocks = mockLibraryBlocks.filter((b) => b.id !== id);
}

export async function prepareLibraryBlockInsert(
  libraryBlockId: string,
  targetWorksheetId: string,
  existingBlockIds: string[]
): Promise<Block> {
  if (isTauriRuntime()) {
    return tauriInvoke<Block>("prepare_library_block_insert_cmd", {
      libraryBlockId,
      targetWorksheetId,
      existingBlockIds,
    });
  }
  const item = mockLibraryBlocks.find((b) => b.id === libraryBlockId);
  if (!item) throw new Error(`Library block '${libraryBlockId}' not found`);
  const existing = new Set(existingBlockIds);
  const prefix =
    item.block.type === "question"
      ? "q"
      : item.block.type === "definition"
        ? "def"
        : item.block.type === "explanation"
          ? "exp"
          : item.block.type === "answer"
            ? "ans"
            : item.block.type === "diagram"
              ? "diag"
              : "sec";
  let freshId = `${prefix}_${Date.now().toString(36)}`;
  for (let i = 1; i < 1000; i++) {
    const candidate = `${prefix}_${String(i).padStart(2, "0")}`;
    if (!existing.has(candidate)) {
      freshId = candidate;
      break;
    }
  }
  return { ...structuredClone(item.block), id: freshId };
}
