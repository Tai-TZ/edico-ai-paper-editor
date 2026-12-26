/** The numbers in an answer, like [2], that name what it was written from. */

type MdNode = {
  type: string;
  value?: string;
  url?: string;
  children?: MdNode[];
  position?: { start: { offset?: number }; end: { offset?: number } };
};

const SOURCE_HREF = "#source-";

/** Not after a LaTeX command or argument: that bracket is its own, as in `\newcommand{\f}[2]{}`. */
const NUMBER_RE = /(?<!\\[a-zA-Z@]{1,40}\*?|[}\\])\[(\d{1,2})\]/;

/**
 * remark plugin: `[2]` in the text becomes a link to source 2, when there is one. Code, formulas and
 * the text of other links stay as they are.
 */
export function remarkSourceNumbers(sources: { n: number }[]) {
  const linked = (text: string): MdNode[] =>
    text.split(NUMBER_RE).flatMap((part, i): MdNode[] => {
      if (i % 2 === 0) return part ? [{ type: "text", value: part }] : [];
      const label: MdNode = { type: "text", value: `[${part}]` };
      if (!sources.some((s) => s.n === Number(part))) return [label];
      return [{ type: "link", url: SOURCE_HREF + part, children: [label] }];
    });

  return (tree: MdNode, file: { value: unknown }) => {
    const source = String(file.value);
    const visit = (node: MdNode) => {
      if (!node.children) return;
      node.children = node.children.flatMap((child) => {
        if (child.type === "text") return linked(child.value ?? "");
        // A line "[2]: address" in the answer would send the number somewhere else.
        if (child.type === "linkReference") {
          return linked(source.slice(child.position?.start.offset, child.position?.end.offset));
        }
        if (child.type !== "link") visit(child);
        return [child];
      });
    };
    visit(tree);
  };
}

/** The source a link made by `remarkSourceNumbers` points to. */
export function sourceOfHref<T extends { n: number }>(
  href: string | undefined,
  sources: T[],
): T | null {
  if (!href?.startsWith(SOURCE_HREF)) return null;
  const n = Number(href.slice(SOURCE_HREF.length));
  return sources.find((s) => s.n === n) ?? null;
}
