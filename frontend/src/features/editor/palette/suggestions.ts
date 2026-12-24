import type { PaletteToolId } from "@/lib/palette-tools-i18n";
import { assessManuscriptMaturity } from "@/lib/paper-score";
import { PALETTE_TOOLS, unmetNeed, type Available } from "./tools";

/** Where the paper is, as far as the next step goes. Each has a sentence in palette-tools-i18n. */
export type PaperStage = "error" | "selection" | "blank" | "uncited" | "uncompiled" | "draft";

/** Fewer words than this in the whole paper: there is nothing to check or submit yet. */
const BLANK_WORDS = 200;
const CITES = /\\[a-z]{0,20}cite/i;

/** `texts` holds every LaTeX file: the main file of a thesis may only include the chapters. */
export function paperStage(texts: readonly string[], available: Available): PaperStage {
  if (available.compileError) return "error";
  if (available.selection) return "selection";
  const maturity = texts.map(assessManuscriptMaturity);
  const words = maturity.reduce((sum, { bodyWordCount }) => sum + bodyWordCount, 0);
  if (words < BLANK_WORDS || maturity.some((file) => file.isPlaceholderTemplate)) return "blank";
  if (!texts.some((text) => CITES.test(text))) return "uncited";
  return available.pdf ? "draft" : "uncompiled";
}

/** In order of use; the later ones stand in for those that cannot be used now. */
const STEPS: Record<PaperStage, readonly PaletteToolId[]> = {
  error: ["fixCompile", "askDico", "versions", "latexGuide", "compile"],
  selection: [
    "quickEdit",
    "citeSelection",
    "commentSelection",
    "findReplace",
    "relatedWork",
    "wordCount",
  ],
  blank: ["firstPaper", "relatedWork", "planDeadline"],
  uncited: ["addReference", "relatedWork", "importReferences", "topicGaps", "preflight"],
  uncompiled: ["compile", "verifyCitations", "preflight"],
  draft: ["verifyCitations", "logic", "preflight"],
};

export function nextSteps(stage: PaperStage, available: Available): PaletteToolId[] {
  const usable = new Set<PaletteToolId>(
    PALETTE_TOOLS.filter((tool) => !unmetNeed(tool, available)).map((tool) => tool.id),
  );
  return STEPS[stage].filter((id) => usable.has(id)).slice(0, 3);
}
