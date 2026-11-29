/** Pure helpers for Tools → Research (no React, no network). */

import { isBibFile, type ProjectFile } from "@/lib/project-store";
import type {
  ResearchRelatedResponse,
  ResearchWatchResponse,
  ResearchWork,
} from "@/lib/api/research-api";
import type { BibAppendPlan } from "@/lib/api/citation-format-api";

const TEX_FILE_RE = /\.(?:tex|latex)$/i;

/** Manuscript text sent to the server: the main file first, then every other .tex file. */
export function manuscriptSource(files: ProjectFile[], mainFile: string): string {
  const tex = files.filter((f) => TEX_FILE_RE.test(f.path));
  const main = tex.find((f) => f.path === mainFile);
  return [main, ...tex.filter((f) => f !== main)]
    .filter((f): f is ProjectFile => Boolean(f))
    .map((f) => f.content)
    .join("\n");
}

export function bibSource(files: ProjectFile[]): string {
  return files
    .filter((f) => isBibFile(f.path))
    .map((f) => f.content)
    .join("\n");
}

/** What `/citations/lookup` can turn into BibTeX: the DOI, else the arXiv ID, else "". */
export function workIdentifier(work: Pick<ResearchWork, "doi" | "arxiv_id">): string {
  return work.doi || work.arxiv_id || "";
}

export function authorsLine(work: Pick<ResearchWork, "authors" | "author_count">): string {
  if (!work.authors.length) return "";
  const shown = work.authors.slice(0, 3).join(", ");
  return work.author_count > 3 ? `${shown} et al.` : shown;
}

