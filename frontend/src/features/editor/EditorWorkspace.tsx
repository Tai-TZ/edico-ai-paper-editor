import type { TargetVenue } from "@/lib/api/research-api";
import type { ResearchSnapshot } from "@/lib/research";
import { citeTargetFromSelection } from "@/lib/cite-insert";
import { Link, useBlocker, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState, type InputHTMLAttributes } from "react";

import { AskContext } from "@/components/ask-context";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EditorSelectionToolbar } from "@/components/editor-selection-toolbar";
import { EditorOnboardingDialog } from "@/components/editor/editor-onboarding-dialog";
import { ProjectAssetPreview } from "@/components/editor/project-asset-preview";
import { EditorEntrySplash } from "@/components/editor-entry-splash";
import { EditorDesktopPanels } from "@/components/editor-desktop-panels";
import { PaperScoreDownloadDialog } from "@/components/editor/paper-score-download-dialog";
import { ShareLinkDialog } from "@/components/editor/share-link-dialog";
import { PanelErrorBoundary } from "@/components/panel-error-boundary";
import { PdfPreviewPanel } from "@/components/pdf-preview-panel";
import { SuggestionPanel } from "@/components/suggestion-panel";
import { useLocale } from "@/components/locale-context";
import { CommentsPanel } from "@/components/editor/comments-panel";
import { HistoryPanel } from "@/components/editor/history-panel";
import { saveSnapshot, type SnapshotDetail } from "@/lib/api/snapshots-api";
import { historyCopy } from "@/lib/history-i18n";
import type { CompileProblem } from "@/lib/compile-problems";
import type { CompletionSource } from "@/lib/latex-completion";
import type { CommentThread } from "@/lib/api/comments-api";
import { collabCopy } from "@/lib/collab-i18n";
import type { EditorMark } from "@/lib/editor-marks";
import { buildFileActivity } from "@/lib/collab/file-activity";
import {
  InsertTableDialog,
  type InsertTableRequest,
} from "@/components/editor/insert-table-dialog";
import { hasBooktabs, planBooktabsImport } from "@/lib/latex-table";
import { contentFingerprint } from "@/lib/pending-edit-utils";
import { tableCopy } from "@/lib/table-i18n";
import { toast } from "sonner";
import { CollabPresence } from "@/components/editor/collab-presence";
import { useComments } from "./state/useComments";
import { updatePaper } from "@/lib/api/papers-api";
import { commonCopy } from "@/lib/common-i18n";
import { editorCopy } from "@/lib/editor-i18n";
import { editorShellCopy } from "@/lib/editor-shell-i18n";
import { formatLogicAuditProgress } from "@/lib/logic-audit";
import type { EditorSelectionContext, SelectionAnchor } from "@/lib/editor-selection-anchor";
import { isImageAssetFile, type LatexCompiler } from "@/lib/project-store";
import { useLatestRef } from "@/lib/use-latest-ref";
import { isOtherEditableTarget } from "@/lib/editable-target";
import type { LatexCodeEditorHandle } from "@/components/latex-code-editor";
import { Route } from "@/routes/editor";
import { persistChatThreads } from "./lib/editor-thread-storage";
import { toInlineSuggestion } from "./lib/editor-inline-suggestion";
import { EDITOR_SIDEBAR_STORAGE_KEY, readSidebarExpanded } from "./lib/editor-sidebar-prefs";
import { hasSeenEditorOnboarding } from "./lib/editor-onboarding-prefs";
import { CommandPalette } from "./palette/CommandPalette";
import { EdicoMasthead } from "./components/EdicoMasthead";
import { CenterPanel } from "./components/CenterPanel";
import { LatexEditor } from "./components/LatexEditor";
import { LeftSidebar } from "./components/LeftSidebar";
import { MobileBottomBar } from "./components/MobileBottomBar";
import { MobileChatSheet } from "./components/MobileChatSheet";
import { MobileFilesPanel } from "./components/MobileFilesPanel";
import { MobileHeader } from "./components/MobileHeader";
import { MobileTabBar } from "./components/MobileTabBar";
import { MobileToolsSheet } from "./components/MobileToolsSheet";
import { PendingEditsPanel } from "./components/PendingEditsPanel";
import { StatusBar } from "./components/StatusBar";
import { ToolsPanel } from "./components/ToolsPanel";
import type { MobileTab, PendingEdit } from "./types";
import { useAskActions } from "./state/useAskActions";
import { useEditorChat, type AcceptedEditState } from "./state/useEditorChat";
import { useEditorPreflight } from "./state/useEditorPreflight";
import { useEditorProject, type EditorProjectBootPayload } from "./state/useEditorProject";
import { useEditorProviders } from "./state/useEditorProviders";
import { useEditorTools, type EditorToolsChatBridge } from "./state/useEditorTools";
import { useLatexWorkspace } from "./state/useLatexWorkspace";
import { useProjectSearch } from "./state/useProjectSearch";
import { ProjectSearchPanel } from "./components/ProjectSearchPanel";

/**
 * The LaTeX textarea the user sees. Desktop and phone layouts each mount one and hide the other
 * with CSS, so the first one in the document is not always it.
 */
function visibleLatexTextarea(): HTMLTextAreaElement | null {
  for (const ta of document.querySelectorAll<HTMLTextAreaElement>("textarea.latex-input")) {
    if (ta.offsetParent) return ta;
  }
  return null;
}

/** Pending edits made from a comment's suggestion: `<prefix><thread id>`. */
const SUGGESTION_EDIT_PREFIX = "comment-suggestion-";

type LeaveLocation = { pathname: string; search: unknown };

function projectIdOf(search: unknown): unknown {
  return (search as { projectId?: unknown } | null)?.projectId;
}

