import { describe, expect, it } from "vitest";

import { loadsPackage, planPackageImport } from "./latex-packages";

describe("packages in the preamble", () => {
  it("finds a package in a list, not in a comment or in the body", () => {
    const loads = (source: string) => loadsPackage(source, "booktabs");
    expect(loads("\\usepackage[x]{array, booktabs}\n\\begin{document}")).toBe(true);
    expect(loads("% \\usepackage{booktabs}\n\\begin{document}")).toBe(false);
    expect(loads("\\begin{document}\n\\usepackage{booktabs}")).toBe(false);
    expect(loadsPackage("\\usepackage{graphicx}", "graphic")).toBe(false);
  });

  it("loads one at the end of the preamble", () => {
    expect(planPackageImport("x\n\\begin{document}", "graphicx")?.replacementText).toBe(
      "\\usepackage{graphicx}\n\\begin{document}",
    );
    expect(planPackageImport("no document", "graphicx")).toBeNull();
  });
});
