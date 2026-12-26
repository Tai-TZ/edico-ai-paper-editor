import { resolveApiBase } from "./base-url";
import { mapApiHttpErrorFromResponse } from "./api-errors";
import { getAccessToken, logoutUser } from "@/lib/auth-store";
import type { UiLanguage } from "@/lib/locale-store";

const API_BASE = resolveApiBase();

// --- shapes (mirror src/models/research_schemas.py) ----------------------------------------------

export type ResearchWork = {
  id: string;
  title: string;
  year: number | null;
  authors: string[];
  author_count: number;
  venue: string;
  venue_id: string;
  venue_type: string;
  venue_is_oa: boolean;
  venue_in_doaj: boolean;
  doi: string;
  arxiv_id: string;
  type: string;
  cited_by_count: number;
  is_retracted: boolean;
  oa_url: string;
  url: string;
  topics: string[];
  abstract_snippet: string;
};

export type OverlapLevel = "high" | "moderate" | "low";

export type RelatedWork = ResearchWork & {
  similarity: number;
  overlap: OverlapLevel;
  shared_terms: string[];
  has_abstract: boolean;
  in_bib_key: string;
  same_title: boolean;
};

export type ResearchRelatedResponse = {
  manuscript: { title: string; has_abstract: boolean; keywords: string[] };
  query: string;
  total: number;
  works: RelatedWork[];
  venues: { name: string; count: number; is_oa: boolean; in_doaj: boolean }[];
  years: { year: number; count: number }[];
  key_terms: string[];
};

export type PairLevel = "rare" | "emerging" | "common";

export type ResearchLandscapeResponse = {
  terms: {
    term: string;
    total: number;
    trend: number | null;
    series: { year: number; count: number }[];
  }[];
  pairs: {
    a: string;
    b: string;
    count: number;
    share: number;
    level: PairLevel;
    examples: { id: string; title: string; year: number | null; url: string; doi: string }[];
  }[];
  current_year: number;
};

export type ReferenceStatus = "found" | "not_found" | "no_identifier" | "not_checked";

export type ReferenceHealthEntry = {
  key: string;
  title: string;
  year: number | null;
  status: ReferenceStatus;
  is_retracted: boolean;
  cited_by_count: number | null;
  openalex_id: string;
  oa_url: string;
  published_version: { doi: string; venue: string; year: number | null } | null;
  matched_by: "doi" | "title" | "";
  /** DOI OpenAlex has for an entry matched by its title (the .bib entry has none). */
  doi_suggestion: string;
};

export type SuggestedWork = ResearchWork & { shared_by: number };

export type ResearchReferencesResponse = {
  total: number;
  checked: number;
  found: number;
  retracted: number;
  published_versions: number;
  age: {
    with_year: number;
    median_year: number | null;
    newest: number | null;
    oldest: number | null;
    recent_share: number;
    old_share: number;
  };
  entries: ReferenceHealthEntry[];
  foundational: SuggestedWork[];
  building_on: SuggestedWork[];
};

export type GateStatus =
  | "ok"
  | "retracted"
  | "missing_entry"
  | "not_found"
  | "id_mismatch"
  | "title_differs"
  | "unverified";

export type ReferenceGateItem = {
  key: string;
  title: string;
  status: GateStatus;
  severity: "blocker" | "warning" | "ok";
  doi: string;
  /** The registry record's title: for a mismatch, the paper the DOI really is. */
  found_title: string;
  sources: string[];
};

export type ReferenceGateResponse = {
  cited: number;
  truncated: boolean;
  ok: number;
  blockers: number;
  warnings: number;
  /** False when OpenAlex could not be reached: retractions are unknown, not absent. */
  retraction_checked: boolean;
  items: ReferenceGateItem[];
};

/** Error codes the research endpoints answer with, shown with their own copy. */
export const RESEARCH_ERROR_CODES = [
  "no_title_or_abstract",
  "sentence_too_short",
  "no_bib_entries",
  "openalex_unavailable",
  "openalex_rate_limited",
  "research_rate_limited",
  "draft_no_sources",
  "draft_uncited",
  "draft_rate_limited",
  "draft_timeout",
] as const;

