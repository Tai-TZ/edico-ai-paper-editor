import { toast } from "sonner";

import { citeTargetFromSelection } from "@/lib/cite-insert";
import type { EditorSelectionContext } from "@/lib/editor-selection-anchor";
import type { UiLanguage } from "@/lib/locale-store";
import { paletteListCopy } from "@/lib/palette-tools-i18n";
import { spellingCopy } from "@/lib/spelling-i18n";
import type { ToolsTab } from "../types";
import type { PaletteRow } from "./blocks";
import type { PaletteEditor } from "./editor";
import {
  PALETTE_TOOLS,
  paletteTool,
  type ActionToolId,
  type Available,
  type PaletteTool,
} from "./tools";

export type ActionContext = {
  editor: PaletteEditor;
  /** What was selected in the paper when the palette opened. */
  selection: EditorSelectionContext | null;
  /** The files as the list showed them. */
  files: readonly { path: string; content: string }[];
  locale: UiLanguage;
  openPage: (page: Extract<PaletteTool["target"], { page: string }>) => void;
  toggleTheme: () => void;
  /** Returns whether long lines wrap now. */
  toggleLineWrap: () => boolean;
  /** Returns whether spelling is checked now. */
  toggleSpelling: () => boolean;
  switchLanguage: () => void;
};

const lineAt = (text: string, offset: number) => text.slice(0, offset).split("\n").length;

/** The LaTeX field keeps its selection while the palette has the focus. */
export function selectionIn(
  field: Pick<HTMLTextAreaElement, "value" | "selectionStart" | "selectionEnd"> | null,
): EditorSelectionContext | null {
  if (!field) return null;
  const { value, selectionStart: start, selectionEnd: end } = field;
  const text = value.slice(start, end);
  if (!text.trim()) return null;
  return { text, start, end, lineStart: lineAt(value, start), lineEnd: lineAt(value, end) };
}

export function availableNow(
  { project, workspace, comments, hasModel, textarea }: PaletteEditor,
  selection: EditorSelectionContext | null,
): Available {
  const field = textarea();
  return {
    edit: project.canEdit,
    source: !project.viewingAsset && /\.(tex|latex)$/i.test(project.activeFile),
    // In the body: what goes in the preamble does not compile.
    caret: field !== null && field.selectionEnd > field.value.indexOf("\\begin{document}"),
    selection: selection !== null,
    model: hasModel,
    compileError: workspace.canAskDicoFixCompile,
    undo: project.canUndo,
    redo: project.canRedo,
    pdf: Boolean(workspace.pdfData),
    shared: project.paperShared,
    comment: comments.canComment,
  };
}

const CHAT_COMMANDS = PALETTE_TOOLS.flatMap(({ target }) => ("chat" in target ? target.chat : []))
  // "logic full" before "logic".
  .sort((a, b) => b.length - a.length);

/** What is already in the chat box stays; a command in front of it gives way to the new one. */
export function withCommand(draft: string, command: string): string {
  const known = CHAT_COMMANDS.find((name) => `${draft} `.startsWith(`/${name} `));
  const rest = known ? draft.slice(known.length + 1) : draft.replace(/^\/\S*/, "");
  return `/${command} ${rest.trimStart()}`;
}

/** Offset of the end of a line, counted from 1. */
export function endOfLine(text: string, line: number): number {
  let end = -1;
  for (let at = 0; at < line; at++) {
    end = text.indexOf("\n", end + 1);
    if (end < 0) return text.length;
  }
  return end;
}

const onPhone = () => window.matchMedia("(max-width: 767px)").matches;

/** Panels arrive a moment after they are asked for, later still when their code is not here yet. */
const WAIT_MS = 4000;

/** Calls `then` with the element on screen once there is one: phones and desktops each have theirs. */
function whenShown<T extends HTMLElement>(
  selector: string,
  then: (element: T) => void,
  ready: (element: T) => boolean = () => true,
  until = performance.now() + WAIT_MS,
) {
  const shown = [...document.querySelectorAll<T>(selector)].find((el) => el.offsetParent);
  if (shown && ready(shown)) then(shown);
  else if (performance.now() < until) {
    requestAnimationFrame(() => whenShown(selector, then, ready, until));
  }
}

function openTab({ tools, setMobileToolsOpen }: PaletteEditor, tab: ToolsTab, heading?: string) {
  tools.setToolsTab(tab);
  if (onPhone()) setMobileToolsOpen(true);
  else tools.setToolsOpen(true);
  whenShown(heading ? `#${heading}` : ".tools-tab-btn.is-active", (element) => {
    if (heading) element.tabIndex = -1;
    element.scrollIntoView({ block: heading ? "start" : "nearest" });
    element.focus({ preventScroll: true });
  });
}

