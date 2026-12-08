import type { WorksheetSummary } from "../types/worksheet";

export interface LibraryFilter {
  query?: string;
  subject?: string;
  tag?: string;
  tags?: string[];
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

function collectNormalizedTags(filter: LibraryFilter): string[] {
  const seen = new Set<string>();
  const single = filter.tag?.trim().toLowerCase();
  if (single) seen.add(single);
  if (filter.tags) {
    for (const raw of filter.tags) {
      const normalized = raw.trim().toLowerCase();
      if (normalized) seen.add(normalized);
    }
  }
  return Array.from(seen);
}

export function hasActiveLibraryFilter(filter: LibraryFilter): boolean {
  return Boolean(
    filter.query?.trim() ||
      filter.subject?.trim() ||
      collectNormalizedTags(filter).length > 0
  );
}

export function filterWorksheetSummaries(
  summaries: WorksheetSummary[],
  filter: LibraryFilter
): WorksheetSummary[] {
  const query = filter.query?.trim().toLowerCase() ?? "";
  const subject = filter.subject?.trim().toLowerCase() ?? "";
  const selectedTags = collectNormalizedTags(filter);

  if (!query && !subject && selectedTags.length === 0) {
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
    if (selectedTags.length > 0) {
      const summaryTags = new Set(
        summary.tags.map((t) => t.trim().toLowerCase()).filter(Boolean)
      );
      if (!selectedTags.every((t) => summaryTags.has(t))) {
        return false;
      }
    }
    return true;
  });
}
