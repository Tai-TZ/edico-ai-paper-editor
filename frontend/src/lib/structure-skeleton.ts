/**
 * Deterministic fix for a "missing section" structure suggestion: an empty, clearly marked
 * section skeleton placed where IMRaD expects it. No prose is written (the author fills the TODO),
 * so this never adds a claim; it goes through the same Accept/Reject diff as every other edit.
 */
export type SkeletonEditPlan = { originalText: string; replacementText: string };

type Group = { label: string; aliases: string[] };

// Mirrors `_IMRAD_GROUPS` in src/services/parser/latex.py (the producer of these suggestions).
const GROUPS: Group[] = [
  {
    label: "Introduction",
    aliases: ["introduction", "intro", "giới thiệu", "gioi thieu", "mở đầu", "mo dau"],
  },
  {
    label: "Methods",
    aliases: ["method", "materials", "experiment", "approach", "phương pháp", "phuong phap"],
  },
  { label: "Results", aliases: ["result", "kết quả", "ket qua", "findings"] },
  { label: "Discussion", aliases: ["discussion", "thảo luận", "thao luan"] },
  { label: "Conclusion", aliases: ["conclusion", "kết luận", "ket luan"] },
];

// Bounded, non-overlapping quantifiers (see SECTION_OPEN_RE in src/services/parser/latex.py).
const SECTION_RE = /\\section\*?\s*(?:\[[^\][\n]{0,300}\]\s*)?\{([^}\n]{0,500})\}/g;
const TAIL_RE =
  /\\appendix\b|\\bibliographystyle\{|\\bibliography\{|\\printbibliography\b|\\begin\{thebibliography\}|\\end\{document\}/;

function groupIndex(label: string): number {
  const lower = label.trim().toLowerCase();
  return GROUPS.findIndex((g) => g.label.toLowerCase() === lower);
}

function headingGroup(title: string): number {
  const lower = title.toLowerCase();
  return GROUPS.findIndex((g) => g.aliases.some((alias) => lower.includes(alias)));
}

function isCommented(content: string, index: number): boolean {
  const lineStart = content.lastIndexOf("\n", index) + 1;
  return /(^|[^\\])%/.test(content.slice(lineStart, index));
}

function slug(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function sectionSkeleton(label: string, todo: string): string {
  return `\\section{${label}}\n\\label{sec:${slug(label)}}\n% TODO: ${todo}\n\n`;
}

/**
 * `sectionLabel` is the suggestion's `section` (an IMRaD label such as "Methods" or "Abstract").
 * `todo` is the placeholder comment (localized by the caller). `null` when the section is not one
 * this helper knows how to place, or the document has no anchor to place it at.
 */
export function planSectionSkeleton(
  content: string,
  sectionLabel: string,
  todo: string,
): SkeletonEditPlan | null {
  const label = sectionLabel.trim();

  if (label.toLowerCase() === "abstract") {
    const anchor = /\\maketitle\b/.exec(content) ?? /\\begin\{document\}/.exec(content);
    if (!anchor) return null;
    return {
      originalText: anchor[0],
      replacementText: `${anchor[0]}\n\n\\begin{abstract}\n% TODO: ${todo}\n\\end{abstract}`,
    };
  }

  const target = groupIndex(label);
  if (target === -1) return null;
  const canonical = GROUPS[target].label;

  // The first existing heading of a LATER IMRaD group: the new section goes right before it.
  for (const match of content.matchAll(SECTION_RE)) {
    if (match.index === undefined || isCommented(content, match.index)) continue;
    const group = headingGroup(match[1] ?? "");
    if (group > target) {
      return {
        originalText: match[0],
        replacementText: `${sectionSkeleton(canonical, todo)}${match[0]}`,
      };
    }
  }

  // Otherwise before the bibliography / appendix / end of document.
  const tail = TAIL_RE.exec(content);
  if (!tail) return null;
  return {
    originalText: tail[0],
    replacementText: `${sectionSkeleton(canonical, todo)}${tail[0]}`,
  };
}
