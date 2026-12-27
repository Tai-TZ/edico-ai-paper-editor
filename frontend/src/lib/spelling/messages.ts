import type { Misspelling } from "./check";

/** What the page asks the worker, and what it answers. */
export type SpellingRequest =
  /** Words that are right in this paper: those of its bibliography, and those the person added. */
  | { kind: "known"; bibliography: string; words: readonly string[] }
  /** `writingAt` is where the last change ended: the word there may not be finished. */
  | { kind: "check"; id: number; text: string; writingAt: number | null }
  | { kind: "suggest"; id: number; word: string; vietnamese: boolean };

export type SpellingAnswer =
  | { kind: "checked"; id: number; found: LineMisspelling[] }
  | { kind: "suggested"; id: number; words: string[] }
  /** The word list did not arrive. The next request asks for it again. */
  | { kind: "failed" };

/** A misspelling by its line (from 0) and the columns in it. */
export type LineMisspelling = Misspelling & { line: number };

/** For the status bar: how many were found, or why that is not known. */
export type SpellingStatus = "off" | "checking" | "failed" | number;
