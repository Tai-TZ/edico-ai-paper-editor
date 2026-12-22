/** Find and replace across every text file of a project. Literal text, never a pattern. */

import type { ProjectFile } from "@/lib/project-store";

export type SearchOptions = { caseSensitive: boolean; wholeWord: boolean };

export type SearchMatch = {
  /** Offsets in the file. */
  start: number;
  end: number;
  /** 1-based line, and the match's columns on it (0-based). */
  line: number;
  colStart: number;
  colEnd: number;
  /** The line around the match, cut to a readable length, and the match's place in it. */
  excerpt: string;
  excerptStart: number;
  excerptEnd: number;
};

export type FileMatches = { path: string; matches: SearchMatch[] };
export type SearchResult = {
  files: FileMatches[];
  total: number;
  /** More matches exist than are listed; replacing still covers all of them. */
  truncated: boolean;
};

export const MAX_SEARCH_MATCHES = 1000;
const EXCERPT_BEFORE = 24;
const EXCERPT_LENGTH = 110;

function searchPattern(query: string, { caseSensitive, wholeWord }: SearchOptions): RegExp {
  const literal = query.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
  const source = wholeWord ? `(?<![\\p{L}\\p{N}_])${literal}(?![\\p{L}\\p{N}_])` : literal;
  return new RegExp(source, caseSensitive ? "gu" : "giu");
}

/** Matches in `files`, in their order. */
export function searchProject(
  files: ProjectFile[],
  query: string,
  options: SearchOptions,
): SearchResult {
  const result: SearchResult = { files: [], total: 0, truncated: false };
  if (!query) return result;
  const pattern = searchPattern(query, options);
  for (const { path, content } of files) {
    const matches: SearchMatch[] = [];
    let line = 1;
    let lineStart = 0;
    for (const match of content.matchAll(pattern)) {
      if (result.total >= MAX_SEARCH_MATCHES) {
        result.truncated = true;
        break;
      }
      const start = match.index;
      for (
        let next = content.indexOf("\n", lineStart);
        next >= 0 && next < start;
        next = content.indexOf("\n", lineStart)
      ) {
        line += 1;
        lineStart = next + 1;
      }
      const end = start + match[0].length;
      const newline = content.indexOf("\n", end);
      const lineEnd = newline < 0 ? content.length : newline;
      const from = Math.max(lineStart, start - EXCERPT_BEFORE);
      const lead = from > lineStart ? "…" : "";
      const raw = content.slice(from, Math.min(lineEnd, Math.max(end, from + EXCERPT_LENGTH)));
      matches.push({
        start,
        end,
        line,
        colStart: start - lineStart,
        colEnd: end - lineStart,
        excerpt: lead + raw,
        excerptStart: lead.length + start - from,
        excerptEnd: lead.length + end - from,
      });
      result.total += 1;
    }
    if (matches.length) result.files.push({ path, matches });
    if (result.truncated) break;
  }
  return result;
}

export type FileReplacement = { path: string; before: string; after: string; count: number };

export type FoundMatch = { path: string; match: SearchMatch };

/**
 * The match after (or before) the one last gone to, wrapping around the project. With none yet,
 * start in the open file.
 */
export function stepMatch(
  result: SearchResult,
  current: { path: string; start: number } | null,
  direction: 1 | -1,
  activeFile: string,
): FoundMatch | null {
  const found = result.files.flatMap(({ path, matches }) =>
    matches.map((match) => ({ path, match })),
  );
  if (!found.length) return null;
  const at = found.findIndex(
    ({ path, match }) => path === current?.path && match.start === current.start,
  );
  if (at < 0) return found.find(({ path }) => path === activeFile) ?? found[0]!;
  return found[(at + direction + found.length) % found.length]!;
}

/** `files` with every match replaced (inserted as typed: `$1` or `\1` mean nothing special). */
export function replaceInProject(
  files: ProjectFile[],
  query: string,
  replacement: string,
  options: SearchOptions,
): FileReplacement[] {
  if (!query) return [];
  const pattern = searchPattern(query, options);
  const out: FileReplacement[] = [];
  for (const { path, content } of files) {
    let count = 0;
    const after = content.replace(pattern, () => {
      count += 1;
      return replacement;
    });
    if (after !== content) out.push({ path, before: content, after, count });
  }
  return out;
}
