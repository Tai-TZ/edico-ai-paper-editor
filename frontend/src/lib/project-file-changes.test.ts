import { describe, expect, it } from "vitest";
import {
  canBeMainFile,
  changesUnder,
  checkMove,
  checkNewFile,
  followAssets,
  followFiles,
  followPath,
  matchMoves,
  updateMentions,
  updateMentionsInTurn,
} from "@/lib/project-file-changes";

const PATHS = [
  "main.tex",
  "sections/intro.tex",
  "sections/deep/a.tex",
  "refs.bib",
  "figures/a.png",
];

describe("checkNewFile", () => {
  it.each([
    ["method", "method.tex"],
    [" sections / method.tex ", "sections/method.tex"],
    ["./sections//method.tex", "sections/method.tex"],
    ["sections\\method", "sections/method.tex"],
    ["extra.bib", "extra.bib"],
    ["Phương pháp".normalize("NFD"), "Phương pháp.tex"],
  ])("%j becomes %j", (input, path) => {
    expect(checkNewFile(input, PATHS)).toEqual({ path });
  });

  it.each([
    ["", "empty"],
    [" / ", "empty"],
    ["../secret", "characters"],
    [".hidden", "characters"],
    ["a%b", "characters"],
    ["C:/x", "characters"],
    ["figure.png", "newExtension"],
    ["Main.tex", "taken"],
    ["refs.bib", "taken"],
    ["x".repeat(201), "long"],
  ])("%j is refused: %s", (input, problem) => {
    expect(checkNewFile(input, PATHS)).toEqual({ problem });
  });
});

describe("checkMove", () => {
  const move = (input: string, from: string, isFolder = false) =>
    checkMove(input, from, { isFolder, mainFile: "main.tex", paths: PATHS });

  it("keeps the extension", () => {
    expect(move("figures/plot", "figures/a.png")).toEqual({ path: "figures/plot.png" });
    expect(move("figures/plot.jpg", "figures/a.png")).toEqual({ problem: "keepExtension" });
  });

  it("does not replace another file, but may change the case of its own name", () => {
    expect(move("sections/intro.tex", "sections/deep/a.tex")).toEqual({ problem: "taken" });
    expect(move("Refs.bib", "refs.bib")).toEqual({ path: "Refs.bib" });
  });

  it("moves folders, except into themselves or over other files", () => {
    expect(move("chapters", "sections", true)).toEqual({ path: "chapters" });
    expect(move("sections/old", "sections", true)).toEqual({ problem: "insideItself" });
    expect(move("sections", "sections/deep", true)).toEqual({ path: "sections" });
    const paths = [...PATHS, "sections/a.tex"];
    expect(
      checkMove("sections", "sections/deep", { isFolder: true, mainFile: "main.tex", paths }),
    ).toEqual({ problem: "taken" });
  });

  it("keeps a name the paper can be compiled from", () => {
    expect(move("luận văn.tex", "main.tex")).toEqual({ problem: "mainCharacters" });
    expect(move("luận văn.tex", "sections/intro.tex")).toEqual({ path: "luận văn.tex" });
    expect([
      canBeMainFile("a/b-c_1.tex"),
      canBeMainFile("a b.tex"),
      canBeMainFile("refs.bib"),
    ]).toEqual([true, false, false]);
  });
});

describe("changes", () => {
  it("cover everything in a folder, and only that", () => {
    expect(changesUnder([...PATHS, "sections.tex"], "sections", "chapters")).toEqual([
      { from: "sections/intro.tex", to: "chapters/intro.tex" },
      { from: "sections/deep/a.tex", to: "chapters/deep/a.tex" },
    ]);
    expect(changesUnder(PATHS, "refs.bib", null)).toEqual([{ from: "refs.bib", to: null }]);
  });

  it("free a name before another file takes it", () => {
    const changes = changesUnder(["a/b/b/x.png", "a/b/x.png"], "a/b", "a");
    expect(changes.map((change) => change.from)).toEqual(["a/b/x.png", "a/b/b/x.png"]);
  });

  it("are followed by files, images and paths", () => {
    const changes = [
      { from: "./a.tex", to: "b.tex" },
      { from: "x.png", to: null },
    ];
    expect(followPath("a.tex", changes)).toBe("b.tex");
    expect(followPath("x.png", changes)).toBeNull();
    expect(followPath("other.tex", changes)).toBe("other.tex");
    const files = [
      { path: "a.tex", content: "A" },
      { path: "b.bib", content: "B" },
    ];
    expect(followFiles(files, changes)).toEqual([{ path: "b.tex", content: "A" }, files[1]]);
    const asset = (name: string) => ({ name, mimeType: "image/png", dataUrl: "" });
    expect(followAssets([asset("x.png"), asset("y.png")], changes)).toEqual([asset("y.png")]);
  });

  it("someone else made are told apart by the text", () => {
    const gone = new Map([
      ["a.tex", "A"],
      ["b.tex", "B"],
      ["empty.tex", ""],
    ]);
    const fresh = new Map([
      ["c.tex", "A"],
      ["new.tex", ""],
    ]);
    expect(matchMoves(gone, fresh)).toEqual([
      { from: "a.tex", to: "c.tex" },
      { from: "b.tex", to: null },
      { from: "empty.tex", to: "new.tex" },
    ]);
  });
});

