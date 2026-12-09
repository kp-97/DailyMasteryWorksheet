import { isTauriRuntime } from "../releases";
import type { DiagramKind } from "../../types/worksheet";
import { tauriInvoke } from "./invoke";

export interface ImportedAssetResponse {
  filename: string;
  kind: DiagramKind;
  mime_type: string;
  size_bytes: number;
  data_url: string;
}

const mockAssetStore = new Map<string, string>();

function mockKey(worksheetId: string, filename: string): string {
  return `${worksheetId}::${filename}`;
}

export async function importDiagramAsset(
  worksheetId: string,
  sourcePath: string
): Promise<ImportedAssetResponse> {
  if (isTauriRuntime()) {
    return tauriInvoke<ImportedAssetResponse>("import_diagram_asset_cmd", {
      worksheetId,
      sourcePath,
    });
  }
  const filename = sourcePath.split(/[\\/]/).pop() || "diagram.png";
  const isSvg = filename.toLowerCase().endsWith(".svg");
  return {
    filename,
    kind: isSvg ? "svg" : "image",
    mime_type: isSvg ? "image/svg+xml" : "image/png",
    size_bytes: 0,
    data_url: "",
  };
}

export async function saveDiagramAssetBytes(
  worksheetId: string,
  preferredStem: string,
  ext: string,
  base64Data: string
): Promise<ImportedAssetResponse> {
  if (isTauriRuntime()) {
    return tauriInvoke<ImportedAssetResponse>("save_diagram_asset_bytes_cmd", {
      worksheetId,
      preferredStem,
      ext,
      base64Data,
    });
  }
  const cleanExt = ext.replace(/^\./, "").toLowerCase();
  const isSvg = cleanExt === "svg";
  const mimeType = isSvg
    ? "image/svg+xml"
    : cleanExt === "png"
      ? "image/png"
      : "image/jpeg";
  const filename = `${preferredStem.replace(/[^a-zA-Z0-9_-]/g, "_") || "diagram"}_${Date.now().toString(36)}.${cleanExt}`;
  const dataUrl = `data:${mimeType};base64,${base64Data}`;
  mockAssetStore.set(mockKey(worksheetId, filename), dataUrl);
  return {
    filename,
    kind: isSvg ? "svg" : "image",
    mime_type: mimeType,
    size_bytes: Math.floor((base64Data.length * 3) / 4),
    data_url: dataUrl,
  };
}

export async function readDiagramAssetPreview(
  worksheetId: string,
  filename: string
): Promise<string> {
  const trimmed = filename.trim();
  if (trimmed.startsWith("<svg") || trimmed.startsWith("<?xml")) {
    const encoded = btoa(unescape(encodeURIComponent(trimmed)));
    return `data:image/svg+xml;base64,${encoded}`;
  }
  if (isTauriRuntime()) {
    return tauriInvoke<string>("read_diagram_asset_preview_cmd", {
      worksheetId,
      filename,
    });
  }
  const found = mockAssetStore.get(mockKey(worksheetId, filename));
  if (!found) {
    throw new Error(`Asset '${filename}' not found in browser mock store`);
  }
  return found;
}
