import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ProjectFileTree } from "@/components/editor/project-file-tree";
import { LocaleContext } from "@/components/locale-context";
import type { ProjectFileActions } from "@/features/editor/state/useFileActions";

const nothing = () => undefined;
const ACTIONS: ProjectFileActions = {
  create: nothing,
  move: nothing,
  remove: nothing,
  setMain: nothing,
  usedIn: () => [],
  drop: nothing,
  insertImage: nothing,
};

function render(actions?: ProjectFileActions): string {
  return renderToStaticMarkup(
    createElement(
      LocaleContext.Provider,
      { value: { locale: "en", setLocale: nothing } },
      createElement(ProjectFileTree, {
        files: [
          { path: "main.tex", content: "" },
          { path: "sections/intro.tex", content: "" },
        ],
        assets: [],
        mainFile: "main.tex",
        activeFile: "sections/intro.tex",
        isDirty: false,
        onSelectFile: nothing,
        onUpload: nothing,
        onUploadFolder: nothing,
        actions,
      }),
    ),
  );
}

describe("ProjectFileTree", () => {
  it("lists every folder open, with the open file marked", () => {
    const html = render();
    expect(html).toContain("intro.tex");
    expect(html).toMatch(/aria-expanded="true"/);
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
  });

  it("lets people who can edit create files and act on every row", () => {
    const html = render(ACTIONS);
    expect(html).toContain('aria-label="New file"');
    for (const name of ["main.tex", "sections", "intro.tex"]) {
      expect(html).toContain(`aria-label="Actions for ${name}"`);
    }
  });

  it("offers no change to people who can only read or comment", () => {
    const html = render();
    expect(html).not.toContain("New file");
    expect(html).not.toContain("Upload");
    expect(html).not.toContain("Actions for");
  });
});
