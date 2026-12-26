import { memo } from "react";
import { ChevronLeft, ChevronRight, Folder, MessageSquare, ShieldCheck } from "lucide-react";
import { useLocale } from "@/components/locale-context";
import { SidebarFileOutlineSplit } from "@/components/editor/sidebar-file-outline-split";
import { editorCopy } from "@/lib/editor-i18n";
import type { ChatThread, ProjectAsset, ProjectFile } from "@/lib/project-store";
import type { FileActivityMap } from "@/lib/collab/file-activity";
import type { ProjectFileActions } from "../state/useFileActions";
import { ChatThreadList } from "./ChatThreadList";

export const LeftSidebar = memo(function LeftSidebar({
  outlineLatex,
  highlightLine = null,
  onOutlineJump,
  files,
  activeFile,
  mainFile,
  assets,
  tab,
  onTabChange,
  expanded,
  onExpandedChange,
  onSelectFile,
  onUpload,
  onUploadFolder,
  onUploadZip,
  isDirty = false,
  activity,
  fileActions,
  chatThreads,
  activeChatId,
  onNewChat,
  onSwitchChat,
  onRenameChat,
  onDeleteChat,
}: {
  outlineLatex: string;
  highlightLine?: number | null;
  onOutlineJump?: (line: number) => void;
  files: ProjectFile[];
  activeFile: string;
  mainFile: string;
  assets: ProjectAsset[];
  tab: "files" | "chats";
  onTabChange: (t: "files" | "chats") => void;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onSelectFile: (path: string) => void;
  onUpload: () => void;
  onUploadFolder: () => void;
  onUploadZip: () => void;
  isDirty?: boolean;
  /** Shared paper: who has each file open and its open comment threads. */
  activity?: FileActivityMap;
  fileActions?: ProjectFileActions;
  chatThreads: ChatThread[];
  activeChatId: string;
  onNewChat: () => void;
  onSwitchChat: (id: string) => void;
  onRenameChat: (id: string, title: string) => void;
  onDeleteChat: (id: string) => void;
}) {
  const { locale } = useLocale();
  const t = editorCopy(locale);
  const selectTab = (next: "files" | "chats") => {
    onTabChange(next);
    onExpandedChange(true);
  };

  return (
    <div className="editor-left-sidebar">
      {expanded ? (
        <aside className="editor-sidebar-panel relative flex min-h-0 flex-col">
          <button
            type="button"
            className="editor-sidebar-toggle editor-sidebar-toggle--collapse"
            title={locale === "vi" ? "Thu gọn sidebar" : "Collapse sidebar"}
            aria-label={locale === "vi" ? "Thu gọn sidebar" : "Collapse sidebar"}
            onClick={() => onExpandedChange(false)}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>

          <div className="flex border-b border-border">
            {(
              [
                { id: "files" as const, label: t.sidebar.files },
                { id: "chats" as const, label: t.sidebar.chats },
              ] as const
            ).map(({ id, label }) => (
              <button
                key={id}
                onClick={() => onTabChange(id)}
                className={`flex-1 py-2 text-xs font-medium transition ${
                  tab === id
                    ? "border-b-2 border-primary text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "files" ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <SidebarFileOutlineSplit
                files={files}
                assets={assets}
                activeFile={activeFile}
                mainFile={mainFile}
                isDirty={isDirty}
                activity={activity}
                actions={fileActions}
                onSelectFile={onSelectFile}
                onUpload={onUpload}
                onUploadFolder={onUploadFolder}
                onUploadZip={onUploadZip}
                outlineLatex={outlineLatex}
                highlightLine={highlightLine}
                onOutlineJump={onOutlineJump}
              />
            </div>
          ) : (
            <ChatThreadList
              threads={chatThreads}
              activeChatId={activeChatId}
              onNewChat={onNewChat}
              onSwitchChat={onSwitchChat}
              onRenameChat={onRenameChat}
              onDeleteChat={onDeleteChat}
            />
          )}

          <p className="flex items-start gap-2 border-t border-border px-3 py-2.5 text-xs leading-snug text-muted-foreground">
            <ShieldCheck aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
            {t.sidebar.aiDisclaimer}
          </p>
        </aside>
      ) : (
        <>
          <nav className="editor-sidebar-rail" aria-label={t.sidebar.label}>
            <button
              type="button"
              className={`editor-sidebar-rail-btn${tab === "files" ? " is-active" : ""}`}
              title={t.sidebar.files}
              aria-label={t.sidebar.files}
              aria-pressed={tab === "files"}
              onClick={() => selectTab("files")}
            >
              <Folder className="h-4 w-4" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              className={`editor-sidebar-rail-btn${tab === "chats" ? " is-active" : ""}`}
              title={t.sidebar.chats}
              aria-label={t.sidebar.chats}
              aria-pressed={tab === "chats"}
              onClick={() => selectTab("chats")}
            >
              <MessageSquare className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </nav>
          <button
            type="button"
            className="editor-sidebar-toggle editor-sidebar-toggle--expand"
            title={locale === "vi" ? "Mở sidebar" : "Expand sidebar"}
            aria-label={locale === "vi" ? "Mở sidebar" : "Expand sidebar"}
            onClick={() => onExpandedChange(true)}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </>
      )}
    </div>
  );
});
