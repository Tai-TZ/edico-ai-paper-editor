import { describe, expect, it } from "vitest";

import { parseLatexOutline } from "./latex-outline";

describe("parseLatexOutline", () => {
  it.each([
    ["LF", "\n"],
    ["CRLF", "\r\n"],
  ])("gives each entry the line it stands on, with %s line ends", (_, lineEnd) => {
    const paper = [
      "\\begin{document}",
      "\\chapter{One}",
      "\\section{}",
      "",
      "\\section{Two} \\subsection*{Three}",
      "\\begin{abstract}",
      "Text",
      "\\end{abstract}",
      "\\chapter{Four}",
    ].join(lineEnd);

    expect(parseLatexOutline(paper).map(({ label, line }) => [label, line])).toEqual([
      ["Abstract", 6],
      ["One", 2],
      ["Two", 5],
      ["Three", 5],
      ["Four", 9],
    ]);
  });
});
