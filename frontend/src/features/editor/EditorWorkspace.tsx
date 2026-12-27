import type { TargetVenue } from "@/lib/api/research-api";
import type { CoverLetter } from "@/lib/cover-letter";
import type { ResearchSnapshot } from "@/lib/research";
import { citeTargetFromSelection } from "@/lib/cite-insert";
import { Link, useBlocker, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState, type InputHTMLAttributes } from "react";
import { flushSync } from "react-dom";

import { AskContext } from "@/components/ask-context";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EditorSelectionToolbar } from "@/components/editor-selection-toolbar";
import { ProjectAssetPreview } from "@/components/editor/project-asset-preview";
import { EditorEntrySplash } from "@/components/editor-entry-splash";
import { EditorDesktopPanels } from "@/components/editor-desktop-panels";
import { PanelErrorBoundary } from "@/components/panel-error-boundary";
import type { PdfPreviewView } from "@/components/pdf-preview-panel";
import { SuggestionPanel } from "@/components/suggestion-panel";
import { useLocale } from "@/components/locale-context";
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
import { loadsPackage, planPackageImport } from "@/lib/latex-packages";
import { lineAfter } from "@/lib/line-diff";
import { contentFingerprint } from "@/lib/pending-edit-utils";
import { tableCopy } from "@/lib/table-i18n";
import { spellingCopy } from "@/lib/spelling-i18n";
import { toggleSpelling } from "@/lib/spelling/preferences";
import { toast } from "sonner";
import { CollabPresence } from "@/components/editor/collab-presence";
import { ProjectFileDialogs, type FileRequest } from "@/components/editor/project-file-dialogs";
import { useComments } from "./state/useComments";
import { updatePaper } from "@/lib/api/papers-api";
import { commonCopy } from "@/lib/common-i18n";
import { editorCopy } from "@/lib/editor-i18n";
import { editorShellCopy } from "@/lib/editor-shell-i18n";
import { formatLogicAuditProgress } from "@/lib/logic-audit";
import type { EditorSelectionContext, SelectionAnchor } from "@/lib/editor-selection-anchor";
import {
  isImageAssetFile,
  isTexFile,
  type LatexCompiler,
  type ProjectFile,
} from "@/lib/project-store";
import type { EditingAction } from "@/lib/shortcut-keys";
import { projectPaths, type FileChange } from "@/lib/project-file-changes";
import { useLatestRef } from "@/lib/use-latest-ref";
import { caretAfterStep } from "@/lib/use-latex-history";
import { useStableCallback } from "@/lib/use-stable-callback";
import { useMediaQuery } from "@/hooks/use-media-query";
import { isOtherEditableTarget } from "@/lib/editable-target";
import { hasBlockingIntegrityFlags } from "@/lib/integrity-flags";
import type { EditorPlace, LatexCodeEditorHandle } from "@/components/latex-code-editor";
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
import {
  CommentsPanel,
  CoverLetterSection,
  EditorOnboardingDialog,
  HistoryPanel,
  PaperScoreDownloadDialog,
  PdfPreviewPanel,
  ShareLinkDialog,
  ToolsPanel,
  usePreloadedParts,
} from "./lazy-parts";
import type { MobileTab, PendingEdit } from "./types";
import { useAskActions } from "./state/useAskActions";
import { useEditorChat, type AcceptedEditState } from "./state/useEditorChat";
import { useEditorPreflight } from "./state/useEditorPreflight";
import { useEditorProject, type EditorProjectBootPayload } from "./state/useEditorProject";
import { useFigures } from "./state/useFigures";
import { useFileActions } from "./state/useFileActions";
import { keepDroppedFilesOut, takeChosenFiles } from "./lib/file-input";
import { visibleLatexTextarea } from "./lib/visible-textarea";
import { useEditorProviders } from "./state/useEditorProviders";
import { useEditorTools, type EditorToolsChatBridge } from "./state/useEditorTools";
import { useLatexWorkspace } from "./state/useLatexWorkspace";
import { useLineWrapKeys } from "./state/useLineWrapKeys";
import { useSpelling } from "./state/useSpelling";
import { useSpellingKeys } from "./state/useSpellingKeys";
import { usePdfJumps } from "./state/usePdfJumps";
import { useProjectSearch } from "./state/useProjectSearch";
import { useProposalKeys } from "./state/useProposalKeys";
import { ProjectSearchPanel } from "./components/ProjectSearchPanel";