export type ResearchErrorCode = (typeof RESEARCH_ERROR_CODES)[number];

export class ResearchError extends Error {
  constructor(readonly code: ResearchErrorCode) {
    super(code);
    this.name = "ResearchError";
  }
}

export function isResearchErrorCode(value: unknown): value is ResearchErrorCode {
  return typeof value === "string" && (RESEARCH_ERROR_CODES as readonly string[]).includes(value);
}

async function postResearch<T>(
  path:
    | "related"
    | "landscape"
    | "references"
    | "reference-gate"
    | "cite-suggestions"
    | "journals"
    | "watch"
    | "draft",
  body: Record<string, unknown>,
  locale: UiLanguage | undefined,
  signal: AbortSignal | undefined,
): Promise<T> {
  const token = getAccessToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/research/${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new Error("NETWORK_ERROR", { cause: error });
  }
  if (res.status === 401) logoutUser();
  if (!res.ok) {
    const detail = await res
      .clone()
      .json()
      .then((data: { detail?: unknown }) => data?.detail)
      .catch(() => undefined);
    if (isResearchErrorCode(detail)) throw new ResearchError(detail);
    throw new Error(await mapApiHttpErrorFromResponse(res, locale));
  }
  return (await res.json()) as T;
}

type Common = { locale?: UiLanguage; signal?: AbortSignal; fromYear?: number | null };

/** Closest published work to the manuscript (title / abstract / keywords), with overlap scores. */
export function findRelatedWork({
  latexContent,
  bibContent,
  query = "",
  fromYear = null,
  limit = 25,
  locale,
  signal,
}: Common & {
  latexContent: string;
  bibContent: string;
  query?: string;
  limit?: number;
}): Promise<ResearchRelatedResponse> {
  return postResearch(
    "related",
    {
      latex_content: latexContent,
      bib_content: bibContent,
      query,
      from_year: fromYear,
      limit,
    },
    locale,
    signal,
  );
}

/** Volume and trend of each topic, and how many works combine each pair. */
export function exploreTopicLandscape({
  terms,
  fromYear = null,
  locale,
  signal,
}: Common & { terms: string[] }): Promise<ResearchLandscapeResponse> {
  return postResearch("landscape", { terms, from_year: fromYear }, locale, signal);
}

/** Retractions, preprints now published, and related works your references share. */
export function checkReferenceHealth({
  bibContent,
  locale,
  signal,
}: Common & { bibContent: string }): Promise<ResearchReferencesResponse> {
  return postResearch("references", { bib_content: bibContent }, locale, signal);
}

/** Before export: every cited key is in the .bib, exists in a registry, and is not retracted. */
export function checkReferenceGate({
  latexContent,
  bibContent,
  locale,
  signal,
}: Common & { latexContent: string; bibContent: string }): Promise<ReferenceGateResponse> {
  return postResearch(
    "reference-gate",
    { latex_content: latexContent, bib_content: bibContent },
    locale,
    signal,
  );
}

export type CiteSuggestion = ResearchWork & {
  similarity: number;
  shared_terms: string[];
  has_abstract: boolean;
  in_bib_key: string;
};

export type CiteSuggestionsResponse = {
  query: string;
  terms: string[];
  total: number;
  works: CiteSuggestion[];
};

/** Papers that could support one claim (the selected sentence and its paragraph). */
export function suggestCitations({
  sentence,
  context,
  bibContent,
  fromYear = null,
  limit = 10,
  locale,
  signal,
}: Common & {
  sentence: string;
  context: string;
  bibContent: string;
  limit?: number;
}): Promise<CiteSuggestionsResponse> {
  return postResearch(
    "cite-suggestions",
    { sentence, context, bib_content: bibContent, from_year: fromYear, limit },
    locale,
    signal,
  );
}