export function EditorWorkspace() {
  const navigate = useNavigate();
  const { locale } = useLocale();
  const shell = useMemo(() => commonCopy(locale).shell, [locale]);
  const t = useMemo(() => editorCopy(locale), [locale]);
  const shellCopy = useMemo(() => editorShellCopy(locale), [locale]);
  const { projectId } = Route.useSearch();

  const [sidebarTab, setSidebarTab] = useState<"files" | "chats">("files");
  const [sidebarExpanded, setSidebarExpanded] = useState(readSidebarExpanded);
  const [mobileTab, setMobileTab] = useState<MobileTab>("editor");
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const onboardingScheduledRef = useRef(false);
  const [selection, setSelection] = useState("");
  const [selectionPick, setSelectionPick] = useState<{
    context: EditorSelectionContext;
    anchor: SelectionAnchor;
  } | null>(null);
  const [statusLineCount, setStatusLineCount] = useState(1);
  const [bootAudit, setBootAudit] = useState<EditorProjectBootPayload | null>(null);

  const latexEditorRef = useRef<LatexCodeEditorHandle>(null);
  const persistActiveThreadNowRef = useRef<() => void>(() => {});
  const resetCompileCacheRef = useRef<() => void>(() => {});
  const chatHydratedForProjectRef = useRef<string | null>(null);

  const resetCompileOnImport = useCallback(() => {
    resetCompileCacheRef.current();
  }, []);

  const project = useEditorProject({
    projectId,
    navigate,
    locale,
    onBootReady: setBootAudit,
    onImportComplete: resetCompileOnImport,
  });

  const providersState = useEditorProviders();

  const latexWs = useLatexWorkspace({
    projectId,
    projectName: project.projectName,
    latex: project.latex,
    projectFiles: project.projectFiles,
    activeFile: project.activeFile,
    mainFile: project.mainFile,
    compiler: project.compiler,
    assets: project.assets,
    persistActiveFile: project.persistActiveFile,
    persistableFile: project.persistableFile,
    switchActiveFile: project.switchActiveFile,
    latexEditorRef,
    synctexHighlightMs: project.synctexHighlightMs,
    setMobileTab,
    compileAfterEditOk: t.chatStream.compileAfterEditOk,
    compileAfterEditFail: t.chatStream.compileAfterEditFail,
  });

  resetCompileCacheRef.current = latexWs.resetCompileCache;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setStatusLineCount(project.latex.split("\n").length);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [project.latex]);

  const chatBridgeRef = useRef<EditorToolsChatBridge>({
    queueChatFollowUp: () => {},
    runAgentEdit: () => {},
    openChatPanel: () => {},
    proposeLocalEdits: () => {},
    resolveFileContent: () => "",
    openFile: () => {},
  });

  const tools = useEditorTools({
    projectId,
    locale,
    mainLatexSource: project.mainLatexSource,
    mainFile: project.mainFile,
    activeFile: project.activeFile,
    integrityStrictness: project.integrityStrictness,
    llmProvider: providersState.llmProvider,
    llmModel: providersState.llmModel,
    providers: providersState.providers,
    switchActiveFile: project.switchActiveFile,
    jumpToOutlineLine: latexWs.jumpToOutlineLine,
    exportOpen,
    chatBridgeRef,
    setMobileToolsOpen,
    panelAuditFingerprintFromBoot: bootAudit?.mainLatexFingerprint ?? null,
    gateAuditFingerprintFromBoot: bootAudit?.gateAuditFingerprint ?? null,
    bootLogicAuditReport: bootAudit?.logicAuditReport ?? null,
    bootGateAuditReport: bootAudit?.gateAuditReport ?? null,
  });

  // Target journal / conference: the paper's saved choice until the author picks another here.
  const [targetVenueChoice, setTargetVenueChoice] = useState<{
    projectId: string | undefined;
    venue: TargetVenue | null;
  } | null>(null);
  const targetVenue =
    targetVenueChoice && targetVenueChoice.projectId === projectId
      ? targetVenueChoice.venue
      : (bootAudit?.targetVenue ?? null);
  const handleTargetVenueChange = useCallback(
    (venue: TargetVenue | null) => {
      setTargetVenueChoice({ projectId, venue });
      if (projectId) {
        updatePaper(projectId, { metadata: { target_venue: venue } }).catch(() => {});
      }
    },
    [projectId],
  );

  // Saved related-work search: the paper's copy until a search or check here replaces it.
  const [researchSnapshotChoice, setResearchSnapshotChoice] = useState<{
    projectId: string | undefined;
    snapshot: ResearchSnapshot;
  } | null>(null);
  const researchSnapshot =
    researchSnapshotChoice && researchSnapshotChoice.projectId === projectId
      ? researchSnapshotChoice.snapshot
      : (bootAudit?.researchSnapshot ?? null);
  const handleResearchSnapshotChange = useCallback(
    (snapshot: ResearchSnapshot) => {
      setResearchSnapshotChoice({ projectId, snapshot });
      if (projectId) {
        updatePaper(projectId, { metadata: { research_snapshot: snapshot } }).catch(() => {});
      }
    },
    [projectId],
  );

  const preflight = useEditorPreflight({
    projectId,
    locale,
    mainFile: project.mainFile,
    activeFile: project.activeFile,
    projectFiles: project.projectFiles,
    switchActiveFile: project.switchActiveFile,
    jumpToOutlineLine: latexWs.jumpToOutlineLine,
    pdfData: latexWs.pdfData,
    serverProfile: bootAudit?.preflightProfile ?? null,
  });

  // Accepting the edit a comment suggested resolves that thread; set once comments exist below.
  const suggestionsAcceptedRef = useRef<(editIds: string[]) => void>(() => {});
  const { saveProjectAfterEdit } = project;
  const handleAfterEditAccepted = useCallback(
    (accepted: AcceptedEditState) => {
      saveProjectAfterEdit(accepted);
      suggestionsAcceptedRef.current(accepted.editIds);
    },
    [saveProjectAfterEdit],
  );

  const chat = useEditorChat({
    projectId,
    projectName: project.projectName,
    locale,
    latex: project.latex,
    mainFile: project.mainFile,
    activeFile: project.activeFile,
    mainLatexSource: project.mainLatexSource,
    projectFiles: project.projectFiles,
    selection,
    setSelection,
    integrityStrictness: project.integrityStrictness,
    llmProvider: providersState.llmProvider,
    llmModel: providersState.llmModel,
    providers: providersState.providers,
    setLlmProvider: providersState.setLlmProvider,
    setLlmModel: providersState.setLlmModel,
    autoCompile: project.autoCompile,
    undo: project.undo,
    redo: project.redo,
    canUndo: project.canUndo,
    canRedo: project.canRedo,
    recordNow: project.recordNow,
    setProjectFiles: project.setProjectFiles,
    refreshRevisions: tools.refreshRevisions,
    scheduleCompile: latexWs.scheduleCompile,
    compileNow: latexWs.handleCompile,
    onCompileAfterEdit: latexWs.markCompileAfterEdit,
    onAfterEditAccepted: handleAfterEditAccepted,
    setMobileChatOpen,
    scoreAuditLoading: tools.scoreAuditLoading,
    liveEditing: project.collabLive,
    sideEffects: tools.chatSideEffects,
  });

  // Live editing: pending AI edits follow their passage while anyone types (design §7.1).
  const { subscribeCollabText } = project;
  const { rebasePending } = chat;
  useEffect(() => subscribeCollabText(rebasePending), [subscribeCollabText, rebasePending]);

  const {
    chatThreads,
    activeChatId,
    chatOpen,
    auditInProgress,
    auditSectionProgress,
    logicAuditScopeHint,
    chatStreamProgress,
    setChatSelectionContext,
    chatComposerMode,
    setChatComposerMode,
    pendingEdits,
    pendingSuggestion,
    activeEditId,
    setActiveEditId,
    resolveFileContent,
    handleNewChat,
    handleSwitchChat,
    handleRenameChat,
    handleDeleteChat,
    handleStopChat,
    openChatPanel,
    queueChatFollowUp,
    handleAcceptEdit,
    handleRejectEdit,
    handleAcceptAllEdits,
    handleRejectAllEdits,
    handleAcceptSuggestion,
    handleRejectSuggestion,
    runLogicAuditFromPanel,
    runAgentEdit,
    hydrateChatFromProject,
    persistActiveThreadNow,
    chatProps,
    setChatInput,
  } = chat;

  persistActiveThreadNowRef.current = persistActiveThreadNow;

  const inlineSuggestion = useMemo(
    () =>
      toInlineSuggestion(
        pendingEdits,
        activeEditId,
        pendingSuggestion,
        project.activeFile,
        project.mainFile,
      ),
    [pendingEdits, activeEditId, pendingSuggestion, project.activeFile, project.mainFile],
  );

  chatBridgeRef.current = {
    queueChatFollowUp,
    runAgentEdit,
    openChatPanel,
    proposeLocalEdits: chat.proposeLocalEdits,
    resolveFileContent: chat.resolveFileContent,
    openFile: project.switchActiveFile,
  };

  const {
    persistProjectFiles,
    autoCompile: projectAutoCompile,
    latex: projectLatex,
    undo: projectUndo,
    redo: projectRedo,
    openProjectFile: openFileInProject,
    setCompiler: setProjectCompiler,
  } = project;
  const { scheduleCompile: scheduleWorkspaceCompile } = latexWs;
  const { tryStartScoreGateAudit } = tools;

  // Desktop and mobile PDF panels share one handler so the choice is always persisted.
  const handleCompilerChange = useCallback(
    (value: LatexCompiler) => {
      setProjectCompiler(value);
      if (projectId) {
        updatePaper(projectId, { compiler: value }).catch(() => {});
      }
    },
    [projectId, setProjectCompiler],
  );

  // Unsaved-changes guard: browser leave (beforeunload) and in-app navigation away from this
  // project. The callbacks are stable so the router registers the blocker once.
  const hasUnsavedChangesRef = useLatestRef(project.bootState === "ready" && project.isDirty);
  const shouldBlockLeave = useCallback(
    ({ current, next }: { current: LeaveLocation; next: LeaveLocation }) =>
      hasUnsavedChangesRef.current &&
      (next.pathname !== current.pathname ||
        projectIdOf(next.search) !== projectIdOf(current.search)),
    [hasUnsavedChangesRef],
  );
  const warnBeforeUnload = useCallback(() => hasUnsavedChangesRef.current, [hasUnsavedChangesRef]);
  const leaveBlocker = useBlocker({
    shouldBlockFn: shouldBlockLeave,
    enableBeforeUnload: warnBeforeUnload,
    withResolver: true,
  });

  const handleSave = useCallback(() => {
    if (!projectId) return;
    persistActiveThreadNowRef.current();
    persistProjectFiles({ immediate: true });
    if (projectAutoCompile) {
      scheduleWorkspaceCompile(projectLatex);
    }
  }, [projectId, persistProjectFiles, projectAutoCompile, projectLatex, scheduleWorkspaceCompile]);

  useEffect(() => {
    if (project.bootState !== "ready" || project.showSplash || onboardingScheduledRef.current) {
      return;
    }
    if (hasSeenEditorOnboarding()) return;
    onboardingScheduledRef.current = true;
    const timer = window.setTimeout(() => setOnboardingOpen(true), 450);
    return () => window.clearTimeout(timer);
  }, [project.bootState, project.showSplash]);

  useEffect(() => {
    tryStartScoreGateAudit();
  }, [exportOpen, project.mainLatexSource, tryStartScoreGateAudit]);

  useEffect(() => {
    if (project.bootState !== "ready" || !projectId || !project.autoSave || !project.isDirty) {
      return;
    }
    const timer = window.setTimeout(() => {
      handleSave();
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [project.bootState, projectId, project.autoSave, project.isDirty, project.latex, handleSave]);

  useEffect(() => {
    chatHydratedForProjectRef.current = null;
  }, [projectId]);

  useEffect(() => {
    if (project.bootState !== "ready" || !projectId) return;
    if (chatHydratedForProjectRef.current === projectId) return;
    chatHydratedForProjectRef.current = projectId;
    const persisted = hydrateChatFromProject(project.bootChatThreadsRef.current);
    if (persisted.length < project.bootChatThreadsRef.current.length) {
      persistChatThreads(projectId, persisted);
    }
  }, [project.bootState, hydrateChatFromProject, projectId, project.bootChatThreadsRef]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSave();
        return;
      }
      if (isOtherEditableTarget(e.target)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) projectRedo();
        else projectUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        projectRedo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSave, projectUndo, projectRedo]);

  const openProjectFile = useCallback(
    (path: string) => {
      openFileInProject(path);
      if (isImageAssetFile(path)) {
        setMobileTab("editor");
      }
    },
    [openFileInProject],
  );

  const handleSelectionContextChange = useCallback(
    (payload: { context: EditorSelectionContext; anchor: SelectionAnchor } | null) => {
      setSelectionPick(payload);
    },
    [],
  );

  const openQuickEditFromPick = useCallback(
    (pick: { context: EditorSelectionContext }) => {
      setChatSelectionContext(pick.context);
      setSelection(pick.context.text);
      setChatComposerMode("quick-edit");
      openChatPanel();
      setSelectionPick(null);
    },
    [openChatPanel, setChatSelectionContext, setChatComposerMode],
  );

  const handleAddSelectionToChat = useCallback(() => {
    if (!selectionPick) return;
    setChatSelectionContext(selectionPick.context);
    setSelection(selectionPick.context.text);
    setChatComposerMode("normal");
    openChatPanel();
    setSelectionPick(null);
  }, [selectionPick, openChatPanel, setChatSelectionContext, setChatComposerMode]);

  const { openCite } = tools;
  const handleCiteSelection = useCallback(() => {
    if (!selectionPick) return;
    const target = citeTargetFromSelection(
      project.latex,
      project.activeFile,
      selectionPick.context.start,
      selectionPick.context.end,
    );
    if (target) openCite(target);
    setSelectionPick(null);
  }, [selectionPick, project.latex, project.activeFile, openCite]);

  const ask = useAskActions({
    projectId,
    llm: {
      llmProvider: providersState.llmProvider,
      llmModel: providersState.llmModel,
      integrityStrictness: project.integrityStrictness,
    },
    locale,
    canEdit: project.canEdit,
    chatLoading: chat.chatLoading,
    projectFiles: project.projectFiles,
    mainFile: project.mainFile,
    askOptions: chat.askOptions,
    setAskOptions: chat.setAskOptions,
    askQuestion: chat.askQuestion,
    selectedSentence: () => {
      const ta = visibleLatexTextarea();
      if (!ta || !/\.(tex|latex)$/i.test(project.activeFile)) return null;
      return citeTargetFromSelection(
        project.latex,
        project.activeFile,
        ta.selectionStart,
        ta.selectionEnd,
      );
    },
    citeWork: tools.citeWork,
    addBibEntry: tools.addBibEntry,
    proposeRelatedWork: tools.proposeRelatedWork,
    onProposed: () => setMobileChatOpen(false),
  });

  const handleQuickEditSelection = useCallback(() => {
    if (!selectionPick) return;
    openQuickEditFromPick(selectionPick);
  }, [selectionPick, openQuickEditFromPick]);

  const handleAskDicoFixCompile = useCallback(() => {
    if (!latexWs.compileError || !latexWs.canAskDicoFixCompile) return;
    setChatComposerMode("quick-edit");
    setChatSelectionContext(null);
    setSelection("");
    setChatInput(shellCopy.fixCompilePrompt(latexWs.compileError.slice(0, 1500)));
    if (latexWs.compileErrorLine) {
      latexWs.setHighlightLine(latexWs.compileErrorLine);
    }
    openChatPanel();
  }, [
    latexWs,
    openChatPanel,
    setChatInput,
    setChatSelectionContext,
    setChatComposerMode,
    shellCopy,
  ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "k") return;
      const target = e.target as HTMLElement | null;
      if (target?.closest(".latex-input")) return;
      if (!selectionPick?.context.text.trim()) return;
      e.preventDefault();
      handleQuickEditSelection();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectionPick, handleQuickEditSelection]);

  // Stable handlers so the memoized sidebar / center / preview / tools panels skip re-rendering
  // on updates that do not concern them (e.g. every streamed chat token).
  const { fileInputRef, folderInputRef, zipInputRef, assetInputRef } = project;
  const { setToolsOpen } = tools;
  const handleSidebarExpandedChange = useCallback((next: boolean) => {
    setSidebarExpanded(next);
    window.localStorage.setItem(EDITOR_SIDEBAR_STORAGE_KEY, next ? "expanded" : "collapsed");
  }, []);
  const handleUploadClick = useCallback(() => fileInputRef.current?.click(), [fileInputRef]);
  const handleUploadFolderClick = useCallback(
    () => folderInputRef.current?.click(),
    [folderInputRef],
  );
  const handleUploadZipClick = useCallback(() => zipInputRef.current?.click(), [zipInputRef]);
  const handleUploadAssetClick = useCallback(() => assetInputRef.current?.click(), [assetInputRef]);
  const handleDismissSelectionToolbar = useCallback(() => setSelectionPick(null), []);

  // Comments on passages of a shared paper (collaboration Phase C).
  const collabText = useMemo(() => collabCopy(locale), [locale]);
  const comments = useComments({
    paperId: projectId,
    enabled: project.paperShared,
    live: project.collabLive,
    activeFile: project.activeFile,
    latex: project.latex,
    copy: collabText,
    subscribeComments: project.subscribeCollabComments,
    anchorRange: project.anchorCollabRange,
    resolveAnchor: project.resolveCollabAnchor,
  });
  const { setDraft: setCommentDraft } = comments;
  const { setToolsTab } = tools;
  const handleCommentSelection = useCallback(() => {
    if (!selectionPick) return;
    const { start, end, text } = selectionPick.context;
    setCommentDraft({ file: project.activeFile, start, end, quote: text });
    setToolsTab("comments");
    // The tools panel is a column on desktop and a full-screen sheet on phones.
    if (window.matchMedia("(max-width: 767px)").matches) setMobileToolsOpen(true);
    else setToolsOpen(true);
    setSelectionPick(null);
  }, [selectionPick, project.activeFile, setCommentDraft, setToolsOpen, setToolsTab]);
  const canCommentSelection = project.paperShared && comments.canComment;
  /** A viewer or commenter on a shared paper: read-only text, no edits offered. */
  const readOnlyRole =
    project.paperRole === "commenter" || project.paperRole === "viewer" ? project.paperRole : null;

  /** Who has each file open and its open threads, for the file tree. */
  const fileActivity = useMemo(
    () =>
      project.paperShared ? buildFileActivity(project.collabPeers, comments.threads) : undefined,
    [project.paperShared, project.collabPeers, comments.threads],
  );

  const { activeFile: currentFile, latex: currentLatex, switchActiveFile } = project;
  const handleJumpToComment = useCallback(
    (thread: { file: string }, range: { start: number; end: number } | null) => {
      if (thread.file !== currentFile) {
        switchActiveFile(thread.file);
        return;
      }
      if (!range) return;
      const line = currentLatex.slice(0, range.start).split("\n").length;
      latexEditorRef.current?.scrollToLine(line);
      const ta = visibleLatexTextarea();
      if (ta) {
        ta.focus({ preventScroll: true });
        ta.setSelectionRange(range.start, range.end);
      }
    },
    [currentFile, currentLatex, switchActiveFile],
  );

  // Where the table goes: the caret when the dialog opens (the dialog then takes focus).
  const caretRef = useRef<number | null>(null);
  const handleOpenTable = useCallback(() => {
    caretRef.current = visibleLatexTextarea()?.selectionEnd ?? null;
    setTableOpen(true);
  }, []);
  /**
   * A table pasted from a spreadsheet goes in at the cursor of the open .tex file as a pending edit
   * (Accept/Reject). When booktabs is missing it is loaded in the same change if the table goes in
   * the main file (two edits in one file would shift each other), else as a second edit.
   */
  const { proposeLocalEdits } = chat;
  const handleInsertTable = useCallback(
    ({ latex: block, rows, cols, booktabs }: InsertTableRequest): boolean => {
      const copy = tableCopy(locale);
      const file = currentFile;
      if (project.viewingAsset || !project.canEdit || !/\.(tex|latex)$/i.test(file)) {
        toast.error(copy.noDocument);
        return false;
      }
      const content = currentLatex;
      const pos = Math.min(caretRef.current ?? content.length, content.length);
      const before = pos > 0 && content[pos - 1] !== "\n" ? "\n" : "";
      const after = content[pos] === "\n" ? "\n" : "\n\n";
      const insert = `${before}${block}${after}`;
      const description = copy.editDescription(rows, cols);
      const id = `insert-table-${Date.now()}`;
      const main = project.mainFile;
      const mainContent = file === main ? content : resolveFileContent(main);
      const importPlan =
        booktabs && !hasBooktabs(mainContent) ? planBooktabsImport(mainContent) : null;
      const docAt = content.indexOf("\\begin{document}");
      if (file === main && (docAt < 0 || pos <= docAt)) {
        // The cursor is in the preamble (or there is no body): a table there does not compile.
        toast.error(copy.cursorInPreamble);
        return false;
      }

      if (importPlan && file === main) {
        const span = content.slice(docAt, pos);
        proposeLocalEdits([
          {
            id,
            file,
            section: "Table",
            applyMode: "selection",
            exact: true,
            selectionStart: docAt,
            selectionEnd: pos,
            originalText: span,
            replacementText: `\\usepackage{booktabs}\n${span}${insert}`,
            description: `${description} · ${copy.booktabsDescription}`,
            flags: [],
            accepted: false,
            sourceFingerprint: contentFingerprint(content),
          },
        ]);
        return true;
      }
      proposeLocalEdits([
        {
          id,
          file,
          section: "Table",
          applyMode: "selection",
          exact: true,
          selectionStart: pos,
          selectionEnd: pos,
          originalText: "",
          replacementText: insert,
          description,
          flags: [],
          accepted: false,
          sourceFingerprint: contentFingerprint(content),
        },
        ...(importPlan && file !== main
          ? [
              {
                id: `${id}-booktabs`,
                file: main,
                section: "Preamble",
                applyMode: "selection" as const,
                originalText: importPlan.originalText,
                replacementText: importPlan.replacementText,
                description: copy.booktabsDescription,
                flags: [],
                accepted: false,
                sourceFingerprint: contentFingerprint(mainContent),
              },
            ]
          : []),
      ]);
      return true;
    },
    [
      locale,
      currentFile,
      currentLatex,
      project.viewingAsset,
      project.canEdit,
      project.mainFile,
      resolveFileContent,
      proposeLocalEdits,
    ],
  );

  /**
   * Apply a comment's suggested text: the passage it quotes, found where it is now (its anchors
   * while live, else the quote), becomes a pending edit behind Accept/Reject. A passage that no
   * longer reads as quoted is not touched.
   */
  const { setResolved: setCommentResolved } = comments;
  const { resolveCollabAnchor, collabLive } = project;
  const handleApplySuggestion = useCallback(
    (thread: CommentThread) => {
      const copy = collabText.comments;
      if (thread.suggestion === null) return;
      if (!project.canEdit) {
        toast.error(copy.applyCannot);
        return;
      }
      const file = thread.file;
      const content = file === currentFile ? currentLatex : resolveFileContent(file);
      let range: { start: number; end: number } | null = null;
      if (collabLive && thread.anchor_start && thread.anchor_end) {
        range = resolveCollabAnchor(file, { start: thread.anchor_start, end: thread.anchor_end });
      }
      if (!range || content.slice(range.start, range.end) !== thread.quote) {
        const at = thread.quote ? content.indexOf(thread.quote) : -1;
        range = at >= 0 ? { start: at, end: at + thread.quote.length } : null;
      }
      if (!range) {
        toast.error(copy.applyStale);
        return;
      }
      proposeLocalEdits([
        {
          id: `${SUGGESTION_EDIT_PREFIX}${thread.id}`,
          file,
          section: copy.suggested,
          applyMode: "selection",
          exact: true,
          selectionStart: range.start,
          selectionEnd: range.end,
          originalText: thread.quote,
          replacementText: thread.suggestion,
          description: copy.applyDescription(thread.author?.name ?? copy.formerMember),
          flags: [],
          accepted: false,
          sourceFingerprint: contentFingerprint(content),
        },
      ]);
      if (file !== currentFile) switchActiveFile(file);
    },
    [
      collabText,
      project.canEdit,
      currentFile,
      currentLatex,
      resolveFileContent,
      collabLive,
      resolveCollabAnchor,
      proposeLocalEdits,
      switchActiveFile,
    ],
  );
  useEffect(() => {
    suggestionsAcceptedRef.current = (editIds) => {
      for (const id of editIds) {
        if (id.startsWith(SUGGESTION_EDIT_PREFIX)) {
          void setCommentResolved(id.slice(SUGGESTION_EDIT_PREFIX.length), true);
        }
      }
    };
  }, [setCommentResolved]);

  /** Other people's carets and selections, and commented passages, drawn over the editor. */
  const editorMarks = useMemo<EditorMark[]>(() => {
    const marks: EditorMark[] = [...comments.marks];
    for (const cursor of project.collabCursors) {
      if (cursor.anchor !== cursor.head) {
        marks.push({
          key: `sel:${cursor.clientId}`,
          kind: "selection",
          start: cursor.anchor,
          end: cursor.head,
          color: cursor.color,
        });
      }
      marks.push({
        key: `caret:${cursor.clientId}`,
        kind: "caret",
        start: cursor.head,
        end: cursor.head,
        color: cursor.color,
        label: cursor.name,
      });
    }
    return marks;
  }, [comments.marks, project.collabCursors]);

  const commentsPanel = project.paperShared ? (
    <CommentsPanel
      copy={collabText}
      locale={locale}
      threads={comments.threads}
      canComment={comments.canComment}
      live={project.collabLive}
      error={comments.error}
      activeFile={project.activeFile}
      draft={comments.draft}
      ranges={comments.ranges}
      focusedId={comments.focusedId}
      onFocus={comments.setFocusedId}
      onJump={handleJumpToComment}
      onPost={comments.post}
      members={comments.members}
      memberNames={comments.memberNames}
      onCancelDraft={() => comments.setDraft(null)}
      onReply={comments.reply}
      onEdit={comments.edit}
      onResolve={comments.setResolved}
      onDelete={comments.remove}
      canApply={project.canEdit}
      onApplySuggestion={handleApplySuggestion}
    />
  ) : null;
  /** The project's text files as they are now, active file included (for comparing versions). */
  const { projectFiles } = project;
  const currentProjectText = useCallback(
    () => projectFiles.map((file) => ({ path: file.path, content: resolveFileContent(file.path) })),
    [projectFiles, resolveFileContent],
  );

  const { assets: projectAssets } = project;
  const getCompletionSource = useCallback(
    (): CompletionSource => ({
      files: currentProjectText(),
      activeFile: currentFile,
      images: projectAssets.map((asset) => asset.name).filter(isImageAssetFile),
    }),
    [currentProjectText, currentFile, projectAssets],
  );

  const { revealInFile } = latexWs;
  const search = useProjectSearch({
    locale,
    activeFile: currentFile,
    canEdit: project.canEdit,
    currentFiles: currentProjectText,
    onReveal: revealInFile,
    proposeLocalEdits,
  });
  const { show: showSearch } = search;
  const handleOpenSearch = useCallback(() => {
    const ta = visibleLatexTextarea();
    showSearch(ta ? ta.value.slice(ta.selectionStart, ta.selectionEnd) : "");
  }, [showSearch]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (event.key.toLowerCase() !== "f" || isOtherEditableTarget(event.target)) return;
      event.preventDefault();
      handleOpenSearch();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleOpenSearch]);

  const canOpenProblem = useCallback(
    (problem: CompileProblem) =>
      Boolean(problem.line) && projectFiles.some((file) => file.path === problem.file),
    [projectFiles],
  );
  const handleOpenProblem = useCallback(
    (problem: CompileProblem) => {
      if (problem.file && problem.line) revealInFile(problem.file, problem.line);
    },
    [revealInFile],
  );

  /**
   * Restore a version: every file whose text differs becomes a whole-file pending edit, reviewed
   * and accepted like any other change. The text now is saved as a version first, so a restore can
   * itself be undone. Files deleted since the version are reported, not recreated.
   */
  const handleRestoreVersion = useCallback(
    async (version: SnapshotDetail, label: string) => {
      const copy = historyCopy(locale);
      if (!projectId) return;
      const paths = new Set(projectFiles.map((file) => file.path));
      const missing: string[] = [];
      const edits: PendingEdit[] = [];
      for (const file of version.files) {
        if (!paths.has(file.path)) {
          missing.push(file.path);
          continue;
        }
        const current = resolveFileContent(file.path);
        if (current === file.content) continue;
        edits.push({
          id: `restore-${version.id}-${file.path}`,
          file: file.path,
          section: copy.restoreSection,
          applyMode: "document",
          originalText: current,
          replacementText: file.content,
          description: copy.restoreDescription(label),
          flags: [],
          accepted: false,
          sourceFingerprint: contentFingerprint(current),
        });
      }
      const missingNote = missing.length ? copy.restoreMissing(missing.join(", ")) : undefined;
      if (!edits.length) {
        toast.info(copy.restoreNothing, { description: missingNote });
        return;
      }
      try {
        await saveSnapshot(projectId, copy.beforeRestore(label));
      } catch {
        // Not fatal: the restore is still reviewed edit by edit, and the next save checkpoints.
        toast.warning(historyCopy(locale).failed);
      }
      proposeLocalEdits(edits);
      if (!edits.some((edit) => edit.file === currentFile)) switchActiveFile(edits[0]!.file);
      toast.success(copy.restoreQueued(edits.length), { description: missingNote });
    },
    [
      locale,
      projectId,
      projectFiles,
      resolveFileContent,
      proposeLocalEdits,
      currentFile,
      switchActiveFile,
    ],
  );

  const historyPanel = projectId ? (
    <HistoryPanel
      paperId={projectId}
      currentFiles={currentProjectText}
      onRestore={handleRestoreVersion}
    />
  ) : null;

  const commentsLabel = comments.openCount
    ? collabText.comments.tabCount(comments.openCount)
    : collabText.comments.tab;
  const handleToggleTools = useCallback(() => setToolsOpen((v) => !v), [setToolsOpen]);
  const handleCloseTools = useCallback(() => setToolsOpen(false), [setToolsOpen]);
  const handleOpenShare = useCallback(() => setShareOpen(true), []);
  const handleOpenExport = useCallback(() => setExportOpen(true), []);
  const handleOpenDefense = useMemo(
    () => (projectId ? () => void navigate({ to: "/defense", search: { projectId } }) : undefined),
    [navigate, projectId],
  );
  const pdfPreviewProps = useMemo(
    () => ({
      pdfData: latexWs.pdfData,
      isCompiling: latexWs.isCompiling,
      compileError: latexWs.compileError,
      compileWarning: latexWs.compileWarning,
      compileLog: latexWs.compileLog,
      compileProblems: latexWs.compileProblems,
      canOpenProblem,
      onOpenProblem: handleOpenProblem,
      synctexBase64: latexWs.synctexBase64,
      pdfBase64: latexWs.pdfBase64,
      mainFile: project.mainFile,
      compiler: project.compiler,
      onSynctexHit: latexWs.handleSynctexHit,
      onCompile: () => void latexWs.handleCompile(),
      onAskDicoFix: latexWs.canAskDicoFixCompile ? handleAskDicoFixCompile : undefined,
      compileCacheId: projectId,
      projectName: project.projectName,
      latexSource: project.mainLatexSource,
    }),
    [
      latexWs,
      projectId,
      project.mainFile,
      project.compiler,
      project.projectName,
      project.mainLatexSource,
      handleAskDicoFixCompile,
      canOpenProblem,
      handleOpenProblem,
    ],
  );

  const toolsPanelBindings = useMemo(
    () => ({
      ...tools.toolsPanelProps,
      logicAuditScopeHint,
      logicAuditProgressDetail: auditInProgress
        ? formatLogicAuditProgress(chatStreamProgress)
        : null,
      preflightReport: preflight.report,
      preflightLoading: preflight.loading,
      preflightError: preflight.error,
      preflightProfile: preflight.profile,
      onPreflightProfileChange: preflight.setProfile,
      onRunPreflight: preflight.runPreflight,
      onJumpToPreflightFinding: preflight.jumpToFinding,
      canJumpToPreflightFinding: preflight.canJumpToFinding,
      preflightPageCount: preflight.measuredPageCount,
      preflightHasPdf: preflight.hasPdf,
      projectFiles: project.projectFiles,
      mainFile: project.mainFile,
      projectAssets: project.assets,
      projectName: project.projectName,
      targetVenue,
      onTargetVenueChange: handleTargetVenueChange,
      researchSnapshot,
      onResearchSnapshotChange: handleResearchSnapshotChange,
    }),
    [
      researchSnapshot,
      handleResearchSnapshotChange,
      targetVenue,
      handleTargetVenueChange,
      tools.toolsPanelProps,
      auditInProgress,
      chatStreamProgress,
      logicAuditScopeHint,
      preflight.report,
      preflight.loading,
      preflight.error,
      preflight.profile,
      preflight.setProfile,
      preflight.runPreflight,
      preflight.jumpToFinding,
      preflight.canJumpToFinding,
      preflight.measuredPageCount,
      preflight.hasPdf,
      project.projectFiles,
      project.mainFile,
      project.assets,
      project.projectName,
    ],
  );

  return (
    <div className="editor-shell flex h-[100dvh] w-full flex-col overflow-hidden bg-background text-foreground">
      {project.uploadStatus && (
        <div className="upload-blocking-overlay">
          <div className="upload-blocking-card">
            <p className="upload-blocking-msg">{project.uploadStatus}</p>
            <div
              className="upload-progress-track"
              role="progressbar"
              aria-label={project.uploadStatus}
            >
              <div className="upload-progress-bar" />
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={leaveBlocker.status === "blocked"}
        onOpenChange={(open) => {
          if (!open) leaveBlocker.reset?.();
        }}
        title={shellCopy.unsavedLeave.title}
        description={shellCopy.unsavedLeave.body}
        confirmLabel={shellCopy.unsavedLeave.leave}
        cancelLabel={shellCopy.unsavedLeave.stay}
        destructive
        onConfirm={() => leaveBlocker.proceed?.()}
      />
      {project.bootState === "error" && (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
          <p className="font-serif-body text-lg font-semibold">{shellCopy.bootError.title}</p>
          <p className="max-w-md text-sm text-muted-foreground">{project.bootError}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={project.retryBootLoad}
              className="rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-muted"
            >
              {shellCopy.bootError.retry}
            </button>
            <Link
              to="/projects"
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              {shellCopy.bootError.backToProjects}
            </Link>
          </div>
        </div>
      )}
      {project.bootState !== "error" && project.showSplash && (
        <EditorEntrySplash
          exiting={project.splashPhase === "exiting"}
          label={project.bootState === "loading" ? shell.loadingProject : shell.openingEditor}
        />
      )}
      {project.bootState !== "error" && project.showEditor && (
        <div
          className={`flex min-h-0 flex-1 flex-col overflow-hidden${
            project.showSplash ? " invisible" : ""
          }`}
        >
          <EdicoMasthead
            integrityStrictness={project.integrityStrictness}
            onOpenPalette={() => setPaletteOpen(true)}
            className="hidden md:flex"
          />
          <MobileHeader
            projectName={project.projectName}
            onOpenPalette={() => setPaletteOpen(true)}
            onUpload={() => project.fileInputRef.current?.click()}
            onExport={() => setExportOpen(true)}
            exportEnabled={Boolean(latexWs.pdfData)}
            presence={<CollabPresence status={project.collabStatus} peers={project.collabPeers} />}
          />
          <MobileTabBar tab={mobileTab} onChange={setMobileTab} />

          <input
            ref={project.zipInputRef}
            type="file"
            accept=".zip,application/zip"
            className="hidden"
            onChange={project.handleZipImport}
          />
          <input
            ref={project.fileInputRef}
            type="file"
            accept=".tex,.latex,.png,.jpg,.jpeg,.gif,.webp,.svg,.pdf,.eps,.cls,.bst,.sty,.bib"
            multiple
            className="hidden"
            onChange={project.handleUpload}
          />
          <input
            ref={project.folderInputRef}
            type="file"
            multiple
            className="hidden"
            {...({ webkitdirectory: "", directory: "" } as InputHTMLAttributes<HTMLInputElement>)}
            onChange={project.handleUpload}
          />
          <input
            ref={project.assetInputRef}
            type="file"
            accept=".png,.jpg,.jpeg,.gif,.webp,.svg,.pdf,.eps,.cls,.bst,.sty,.bib"
            multiple
            className="hidden"
            onChange={project.handleAssetUpload}
          />

          <div className="hidden md:flex flex-1 min-h-0 overflow-hidden">
            <LeftSidebar
              projectName={project.projectName}
              outlineLatex={project.mainLatexSource}
              highlightLine={latexWs.highlightLine}
              onRenameProject={project.handleRenameProject}
              onOutlineJump={latexWs.jumpToOutlineLine}
              files={project.projectFiles}
              activeFile={project.activeFile}
              mainFile={project.mainFile}
              assets={project.assets}
              tab={sidebarTab}
              onTabChange={setSidebarTab}
              expanded={sidebarExpanded}
              onExpandedChange={handleSidebarExpandedChange}
              onSelectFile={openProjectFile}
              onUpload={handleUploadClick}
              onUploadFolder={handleUploadFolderClick}
              onUploadZip={handleUploadZipClick}
              onUploadAsset={handleUploadAssetClick}
              isDirty={project.isDirty}
              activity={fileActivity}
              chatThreads={chatThreads}
              activeChatId={activeChatId}
              onNewChat={handleNewChat}
              onSwitchChat={handleSwitchChat}
              onRenameChat={handleRenameChat}
              onDeleteChat={handleDeleteChat}
            />
            <EditorDesktopPanels
              center={
                <AskContext.Provider value={ask}>
                  <CenterPanel
                    latex={project.latex}
                    activeFile={project.activeFile}
                    activeAsset={project.activeAsset}
                    viewingAsset={project.viewingAsset}
                    highlightLine={latexWs.highlightLine}
                    synctexHighlight={latexWs.synctexHighlight}
                    editorRef={latexEditorRef}
                    onLatexChange={project.setLatex}
                    onSelectionChange={setSelection}
                    onSelectionContextChange={handleSelectionContextChange}
                    selectionPick={selectionPick}
                    onAddSelectionToChat={handleAddSelectionToChat}
                    onQuickEditSelection={handleQuickEditSelection}
                    onCiteSelection={project.canEdit ? handleCiteSelection : undefined}
                    onCommentSelection={canCommentSelection ? handleCommentSelection : undefined}
                    commentLabel={collabText.comments.toolbar}
                    commentTitle={collabText.comments.toolbarTitle}
                    editorMarks={editorMarks}
                    collabStatus={project.collabStatus}
                    collabPeers={project.collabPeers}
                    readOnlyRole={readOnlyRole}
                    onDismissSelectionToolbar={handleDismissSelectionToolbar}
                    onQuickEditRequest={openQuickEditFromPick}
                    chatOpen={chatOpen}
                    toolsOpen={tools.toolsOpen}
                    onToggleTools={handleToggleTools}
                    onInsertTable={project.canEdit ? handleOpenTable : undefined}
                    onOpenSearch={handleOpenSearch}
                    searchPanel={<ProjectSearchPanel search={search} />}
                    getCompletionSource={getCompletionSource}
                    onShare={handleOpenShare}
                    onExport={handleOpenExport}
                    onDefense={handleOpenDefense}
                    exportEnabled={Boolean(latexWs.pdfData)}
                    shareEnabled={Boolean(project.shareStatus?.enabled)}
                    pendingEdits={pendingEdits}
                    activeEditId={activeEditId}
                    onSelectEdit={setActiveEditId}
                    onAcceptEdit={handleAcceptEdit}
                    onRejectEdit={handleRejectEdit}
                    onAcceptAllEdits={handleAcceptAllEdits}
                    onRejectAllEdits={handleRejectAllEdits}
                    mainFile={project.mainFile}
                    resolveFileContent={resolveFileContent}
                    {...chatProps}
                  />
                </AskContext.Provider>
              }
              right={
                tools.toolsOpen ? (
                  <ToolsPanel
                    latex={project.mainLatexSource}
                    projectId={projectId ?? ""}
                    autoCompile={project.autoCompile}
                    onAutoCompileChange={project.setAutoCompile}
                    onRunLogicAudit={runLogicAuditFromPanel}
                    logicAuditLoading={auditInProgress}
                    logicAuditSectionProgress={auditSectionProgress}
                    onCancelLogicAudit={handleStopChat}
                    onClose={handleCloseTools}
                    {...toolsPanelBindings}
                    commentsPanel={commentsPanel}
                    historyPanel={historyPanel}
                    compiledBbl={latexWs.compiledBbl}
                    commentsLabel={commentsLabel}
                  />
                ) : (
                  <PanelErrorBoundary
                    panel="pdf"
                    resetKeys={[latexWs.pdfData]}
                    fallbackClassName="h-full"
                  >
                    <PdfPreviewPanel {...pdfPreviewProps} onCompilerChange={handleCompilerChange} />
                  </PanelErrorBoundary>
                )
              }
            />
          </div>

          <div className="flex md:hidden flex-1 min-h-0 flex-col overflow-hidden">
            {mobileTab === "files" && (
              <MobileFilesPanel
                projectName={project.projectName}
                outlineLatex={project.mainLatexSource}
                highlightLine={latexWs.highlightLine}
                onRenameProject={project.handleRenameProject}
                onOutlineJump={latexWs.jumpToOutlineLine}
                files={project.projectFiles}
                activeFile={project.activeFile}
                mainFile={project.mainFile}
                assets={project.assets}
                onSelectFile={openProjectFile}
                onUpload={() => project.fileInputRef.current?.click()}
                onUploadFolder={() => project.folderInputRef.current?.click()}
                onUploadZip={() => project.zipInputRef.current?.click()}
                isDirty={project.isDirty}
                activity={fileActivity}
                chatThreads={chatThreads}
                activeChatId={activeChatId}
                onNewChat={handleNewChat}
                onSwitchChat={(id) => {
                  handleSwitchChat(id);
                  setMobileChatOpen(true);
                }}
                onRenameChat={handleRenameChat}
                onDeleteChat={handleDeleteChat}
              />
            )}
            {mobileTab === "editor" && (
              <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
                <ProjectSearchPanel search={search} />
                {project.viewingAsset ? (
                  project.activeAsset ? (
                    <ProjectAssetPreview path={project.activeFile} asset={project.activeAsset} />
                  ) : (
                    <div className="project-asset-preview-missing p-6 text-sm text-muted-foreground">
                      {editorCopy(locale).assetPreview.missing}
                    </div>
                  )
                ) : (
                  <>
                    <LatexEditor
                      editorRef={latexEditorRef}
                      readOnly={!project.canEdit}
                      latex={project.latex}
                      onLatexChange={project.setLatex}
                      onSelectionChange={setSelection}
                      onSelectionContextChange={handleSelectionContextChange}
                      onQuickEditRequest={openQuickEditFromPick}
                      fullHeight
                      highlightLine={latexWs.highlightLine}
                      synctexHighlight={latexWs.synctexHighlight}
                      inlineSuggestion={inlineSuggestion}
                      marks={editorMarks}
                      getCompletionSource={getCompletionSource}
                    />
                    {readOnlyRole ? (
                      <p
                        className="absolute right-3 top-2 z-10 rounded-full border border-border bg-card/95 px-2.5 py-1 text-[11px] text-muted-foreground shadow-sm"
                        role="status"
                      >
                        {t.collab.readOnly[readOnlyRole]}
                      </p>
                    ) : null}
                    {selectionPick && (!readOnlyRole || canCommentSelection) && (
                      <EditorSelectionToolbar
                        context={selectionPick.context}
                        anchor={selectionPick.anchor}
                        copy={t.selectionToolbar}
                        onAskSelection={readOnlyRole ? undefined : handleAddSelectionToChat}
                        onEditSelection={readOnlyRole ? undefined : handleQuickEditSelection}
                        onCommentSelection={
                          canCommentSelection ? handleCommentSelection : undefined
                        }
                        commentLabel={collabText.comments.toolbar}
                        commentTitle={collabText.comments.toolbarTitle}
                        onDismiss={() => setSelectionPick(null)}
                      />
                    )}
                    {readOnlyRole ? null : pendingEdits?.length ? (
                      <PendingEditsPanel
                        pendingEdits={pendingEdits}
                        activeEditId={activeEditId}
                        mainFile={project.mainFile}
                        resolveFileContent={resolveFileContent}
                        onSelectEdit={setActiveEditId}
                        onAcceptEdit={handleAcceptEdit}
                        onRejectEdit={handleRejectEdit}
                        onAcceptAll={handleAcceptAllEdits}
                        onRejectAll={handleRejectAllEdits}
                      />
                    ) : pendingSuggestion ? (
                      <SuggestionPanel
                        originalText={pendingSuggestion.originalText}
                        suggestion={pendingSuggestion.suggestion}
                        diff={pendingSuggestion.diff}
                        flags={pendingSuggestion.flags}
                        applyMode={pendingSuggestion.applyMode}
                        onAccept={handleAcceptSuggestion}
                        onReject={handleRejectSuggestion}
                      />
                    ) : null}
                  </>
                )}
              </div>
            )}
            {mobileTab === "preview" && (
              <PanelErrorBoundary
                panel="pdf"
                resetKeys={[latexWs.pdfData]}
                fallbackClassName="flex-1"
              >
                <PdfPreviewPanel
                  {...pdfPreviewProps}
                  onCompilerChange={handleCompilerChange}
                  mobile
                />
              </PanelErrorBoundary>
            )}
          </div>

          <MobileBottomBar
            activeFile={project.activeFile}
            onOpenFiles={() => setMobileTab("files")}
            onOpenTools={() => setMobileToolsOpen(true)}
            onOpenSearch={() => {
              setMobileTab("editor");
              handleOpenSearch();
            }}
            onOpenChat={() => setMobileChatOpen(true)}
            isDirty={project.isDirty}
          />
          {mobileChatOpen && (
            <AskContext.Provider value={ask}>
              <MobileChatSheet onClose={() => setMobileChatOpen(false)} {...chatProps} />
            </AskContext.Provider>
          )}
          {mobileToolsOpen && projectId && (
            <MobileToolsSheet
              onClose={() => setMobileToolsOpen(false)}
              latex={project.mainLatexSource}
              projectId={projectId}
              autoCompile={project.autoCompile}
              onAutoCompileChange={project.setAutoCompile}
              onRunLogicAudit={runLogicAuditFromPanel}
              logicAuditLoading={auditInProgress}
              logicAuditSectionProgress={auditSectionProgress}
              onCancelLogicAudit={handleStopChat}
              {...toolsPanelBindings}
              commentsPanel={commentsPanel}
              historyPanel={historyPanel}
              compiledBbl={latexWs.compiledBbl}
              commentsLabel={commentsLabel}
            />
          )}

          <StatusBar lineCount={statusLineCount} className="hidden md:flex" />
          {projectId ? (
            <ShareLinkDialog
              open={shareOpen}
              onOpenChange={setShareOpen}
              paperId={projectId}
              onStatusChange={project.setShareStatus}
              role={project.paperRole}
              onLeft={() => navigate({ to: "/projects" })}
            />
          ) : null}
          <PaperScoreDownloadDialog
            open={exportOpen}
            onOpenChange={setExportOpen}
            projectName={project.projectName}
            latex={project.mainLatexSource}
            pdfData={latexWs.pdfData}
            citationResults={toolsPanelBindings.citationResults}
            paperId={projectId}
            preflightReport={preflight.report}
            preflightLoading={preflight.loading}
            preflightError={preflight.error}
            onRunPreflight={preflight.runPreflight}
            projectFiles={project.projectFiles}
            mainFile={project.mainFile}
            {...tools.exportDialogProps}
          />
          <EditorOnboardingDialog open={onboardingOpen} onOpenChange={setOnboardingOpen} />
          <InsertTableDialog
            open={tableOpen}
            onOpenChange={setTableOpen}
            onInsert={handleInsertTable}
          />
          <CommandPalette
            open={paletteOpen}
            onOpenChange={setPaletteOpen}
            editor={{
              project,
              workspace: latexWs,
              tools,
              chat,
              comments,
              hasModel: providersState.providers.length > 0,
              textarea: visibleLatexTextarea,
              source: getCompletionSource,
              openFile: openProjectFile,
              find: showSearch,
              findSelected: handleOpenSearch,
              save: handleSave,
              quickEdit: openQuickEditFromPick,
              insertTable: handleOpenTable,
              addImage: handleUploadAssetClick,
              fixCompile: handleAskDicoFixCompile,
              share: handleOpenShare,
              download: handleOpenExport,
              defense: handleOpenDefense,
              showTour: () => setOnboardingOpen(true),
              setMobileTab,
              setMobileToolsOpen,
              setMobileChatOpen,
            }}
          />
        </div>
      )}
    </div>
  );
}
