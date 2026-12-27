import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  availableNow,
  endOfLine,
  runRow,
  selectionIn,
  withCommand,
  type ActionContext,
} from "./actions";
import { PALETTE_TOOLS, type PaletteTool } from "./tools";

describe("selectionIn", () => {
  const field = (value: string, selectionStart: number, selectionEnd: number) => ({
    value,
    selectionStart,
    selectionEnd,
  });

  it("reads the selected text and its lines", () => {
    expect(selectionIn(field("one\ntwo\nthree", 4, 10))).toEqual({
      text: "two\nth",
      start: 4,
      end: 10,
      lineStart: 2,
      lineEnd: 3,
    });
  });

  it("is empty without an editor, a selection, or anything but spaces in it", () => {
    expect(selectionIn(null)).toBeNull();
    expect(selectionIn(field("one", 1, 1))).toBeNull();
    expect(selectionIn(field("one  \n two", 3, 7))).toBeNull();
  });
});

describe("withCommand", () => {
  it("starts an empty chat box with the command", () => {
    expect(withCommand("", "ask")).toBe("/ask ");
  });

  it("keeps what was written, and swaps a command that was already there", () => {
    expect(withCommand("does sleep help?", "ask")).toBe("/ask does sleep help?");
    expect(withCommand("/research sleep and memory", "ask")).toBe("/ask sleep and memory");
    expect(withCommand("/logic full introduction", "logic")).toBe("/logic introduction");
    expect(withCommand("/str", "structure")).toBe("/structure ");
  });
});

describe("endOfLine", () => {
  it("is the end of a line, or of the text", () => {
    expect(endOfLine("one\ntwo\nthree", 1)).toBe(3);
    expect(endOfLine("one\ntwo\nthree", 2)).toBe(7);
    expect(endOfLine("one\ntwo\nthree", 3)).toBe(13);
    expect(endOfLine("one", 9)).toBe(3);
  });
});

/** An editor that writes down what is asked of it. */
function fakeEditor(calls: string[]) {
  const note =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args.map((arg) => JSON.stringify(arg))].join(" "));
    };
  return {
    project: {
      activeFile: "main.tex",
      autoCompile: false,
      canEdit: true,
      canRedo: false,
      canUndo: true,
      latex: "Sleep improves memory in young adults. It does.",
      paperShared: true,
      redo: note("redo"),
      setAutoCompile: note("setAutoCompile"),
      undo: note("undo"),
      viewingAsset: false,
    },
    workspace: {
      canAskDicoFixCompile: false,
      handleCompile: async () => note("compile")(),
      pdfData: null,
      revealInFile: note("reveal"),
    },
    tools: {
      openCite: note("cite"),
      setToolsOpen: note("tools"),
      setToolsTab: note("tab"),
    },
    chat: { chatInput: "", queueChatFollowUp: note("chat") },
    comments: { canComment: true, setDraft: note("comment") },
    hasModel: true,
    textarea: () => null,
    source: () => ({ files: [], images: [] }),
    openFile: note("file"),
    find: note("find"),
    findSelected: note("findSelected"),
    save: note("save"),
    format: note("format"),
    nextMisspelling: note("nextMisspelling"),
    quickEdit: note("quickEdit"),
    insertTable: note("insertTable"),
    insertImage: note("insertImage"),
    newFile: note("newFile"),
    uploadFiles: note("uploadFiles"),
    showInPdf: note("showInPdf"),
    fixCompile: note("fixCompile"),
    share: note("share"),
    download: note("download"),
    defense: note("defense"),
    showTour: note("tour"),
    setMobileTab: note("mobileTab"),
    setMobileToolsOpen: note("mobileTools"),
    setMobileChatOpen: note("mobileChat"),
  };
}