export type VenueSuggestion = {
  id: string;
  name: string;
  type: string;
  publisher: string;
  issn: string;
  homepage: string;
  is_oa: boolean;
  in_doaj: boolean;
  is_core: boolean;
  apc_usd: number | null;
  h_index: number | null;
  mean_citedness_2yr: number | null;
  works_count: number | null;
  /** Summed overlap of its similar works, relative to the best venue (1). */
  fit: number;
  matched: number;
  cited_in_bib: number;
  examples: { id: string; title: string; year: number | null; url: string; similarity: number }[];
};

export type JournalFinderResponse = {
  query: string;
  from_year: number;
  pool: number;
  venues: VenueSuggestion[];
};

/** Journals and conferences that publish work like the manuscript, across publishers. */
export function findJournals({
  latexContent,
  bibContent,
  query = "",
  fromYear = null,
  locale,
  signal,
}: Common & {
  latexContent: string;
  bibContent: string;
  query?: string;
}): Promise<JournalFinderResponse> {
  return postResearch(
    "journals",
    { latex_content: latexContent, bib_content: bibContent, query, from_year: fromYear },
    locale,
    signal,
  );
}

/** The venue the author targets, saved on the paper as `metadata.target_venue`. */
export type TargetVenue = {
  id: string;
  name: string;
  publisher: string;
  issn: string;
  homepage: string;
  type: string;
};

export function toTargetVenue(venue: VenueSuggestion): TargetVenue {
  return {
    id: venue.id,
    name: venue.name,
    publisher: venue.publisher,
    issn: venue.issn,
    homepage: venue.homepage,
    type: venue.type,
  };
}

/** `metadata.target_venue` read defensively (null when absent or malformed). */
export function parseTargetVenue(value: unknown): TargetVenue | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const text = (key: string) =>
    typeof v[key] === "string" ? (v[key] as string).slice(0, 300) : "";
  const id = text("id");
  const name = text("name");
  if (!/^S\d{1,15}$/.test(id) || !name) return null;
  const homepage = text("homepage");
  return {
    id,
    name,
    publisher: text("publisher"),
    issn: text("issn"),
    homepage: /^https?:\/\//.test(homepage) ? homepage : "",
    type: text("type"),
  };
}

export type ResearchWatchResponse = {
  query: string;
  since: string;
  total: number;
  works: RelatedWork[];
};

/** Papers close to the manuscript published since `since` (YYYY-MM-DD), minus `seenIds`. */
export function watchRelated({
  latexContent,
  bibContent,
  query = "",
  since,
  seenIds,
  locale,
  signal,
}: Common & {
  latexContent: string;
  bibContent: string;
  query?: string;
  since: string;
  seenIds: string[];
}): Promise<ResearchWatchResponse> {
  return postResearch(
    "watch",
    {
      latex_content: latexContent,
      bib_content: bibContent,
      query,
      since,
      seen_ids: seenIds,
    },
    locale,
    signal,
  );
}

export type ResearchDraft = {
  /** LaTeX paragraphs without a heading. */
  text: string;
  /** Entries the .bib does not have yet, "" when it has them all. */
  bib_entries: string;
  new_keys: string[];
  /** How many papers the draft cites. */
  papers: number;
  /** Titles left out because no registry record could be retrieved. */
  skipped: string[];
  /** Figures no abstract contains; `message` is the figures alone. */
  flags: { code: string; message: string; severity: string }[];
  revision_id: string;
};

/** A Related Work draft from the papers a `/research` report cites; the caller proposes it as edits. */
export function draftRelatedWork(
  request: {
    sessionId: string;
    topic: string;
    report: string;
    sources: { n: number; id: string }[];
    latexContent: string;
    bibContent: string;
    citeCommand: string;
    integrityStrictness?: string;
    llmProvider?: string;
    llmModel?: string;
  },
  { locale, signal }: Common = {},
): Promise<ResearchDraft> {
  return postResearch(
    "draft",
    {
      session_id: request.sessionId,
      topic: request.topic,
      report: request.report,
      sources: request.sources,
      latex_content: request.latexContent,
      bib_content: request.bibContent,
      cite_command: request.citeCommand,
      integrity_strictness: request.integrityStrictness ?? "standard",
      llm_provider: request.llmProvider || undefined,
      llm_model: request.llmModel || undefined,
      locale,
    },
    locale,
    signal,
  );
}
