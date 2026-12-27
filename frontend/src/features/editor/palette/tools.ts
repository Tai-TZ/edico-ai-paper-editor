import { paletteToolText, type PaletteToolId } from "@/lib/palette-tools-i18n";
import type { FileRoutesByTo } from "@/routeTree.gen";
import type { ToolsTab } from "../types";
import { buildSearchIndex, type SearchIndex } from "./search";
import {
  EDITING_KEYS,
  LINE_WRAP_KEYS,
  NEXT_MISSPELLING_KEYS,
  SHOW_IN_PDF_KEYS,
} from "@/lib/shortcut-keys";

/** What one wants to do; also the order of the groups in the palette. */
export const TOOL_GROUPS = ["write", "check", "find", "submit", "learn"] as const;
export type ToolGroup = (typeof TOOL_GROUPS)[number];

/** What a tool cannot do without. The palette says what is missing instead of failing. */
export type ToolNeed =
  | "edit"
  | "source"
  | "caret"
  | "selection"
  | "model"
  | "compileError"
  | "undo"
  | "redo"
  | "pdf"
  | "shared"
  | "comment";

/** Which needs are met right now. */
export type Available = Record<ToolNeed, boolean>;

export type ToolTarget =
  /** A tab of the tools panel, at one of its headings. */
  | { tab: ToolsTab; heading?: string }
  /** A chat command, written in the chat box for the person to complete and send. */
  | { chat: string }
  /** A page of the app; guides open beside the paper, in a new tab. */
  | { page: keyof FileRoutesByTo; hash?: string; newTab?: boolean }
  /** Something the editor does itself, and where its own button is. */
  | { place: "toolbar" | "editor" | "preview" | "files" | "header" | "project" };

export type PaletteTool = {
  id: PaletteToolId;
  group: ToolGroup;
  target: ToolTarget;
  needs?: readonly ToolNeed[];
  /** `mod` is Ctrl, or Command on a Mac. */
  keys?: string;
  /** Shown before anything is typed. */
  map?: true;
};

