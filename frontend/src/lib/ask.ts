/** Pure helpers for `/ask` replies (no React, no network). */

import type { ResearchWork } from "@/lib/api/research-api";

/** One paper an answer was written from; `n` is the number used in the text. */
export type AskSource = Pick<
  ResearchWork,
  | "id"
  | "title"
  | "year"
  | "authors"
  | "author_count"
  | "venue"
  | "doi"
  | "arxiv_id"
  | "cited_by_count"
  | "is_retracted"
  | "oa_url"
  | "url"
  | "abstract_snippet"
> & { n: number; cited: boolean; in_bib_key: string };

export type AskOptions = {
  /** All papers on OpenAlex, or only the ones in the project's .bib. */
  scope: "all" | "library";
  fromYear: number | null;
};

export const DEFAULT_ASK_OPTIONS: AskOptions = { scope: "all", fromYear: null };

/** Tasks answered from papers: numbered sources, and no other link in the reply. */
export function answersFromPapers(task: string | null | undefined): boolean {
  return task === "ask" || task === "research";
}

/** Whether the composer holds an `/ask` or `/research` command (the search filters show then). */
export function isAskInput(input: string): boolean {
  return /^\s{0,10}\/(?:ask|research)(?:\s|$)/i.test(input);
}
