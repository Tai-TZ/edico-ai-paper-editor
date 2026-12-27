import type { EditorSelectionContext } from "@/lib/editor-selection-anchor";
import type { EditingAction } from "@/lib/shortcut-keys";
import type { useComments } from "../state/useComments";
import type { useEditorChat } from "../state/useEditorChat";
import type { useEditorProject } from "../state/useEditorProject";
import type { useEditorTools } from "../state/useEditorTools";
import type { useLatexWorkspace } from "../state/useLatexWorkspace";
import type { MobileTab } from "../types";

/** What the palette uses of the editor: parts of its hooks, and the handlers of its buttons. */
export type PaletteEditor = {
  project: Pick<
    ReturnType<typeof useEditorProject>,
    | "activeFile"
    | "autoCompile"
    | "canEdit"
    | "canRedo"
    | "canUndo"
    | "latex"
    | "paperShared"
    | "redo"
    | "setAutoCompile"
    | "undo"
    | "viewingAsset"
  >;
  workspace: Pick<
    ReturnType<typeof useLatexWorkspace>,
    "canAskDicoFixCompile" | "handleCompile" | "pdfData" | "revealInFile"
  >;
  tools: Pick<ReturnType<typeof useEditorTools>, "openCite" | "setToolsOpen" | "setToolsTab">;
  chat: Pick<ReturnType<typeof useEditorChat>, "chatInput" | "queueChatFollowUp">;
  comments: Pick<ReturnType<typeof useComments>, "canComment" | "setDraft">;
  /** The server has an AI model set up. */
  hasModel: boolean;
  /** The LaTeX field on screen; there is none while an image or another phone tab is open. */
  textarea: () => HTMLTextAreaElement | null;
  /** The project's text files as they are now, unsaved changes included, and its images. */
  source: () => { files: { path: string; content: string }[]; images: string[] };

  openFile: (path: string) => void;
  find: (text: string) => void;
  findSelected: () => void;
  save: () => void;
  format: (action: EditingAction) => void;
  nextMisspelling: () => void;
  quickEdit: (pick: { context: EditorSelectionContext }) => void;
  insertTable: () => void;
  insertImage: () => void;
  newFile: () => void;
  uploadFiles: () => void;
  showInPdf: () => void;
  fixCompile: () => void;
  share: () => void;
  download: () => void;
  defense?: () => void;
  showTour: () => void;
  setMobileTab: (tab: MobileTab) => void;
  setMobileToolsOpen: (open: boolean) => void;
  setMobileChatOpen: (open: boolean) => void;
};
