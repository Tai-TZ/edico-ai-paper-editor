export type LatexOutlineItem = {
  id: string;
  label: string;
  kind: "abstract" | "chapter" | "section" | "subsection";
  line: number;
};

function lineBreaks(text: string, start: number, end: number): number {
  return text.slice(start, end).split("\n").length - 1;
}

/** Extract navigable outline entries from LaTeX source. */
export function parseLatexOutline(latex: string): LatexOutlineItem[] {
  if (!latex.trim()) return [];

  const items: LatexOutlineItem[] = [];
  const abstractMatch = /\\begin\{abstract\}/i.exec(latex);
  if (abstractMatch) {
    items.push({
      id: "abstract",
      label: "Abstract",
      kind: "abstract",
      line: 1 + lineBreaks(latex, 0, abstractMatch.index),
    });
  }

  const headingRe = /\\(chapter|section|subsection)\*?\{([^}]*)\}/gi;
  let match: RegExpExecArray | null;
  let index = 0;
  // Counted on from heading to heading: from the start each time is slow in a thesis.
  let line = 1;
  let countedTo = 0;
  while ((match = headingRe.exec(latex)) !== null) {
    const label = match[2].trim();
    if (!label) continue;
    const kind = match[1].toLowerCase() as LatexOutlineItem["kind"];
    line += lineBreaks(latex, countedTo, match.index);
    countedTo = match.index;
    items.push({
      id: `${kind}-${index}-${match.index}`,
      label,
      kind,
      line,
    });
    index += 1;
  }

  return items;
}