/** Pending edits made from a comment's suggestion: `<prefix><thread id>`. */
const SUGGESTION_EDIT_PREFIX = "comment-suggestion-";

/** What "New file" in the command palette asks for. */
const NEW_FILE: FileRequest = { kind: "create", folder: "" };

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
  /** Only the layout in use is mounted; the breakpoint is Tailwind's `md`. */
  const isDesktop = useMediaQuery("(min-width: 768px)");

  const [sidebarTab, setSidebarTab] = useState<"files" | "chats">("files");
  const [sidebarExpanded, setSidebarExpanded] = useState(readSidebarExpanded);
  const [mobileTab, setMobileTab] = useState<MobileTab>("editor");
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  // The tools lie over the chat: a question asked from there would be written out of sight.
  const showMobileChat = useCallback(() => {
    setMobileToolsOpen(false);
    setMobileChatOpen(true);
  }, []);
  const [shareOpen, setShareOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [newFileOpen, setNewFileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const onboardingScheduledRef = useRef(false);
  const [selection, setSelection] = useState("");
  const [selectionPick, setSelectionPick] = useState<{
    context: EditorSelectionContext;
    anchor: SelectionAnchor;
  } | null>(null);
  const [bootAudit, setBootAudit] = useState<EditorProjectBootPayload | null>(null);

  const latexEditorRef = useRef<LatexCodeEditorHandle>(null);
  const editorPlaceRef = useRef<EditorPlace | null>(null);
  const pdfViewRef = useRef<PdfPreviewView | null>(null);
  const resetCompileCacheRef = useRef<() => void>(() => {});
  const followFileChangesRef = useRef<(changes: FileChange[]) => void>(() => {});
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
    onRemoteMoves: useCallback(
      (changes: FileChange[]) => followFileChangesRef.current(changes),
      [],
    ),
  });

  // The project's version saves the text being left, so it changes with every key.
  const switchActiveFile = useStableCallback(project.switchActiveFile);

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
    switchActiveFile,
    latexEditorRef,
    synctexHighlightMs: project.synctexHighlightMs,
    setMobileTab,
    compileAfterEditOk: t.chatStream.compileAfterEditOk,
    compileAfterEditFail: t.chatStream.compileAfterEditFail,
  });

  resetCompileCacheRef.current = latexWs.resetCompileCache;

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
    integrityStrictness: project.integrityStrictness,
    llmProvider: providersState.llmProvider,
    llmModel: providersState.llmModel,
    providers: providersState.providers,
    switchActiveFile,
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

  // The letter to the editor: the paper's copy until it is changed here.
  const [coverLetterChoice, setCoverLetterChoice] = useState<{
    projectId: string;
    letter: CoverLetter;
  } | null>(null);
  const coverLetter =
    coverLetterChoice && coverLetterChoice.projectId === projectId
      ? coverLetterChoice.letter
      : (bootAudit?.coverLetter ?? null);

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
    projectFiles: project.projectFiles,
    switchActiveFile,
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

  /** Undo or redo, then go to what it changed: the browser leaves the caret at the end of the text. */
  const stepThroughHistory = (step: () => void) => {
    const ta = visibleLatexTextarea();
    if (!ta) return step();
    const { value: before, selectionEnd } = ta;
    flushSync(step);
    const caret = caretAfterStep(before, ta.value, selectionEnd);
    if (caret !== null) latexEditorRef.current?.moveCaret(caret);
  };
  const undo = useStableCallback(() => stepThroughHistory(project.undo));
  const redo = useStableCallback(() => stepThroughHistory(project.redo));

  const chat = useEditorChat({
    projectId,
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
    undo,
    redo,
    canUndo: project.canUndo,
    canRedo: project.canRedo,
    recordNow: project.recordNow,
    setProjectFiles: project.setProjectFiles,
    refreshRevisions: tools.refreshRevisions,
    scheduleCompile: latexWs.scheduleCompile,
    compileNow: latexWs.handleCompile,
    onCompileAfterEdit: latexWs.markCompileAfterEdit,
    onAfterEditAccepted: handleAfterEditAccepted,
    showMobileChat,
    scoreAuditLoading: tools.scoreAuditLoading,
    liveEditing: project.collabLive,
    sideEffects: tools.chatSideEffects,
  });

  // Live editing: pending AI edits follow their passage while anyone types (design §7.1).
  const { subscribeCollabText } = project;
  const { rebasePending } = chat;
  followFileChangesRef.current = chat.followFileChanges;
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
    openFile: switchActiveFile,
  };

  const { viewingAsset, setCompiler: setProjectCompiler } = project;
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
  const hasUnsavedChangesRef = useLatestRef(
    project.bootState === "ready" && project.saveState !== "saved",
  );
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

  const handleSave = useStableCallback(() => {
    if (!projectId) return;
    persistActiveThreadNow();
    project.persistProjectFiles({ immediate: true });
    if (project.autoCompile) latexWs.scheduleCompile();
  });

  usePreloadedParts(project.bootState === "ready" && !project.showSplash);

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

  // Only typing starts this timer. A save that failed is sent again by useContentSaves: were
  // `handleSave` a dependency, every save would start the next one.
  const handleSaveRef = useLatestRef(handleSave);
  useEffect(() => {
    if (project.bootState !== "ready" || !projectId || !project.autoSave || !project.isDirty) {
      return;
    }
    const timer = window.setTimeout(() => handleSaveRef.current(), 2500);
    return () => window.clearTimeout(timer);
  }, [
    project.bootState,
    projectId,
    project.autoSave,
    project.isDirty,
    project.latex,
    handleSaveRef,
  ]);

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
      // Nobody sees what an undo changes while an image covers the text.
      if (viewingAsset) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSave, undo, redo, viewingAsset]);

  const openProjectFile = useCallback(
    (path: string) => {
      switchActiveFile(path);
      if (isImageAssetFile(path)) {
        setMobileTab("editor");
      }
    },
    [switchActiveFile],
  );

  // The outline is the main file's, whichever file is open.
  const { mainFile } = project;
  const { jumpToOutlineLine } = latexWs;
  const handleOutlineJump = useCallback(
    (line: number) => {
      switchActiveFile(mainFile);
      jumpToOutlineLine(line);
    },
    [mainFile, switchActiveFile, jumpToOutlineLine],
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

  const handleFormat = useCallback((action: EditingAction) => {
    latexEditorRef.current?.format(action);
  }, []);

  const handleAddSelectionToChat = useCallback(() => {
    if (!selectionPick) return;
    setChatSelectionContext(selectionPick.context);
    setSelection(selectionPick.context.text);
    setChatComposerMode("normal");
    openChatPanel();
    setSelectionPick(null);
  }, [selectionPick, openChatPanel, setChatSelectionContext, setChatComposerMode]);

  const handleCiteSelection = useStableCallback(() => {
    if (!selectionPick) return;
    const target = citeTargetFromSelection(
      project.latex,
      project.activeFile,
      selectionPick.context.start,
      selectionPick.context.end,
    );
    if (target) tools.openCite(target);
    setSelectionPick(null);
  });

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
    resolveFileContent,
    revealInFile: latexWs.revealInFile,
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
    showEditor: () => setMobileChatOpen(false),
  });

  const handleQuickEditSelection = useCallback(() => {
    if (!selectionPick) return;
    openQuickEditFromPick(selectionPick);
  }, [selectionPick, openQuickEditFromPick]);

  const handleAskDicoFixCompile = useStableCallback(() => {
    if (!latexWs.compileError || !latexWs.canAskDicoFixCompile) return;
    setChatComposerMode("quick-edit");
    setChatSelectionContext(null);
    setSelection("");
    setChatInput(shellCopy.fixCompilePrompt(latexWs.compileError.slice(0, 1500)));
    if (latexWs.compileErrorLine) {
      latexWs.setHighlightLine(latexWs.compileErrorLine);
    }
    openChatPanel();
  });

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
  const { fileInputRef, folderInputRef, zipInputRef } = project;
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
    if (isDesktop) setToolsOpen(true);
    else setMobileToolsOpen(true);
    setSelectionPick(null);
  }, [selectionPick, project.activeFile, isDesktop, setCommentDraft, setToolsOpen, setToolsTab]);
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

  const { activeFile: currentFile, latex: currentLatex } = project;
  const handleJumpToComment = useStableCallback(
    (thread: { file: string }, range: { start: number; end: number } | null) => {
      if (thread.file !== currentFile || viewingAsset) {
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
  );

  /** Draw a proposed change in the editor; one for another file opens that file. */
  const showProposedFile = useStableCallback((path: string | undefined) => {
    const file = path || project.mainFile;
    if (!isDesktop) setMobileTab("editor");
    const exists = project.projectFiles.some((f) => f.path === file);
    if (exists && (file !== currentFile || viewingAsset)) switchActiveFile(file);
  });
  const handleSelectEdit = useStableCallback((id: string) => {
    setActiveEditId(id);
    showProposedFile(pendingEdits?.find((edit) => edit.id === id)?.file);
  });
  const proposedEdit =
    pendingEdits?.find((edit) => edit.id === activeEditId) ?? pendingEdits?.[0] ?? null;
  const proposed = proposedEdit ?? pendingSuggestion;
  useProposalKeys(
    proposed && !readOnlyRole
      ? {
          onScreen:
            (proposed.file || project.mainFile) === currentFile &&
            !viewingAsset &&
            (isDesktop || mobileTab === "editor"),
          blocked: hasBlockingIntegrityFlags(proposed.flags),
          show: () => showProposedFile(proposed.file),
          accept: () =>
            proposedEdit ? handleAcceptEdit(proposedEdit.id) : handleAcceptSuggestion(),
          reject: () =>
            proposedEdit ? handleRejectEdit(proposedEdit.id) : handleRejectSuggestion(),
        }
      : null,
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
  const handleInsertTable = useStableCallback(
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
        booktabs && !loadsPackage(mainContent, "booktabs")
          ? planPackageImport(mainContent, "booktabs")
          : null;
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
            description: `${description}, ${copy.booktabsDescription}`,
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
  );

  /**
   * Apply a comment's suggested text: the passage it quotes, found where it is now (its anchors
   * while live, else the quote), becomes a pending edit behind Accept/Reject. A passage that no
   * longer reads as quoted is not touched.
   */
  const { setResolved: setCommentResolved } = comments;
  const { resolveCollabAnchor, collabLive } = project;
  const handleApplySuggestion = useStableCallback((thread: CommentThread) => {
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
  });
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

  const showText = useStableCallback(() => {
    setMobileTab("editor");
    if (project.viewingAsset) switchActiveFile(currentFile);
  });
  const figures = useFigures({
    locale,
    canEdit: project.canEdit,
    activeFile: currentFile,
    latex: currentLatex,
    mainFile: project.mainFile,
    assets: project.assets,
    currentFiles: currentProjectText,
    uploadAssets: project.uploadAssets,
    uploadFiles: project.uploadFiles,
    writeText: project.writeStep,
    proposeLocalEdits,
    showText,
    editorRef: latexEditorRef,
    placeRef: editorPlaceRef,
  });
  const { insertFromProject: insertImages } = figures;
  const uploadFiles = useStableCallback((files: File[], folder?: string) => {
    void project.uploadFiles(files, { folder, insertImages });
  });
  const imageInputRef = useRef<HTMLInputElement>(null);
  const handleInsertImage = useStableCallback(() => {
    if (figures.canInsertHere()) imageInputRef.current?.click();
  });
  useEffect(() => keepDroppedFilesOut(window), []);

  const { changeFiles } = project;
  const fileActions = useFileActions({
    paperId: projectId,
    locale,
    canEdit: project.canEdit,
    shared: project.paperShared,
    mainFile: project.mainFile,
    activeFile: currentFile,
    assets: project.assets,
    currentFiles: currentProjectText,
    changeFiles,
    pendingEdits: chat.pendingEdits,
    followFileChanges: chat.followFileChanges,
    proposeLocalEdits,
    showEditor: useCallback(() => setMobileTab("editor"), []),
    uploadFiles,
    insertImages,
  });
  const getCompletionSource = useStableCallback((): CompletionSource => ({
    files: currentProjectText(),
    activeFile: currentFile,
    images: project.assets.map((asset) => asset.name).filter(isImageAssetFile),
  }));

  const { revealInFile } = latexWs;
  const search = useProjectSearch({
    locale,
    activeFile: currentFile,
    canEdit: project.canEdit,
    currentFiles: currentProjectText,
    onReveal: revealInFile,
    proposeLocalEdits,
  });
  const searchPanel = search.open ? <ProjectSearchPanel search={search} /> : null;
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
   * itself be undone. A file deleted since then comes back right away: it replaces nothing.
   */
  const handleRestoreVersion = useStableCallback(async (version: SnapshotDetail, label: string) => {
    const copy = historyCopy(locale);
    if (!projectId) return;
    const paths = new Set(projectFiles.map((file) => file.path));
    const deleted: ProjectFile[] = [];
    const edits: PendingEdit[] = [];
    for (const file of version.files) {
      if (!paths.has(file.path)) {
        deleted.push({ path: file.path, content: file.content });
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
    if (!edits.length && !deleted.length) {
      toast.info(copy.restoreNothing);
      return;
    }
    try {
      await saveSnapshot(projectId, copy.beforeRestore(label));
    } catch {
      // Not fatal: the restore is still reviewed edit by edit, and the next save checkpoints.
      toast.warning(historyCopy(locale).failed);
    }
    const recreated = copy.restoreRecreated(deleted.map((file) => file.path).join(", "));
    if (!edits.length) {
      changeFiles({ added: deleted });
      toast.success(recreated);
      return;
    }
    proposeLocalEdits(edits);
    const inOpenFile = edits.some((edit) => edit.file === currentFile);
    changeFiles({ added: deleted, open: inOpenFile ? currentFile : edits[0]!.file });
    toast.success(copy.restoreQueued(edits.length), {
      description: deleted.length ? recreated : undefined,
    });
  });

  const readProjectText = useStableCallback(currentProjectText);
  const historyPanel = useMemo(
    () =>
      projectId ? (
        <HistoryPanel
          paperId={projectId}
          currentFiles={readProjectText}
          onRestore={handleRestoreVersion}
        />
      ) : null,
    [projectId, readProjectText, handleRestoreVersion],
  );

  const coverLetterPanel = useMemo(
    () =>
      projectId && project.canEdit ? (
        <CoverLetterSection
          key={projectId}
          saved={coverLetter}
          onSave={(letter) => {
            setCoverLetterChoice({ projectId, letter });
            return updatePaper(projectId, { metadata: { cover_letter: letter } });
          }}
          venue={targetVenue}
          currentFiles={readProjectText}
          mainFile={project.mainFile}
          onAskDico={queueChatFollowUp}
        />
      ) : null,
    [
      projectId,
      project.canEdit,
      coverLetter,
      targetVenue,
      readProjectText,
      project.mainFile,
      queueChatFollowUp,
    ],
  );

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
  useLineWrapKeys();
  const { spelling, status: spellingStatus } = useSpelling({
    file: currentFile,
    latex: currentLatex,
    files: project.projectFiles,
    canEdit: project.canEdit && !project.viewingAsset,
  });
  const goToNextMisspelling = useStableCallback(() => {
    setMobileTab("editor");
    // On a phone the keyboard would cover the text.
    if (latexEditorRef.current?.nextMisspelling({ focus: isDesktop })) return;
    const reason = typeof spellingStatus === "number" ? "found" : (spellingStatus ?? "elsewhere");
    const { nothingToShow, turnOn } = spellingCopy(locale);
    toast.info(nothingToShow[reason], {
      action: reason === "off" ? { label: turnOn, onClick: () => toggleSpelling() } : undefined,
    });
  });
  useSpellingKeys(goToNextMisspelling);
  const { placeAsked, forgetPlaceAsked, showCaretInPdf, openClicked } = usePdfJumps({
    locale,
    compiled: latexWs.compiled,
    activeFile: currentFile,
    currentFiles: currentProjectText,
    caretLine: () => {
      const field = visibleLatexTextarea();
      const kept = editorPlaceRef.current;
      const [text, caret] = field
        ? [field.value, field.selectionStart]
        : [currentLatex, kept?.file === currentFile ? kept.selection[0] : null];
      if (caret === null) return null;
      // While a proposed edit is shown, the field has its lines too.
      return lineAfter(text, currentLatex, text.slice(0, caret).split("\n").length);
    },
    openSource: latexWs.openSource,
    showPdf: () => {
      setMobileToolsOpen(false);
      setMobileChatOpen(false);
      if (isDesktop) setToolsOpen(false);
      else setMobileTab("preview");
    },
  });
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
      compiler: project.compiler,
      onSourceClick: latexWs.compiled ? openClicked : undefined,
      onShowCaret: showCaretInPdf,
      placeAsked,
      onPlaceShown: forgetPlaceAsked,
      onCompile: latexWs.handleCompile,
      onAskDicoFix: latexWs.canAskDicoFixCompile ? handleAskDicoFixCompile : undefined,
      viewRef: pdfViewRef,
    }),
    [
      latexWs,
      project.compiler,
      openClicked,
      showCaretInPdf,
      placeAsked,
      forgetPlaceAsked,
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
          <p className="text-lg font-semibold">{shellCopy.bootError.title}</p>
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
            projectName={project.projectName}
            onRenameProject={project.handleRenameProject}
            integrityStrictness={project.integrityStrictness}
            onScore={handleOpenExport}
            scoreEnabled={Boolean(latexWs.pdfData)}
            onShare={handleOpenShare}
            shareEnabled={Boolean(project.shareStatus?.enabled)}
            onDefense={handleOpenDefense}
            presence={<CollabPresence status={project.collabStatus} peers={project.collabPeers} />}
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
            onChange={(event) => uploadFiles(takeChosenFiles(event.target))}
          />
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*,.pdf"
            multiple
            className="hidden"
            onChange={(event) => figures.insertChosen(takeChosenFiles(event.target))}
          />
          <input
            ref={project.folderInputRef}
            type="file"
            multiple
            className="hidden"
            {...({ webkitdirectory: "", directory: "" } as InputHTMLAttributes<HTMLInputElement>)}
            onChange={(event) => uploadFiles(takeChosenFiles(event.target))}
          />
          {isDesktop ? (
            <div className="flex flex-1 min-h-0 overflow-hidden">
              <LeftSidebar
                outlineLatex={project.mainLatexSource}
                highlightLine={latexWs.highlightLine}
                onOutlineJump={handleOutlineJump}
                files={project.projectFiles}
                activeFile={project.shownFile}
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
                isDirty={project.isDirty}
                activity={fileActivity}
                fileActions={fileActions}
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
                      activeFile={project.shownFile}
                      activeAsset={project.activeAsset}
                      viewingAsset={project.viewingAsset}
                      highlightLine={latexWs.highlightLine}
                      synctexHighlight={latexWs.synctexHighlight}
                      editorRef={latexEditorRef}
                      editorPlaceRef={editorPlaceRef}
                      onLatexChange={project.setLatex}
                      onSelectionChange={setSelection}
                      onSelectionContextChange={handleSelectionContextChange}
                      selectionPick={selectionPick}
                      onAddSelectionToChat={handleAddSelectionToChat}
                      onQuickEditSelection={handleQuickEditSelection}
                      onFormatSelection={isTexFile(project.activeFile) ? handleFormat : undefined}
                      onCiteSelection={project.canEdit ? handleCiteSelection : undefined}
                      onCommentSelection={canCommentSelection ? handleCommentSelection : undefined}
                      commentLabel={collabText.comments.toolbar}
                      commentTitle={collabText.comments.toolbarTitle}
                      editorMarks={editorMarks}
                      readOnlyRole={readOnlyRole}
                      onDismissSelectionToolbar={handleDismissSelectionToolbar}
                      onQuickEditRequest={openQuickEditFromPick}
                      chatOpen={chatOpen}
                      toolsOpen={tools.toolsOpen}
                      onToggleTools={handleToggleTools}
                      onInsertTable={project.canEdit ? handleOpenTable : undefined}
                      onInsertImage={project.canEdit ? handleInsertImage : undefined}
                      fileTarget={figures.target}
                      onOpenSearch={handleOpenSearch}
                      searchPanel={searchPanel}
                      getCompletionSource={getCompletionSource}
                      spelling={spelling}
                      pendingEdits={pendingEdits}
                      activeEditId={activeEditId}
                      onSelectEdit={handleSelectEdit}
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
                      coverLetterPanel={coverLetterPanel}
                      compiledBbl={latexWs.compiledBbl}
                      commentsLabel={commentsLabel}
                    />
                  ) : (
                    <PanelErrorBoundary
                      panel="pdf"
                      resetKeys={[latexWs.pdfData]}
                      fallbackClassName="h-full"
                    >
                      <PdfPreviewPanel
                        {...pdfPreviewProps}
                        onCompilerChange={handleCompilerChange}
                      />
                    </PanelErrorBoundary>
                  )
                }
              />
            </div>
          ) : (
            <div className="flex flex-1 min-h-0 flex-col overflow-hidden">
              {mobileTab === "files" && (
                <MobileFilesPanel
                  projectName={project.projectName}
                  outlineLatex={project.mainLatexSource}
                  highlightLine={latexWs.highlightLine}
                  onRenameProject={project.handleRenameProject}
                  onOutlineJump={handleOutlineJump}
                  files={project.projectFiles}
                  activeFile={project.shownFile}
                  mainFile={project.mainFile}
                  assets={project.assets}
                  onSelectFile={openProjectFile}
                  onUpload={() => project.fileInputRef.current?.click()}
                  onUploadFolder={() => project.folderInputRef.current?.click()}
                  onUploadZip={() => project.zipInputRef.current?.click()}
                  isDirty={project.isDirty}
                  activity={fileActivity}
                  fileActions={fileActions}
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
                  {searchPanel}
                  {project.viewingAsset ? (
                    project.activeAsset ? (
                      <ProjectAssetPreview path={project.shownFile} asset={project.activeAsset} />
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
                        file={project.activeFile}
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
                        spelling={spelling}
                        fileTarget={figures.target}
                        placeRef={editorPlaceRef}
                      />
                      {readOnlyRole ? (
                        <p
                          className="absolute right-3 top-2 z-10 rounded-full border border-border bg-card/95 px-2.5 py-1 text-xs text-muted-foreground shadow-sm"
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
                          onFormat={
                            readOnlyRole || !isTexFile(project.activeFile)
                              ? undefined
                              : handleFormat
                          }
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
                          onSelectEdit={handleSelectEdit}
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
          )}

          <MobileBottomBar
            activeFile={project.shownFile}
            onOpenFiles={() => setMobileTab("files")}
            onOpenTools={() => setMobileToolsOpen(true)}
            onOpenSearch={() => {
              setMobileTab("editor");
              handleOpenSearch();
            }}
            onOpenChat={() => setMobileChatOpen(true)}
            onUndo={mobileTab === "editor" && project.canEdit ? undo : undefined}
            canUndo={project.canUndo && !project.viewingAsset}
            isDirty={project.isDirty}
            saveState={project.saveState}
            onSave={handleSave}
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
              coverLetterPanel={coverLetterPanel}
              compiledBbl={latexWs.compiledBbl}
              commentsLabel={commentsLabel}
            />
          )}

          {isDesktop ? (
            <StatusBar
              saveState={project.saveState}
              onSave={handleSave}
              files={project.projectFiles}
              mainFile={project.mainFile}
              activeFile={project.activeFile}
              latex={project.latex}
              spelling={spellingStatus}
              onNextMisspelling={goToNextMisspelling}
            />
          ) : null}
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
          {fileActions && newFileOpen ? (
            <ProjectFileDialogs
              request={NEW_FILE}
              onClose={() => setNewFileOpen(false)}
              actions={fileActions}
              mainFile={project.mainFile}
              paths={projectPaths(project.projectFiles, project.assets)}
            />
          ) : null}
          <CommandPalette
            open={paletteOpen}
            onOpenChange={setPaletteOpen}
            editor={{
              project: { ...project, undo, redo },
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
              format: handleFormat,
              nextMisspelling: goToNextMisspelling,
              quickEdit: openQuickEditFromPick,
              insertTable: handleOpenTable,
              insertImage: handleInsertImage,
              newFile: () => setNewFileOpen(true),
              uploadFiles: handleUploadClick,
              showInPdf: () => void showCaretInPdf(),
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
