import type { StudentHeaderField } from "../types/worksheet";

export const BUILTIN_STUDENT_HEADER_IDS = new Set(["name", "date", "class"]);

export const DEFAULT_STUDENT_HEADER_FIELDS: StudentHeaderField[] = [
  { id: "name", label: "Name", enabled: true },
  { id: "date", label: "Date", enabled: true },
  { id: "class", label: "Class", enabled: true },
];

export function resolveStudentHeaderFields(
  fields?: StudentHeaderField[]
): StudentHeaderField[] {
  if (!fields) {
    return DEFAULT_STUDENT_HEADER_FIELDS.map((f) => ({ ...f }));
  }
  return fields;
}

export function createCustomStudentHeaderField(
  label: string,
  existing: StudentHeaderField[]
): StudentHeaderField {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const baseId = slug ? `custom_${slug}` : "custom_field";
  const existingIds = new Set(existing.map((f) => f.id));
  let id = baseId;
  let suffix = 2;
  while (existingIds.has(id)) {
    id = `${baseId}_${suffix}`;
    suffix += 1;
  }
  return {
    id,
    label: label.trim(),
    enabled: true,
  };
}
