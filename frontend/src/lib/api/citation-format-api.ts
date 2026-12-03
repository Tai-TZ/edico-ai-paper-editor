import { resolveApiBase } from "./base-url";
import { mapApiHttpErrorFromResponse } from "./api-errors";
import { getAccessToken, logoutUser } from "@/lib/auth-store";
import type { UiLanguage } from "@/lib/locale-store";

const API_BASE = resolveApiBase();

export type ReferenceStyle = "ieee" | "apa" | "vancouver";

export const REFERENCE_STYLES: readonly ReferenceStyle[] = ["ieee", "apa", "vancouver"];

export type FormattedReference = {
  key: string;
  entry_type: string;
  label: string;
  text: string;
  latex: string;
  parts: { text: string; italic: boolean }[];
  warnings: string[];
  cited: boolean;
};

export type CitationFormatResponse = {
  style: ReferenceStyle;
  bibtex_style: string;
  references: FormattedReference[];
  thebibliography: string;
  missing_keys: string[];
};

export type FormatReferencesOptions = {
  style: ReferenceStyle;
  /** Every .tex of the project concatenated (main file first): sets the order of first citation. */
  latexContent: string;
  bibContent: string;
  includeUncited?: boolean;
  /** APA / Vancouver: titles in sentence case (words braced in the .bib stay as written). */
  sentenceCase?: boolean;
  locale?: UiLanguage;
  signal?: AbortSignal;
};

/** Deterministic IEEE / APA / Vancouver formatting of the project's bibliography (no LLM). */
export async function formatReferences({
  style,
  latexContent,
  bibContent,
  includeUncited = false,
  sentenceCase = false,
  locale,
  signal,
}: FormatReferencesOptions): Promise<CitationFormatResponse> {
  const token = getAccessToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/citations/format`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        style,
        latex_content: latexContent,
        bib_content: bibContent,
        include_uncited: includeUncited,
        sentence_case: sentenceCase,
      }),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new Error("NETWORK_ERROR", { cause: error });
  }
  if (res.status === 401) logoutUser();
  if (!res.ok) throw new Error(await mapApiHttpErrorFromResponse(res, locale));
  return (await res.json()) as CitationFormatResponse;
}

/** The researcher profile's citation style, when it is one this formatter supports. */
export function referenceStyleFromProfile(value: unknown): ReferenceStyle {
  return REFERENCE_STYLES.includes(value as ReferenceStyle) ? (value as ReferenceStyle) : "ieee";
}

/** Plain-text reference list, one entry per line, with its label ("[1]", "1.") when the style numbers them. */
export function referencesAsText(references: FormattedReference[]): string {
  return references.map((ref) => (ref.label ? `${ref.label} ${ref.text}` : ref.text)).join("\n");
}

// --- Add a reference from a DOI / arXiv ID -------------------------------------------------------

export type CitationLookupResponse = {
  found: boolean;
  reason: "invalid_identifier" | "not_found" | "unavailable" | null;
  identifier_type: "doi" | "arxiv" | null;
  identifier: string;
  source: "crossref" | "datacite" | "arxiv" | null;
  key: string;
  bibtex: string;
  entry_type: string;
  title: string;
  authors: string[];
  year: string;
  container: string;
  duplicate_key: string;
  /** OpenAlex (Retraction Watch) marks the work retracted; null when that could not be checked. */
  is_retracted: boolean | null;
};

/** DOI / arXiv ID → a BibTeX entry built from the registry record (CrossRef, DataCite, arXiv). */
export async function lookupReference({
  identifier,
  bibContent,
  locale,
  signal,
}: {
  identifier: string;
  bibContent: string;
  locale?: UiLanguage;
  signal?: AbortSignal;
}): Promise<CitationLookupResponse> {
  const token = getAccessToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/citations/lookup`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ identifier, bib_content: bibContent }),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new Error("NETWORK_ERROR", { cause: error });
  }
  if (res.status === 401) logoutUser();
  if (!res.ok) throw new Error(await mapApiHttpErrorFromResponse(res, locale));
  return (await res.json()) as CitationLookupResponse;
}

/** `content` with `entry` appended as its own block (one blank line before, newline at the end). */
export function appendBibEntry(content: string, entry: string): string {
  const head = content.replace(/\s+$/, "");
  return `${head ? `${head}\n\n` : ""}${entry.trim()}\n`;
}

export type BibAppendPlan = {
  applyMode: "selection" | "document";
  originalText: string;
  replacementText: string;
};

/**
 * The smallest edit that appends `entry`: the file's last lines, grown upward until they occur
 * only once (so the find-and-replace apply hits the end of the file and nothing else), replaced
 * by themselves plus the entry. The diff then shows only the new entry. An empty file falls back
 * to a whole-document edit.
 */
export function planBibAppend(content: string, entry: string): BibAppendPlan {
  const head = content.replace(/\s+$/, "");
  if (!head) {
    return {
      applyMode: "document",
      originalText: content,
      replacementText: appendBibEntry("", entry),
    };
  }
  const lines = head.split("\n");
  let tail = "";
  for (let n = 1; n <= lines.length; n += 1) {
    tail = lines.slice(-n).join("\n");
    if (tail.trim() && content.indexOf(tail) === content.lastIndexOf(tail)) break;
  }
  return {
    applyMode: "selection",
    originalText: tail,
    replacementText: `${tail}\n\n${entry.trim()}`,
  };
}
