import { describe, expect, it } from "vitest";

import { contentPatch, withOpenFile } from "./open-file";

const files = [
  { path: "main.tex", content: "main" },
  { path: "chapters/intro.tex", content: "intro" },
  { path: "refs.bib", content: "refs" },
];

describe("withOpenFile", () => {
  it("puts the text in the open file and in no other", () => {
    expect(withOpenFile(files, "chapters/intro.tex", "typed")).toEqual([
      files[0],
      { path: "chapters/intro.tex", content: "typed" },
      files[2],
    ]);
  });

  it("adds a file the project does not list, instead of writing over the main file", () => {
    expect(withOpenFile(files, "old.bib", "typed")).toEqual([
      ...files,
      { path: "old.bib", content: "typed" },
    ]);
  });

  it("does not add a file that was only looked at", () => {
    expect(withOpenFile(files, "old.bib", "")).toBe(files);
  });

  it("keeps an emptied file", () => {
    expect(withOpenFile(files, "refs.bib", "")[2]).toEqual({ path: "refs.bib", content: "" });
  });
});

describe("contentPatch", () => {
  it("sends the open file and the text of the main file", () => {
    expect(contentPatch(files, "main.tex", "chapters/intro.tex")).toEqual({
      latex: "main",
      files: [files[1]],
    });
  });

  it("also sends the other files an accepted edit touched, each once", () => {
    const patch = contentPatch(files, "main.tex", "main.tex", ["refs.bib", "main.tex"]);
    expect(patch.files).toEqual([files[0], files[2]]);
  });

  it("never sends another file's text as the main text", () => {
    expect(contentPatch(files, "paper.tex", "refs.bib")).toEqual({ files: [files[2]] });
  });
});