describe("availableNow", () => {
  it("follows the paper, the role and the server", () => {
    const editor = fakeEditor([]);
    expect(availableNow(editor, null)).toEqual({
      edit: true,
      source: true,
      caret: false,
      selection: false,
      model: true,
      compileError: false,
      undo: true,
      redo: false,
      pdf: false,
      shared: true,
      comment: true,
    });
    editor.project.activeFile = "refs.bib";
    expect(availableNow(editor, null).source).toBe(false);
    editor.project.activeFile = "figure.tex";
    editor.project.viewingAsset = true;
    expect(availableNow(editor, null).source).toBe(false);
  });

  it("has a place for a table once the cursor is in the body of the text on screen", () => {
    const caretAt = (value: string, selectionEnd: number) =>
      availableNow(
        { ...fakeEditor([]), textarea: () => ({ value, selectionEnd }) as HTMLTextAreaElement },
        null,
      ).caret;
    const paper = "\\documentclass{article}\n\\begin{document}\nSleep.\n\\end{document}";
    expect(caretAt(paper, 0)).toBe(false);
    expect(caretAt(paper, paper.indexOf("Sleep"))).toBe(true);
    // A chapter has no preamble.
    expect(caretAt("\\section{Method}", 0)).toBe(true);
  });
});

describe("runRow", () => {
  let calls: string[];
  let context: ActionContext;
  const onPhone = (phone: boolean) =>
    vi.stubGlobal("window", { matchMedia: () => ({ matches: phone }) });

  beforeEach(() => {
    calls = [];
    const note = (name: string) => (value?: unknown) => {
      calls.push(value === undefined ? name : `${name} ${JSON.stringify(value)}`);
    };
    context = {
      editor: fakeEditor(calls),
      selection: { text: "Sleep", start: 0, end: 5, lineStart: 1, lineEnd: 1 },
      files: [{ path: "main.tex", content: "one\ntwo" }],
      locale: "en",
      openPage: note("page"),
      toggleTheme: note("theme"),
      toggleLineWrap: () => {
        calls.push("lineWrap");
        return true;
      },
      toggleSpelling: () => {
        calls.push("spelling");
        return true;
      },
      switchLanguage: note("language"),
    };
    onPhone(false);
    vi.stubGlobal("document", { querySelectorAll: () => [] });
    vi.stubGlobal("requestAnimationFrame", () => 0);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("leads somewhere for every tool", () => {
    for (const { id } of PALETTE_TOOLS) {
      calls.length = 0;
      runRow({ kind: "tool", id }, context);
      // Closing the phone's sheets is not an answer.
      const answers = calls.filter((call) => !/^mobile(Tools|Chat) false$/.test(call));
      expect(answers, id).not.toEqual([]);
    }
  });

  it("opens the tab of the tools panel, or the sheet on a phone", () => {
    const { target } = PALETTE_TOOLS.find((tool) => tool.id === "preflight") as PaletteTool;
    expect(target).toEqual({ tab: "preflight" });
    runRow({ kind: "tool", id: "preflight" }, context);
    expect(calls).toContain('tab "preflight"');
    expect(calls).toContain("tools true");
    onPhone(true);
    calls.length = 0;
    runRow({ kind: "tool", id: "preflight" }, context);
    expect(calls.at(-1)).toBe("mobileTools true");
  });

  it("writes chat commands in the chat box without sending them", () => {
    runRow({ kind: "tool", id: "askLiterature" }, context);
    expect(calls).toContain('chat "/ask "');
    runRow({ kind: "ask", query: "how do I number equations" }, context);
    expect(calls).toContain('chat "/chat how do I number equations"');
  });

  it("shows the result of a compile where it appears", () => {
    runRow({ kind: "tool", id: "compile" }, context);
    expect(calls).toContain("compile");
    expect(calls).toContain("tools false");
    // The phone layout exists beside the desktop one: its PDF tab would draw the PDF twice.
    expect(calls).not.toContain('mobileTab "preview"');
    onPhone(true);
    calls.length = 0;
    runRow({ kind: "tool", id: "compile" }, context);
    expect(calls).toContain("compile");
    expect(calls).toContain('mobileTab "preview"');
  });

  it("goes to a section, opens a file, looks for the typed text", () => {
    runRow({ kind: "section", label: "Two", file: "main.tex", line: 2 }, context);
    expect(calls).toContain('reveal "main.tex" 2');
    runRow({ kind: "file", path: "refs.bib" }, context);
    expect(calls).toContain('file "refs.bib"');
    onPhone(true);
    runRow({ kind: "search", query: "memory" }, context);
    expect(calls.slice(-2)).toEqual(['mobileTab "editor"', 'find "memory"']);
  });
});
