import { diffLines } from "@/lib/line-diff";

export type DiffLineKind = "normal" | "del" | "ins";

export type InlineSuggestionInput = {
  originalText: string;
  suggestion: string;
  applyMode?: string;
  selectionStart?: number;
  selectionEnd?: number;
  /** Accepting replaces exactly the range, which may be empty, so the diff is never shortened. */
  exact?: boolean;
};

export type SuggestionViewLine = { kind: DiffLineKind; text: string; lineNo: number };

export type InlineSuggestionView = {
  displayLatex: string;
  lines: SuggestionViewLine[];
  changeStartLine: number;
  changeEndLine: number;
};

function findOriginalRange(
  latex: string,
  originalText: string,
  applyMode?: string,
  selectionRange?: { start: number; end: number },
): { start: number; end: number; matched: string } | null {
  if (
    selectionRange &&
    selectionRange.end > selectionRange.start &&
    selectionRange.start >= 0 &&
    selectionRange.end <= latex.length
  ) {
    const { start, end } = selectionRange;
    return { start, end, matched: latex.slice(start, end) };
  }

  if (applyMode === "document") {
    return { start: 0, end: latex.length, matched: latex };
  }

  const needle = originalText.trim();
  if (!needle) return null;

  const direct = latex.indexOf(originalText);
  if (direct >= 0) {
    return { start: direct, end: direct + originalText.length, matched: originalText };
  }

  const trimmed = latex.indexOf(needle);
  if (trimmed >= 0) {
    return { start: trimmed, end: trimmed + needle.length, matched: needle };
  }

  return null;
}

function wordOverlap(a: string, b: string): number {
  const wordsA = new Set(a.toLowerCase().match(/\w+/g) ?? []);
  const wordsB = new Set(b.toLowerCase().match(/\w+/g) ?? []);
  if (!wordsA.size || !wordsB.size) return 0;
  let shared = 0;
  for (const w of wordsA) {
    if (wordsB.has(w)) shared += 1;
  }
  return shared / Math.max(wordsA.size, wordsB.size);
}

function bestMatchingLine(original: string, suggestion: string): string | null {
  const orig = original.trim();
  if (!orig) return null;
  const lines = suggestion
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return null;

  const cmd = orig.match(/^(\\[a-zA-Z@*]+)/)?.[1];
  if (cmd) {
    const sameCmd = lines.find((line) => line.startsWith(cmd));
    if (sameCmd) return sameCmd;
  }

  let best = "";
  let bestScore = 0;
  for (const line of lines) {
    const score = wordOverlap(line, orig);
    if (score > bestScore) {
      bestScore = score;
      best = line;
    }
  }
  if (bestScore >= 0.15) return best;
  return lines.length === 1 ? lines[0] : null;
}

/** Strip full-document LLM leakage when previewing a selection edit. */
export function clampSelectionReplacement(original: string, suggestion: string): string {
  const orig = original.trim();
  const sugg = suggestion.trim();
  if (!orig || !sugg) return sugg;

  const leaked = /\\documentclass\b/i.test(sugg) || /\\begin\{document\}/i.test(sugg);
  const origLines = Math.max(1, orig.split("\n").length);
  const suggLines = Math.max(1, sugg.split("\n").length);
  const oversized =
    suggLines > origLines + 1 || sugg.length > Math.max(orig.length * 3, orig.length + 120);

  if (leaked || oversized) {
    return bestMatchingLine(orig, sugg) ?? orig;
  }
  return sugg;
}

/** The file before and after: only the lines that differ are marked, each next to its replacement. */
function documentView(latex: string, suggestion: string): InlineSuggestionView {
  const lines = diffLines(latex, suggestion).map(({ kind, text }, i): SuggestionViewLine => ({
    kind: kind === "same" ? "normal" : kind,
    text,
    lineNo: i + 1,
  }));
  const changed = lines.filter((line) => line.kind !== "normal");
  return {
    displayLatex: lines.map((line) => line.text).join("\n"),
    lines,
    changeStartLine: changed[0]?.lineNo ?? 1,
    changeEndLine: changed[changed.length - 1]?.lineNo ?? 1,
  };
}

export function buildInlineSuggestionView(
  latex: string,
  input: InlineSuggestionInput,
): InlineSuggestionView | null {
  const originalText = input.originalText ?? "";
  const suggestion = input.suggestion ?? "";
  if (!suggestion.trim()) return null;

  const { selectionStart: start, selectionEnd: end } = input;
  if (input.exact && start != null && end != null && start <= end && end <= latex.length) {
    return documentView(latex, latex.slice(0, start) + suggestion + latex.slice(end));
  }

  const selectionRange =
    input.selectionStart != null &&
    input.selectionEnd != null &&
    input.selectionEnd > input.selectionStart
      ? { start: input.selectionStart, end: input.selectionEnd }
      : undefined;

  const range = findOriginalRange(latex, originalText, input.applyMode, selectionRange);
  if (!range) return null;

  if (!selectionRange && input.applyMode === "document") return documentView(latex, suggestion);

  const suggestionScoped = selectionRange
    ? clampSelectionReplacement(range.matched, suggestion)
    : suggestion;

  return documentView(
    latex,
    latex.slice(0, range.start) + suggestionScoped + latex.slice(range.end),
  );
}
