import { describe, expect, it } from "vitest";

import {
  buildEditRedoPrompt,
  buildStructureAskPrompt,
  buildStructureEditMessage,
  findSectionOutlineLine,
} from "@/lib/structure-suggestions";

describe("structure-suggestions", () => {
  it("finds section line in main tex", () => {
    const latex = String.raw`\begin{document}
\section{Introduction}
Hello
\section{Methods}
`;
    expect(findSectionOutlineLine(latex, "Introduction")).toBe(2);
  });

  it("prefills a chat command in the interface language", () => {
    const missing = { type: "missing", section: "Abstract", message: "Consider adding" };
    expect(buildStructureAskPrompt(missing, "en")).toBe(
      "/edit Add the missing Abstract section, following the IMRAD structure",
    );
    expect(buildStructureAskPrompt(missing, "vi")).toBe(
      "/edit Thêm section Abstract theo khung IMRAD",
    );
    expect(buildStructureAskPrompt({ message: "Too many headings" }, "en")).toBe(
      "/structure Too many headings",
    );
    expect(buildStructureAskPrompt({ section: "Methods" }, "vi")).toBe(
      "/structure Cải thiện phần Methods",
    );
  });

  it("builds a direct edit message without the slash command", () => {
    const short = { type: "length", section: "Methods", message: "too short" };
    expect(buildStructureEditMessage(short, "en")).toBe(
      "Expand the Methods section so it covers what a paper needs: too short",
    );
    expect(buildStructureEditMessage(short, "vi")).toBe(
      "Mở rộng phần Methods cho đủ nội dung học thuật: too short",
    );
    expect(buildStructureEditMessage({ type: "misplaced" }, "en")).toBe("Reorganize the paper");
  });

  it("asks for another try after a rejected edit", () => {
    expect(
      buildEditRedoPrompt({ section: "Abstract", description: "shorter", locale: "en" }),
    ).toMatch(/^\/edit Try again with the Abstract section: shorter\. /);
    expect(buildEditRedoPrompt({ scope: "văn phong", locale: "vi" })).toMatch(
      /^\/edit Thử lại gợi ý trước: văn phong\. /,
    );
  });
});
