import { useEffect, type ComponentType } from "react";
import { toast } from "sonner";

import { networkErrorMsg } from "@/lib/api/api-errors";
import { controlsCopy } from "@/lib/controls-i18n";
import { lazyPart, preloadWhenIdle } from "@/lib/lazy-part";
import { getStoredLocale } from "@/lib/locale-store";

// Parts of the editor that a paper can be shown and typed without. Each is its own download.
const editorPart = <P extends object>(load: () => Promise<ComponentType<P>>) =>
  lazyPart(load, (retry) =>
    toast.error(networkErrorMsg(), {
      action: { label: controlsCopy(getStoredLocale()).tryAgain, onClick: retry },
    }),
  );

export const PdfPreviewPanel = editorPart(() =>
  import("@/components/pdf-preview-panel").then((m) => m.PdfPreviewPanel),
);
export const ChatMarkdown = editorPart(() =>
  import("@/components/chat-markdown").then((m) => m.ChatMarkdown),
);
export const ToolsPanel = editorPart(() =>
  import("./components/ToolsPanel").then((m) => m.ToolsPanel),
);
export const HistoryPanel = editorPart(() =>
  import("@/components/editor/history-panel").then((m) => m.HistoryPanel),
);
export const CoverLetterSection = editorPart(() =>
  import("@/components/editor/cover-letter-section").then((m) => m.CoverLetterSection),
);
export const CommentsPanel = editorPart(() =>
  import("@/components/editor/comments-panel").then((m) => m.CommentsPanel),
);
export const ShareLinkDialog = editorPart(() =>
  import("@/components/editor/share-link-dialog").then((m) => m.ShareLinkDialog),
);
export const PaperScoreDownloadDialog = editorPart(() =>
  import("@/components/editor/paper-score-download-dialog").then((m) => m.PaperScoreDownloadDialog),
);
export const EditorOnboardingDialog = editorPart(() =>
  import("@/components/editor/editor-onboarding-dialog").then((m) => m.EditorOnboardingDialog),
);

/** Once the paper is on screen, fetches what the editor's buttons open, so that a click does not wait. */
export function usePreloadedParts(paperShown: boolean) {
  useEffect(() => {
    if (!paperShown) return;
    const leaving = new AbortController();
    void preloadWhenIdle(
      [
        ChatMarkdown,
        ToolsPanel,
        HistoryPanel,
        CoverLetterSection,
        CommentsPanel,
        ShareLinkDialog,
        PaperScoreDownloadDialog,
      ],
      leaving.signal,
    );
    return () => leaving.abort();
  }, [paperShown]);
}
