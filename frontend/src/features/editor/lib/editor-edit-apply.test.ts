import { describe, expect, it } from "vitest";

import {
  applyEditsInTurn,
  applyEditToProjectFiles,
  applySingleEdit,
  suggestionToPendingEdit,
} from "@/features/editor/lib/editor-edit-apply";
import {
  buildChatLatexPayload,
  nextChatLatexSync,
  resetChatLatexSync,
} from "@/features/editor/lib/editor-chat-payload";
import { contentFingerprint } from "@/lib/pending-edit-utils";
import type { PendingEdit } from "@/features/editor/types";

describe("editor-edit-apply", () => {
  const baseEdit: PendingEdit = {
    id: "e1",
    file: "chapter.tex",
    applyMode: "selection",
    originalText: "old",
    replacementText: "new",
    flags: [],
    selectionStart: 0,
    selectionEnd: 3,
  };

  it("applies suggestion to a non-active project file", () => {
    const suggestion = suggestionToPendingEdit(
      {
        file: "chapter.tex",
        originalText: "old",
        suggestion: "new",
        diff: "",
        flags: [],
        applyMode: "selection",
        selectionStart: 0,
        selectionEnd: 3,
      },
      "main.tex",
    );
    const { nextActiveLatex, nextProjectFiles } = applyEditToProjectFiles({
      edit: suggestion,
      activeFile: "main.tex",
      mainFile: "main.tex",
      latex: "\\documentclass{article}",
      mainLatexSource: "\\documentclass{article}",
      projectFiles: [
        { path: "main.tex", content: "\\documentclass{article}" },
        { path: "chapter.tex", content: "old text" },
      ],
    });
    expect(nextActiveLatex).toBeNull();
    expect(nextProjectFiles?.find((f) => f.path === "chapter.tex")?.content).toBe("new text");
  });

  it("applies edit to active file buffer", () => {
    const { nextActiveLatex } = applyEditToProjectFiles({
      edit: { ...baseEdit, file: "main.tex" },
      activeFile: "main.tex",
      mainFile: "main.tex",
      latex: "old body",
      mainLatexSource: "old body",
      projectFiles: [{ path: "main.tex", content: "old body" }],
    });
    expect(nextActiveLatex).toBe("new body");
    expect(applySingleEdit("old body", { ...baseEdit, file: "main.tex" })).toBe("new body");
  });
});

describe("LaTeX put in as it was shown", () => {
  it.each(["$0.5$&$0.7$", "$$E = mc^2$$", "$x$'s value", "$`$"])("keeps %s", (math) => {
    const edit = {
      id: "e",
      file: "main.tex",
      applyMode: "selection" as const,
      originalText: "OLD",
      replacementText: math,
      flags: [],
    };
    expect(applySingleEdit("a OLD b", edit)).toBe(`a ${math} b`);
  });
});

describe("applyEditsInTurn", () => {
  const text = "One is good. Two is good.\n\nThe end.";
  const replace = (id: string, target: string, replacementText: string): PendingEdit => ({
    id,
    file: "main.tex",
    applyMode: "selection",
    originalText: target,
    replacementText,
    flags: [],
    selectionStart: text.indexOf(target),
    selectionEnd: text.indexOf(target) + target.length,
    sourceFingerprint: contentFingerprint(text),
  });
  const insertAt = (id: string, at: number, replacementText: string): PendingEdit => ({
    ...replace(id, "", replacementText),
    exact: true,
    selectionStart: at,
    selectionEnd: at,
  });
  const run = (edits: PendingEdit[]) => {
    const { contents, applied } = applyEditsInTurn(edits, () => text);
    return [contents.get("main.tex"), applied.map((e) => e.id)];
  };

  it("puts every edit where it was shown, whatever the ones before it added", () => {
    expect(
      run([
        replace("a", "One is good.", "One is good~\\cite{a}."),
        replace("b", "Two is good.", "Two is good~\\cite{b}."),
        insertAt("c", text.indexOf("\n\nThe end"), "\n\nNew."),
      ]),
    ).toEqual([
      "One is good~\\cite{a}. Two is good~\\cite{b}.\n\nNew.\n\nThe end.",
      ["a", "b", "c"],
    ]);
  });

  it("leaves out an edit whose passage an earlier one changed, or that was stale already", () => {
    expect(
      run([
        replace("a", "One is good.", "One is fine."),
        replace("b", "is good. Two", "was good. Two"),
        { ...insertAt("c", 3, " more"), sourceFingerprint: contentFingerprint("older text") },
      ]),
    ).toEqual(["One is fine. Two is good.\n\nThe end.", ["a"]]);
  });
});

describe("editor-chat-payload", () => {
  it("skips unchanged main latex body on follow-up requests", () => {
    const main = "\\documentclass{article}";
    const first = buildChatLatexPayload(main, main, "main.tex", "main.tex", resetChatLatexSync());
    expect(first.latexContent).toBe(main);
    // The open file is the main file: its text goes once.
    expect(first.activeFileContent).toBeUndefined();
    const hash = contentFingerprint(main);
    const sync = nextChatLatexSync(resetChatLatexSync(), hash, hash, "main.tex", first);
    const second = buildChatLatexPayload(main, main, "main.tex", "main.tex", sync);
    expect(second.latexContent).toBe("");
    expect(second.skipMainBody).toBe(true);
  });

  it("sends auxiliary file content when active file differs from main", () => {
    const main = "main content";
    const chapter = "chapter content";
    const payload = buildChatLatexPayload(
      main,
      chapter,
      "chapter.tex",
      "main.tex",
      resetChatLatexSync(),
    );
    expect(payload.latexContent).toBe(main);
    expect(payload.activeFileContent).toBe(chapter);
  });

  it("resends auxiliary file when switching active files", () => {
    const main = "main";
    const chapterA = "chapter A";
    const chapterB = "chapter B";
    const first = buildChatLatexPayload(main, chapterA, "a.tex", "main.tex", resetChatLatexSync());
    const sync = nextChatLatexSync(
      resetChatLatexSync(),
      contentFingerprint(main),
      contentFingerprint(chapterA),
      "a.tex",
      first,
    );
    const switched = buildChatLatexPayload(main, chapterB, "b.tex", "main.tex", sync);
    expect(switched.activeFileContent).toBe(chapterB);
  });
});
