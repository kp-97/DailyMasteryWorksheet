import type { WorksheetSummary } from "../types/worksheet";

export interface LibraryFilter {
  query?: string;
  subject?: string;
  tag?: string;
}

export function extractUniqueSubjects(summaries: WorksheetSummary[]): string[] {
  const seen = new Map<string, string>();
  for (const summary of summaries) {
    const trimmed = summary.subject.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, trimmed);
    }
  }
  return Array.from(seen.values()).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" })
  );
}

export function extractUniqueTags(summaries: WorksheetSummary[]): string[] {
  const seen = new Map<string, string>();
  for (const summary of summaries) {
    for (const rawTag of summary.tags) {
      const trimmed = rawTag.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, trimmed);
      }
    }
  }
  return Array.from(seen.values()).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" })
  );
}

export function hasActiveLibraryFilter(filter: LibraryFilter): boolean {
  return Boolean(
    filter.query?.trim() || filter.subject?.trim() || filter.tag?.trim()
  );
}

export function filterWorksheetSummaries(
  summaries: WorksheetSummary[],
  filter: LibraryFilter
): WorksheetSummary[] {
  const query = filter.query?.trim().toLowerCase() ?? "";
  const subject = filter.subject?.trim().toLowerCase() ?? "";
  const tag = filter.tag?.trim().toLowerCase() ?? "";

  if (!query && !subject && !tag) {
    return summaries;
  }

  return summaries.filter((summary) => {
    if (query) {
      const haystack =
        `${summary.title} ${summary.subject} ${summary.tags.join(" ")}`.toLowerCase();
      if (!haystack.includes(query)) {
        return false;
      }
    }
    if (subject) {
      if (summary.subject.trim().toLowerCase() !== subject) {
        return false;
      }
    }
    if (tag) {
      if (!summary.tags.some((t) => t.trim().toLowerCase() === tag)) {
        return false;
      }
    }
    return true;
  });
}
