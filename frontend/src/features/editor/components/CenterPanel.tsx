import { memo, useMemo } from "react";
import type React from "react";
import { FileText, ImagePlus, Redo2, Search, Table2, Undo2, Wrench } from "lucide-react";
import type { FileTarget } from "@/components/editor/use-file-drop";
import { figuresCopy } from "@/lib/figures-i18n";
import { tableCopy } from "@/lib/table-i18n";
import { projectSearchCopy } from "@/lib/project-search-i18n";
import type { CompletionSource } from "@/lib/latex-completion";
import type { Spelling } from "@/lib/spelling/lines";
import { useLocale } from "@/components/locale-context";
import { ChatOverlay, type ChatMessage } from "@/components/chat-overlay";
import { PanelErrorBoundary } from "@/components/panel-error-boundary";
import { EditorSelectionToolbar } from "@/components/editor-selection-toolbar";
import { ProjectAssetPreview } from "@/components/editor/project-asset-preview";
import { SuggestionPanel } from "@/components/suggestion-panel";
import type { EditorPlace, LatexCodeEditorHandle } from "@/components/latex-code-editor";
import type { LLMProvider, ProviderInfo } from "@/lib/api/academic";
import type { ChatStreamProgressSnapshot } from "@/lib/chat-stream-progress";
import { editorCopy } from "@/lib/editor-i18n";
import type { EditorSelectionContext, SelectionAnchor } from "@/lib/editor-selection-anchor";
import type { ProjectAsset } from "@/lib/project-store";
import type { SynctexWordHighlight } from "@/lib/synctex-highlight";
import type { EditorMark } from "@/lib/editor-marks";
import { controlsCopy } from "@/lib/controls-i18n";
import type { EditingAction } from "@/lib/shortcut-keys";
import type { PendingEdit, PendingSuggestion } from "../types";
import { toInlineSuggestion } from "../lib/editor-inline-suggestion";
import { LatexEditor } from "./LatexEditor";
import { PendingEditsPanel } from "./PendingEditsPanel";

// Fingerprints every pending edit's file on render; skip that while only chat state changes.
const MemoPendingEditsPanel = memo(PendingEditsPanel);