function writeInChat({ chat }: PaletteEditor, text: string) {
  chat.queueChatFollowUp(text);
  whenShown<HTMLTextAreaElement>("textarea.chat-input-field", (field) => {
    field.focus();
    field.setSelectionRange(text.length, text.length);
  });
}

/** Puts the caret in the file once it is open. Not on phones: the keyboard would cover the text. */
function placeCaret(content: string, at: number) {
  if (onPhone()) return;
  whenShown<HTMLTextAreaElement>(
    "textarea.latex-input",
    (field) => {
      field.focus({ preventScroll: true });
      field.setSelectionRange(at, at);
    },
    (field) => field.value === content,
  );
}

const ACTIONS: Record<ActionToolId, (context: ActionContext) => void> = {
  quickEdit: ({ editor, selection }) => selection && editor.quickEdit({ context: selection }),
  bold: ({ editor }) => editor.format("bold"),
  italic: ({ editor }) => editor.format("italic"),
  commentOut: ({ editor }) => editor.format("comment"),
  nextMisspelling: ({ editor }) => editor.nextMisspelling(),
  insertTable: ({ editor }) => editor.insertTable(),
  insertImage: ({ editor }) => editor.insertImage(),
  newFile: ({ editor }) => editor.newFile(),
  uploadFiles: ({ editor }) => editor.uploadFiles(),
  findReplace: ({ editor }) => {
    editor.setMobileTab("editor");
    editor.findSelected();
  },
  save: ({ editor }) => editor.save(),
  undo: ({ editor }) => editor.project.undo(),
  redo: ({ editor }) => editor.project.redo(),
  compile: ({ editor }) => {
    // Bring the PDF pane forward: the tools cover it, and a phone has it on a tab of its own.
    if (onPhone()) editor.setMobileTab("preview");
    else editor.tools.setToolsOpen(false);
    editor.workspace.handleCompile();
  },
  showInPdf: ({ editor }) => editor.showInPdf(),
  fixCompile: ({ editor }) => editor.fixCompile(),
  commentSelection: ({ editor, selection }) => {
    if (!selection) return;
    const { start, end, text } = selection;
    editor.comments.setDraft({ file: editor.project.activeFile, start, end, quote: text });
    openTab(editor, "comments");
  },
  citeSelection: ({ editor, selection }) => {
    if (!selection) return;
    const { latex, activeFile } = editor.project;
    const target = citeTargetFromSelection(latex, activeFile, selection.start, selection.end);
    if (!target) return;
    editor.tools.openCite(target);
    openTab(editor, "research", "research-cite-title");
  },
  downloadPdf: ({ editor }) => editor.download(),
  aiStatement: ({ editor }) => editor.download(),
  share: ({ editor }) => editor.share(),
  defense: ({ editor }) => editor.defense?.(),
  tour: ({ editor }) => editor.showTour(),
  theme: ({ toggleTheme }) => toggleTheme(),
  language: ({ switchLanguage }) => switchLanguage(),
  lineWrap: ({ toggleLineWrap, locale }) => {
    toast.success(paletteListCopy(locale).lineWrap(toggleLineWrap()));
  },
  spelling: ({ toggleSpelling, locale }) => {
    toast.success(spellingCopy(locale).toggled(toggleSpelling()));
  },
  autoCompile: ({ editor, locale }) => {
    const on = !editor.project.autoCompile;
    editor.project.setAutoCompile(on);
    toast.success(paletteListCopy(locale).autoCompile(on));
  },
};

/** Does what the row says. Called with the palette closed and the focus back in the editor. */
export function runRow(row: PaletteRow, context: ActionContext): void {
  const { editor, files } = context;
  // On a phone either of these covers whatever is opened next.
  editor.setMobileToolsOpen(false);
  editor.setMobileChatOpen(false);
  switch (row.kind) {
    case "tool": {
      const { target } = paletteTool(row.id);
      if ("tab" in target) openTab(editor, target.tab, target.heading);
      else if ("chat" in target) {
        writeInChat(editor, withCommand(editor.chat.chatInput, target.chat));
      } else if ("page" in target) context.openPage(target);
      else ACTIONS[row.id as ActionToolId](context);
      return;
    }
    case "section": {
      const content = files.find((file) => file.path === row.file)?.content ?? "";
      editor.workspace.revealInFile(row.file, row.line);
      placeCaret(content, endOfLine(content, row.line));
      return;
    }
    case "file": {
      const file = files.find(({ path }) => path === row.path);
      editor.setMobileTab("editor");
      editor.openFile(row.path);
      if (file) placeCaret(file.content, 0);
      return;
    }
    case "search":
      editor.setMobileTab("editor");
      editor.find(row.query);
      return;
    case "ask":
      writeInChat(editor, `/chat ${row.query}`);
  }
}