const CATALOGUE = [
  {
    id: "quickEdit",
    group: "write",
    target: { place: "editor" },
    needs: ["edit", "model", "selection"],
    keys: "mod+K",
    map: true,
  },
  {
    id: "insertTable",
    group: "write",
    target: { place: "toolbar" },
    needs: ["edit", "source", "caret"],
    map: true,
  },
  {
    id: "insertImage",
    group: "write",
    target: { place: "toolbar" },
    needs: ["edit", "source", "caret"],
    map: true,
  },
  { id: "findReplace", group: "write", target: { place: "toolbar" }, keys: "mod+F", map: true },
  {
    id: "versions",
    group: "write",
    target: { tab: "versions", heading: "history-title" },
    map: true,
  },
  {
    id: "bold",
    group: "write",
    target: { place: "editor" },
    needs: ["edit", "source", "caret"],
    keys: EDITING_KEYS.bold,
  },
  {
    id: "italic",
    group: "write",
    target: { place: "editor" },
    needs: ["edit", "source", "caret"],
    keys: EDITING_KEYS.italic,
  },
  {
    id: "commentOut",
    group: "write",
    target: { place: "editor" },
    needs: ["edit", "source"],
    keys: EDITING_KEYS.comment,
  },
  { id: "newFile", group: "write", target: { place: "files" }, needs: ["edit"] },
  { id: "uploadFiles", group: "write", target: { place: "files" }, needs: ["edit"] },
  { id: "editCommand", group: "write", target: { chat: "edit" }, needs: ["edit", "model"] },
  { id: "askDico", group: "write", target: { chat: "chat" }, needs: ["model"] },
  { id: "save", group: "write", target: { place: "editor" }, needs: ["edit"], keys: "mod+S" },
  { id: "undo", group: "write", target: { place: "toolbar" }, needs: ["undo"], keys: "mod+Z" },
  {
    id: "redo",
    group: "write",
    target: { place: "toolbar" },
    needs: ["redo"],
    keys: "mod+shift+Z",
  },

  { id: "compile", group: "check", target: { place: "preview" }, map: true },
  {
    id: "showInPdf",
    group: "check",
    target: { place: "preview" },
    needs: ["pdf"],
    keys: SHOW_IN_PDF_KEYS,
  },
  { id: "logic", group: "check", target: { tab: "logic" }, map: true },
  { id: "verifyCitations", group: "check", target: { tab: "citations" }, map: true },
  {
    id: "nextMisspelling",
    group: "check",
    target: { place: "editor" },
    needs: ["edit", "source"],
    keys: NEXT_MISSPELLING_KEYS,
  },
  {
    id: "structureCommand",
    group: "check",
    target: { chat: "structure" },
    needs: ["model"],
    map: true,
  },
  { id: "wordCount", group: "check", target: { tab: "info" }, map: true },
  {
    id: "fixCompile",
    group: "check",
    target: { place: "preview" },
    needs: ["compileError", "edit", "model"],
  },
  { id: "structure", group: "check", target: { tab: "structure" } },
  { id: "logicQuick", group: "check", target: { chat: "logic" }, needs: ["model"] },
  { id: "logicFull", group: "check", target: { chat: "logic full" }, needs: ["model"] },
  { id: "citationCommand", group: "check", target: { chat: "citation" }, needs: ["model"] },
  { id: "citationRelevance", group: "check", target: { tab: "citations" } },
  {
    id: "referenceHealth",
    group: "check",
    target: { tab: "research", heading: "research-references-title" },
  },
  { id: "comments", group: "check", target: { tab: "comments" }, needs: ["shared"] },
  {
    id: "commentSelection",
    group: "check",
    target: { place: "editor" },
    needs: ["shared", "comment", "selection"],
  },

  {
    id: "relatedWork",
    group: "find",
    target: { tab: "research", heading: "research-related-title" },
    map: true,
  },
  { id: "askLiterature", group: "find", target: { chat: "ask" }, needs: ["model"], map: true },
  {
    id: "addReference",
    group: "find",
    target: { tab: "citations", heading: "add-reference-title" },
    needs: ["edit"],
    map: true,
  },
  {
    id: "formatReferences",
    group: "find",
    target: { tab: "citations", heading: "references-title" },
    map: true,
  },
  {
    id: "topicGaps",
    group: "find",
    target: { tab: "research", heading: "research-landscape-title" },
    map: true,
  },
  { id: "researchTopic", group: "find", target: { chat: "research" }, needs: ["model"] },
  {
    id: "citeSelection",
    group: "find",
    target: { place: "editor" },
    needs: ["edit", "source", "selection"],
  },
  {
    id: "importReferences",
    group: "find",
    target: { tab: "citations", heading: "import-references-title" },
    needs: ["edit"],
  },

  {
    id: "whereToSubmit",
    group: "submit",
    target: { tab: "research", heading: "research-journals-title" },
    map: true,
  },
  { id: "preflight", group: "submit", target: { tab: "preflight" }, map: true },
  {
    id: "coverLetter",
    group: "submit",
    target: { tab: "preflight", heading: "cover-letter-title" },
    needs: ["edit"],
  },
  {
    id: "downloadPdf",
    group: "submit",
    target: { place: "toolbar" },
    needs: ["pdf"],
    map: true,
  },
  { id: "share", group: "submit", target: { place: "toolbar" }, map: true },
  { id: "replyReviewers", group: "submit", target: { tab: "peerReview" }, map: true },
  {
    id: "downloadSource",
    group: "submit",
    target: { tab: "info", heading: "source-export-title" },
  },
  { id: "downloadWord", group: "submit", target: { tab: "info", heading: "word-export-title" } },
  { id: "aiStatement", group: "submit", target: { place: "toolbar" }, needs: ["pdf"] },
  { id: "markedChanges", group: "submit", target: { tab: "versions", heading: "history-title" } },
  { id: "defense", group: "submit", target: { place: "toolbar" } },
  {
    id: "planDeadline",
    group: "submit",
    target: { page: "/first-paper", hash: "plan", newTab: true },
  },

  { id: "firstPaper", group: "learn", target: { page: "/first-paper", newTab: true } },
  { id: "latexGuide", group: "learn", target: { page: "/latex-guide", newTab: true } },
  { id: "userGuide", group: "learn", target: { page: "/guide", newTab: true } },
  { id: "tour", group: "learn", target: { place: "editor" } },
  { id: "theme", group: "learn", target: { place: "header" } },
  { id: "language", group: "learn", target: { place: "header" } },
  { id: "lineWrap", group: "learn", target: { place: "editor" }, keys: LINE_WRAP_KEYS },
  { id: "spelling", group: "learn", target: { place: "editor" } },
  { id: "autoCompile", group: "learn", target: { place: "project" } },
  { id: "profile", group: "learn", target: { page: "/profile" } },
  { id: "plan", group: "learn", target: { page: "/plan" } },
  { id: "projects", group: "learn", target: { page: "/projects" } },
] as const satisfies readonly PaletteTool[];

export const PALETTE_TOOLS: readonly PaletteTool[] = CATALOGUE;

/** The tools that need a handler of their own; the others are opened by their target. */
export type ActionToolId = Extract<(typeof CATALOGUE)[number], { target: { place: string } }>["id"];

const BY_ID: ReadonlyMap<string, PaletteTool> = new Map(
  PALETTE_TOOLS.map((tool) => [tool.id, tool]),
);
export const paletteTool = (id: PaletteToolId) => BY_ID.get(id)!;

/** The first thing the tool still needs, if any. */
export function unmetNeed(
  { needs = [] }: Pick<PaletteTool, "needs">,
  available: Available,
): ToolNeed | undefined {
  return needs.find((need) => !available[need]);
}

/**
 * Both languages at once: people type the word they know, whatever the interface speaks. The tools
 * of the first map come first, so they win between equals.
 */
export function toolIndex(): SearchIndex {
  const texts = [paletteToolText("en"), paletteToolText("vi")];
  return buildSearchIndex(
    [...PALETTE_TOOLS.filter(({ map }) => map), ...PALETTE_TOOLS.filter(({ map }) => !map)].map(
      ({ id }) => ({
        id,
        titles: texts.map((text) => text[id].title),
        keywords: texts.flatMap((text) => text[id].words.split(",")),
        details: texts.map((text) => text[id].text),
      }),
    ),
  );
}

/** A leading slash asks for the chat commands, as it does in the chat box. */
export function chatTools(query: string): PaletteToolId[] {
  const typed = query.trim().toLowerCase();
  if (!typed.startsWith("/")) return [];
  return PALETTE_TOOLS.flatMap(({ id, target }) =>
    "chat" in target && `/${target.chat}`.startsWith(typed) ? [id] : [],
  );
}