describe("updateMentions", () => {
  const paths = [
    "main.tex",
    "sections/intro.tex",
    "refs.bib",
    "more.bib",
    "figures/plot.png",
    "figures/old/plot.pdf",
    "my.sty",
  ];
  const update = (content: string, from: string, to: string | null) =>
    updateMentions([{ path: "main.tex", content }], paths, [{ from, to }]);

  it.each([
    [
      "\\input{sections/intro}",
      "sections/intro.tex",
      "sections/start.tex",
      "\\input{sections/start}",
    ],
    ["\\include{ ./sections/intro.tex }", "sections/intro.tex", "a.tex", "\\include{ a.tex }"],
    ["\\bibliography{refs, more}", "more.bib", "b/last.bib", "\\bibliography{refs, b/last}"],
    ["\\addbibresource{refs.bib}", "refs.bib", "all.bib", "\\addbibresource{all.bib}"],
    [
      "\\includegraphics[width=\\linewidth]{figures/plot.png}",
      "figures/plot.png",
      "img/p.png",
      "\\includegraphics[width=\\linewidth]{img/p.png}",
    ],
    ["\\includegraphics{plot.png}", "figures/plot.png", "img/p.png", "\\includegraphics{p.png}"],
    ["\\usepackage[x]{my}", "my.sty", "our.sty", "\\usepackage[x]{our}"],
    ["\\input{sections/intro}$&$", "sections/intro.tex", "$&.tex", "\\input{$&}$&$"],
  ])("%s, %s to %s", (content, from, to, after) => {
    expect(update(content, from, to)).toEqual([
      { path: "main.tex", before: content, after, count: 1 },
    ]);
  });

  it.each([
    ["a comment", "% \\input{sections/intro}", "sections/intro.tex", "a.tex"],
    ["another file", "\\input{sections/introduction}", "sections/intro.tex", "a.tex"],
    ["a chapter without its folder", "\\input{intro}", "sections/intro.tex", "a.tex"],
    ["a figure found by its name", "\\includegraphics{plot.png}", "figures/plot.png", "plot.png"],
    ["the figure TeX takes first", "\\includegraphics{plot}", "figures/plot.png", "p.png"],
  ])("leaves %s alone", (_, content, from, to) => {
    expect(update(content, from, to)).toEqual([]);
  });

  it("counts what still names a deleted file, without changing the text", () => {
    const content = "\\input{sections/intro}\n\\input{sections/intro.tex}";
    expect(update(content, "sections/intro.tex", null)).toEqual([
      { path: "main.tex", before: content, after: content, count: 2 },
    ]);
  });

  it("stays quick on a long file of unclosed commands", () => {
    const started = performance.now();
    update("\\includegraphics[".repeat(20_000), "refs.bib", "a.bib");
    update("\\bibliography{a,".repeat(20_000), "refs.bib", "a.bib");
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe("updateMentionsInTurn", () => {
  const content = "\\input{sections/intro}\n\\includegraphics{figures/plot}";
  const files = [{ path: "main.tex", content }];
  const folder = {
    paths: ["main.tex", "sections/intro.tex", "figures/plot.png"],
    changes: [{ from: "sections/intro.tex", to: "chapters/intro.tex" }],
  };
  const paths = ["main.tex", "chapters/intro.tex", "figures/plot.png"];
  const figure = { paths, changes: [{ from: "figures/plot.png", to: "figures/curve.png" }] };

  it("keeps an earlier rename that the text has not followed yet", () => {
    expect(updateMentionsInTurn(files, [folder, figure], new Set(["main.tex"]))).toEqual([
      {
        path: "main.tex",
        before: content,
        after: "\\input{chapters/intro}\n\\includegraphics{figures/curve}",
        count: 2,
      },
    ]);
  });

  it("leaves out an earlier rename whose edit was reviewed", () => {
    const [edit] = updateMentionsInTurn(files, [folder, figure], new Set());
    expect(edit?.after).toBe("\\input{sections/intro}\n\\includegraphics{figures/curve}");
  });

  it("counts a place once, however often its file was renamed", () => {
    const again = { paths, changes: [{ from: "chapters/intro.tex", to: "parts/intro.tex" }] };
    const [edit] = updateMentionsInTurn(files, [folder, again], new Set(["main.tex"]));
    expect(edit).toMatchObject({ after: content.replace("sections", "parts"), count: 1 });
  });

  it("has nothing to change after a file got its old name back", () => {
    const back = { paths, changes: [{ from: "chapters/intro.tex", to: "sections/intro.tex" }] };
    expect(updateMentionsInTurn(files, [folder, back], new Set(["main.tex"]))).toEqual([]);
  });
});
