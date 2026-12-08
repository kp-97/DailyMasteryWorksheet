import { describe, expect, it } from "vitest";
import type { WorksheetSummary } from "../types/worksheet";
import {
  extractUniqueSubjects,
  extractUniqueTags,
  filterWorksheetSummaries,
  hasActiveLibraryFilter,
} from "./libraryFilter";

const sampleSummaries: WorksheetSummary[] = [
  {
    id: "ws_1",
    title: "Integration by Parts",
    subject: "Calculus II",
    tags: ["calculus", "integration", "mastery"],
    revision: 1,
    block_count: 6,
    updated_at: "2026-01-03T10:00:00Z",
    folder_id: "fld_math",
  },
  {
    id: "ws_2",
    title: "Eigenvalues & Eigenvectors",
    subject: "Linear Algebra",
    tags: ["matrices", "mastery"],
    revision: 2,
    block_count: 5,
    updated_at: "2026-01-02T10:00:00Z",
    folder_id: "fld_math",
  },
  {
    id: "ws_3",
    title: "Newton's Laws Drill",
    subject: "Physics",
    tags: ["mechanics", "Forces"],
    revision: 1,
    block_count: 4,
    updated_at: "2026-01-01T10:00:00Z",
    folder_id: null,
  },
  {
    id: "ws_4",
    title: "Taylor Series Review",
    subject: "calculus ii",
    tags: ["Calculus", "series", "  "],
    revision: 1,
    block_count: 3,
    updated_at: "2025-12-31T10:00:00Z",
    folder_id: null,
  },
];

describe("libraryFilter", () => {
  it("extracts unique sorted subjects case-insensitively and ignores blanks", () => {
    const withBlank: WorksheetSummary[] = [
      ...sampleSummaries,
      {
        ...sampleSummaries[0],
        id: "ws_blank",
        subject: "   ",
      },
    ];
    expect(extractUniqueSubjects(withBlank)).toEqual([
      "Calculus II",
      "Linear Algebra",
      "Physics",
    ]);
  });

  it("extracts unique sorted tags case-insensitively and ignores blanks", () => {
    expect(extractUniqueTags(sampleSummaries)).toEqual([
      "calculus",
      "Forces",
      "integration",
      "mastery",
      "matrices",
      "mechanics",
      "series",
    ]);
  });

  it("detects when any filter is active", () => {
    expect(hasActiveLibraryFilter({})).toBe(false);
    expect(hasActiveLibraryFilter({ query: "   ", subject: "", tag: " " })).toBe(
      false
    );
    expect(hasActiveLibraryFilter({ query: "parts" })).toBe(true);
    expect(hasActiveLibraryFilter({ subject: "Physics" })).toBe(true);
    expect(hasActiveLibraryFilter({ tag: "mastery" })).toBe(true);
    expect(hasActiveLibraryFilter({ tags: [] })).toBe(false);
    expect(hasActiveLibraryFilter({ tags: ["   "] })).toBe(false);
    expect(hasActiveLibraryFilter({ tags: ["mastery", "calculus"] })).toBe(true);
  });

  it("returns all summaries when no filter is set", () => {
    expect(filterWorksheetSummaries(sampleSummaries, {})).toHaveLength(4);
  });

  it("filters by subject case-insensitively using exact match", () => {
    const result = filterWorksheetSummaries(sampleSummaries, {
      subject: "Calculus II",
    });
    expect(result.map((s) => s.id)).toEqual(["ws_1", "ws_4"]);
  });

  it("filters by tag case-insensitively", () => {
    const result = filterWorksheetSummaries(sampleSummaries, {
      tag: "calculus",
    });
    expect(result.map((s) => s.id)).toEqual(["ws_1", "ws_4"]);
  });

  it("filters by multiple toggled tags requiring all selected tags", () => {
    const single = filterWorksheetSummaries(sampleSummaries, {
      tags: ["mastery"],
    });
    expect(single.map((s) => s.id)).toEqual(["ws_1", "ws_2"]);

    const multi = filterWorksheetSummaries(sampleSummaries, {
      tags: ["mastery", "Calculus"],
    });
    expect(multi.map((s) => s.id)).toEqual(["ws_1"]);

    const disjoint = filterWorksheetSummaries(sampleSummaries, {
      tags: ["mastery", "mechanics"],
    });
    expect(disjoint).toEqual([]);
  });

  it("filters by search query across title, subject, and tags", () => {
    expect(
      filterWorksheetSummaries(sampleSummaries, { query: "eigen" }).map(
        (s) => s.id
      )
    ).toEqual(["ws_2"]);
    expect(
      filterWorksheetSummaries(sampleSummaries, { query: "forces" }).map(
        (s) => s.id
      )
    ).toEqual(["ws_3"]);
  });

  it("combines query, subject, and tag filters together", () => {
    const result = filterWorksheetSummaries(sampleSummaries, {
      query: "parts",
      subject: "Calculus II",
      tag: "mastery",
    });
    expect(result.map((s) => s.id)).toEqual(["ws_1"]);

    const noMatch = filterWorksheetSummaries(sampleSummaries, {
      query: "taylor",
      subject: "Calculus II",
      tag: "mastery",
    });
    expect(noMatch).toEqual([]);
  });
});