export function compactCount(n: number, locale: string): string {
  return new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

/** "+251%" / "−12%" / "" (no trend); the share of change, last 3 complete years vs the 3 before. */
export function formatTrend(trend: number | null): string {
  if (trend === null || !Number.isFinite(trend)) return "";
  const pct = Math.round(trend * 100);
  return pct > 0 ? `+${pct}%` : pct < 0 ? `−${Math.abs(pct)}%` : "0%";
}

export function formatShare(share: number): string {
  if (share <= 0) return "0%";
  if (share < 0.001) return "<0.1%";
  return `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`;
}

// --- .bib entry edits ----------------------------------------------------------------------------

const ENTRY_HEADER_RE = /@\s*([A-Za-z]+)\s*([{(])\s*([^,\s{}()]+)\s*,/g;

/**
 * Start/end offsets of the entry with cite key `key` in `content`, or null. Braces are counted the
 * way BibTeX counts them: every one, a backslash does not escape it.
 */
export function findBibEntry(content: string, key: string): { start: number; end: number } | null {
  ENTRY_HEADER_RE.lastIndex = 0;
  for (let match = ENTRY_HEADER_RE.exec(content); match; match = ENTRY_HEADER_RE.exec(content)) {
    if (match[3] !== key) continue;
    const open = match[2];
    const close = open === "{" ? "}" : ")";
    let depth = 0;
    for (let i = match.index + match[0].indexOf(open); i < content.length; i += 1) {
      const ch = content[i];
      if (ch === open || (open === "(" && ch === "{")) depth += 1;
      else if (ch === close || (open === "(" && ch === "}")) {
        depth -= 1;
        if (depth === 0) return { start: match.index, end: i + 1 };
      }
    }
    return null;
  }
  return null;
}

/** `bibtex` with its cite key replaced by `key`, so existing `\cite{key}` keep working. */
export function rekeyBibEntry(bibtex: string, key: string): string {
  return bibtex.replace(/^(\s*@\s*[A-Za-z]+\s*[{(]\s*)[^,\s{}()]+(\s*,)/, `$1${key}$2`);
}

/**
 * Replace the entry `key` in `content` with `entry` (re-keyed to `key`). The edit targets exactly
 * the old entry's text; if that text occurs twice, the whole document is the edit instead.
 */
export function planBibReplace(content: string, key: string, entry: string): BibAppendPlan | null {
  const span = findBibEntry(content, key);
  if (!span) return null;
  const original = content.slice(span.start, span.end);
  const replacement = rekeyBibEntry(entry.trim(), key);
  if (content.indexOf(original) !== content.lastIndexOf(original)) {
    return {
      applyMode: "document",
      originalText: content,
      replacementText: content.slice(0, span.start) + replacement + content.slice(span.end),
    };
  }
  return { applyMode: "selection", originalText: original, replacementText: replacement };
}

/** The project's .bib file that defines `key`, or null. */
export function bibFileWithKey(files: ProjectFile[], key: string): ProjectFile | null {
  return files.find((f) => isBibFile(f.path) && findBibEntry(f.content, key) !== null) ?? null;
}

// --- saved related-work search + "new since last check" ------------------------------------------

/** The last related-work search saved on the paper (`metadata.research_snapshot`). */
export type ResearchSnapshot = {
  savedAt: string; // ISO timestamp of the search
  lastChecked: string; // YYYY-MM-DD of the last search or new-paper check
  query: string; // the author's own search text ("" = built from the manuscript)
  seenIds: string[]; // works already shown, newest first, never reported as new again
  newIds: string[]; // works the last check found
  related: ResearchRelatedResponse;
};

export const SNAPSHOT_MAX_SEEN = 500;
export const SNAPSHOT_MAX_WORKS = 40;
export const CHECK_INTERVAL_DAYS = 7;

export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function snapshotFromRelated(
  related: ResearchRelatedResponse,
  query: string,
  now: Date,
): ResearchSnapshot {
  return {
    savedAt: now.toISOString(),
    lastChecked: isoDay(now),
    query,
    seenIds: related.works.map((w) => w.id).slice(0, SNAPSHOT_MAX_SEEN),
    newIds: [],
    related: { ...related, works: related.works.slice(0, SNAPSHOT_MAX_WORKS) },
  };
}

/** The snapshot after a new-paper check: new works first (marked), all of them now "seen". */
export function mergeWatch(
  snapshot: ResearchSnapshot,
  watch: ResearchWatchResponse,
  now: Date,
): ResearchSnapshot {
  const fresh = watch.works.filter((w) => !snapshot.seenIds.includes(w.id));
  const freshIds = fresh.map((w) => w.id);
  const kept = snapshot.related.works.filter((w) => !freshIds.includes(w.id));
  return {
    ...snapshot,
    lastChecked: isoDay(now),
    seenIds: [...freshIds, ...snapshot.seenIds].slice(0, SNAPSHOT_MAX_SEEN),
    newIds: freshIds,
    related: { ...snapshot.related, works: [...fresh, ...kept].slice(0, SNAPSHOT_MAX_WORKS) },
  };
}

export function isCheckDue(
  snapshot: ResearchSnapshot,
  now: Date,
  days = CHECK_INTERVAL_DAYS,
): boolean {
  const last = Date.parse(`${snapshot.lastChecked}T00:00:00Z`);
  if (Number.isNaN(last)) return true;
  return now.getTime() - last >= days * 24 * 3600 * 1000;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const WORK_ID_RE = /^W\d{1,15}$/;

/** `metadata.research_snapshot` read defensively; null when absent or malformed. */
export function parseResearchSnapshot(value: unknown): ResearchSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const related = v.related as ResearchRelatedResponse | undefined;
  if (
    typeof v.savedAt !== "string" ||
    typeof v.lastChecked !== "string" ||
    !DAY_RE.test(v.lastChecked) ||
    !related ||
    typeof related !== "object" ||
    !Array.isArray(related.works) ||
    !related.manuscript
  ) {
    return null;
  }
  const ids = (list: unknown) =>
    Array.isArray(list)
      ? list.filter((id): id is string => typeof id === "string" && WORK_ID_RE.test(id))
      : [];
  return {
    savedAt: v.savedAt,
    lastChecked: v.lastChecked,
    query: typeof v.query === "string" ? v.query.slice(0, 300) : "",
    seenIds: ids(v.seenIds).slice(0, SNAPSHOT_MAX_SEEN),
    newIds: ids(v.newIds),
    related: {
      ...related,
      works: related.works.filter(
        (w) => w && typeof w.id === "string" && typeof w.title === "string",
      ),
      venues: Array.isArray(related.venues) ? related.venues : [],
      years: Array.isArray(related.years) ? related.years : [],
      key_terms: Array.isArray(related.key_terms) ? related.key_terms : [],
    },
  };
}