export const CenterPanel = memo(function CenterPanel({
  latex,
  activeFile,
  activeAsset = null,
  viewingAsset = false,
  highlightLine = null,
  synctexHighlight = null,
  editorRef,
  editorPlaceRef,
  onLatexChange,
  onSelectionChange,
  onSelectionContextChange,
  selectionPick,
  onAddSelectionToChat,
  onQuickEditSelection,
  onFormatSelection,
  onCiteSelection,
  onCommentSelection,
  commentLabel,
  commentTitle,
  editorMarks,
  readOnlyRole = null,
  onDismissSelectionToolbar,
  onQuickEditRequest,
  messages,
  chatInput,
  onChatInputChange,
  onSend,
  onStop,
  chatOpen,
  onCloseChat,
  onOpenChat,
  toolsOpen,
  onToggleTools,
  chatEndRef,
  chatLoading,
  streamProgress,
  providers,
  llmProvider,
  llmModel,
  onProviderChange,
  onModelChange,
  onNewChat,
  pendingSuggestion,
  pendingEdits,
  activeEditId,
  onSelectEdit,
  onAcceptEdit,
  onRejectEdit,
  onAcceptAllEdits,
  onRejectAllEdits,
  onAcceptSuggestion,
  onRejectSuggestion,
  mainFile = "main.tex",
  resolveFileContent,
  onUndo,
  onInsertTable,
  onInsertImage,
  fileTarget,
  onOpenSearch,
  searchPanel,
  getCompletionSource,
  spelling,
  onRedo,
  canUndo = false,
  canRedo = false,
  isDirty = false,
  chatComposerMode = "normal",
  chatSelectionContext = null,
  onClearChatSelectionContext,
}: {
  latex: string;
  activeFile: string;
  activeAsset?: ProjectAsset | null;
  viewingAsset?: boolean;
  highlightLine?: number | null;
  synctexHighlight?: SynctexWordHighlight | null;
  editorRef?: React.Ref<LatexCodeEditorHandle>;
  editorPlaceRef?: React.RefObject<EditorPlace | null>;
  onLatexChange: (v: string) => void;
  onSelectionChange?: (v: string) => void;
  onSelectionContextChange?: (
    payload: { context: EditorSelectionContext; anchor: SelectionAnchor } | null,
  ) => void;
  selectionPick?: { context: EditorSelectionContext; anchor: SelectionAnchor } | null;
  onAddSelectionToChat?: () => void;
  onQuickEditSelection?: () => void;
  onFormatSelection?: (action: EditingAction) => void;
  onCiteSelection?: () => void;
  /** Comment on the selected passage (shared papers, commenter and up). */
  onCommentSelection?: () => void;
  commentLabel?: string;
  commentTitle?: string;
  /** Other people's carets and selections, commented passages. */
  editorMarks?: EditorMark[];
  /** Set for a viewer or commenter on a shared paper: the text is read-only, no edits are offered. */
  readOnlyRole?: "commenter" | "viewer" | null;
  onDismissSelectionToolbar?: () => void;
  onQuickEditRequest?: (payload: {
    context: EditorSelectionContext;
    anchor: SelectionAnchor;
  }) => void;
  messages: ChatMessage[];
  chatInput: string;
  onChatInputChange: (v: string) => void;
  onSend: () => void;
  onStop?: () => void;
  chatOpen: boolean;
  onCloseChat: () => void;
  onOpenChat: () => void;
  toolsOpen: boolean;
  onToggleTools: () => void;
  chatEndRef: React.RefObject<HTMLDivElement | null>;
  chatLoading?: boolean;
  streamProgress?: ChatStreamProgressSnapshot;
  isDirty?: boolean;
  providers?: ProviderInfo[];
  llmProvider?: LLMProvider;
  llmModel?: string;
  onProviderChange?: (p: LLMProvider) => void;
  onModelChange?: (m: string) => void;
  onNewChat?: () => void;
  pendingSuggestion?: PendingSuggestion | null;
  pendingEdits?: PendingEdit[] | null;
  activeEditId?: string | null;
  onSelectEdit?: (id: string) => void;
  onAcceptEdit?: (id: string) => void;
  onRejectEdit?: (id: string) => void;
  onAcceptAllEdits?: () => void;
  onRejectAllEdits?: () => void;
  onAcceptSuggestion?: () => void;
  onRejectSuggestion?: () => void;
  mainFile?: string;
  resolveFileContent?: (filePath: string) => string;
  onUndo?: () => void;
  /** Open the paste-a-table dialog (editable text only). */
  onInsertTable?: () => void;
  /** Choose an image to insert at the cursor (editable text only). */
  onInsertImage?: () => void;
  fileTarget?: FileTarget;
  onOpenSearch?: () => void;
  /** Find and replace, docked over the editor. */
  searchPanel?: React.ReactNode;
  getCompletionSource?: () => CompletionSource;
  spelling?: Spelling | null;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  chatComposerMode?: "normal" | "quick-edit";
  chatSelectionContext?: EditorSelectionContext | null;
  onClearChatSelectionContext?: () => void;
}) {
  const { locale } = useLocale();
  const t = editorCopy(locale);
  const controls = controlsCopy(locale);
  // Stable reference so the memoized LatexEditor skips re-rendering when only chat state changes.
  const inlineSuggestion = useMemo(
    () => toInlineSuggestion(pendingEdits, activeEditId, pendingSuggestion, activeFile),
    [pendingEdits, activeEditId, pendingSuggestion, activeFile],
  );

  return (
    <section className="editor-code-panel flex h-full min-h-0 flex-col overflow-hidden min-w-0">
      <div className="editor-toolbar-scroll h-11 shrink-0 border-b border-border px-3">
        <div className="flex h-full w-max min-w-full items-center justify-between gap-3">
          <div className="flex shrink-0 items-center gap-2">
            <div className="editor-file-tab flex items-center gap-2 px-1 text-sm font-medium whitespace-nowrap text-foreground">
              <FileText className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <span className="max-w-32 truncate" title={activeFile}>
                {activeFile.split("/").pop()}
              </span>
              {isDirty && !viewingAsset ? <span className="file-dirty-mark">*</span> : null}
            </div>
            {!viewingAsset ? (
              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  onClick={onUndo}
                  disabled={!canUndo}
                  className="editor-history-btn"
                  aria-label={controls.undo}
                  title={controls.undo}
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onRedo}
                  disabled={!canRedo}
                  className="editor-history-btn"
                  aria-label={controls.redo}
                  title={controls.redo}
                >
                  <Redo2 className="h-3.5 w-3.5" />
                </button>
                {onInsertTable && !readOnlyRole ? (
                  <button
                    type="button"
                    onClick={onInsertTable}
                    className="editor-history-btn"
                    aria-label={tableCopy(locale).buttonTitle}
                    title={tableCopy(locale).buttonTitle}
                  >
                    <Table2 className="h-3.5 w-3.5" />
                  </button>
                ) : null}
                {onInsertImage && !readOnlyRole ? (
                  <button
                    type="button"
                    onClick={onInsertImage}
                    className="editor-history-btn"
                    aria-label={figuresCopy(locale).button}
                    title={figuresCopy(locale).buttonTitle}
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                  </button>
                ) : null}
                {onOpenSearch ? (
                  <button
                    type="button"
                    onClick={onOpenSearch}
                    className="editor-history-btn"
                    aria-label={projectSearchCopy(locale).open}
                    title={projectSearchCopy(locale).open}
                  >
                    <Search className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onToggleTools}
            aria-pressed={toolsOpen}
            className={`editor-tools-toggle${toolsOpen ? " is-active" : ""}`}
          >
            <Wrench aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
            {t.toolbar.tools}
          </button>
        </div>
      </div>

      <div className="editor-workspace flex min-h-0 flex-1 flex-col overflow-hidden w-full">
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden w-full min-w-0">
          {searchPanel}
          {viewingAsset ? (
            activeAsset ? (
              <ProjectAssetPreview path={activeFile} asset={activeAsset} />
            ) : (
              <div className="project-asset-preview-missing">{t.assetPreview.missing}</div>
            )
          ) : (
            <>
              <LatexEditor
                editorRef={editorRef}
                placeRef={editorPlaceRef}
                latex={latex}
                file={activeFile}
                onLatexChange={onLatexChange}
                onSelectionChange={onSelectionChange}
                onSelectionContextChange={onSelectionContextChange}
                onQuickEditRequest={onQuickEditRequest}
                fullHeight
                highlightLine={highlightLine}
                synctexHighlight={synctexHighlight}
                inlineSuggestion={inlineSuggestion}
                readOnly={Boolean(readOnlyRole)}
                marks={editorMarks}
                getCompletionSource={getCompletionSource}
                spelling={spelling}
                fileTarget={fileTarget}
              />
              {readOnlyRole ? (
                <p
                  className="absolute right-3 top-2 z-10 rounded-full border border-border bg-card/95 px-2.5 py-1 text-xs text-muted-foreground shadow-sm"
                  role="status"
                >
                  {t.collab.readOnly[readOnlyRole]}
                </p>
              ) : null}
              {selectionPick &&
                onDismissSelectionToolbar &&
                (readOnlyRole
                  ? onCommentSelection
                  : onAddSelectionToChat && onQuickEditSelection) && (
                  <EditorSelectionToolbar
                    context={selectionPick.context}
                    anchor={selectionPick.anchor}
                    copy={t.selectionToolbar}
                    onAskSelection={readOnlyRole ? undefined : onAddSelectionToChat}
                    onEditSelection={readOnlyRole ? undefined : onQuickEditSelection}
                    onFormat={readOnlyRole ? undefined : onFormatSelection}
                    onCiteSelection={readOnlyRole ? undefined : onCiteSelection}
                    onCommentSelection={onCommentSelection}
                    commentLabel={commentLabel}
                    commentTitle={commentTitle}
                    onDismiss={onDismissSelectionToolbar}
                  />
                )}
            </>
          )}
        </div>

        {readOnlyRole ? null : pendingEdits?.length ? (
          <MemoPendingEditsPanel
            pendingEdits={pendingEdits}
            activeEditId={activeEditId}
            mainFile={mainFile}
            resolveFileContent={resolveFileContent}
            onSelectEdit={onSelectEdit}
            onAcceptEdit={onAcceptEdit}
            onRejectEdit={onRejectEdit}
            onAcceptAll={onAcceptAllEdits}
            onRejectAll={onRejectAllEdits}
          />
        ) : pendingSuggestion && onAcceptSuggestion && onRejectSuggestion ? (
          <SuggestionPanel
            originalText={pendingSuggestion.originalText}
            suggestion={pendingSuggestion.suggestion}
            diff={pendingSuggestion.diff}
            flags={pendingSuggestion.flags}
            applyMode={pendingSuggestion.applyMode}
            onAccept={onAcceptSuggestion}
            onReject={onRejectSuggestion}
          />
        ) : null}

        <PanelErrorBoundary
          panel="chat"
          resetKeys={[messages.length]}
          fallbackClassName="shrink-0 border-t border-border/60"
        >
          <ChatOverlay
            open={chatOpen}
            onClose={onCloseChat}
            onOpen={onOpenChat}
            messages={messages}
            chatInput={chatInput}
            onChatInputChange={onChatInputChange}
            onSend={onSend}
            onStop={onStop}
            chatEndRef={chatEndRef}
            chatLoading={chatLoading}
            streamProgress={streamProgress}
            providers={providers}
            llmProvider={llmProvider}
            llmModel={llmModel}
            onProviderChange={onProviderChange}
            onModelChange={onModelChange}
            onNewChat={onNewChat}
            composerMode={chatComposerMode}
            selectionContext={chatSelectionContext}
            onClearSelectionContext={onClearChatSelectionContext}
          />
        </PanelErrorBoundary>
      </div>
    </section>
  );
});
