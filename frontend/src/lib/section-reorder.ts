/**
 * Putting a paper's top-level sections back in IMRaD order (Introduction, Related work, Methods,
 * Results, Discussion, Conclusion), deterministically, as one edit to review.
 *
 * The body is cut into units: each `\section{…}` up to the next one, or a line that pulls a section
 * in from another file (`\input{sections/method}`). A unit whose heading is not one of those groups
 * (a "Case study", "Ethics") travels with the unit before it, so the author's own grouping is kept.
 * Text before the first unit (title, abstract) and the back matter (`\appendix`, the bibliography,
 * `\end{document}`) stay where they are. Nothing is rewritten: units only move.
 */

export type ReorderPlan = {
  /** Start and end of the replaced span in the main file. */
  start: number;
  end: number;
  originalText: string;
  replacementText: string;
  /** Section names in their new order. */
  order: string[];
};

const GROUPS: { rank: number; words: string[] }[] = [
  { rank: 1, words: ["introduction", "intro", "giới thiệu", "gioi thieu", "mở đầu", "mo dau"] },
  {
    rank: 2,
    words: [
      "related work",
      "literature review",
      "background",
      "prior work",
      "tổng quan",
      "tong quan",
      "các nghiên cứu liên quan",
    ],
  },
  {
    rank: 3,
    words: [
      "method",
      "materials",
      "approach",
      "experimental setup",
      "study design",
      "phương pháp",
      "phuong phap",
      "đối tượng",
    ],
  },
  { rank: 4, words: ["result", "findings", "evaluation", "kết quả", "ket qua"] },
  { rank: 5, words: ["discussion", "bàn luận", "ban luan", "thảo luận", "thao luan"] },
  { rank: 6, words: ["conclusion", "concluding", "kết luận", "ket luan", "summary"] },
];

const UNIT_START = /^[ \t]*\\(?:section\*?\s*(?:\[[^\]\n]{0,200}\]\s*)?\{|input\s*\{|include\s*\{)/;
const SECTION_TITLE = /\\section\*?\s*(?:\[[^\]\n]{0,200}\]\s*)?\{([^}\n]{0,300})\}/;
const INPUT_TARGET = /\\(?:input|include)\s*\{([^}\n]{1,300})\}/;
const BACK_MATTER =
  /^[ \t]*\\(?:appendix\b|bibliography\s*\{|printbibliography\b|begin\s*\{thebibliography\}|end\s*\{document\})/;

/** IMRaD rank of a section title (1 Introduction … 6 Conclusion), or null when it is none of those. */
export function sectionRank(title: string): number | null {
  const lower = title.toLowerCase();
  for (const group of GROUPS) {
    if (group.words.some((word) => lower.includes(word))) return group.rank;
  }
  return null;
}

function isComment(line: string): boolean {
  return /^[ \t]*%/.test(line);
}

type Unit = { text: string; title: string; rank: number | null };

/**
 * The reorder edit for `main`, or null when the sections are already in order (or there are fewer
 * than two recognised ones). `readInput` gives the text of a file pulled in by `\input`, so its
 * first `\section` names the unit.
 */
export function planSectionReorder(
  main: string,
  readInput: (name: string) => string | null,
): ReorderPlan | null {
  const begin = main.indexOf("\\begin{document}");
  if (begin < 0) return null;
  const bodyStart = main.indexOf("\n", begin) + 1;
  if (bodyStart <= 0) return null;

  // Line offsets within the body.
  const lines: { start: number; text: string }[] = [];
  let pos = bodyStart;
  for (const text of main.slice(bodyStart).split("\n")) {
    lines.push({ start: pos, text });
    pos += text.length + 1;
  }
  const backIndex = lines.findIndex((l) => !isComment(l.text) && BACK_MATTER.test(l.text));
  const bodyLines = backIndex < 0 ? lines : lines.slice(0, backIndex);
  const end = backIndex < 0 ? main.length : lines[backIndex]!.start;
  const starts = bodyLines
    .map((l, index) => (!isComment(l.text) && UNIT_START.test(l.text) ? index : -1))
    .filter((index) => index >= 0);
  if (starts.length < 2) return null;
  const start = bodyLines[starts[0]!]!.start;

  const units: Unit[] = starts.map((lineIndex, k) => {
    const from = bodyLines[lineIndex]!.start;
    const to = k + 1 < starts.length ? bodyLines[starts[k + 1]!]!.start : end;
    const text = main.slice(from, to);
    let title = SECTION_TITLE.exec(bodyLines[lineIndex]!.text)?.[1] ?? "";
    if (!title) {
      const target = INPUT_TARGET.exec(bodyLines[lineIndex]!.text)?.[1]?.trim() ?? "";
      title = SECTION_TITLE.exec(readInput(target) ?? "")?.[1] ?? target;
    }
    return { text, title: title.trim(), rank: sectionRank(title) };
  });

  // Blocks: a recognised unit plus the unrecognised ones after it; leading unrecognised units stay first.
  const blocks: { rank: number; units: Unit[] }[] = [];
  for (const unit of units) {
    if (unit.rank !== null || !blocks.length) blocks.push({ rank: unit.rank ?? 0, units: [unit] });
    else blocks[blocks.length - 1]!.units.push(unit);
  }
  if (blocks.filter((b) => b.rank > 0).length < 2) return null;
  const sorted = blocks
    .map((block, index) => ({ block, index }))
    .sort((a, b) => a.block.rank - b.block.rank || a.index - b.index)
    .map(({ block }) => block);
  if (sorted.every((block, index) => block === blocks[index])) return null;

  const ordered = sorted.flatMap((block) => block.units);
  // Every unit ends with a newline except possibly the last one before the back matter.
  const replacementText = ordered
    .map((unit) => (unit.text.endsWith("\n") ? unit.text : `${unit.text}\n`))
    .join("");
  const originalText = main.slice(start, end);
  return {
    start,
    end,
    originalText,
    replacementText: originalText.endsWith("\n")
      ? replacementText
      : replacementText.replace(/\n$/, ""),
    order: ordered.map((unit) => unit.title),
  };
}
