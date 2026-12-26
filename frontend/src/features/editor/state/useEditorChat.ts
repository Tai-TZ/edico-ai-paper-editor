import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { ChatMessage } from "@/components/chat-overlay";
import { editorCopy } from "@/lib/editor-i18n";
import {
  appendImportantFeedLine,
  applyAiState,
  CHAT_CONTENT_RESYNC_CODE,
  filterDisplaySteps,
  isImportantFeedEvent,
  isProgressNoiseActivity,
  isProgressNoiseStep,
  revisionAction,
  streamChat,
  type ChatAiStatePayload,
  type ChatResult,
  type LLMProvider,
  type LogicAuditReport,
  type ProviderInfo,
} from "@/lib/api/academic";
import { llmUserErrorMsg } from "@/lib/api/api-errors";
import {
  inferManuscriptEditTask,
  isCasualChatMessage,
  parseChatSlashCommand,
} from "@/lib/chat-commands";
import { answersFromPapers, DEFAULT_ASK_OPTIONS, type AskOptions } from "@/lib/ask";
import { buildConversationHistory } from "@/lib/chat-history";
import {
  finishChatStreamProgress,
  getChatStreamProgressSnapshot,
  pushChatStreamActivity,
  pushChatStreamState,
  resetChatStreamProgress,
  type ChatStreamProgressSnapshot,
} from "@/lib/chat-stream-progress";
import type { EditorSelectionContext } from "@/lib/editor-selection-anchor";
import { clampSelectionReplacement } from "@/lib/inline-suggestion";
import { pickFirstFreeModel } from "@/lib/llm-model-tier";
import { canApplyPendingEdit, contentFingerprint } from "@/lib/pending-edit-utils";
import { hasBlockingIntegrityFlags } from "@/lib/integrity-flags";
import { agentChatStreamTimeoutMs } from "@/lib/agent-chat-timeout";
import { parseLatexOutline } from "@/lib/latex-outline";
import { bibSource } from "@/lib/research";
import { buildEditRedoPrompt, type StructureSuggestion } from "@/lib/structure-suggestions";
import { logicAuditFingerprint } from "@/lib/paper-score-audit";
import type { ChatThread, ProjectFile, StoredChatMessage } from "@/lib/project-store";
import type { UiLanguage, ResearcherProfile } from "@/lib/researcher-profile";
import {
  listLogicAuditSectionOptions,
  logicAuditClientTimeoutMs,
  logicAuditTargetSectionCount,
  mergeLogicSectionReport,
  type LogicAuditMode,
  type LogicAuditScope,
} from "@/lib/logic-audit";
import { createSmoothStream, type SmoothStreamController } from "@/lib/smooth-stream";
import { rebaseEdit, rebaseEdits } from "@/lib/collab/rebase-edits";
import { deltaBetween, type TextDelta } from "@/lib/collab/text-diff";
import { followPath, type FileChange } from "@/lib/project-file-changes";
import { useLatestRef } from "@/lib/use-latest-ref";
import { toast } from "sonner";
import type { PendingEdit, PendingSuggestion, ToolsTab } from "../types";
import {
  applyEditsInTurn,
  applyEditToProjectFiles,
  suggestionToPendingEdit,
} from "../lib/editor-edit-apply";
import { offersRedo } from "../lib/edit-redo";
import {
  buildChatLatexPayload,
  nextChatLatexSync,
  resetChatLatexSync,
  type ChatLatexSyncState,
} from "../lib/editor-chat-payload";
import {
  getPersistedThreads,
  isPersistedThread,
  makeInitialMessages,
  newChatMessageId,
  persistChatThreads,
  snapshotActiveThread,
  stripMessagesForStorage,
  threadHasUserMessages,
} from "../lib/editor-thread-storage";

export type EditorChatSideEffects = {
  setToolsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setToolsTab: React.Dispatch<React.SetStateAction<ToolsTab>>;
  setLogicAuditReport: React.Dispatch<React.SetStateAction<LogicAuditReport | null>>;
  setCitationResults: React.Dispatch<React.SetStateAction<Record<string, unknown>[]>>;
  setCitationSummary: React.Dispatch<React.SetStateAction<string>>;
  setStructureSuggestions: React.Dispatch<React.SetStateAction<StructureSuggestion[]>>;
  lastPanelAuditFingerprintRef: React.MutableRefObject<string | null>;
};

/** What an accepted edit produced: the project files and active-file text after it, and the paths it touched. */
export type AcceptedEditState = {
  files: ProjectFile[];
  latex: string;
  changedPaths: string[];
  /** Ids of the pending edits just accepted (none for an inline suggestion). */
  editIds: string[];
};

export type UseEditorChatOptions = {
  projectId: string | undefined;
  locale: UiLanguage;
  latex: string;
  mainFile: string;
  activeFile: string;
  mainLatexSource: string;
  projectFiles: ProjectFile[];
  selection: string;
  setSelection: React.Dispatch<React.SetStateAction<string>>;
  integrityStrictness: ResearcherProfile["integrity_strictness"];
  llmProvider: LLMProvider;
  llmModel: string;
  providers: ProviderInfo[];
  setLlmProvider: (p: LLMProvider) => void;
  setLlmModel: (m: string) => void;
  autoCompile: boolean;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  recordNow: (latex: string) => void;
  setProjectFiles: React.Dispatch<React.SetStateAction<ProjectFile[]>>;
  refreshRevisions: () => void;
  scheduleCompile: (latexOverride?: string) => void;
  /** Immediate compile (bypass debounce) — used after accepting agent edits. */
  compileNow?: (latexOverride?: string) => void | Promise<unknown>;
  /** Called when compile is triggered right after accepting an edit (for PDF feedback). */
  onCompileAfterEdit?: () => void;
  /**
   * Called after the user accepts an edit (persist project when auto-save is on), with the state
   * the accept produced: React has not re-rendered yet, so the caller's own state is still stale.
   */
  onAfterEditAccepted?: (accepted: AcceptedEditState) => void;
  /** Shows the chat on a phone, in front of whatever is open there. Must be stable. */
  showMobileChat: () => void;
  scoreAuditLoading?: boolean;
  /** The paper is open in a live room, which reports every text change to `rebasePending`. */
  liveEditing: boolean;
  sideEffects: EditorChatSideEffects;
};

/** Ends the latest assistant reply after an abort, keeping its partial text or a placeholder. */
function closeAbortedReply(messages: ChatMessage[], placeholder: string): ChatMessage[] | null {
  const idx = messages.findLastIndex((m) => m.role === "assistant");
  if (idx === -1) return null;
  const next = [...messages];
  const msg = next[idx] as ChatMessage;
  next[idx] = {
    ...msg,
    isStreaming: false,
    content: msg.content.trim() || placeholder,
  };
  return next;
}

export function useEditorChat(options: UseEditorChatOptions) {
  const {
    projectId,
    locale,
    latex,
    mainFile,
    activeFile,
    mainLatexSource,
    projectFiles,
    selection,
    setSelection,
    integrityStrictness,
    llmProvider,
    llmModel,
    providers,
    setLlmProvider,
    setLlmModel,
    autoCompile,
    undo,
    redo,
    canUndo,
    canRedo,
    recordNow,
    setProjectFiles,
    refreshRevisions,
    scheduleCompile,
    compileNow,
    onCompileAfterEdit,
    onAfterEditAccepted,
    showMobileChat,
    scoreAuditLoading = false,
    liveEditing,
    sideEffects,
  } = options;

  const t = useMemo(() => editorCopy(locale), [locale]);

  const [messages, setMessages] = useState<ChatMessage[]>(() => makeInitialMessages(locale));
  const [chatThreads, setChatThreads] = useState<ChatThread[]>([]);
  const [activeChatId, setActiveChatId] = useState<string>("");
  const chatThreadsRef = useRef<ChatThread[]>([]);
  chatThreadsRef.current = chatThreads;
  const activeChatIdRef = useRef<string>("");
  activeChatIdRef.current = activeChatId;
  const messagesRef = useRef<ChatMessage[]>(messages);
  messagesRef.current = messages;
  const [chatInput, setChatInput] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const [auditInProgress, setAuditInProgress] = useState(false);
  const [logicAuditScopeHint, setLogicAuditScopeHint] = useState<LogicAuditScope | null>(null);
  const [auditSectionProgress, setAuditSectionProgress] = useState<{
    completed: number;
    total: number;
  } | null>(null);
  const [chatStreamProgress, setChatStreamProgress] = useState<ChatStreamProgressSnapshot>(
    getChatStreamProgressSnapshot(),
  );
  const chatAbortRef = useRef<AbortController | null>(null);
  const chatSmoothStreamRef = useRef<SmoothStreamController | null>(null);
  const abortedReplyPlaceholderRef = useRef<() => string>(() => "");
  const [chatSelectionContext, setChatSelectionContext] = useState<EditorSelectionContext | null>(
    null,
  );
  const [chatComposerMode, setChatComposerMode] = useState<"normal" | "quick-edit">("normal");
  const [pendingSuggestion, setPendingSuggestion] = useState<PendingSuggestion | null>(null);
  const [pendingEdits, setPendingEdits] = useState<PendingEdit[] | null>(null);
  const [activeEditId, setActiveEditId] = useState<string | null>(null);
  const pendingEditsRef = useRef<PendingEdit[] | null>(null);
  pendingEditsRef.current = pendingEdits;
  const activeEditIdRef = useRef<string | null>(null);
  activeEditIdRef.current = activeEditId;

  const chatEndRef = useRef<HTMLDivElement>(null);
  const latexSyncRef = useRef<ChatLatexSyncState>(resetChatLatexSync());
  const logicAuditLaunchRef = useRef<{
    mode: LogicAuditMode;
    scope: LogicAuditScope;
    sections: string[];
    userDisplay: string;
    message: string;
    targetSectionCount: number;
  } | null>(null);
  const agentEditLaunchRef = useRef<{ message: string; userDisplay: string } | null>(null);
  const logicAuditPartialCountRef = useRef(0);

  const runCompileAfterEdit = useCallback(
    (latexOverride?: string) => {
      if (!autoCompile) return;
      onCompileAfterEdit?.();
      if (compileNow) {
        void compileNow(latexOverride);
        return;
      }
      scheduleCompile(latexOverride);
    },
    [autoCompile, compileNow, onCompileAfterEdit, scheduleCompile],
  );

  const skipNextEditPersistRef = useRef(true);

  const flushPendingEditsToThread = useCallback((): ChatThread[] => {
    const threadId = activeChatIdRef.current;
    if (!threadId) return chatThreadsRef.current;
    const edits = pendingEditsRef.current;
    const editId = activeEditIdRef.current;
    const updated = chatThreadsRef.current.map((th) =>
      th.id === threadId
        ? {
            ...th,
            pendingEdits: edits?.length ? edits : undefined,
            activeEditId: editId ?? undefined,
            updatedAt: Date.now(),
          }
        : th,
    );
    chatThreadsRef.current = updated;
    setChatThreads(updated);
    return updated;
  }, []);

  // Takes the thread itself: right after `setChatThreads`, the ref still holds the previous list.
  const restorePendingFromThread = useCallback((thread: ChatThread) => {
    setPendingEdits(thread.pendingEdits?.length ? thread.pendingEdits : null);
    setActiveEditId(thread.activeEditId ?? null);
  }, []);

  const [askOptions, setAskOptions] = useState<AskOptions>(DEFAULT_ASK_OPTIONS);
  /** A follow-up question sent by its button instead of the composer. */
  const askLaunchRef = useRef<string | null>(null);

  const sendCtxRef = useRef({
    chatInput: "",
    chatLoading: false,
    selection: "",
    chatSelectionContext: null as EditorSelectionContext | null,
    chatComposerMode: "normal" as "normal" | "quick-edit",
    latex: "",
    mainLatexSource: "",
    projectFiles: [] as ProjectFile[],
    activeFile: "",
    mainFile: "",
    llmProvider: "" as LLMProvider | "",
    llmModel: "",
    providers: [] as ProviderInfo[],
    integrityStrictness: "strict" as ResearcherProfile["integrity_strictness"],
    askOptions: DEFAULT_ASK_OPTIONS,
  });

  sendCtxRef.current = {
    chatInput,
    chatLoading,
    selection,
    chatSelectionContext,
    chatComposerMode,
    latex,
    mainLatexSource,
    projectFiles,
    activeFile,
    mainFile,
    llmProvider,
    llmModel,
    providers,
    integrityStrictness,
    askOptions,
  };

  const onChatPersistError = useCallback(() => {
    toast.error(t.errors.chatPersistFailed);
  }, [t.errors.chatPersistFailed]);

  const reportRevisionAction = useCallback(
    (revisionId: string | undefined, action: "accepted" | "rejected") => {
      if (!projectId || !revisionId) return;
      void revisionAction(projectId, revisionId, action)
        .then(() => refreshRevisions())
        .catch(() => toast.error(t.errors.revisionFailed));
    },
    [projectId, refreshRevisions, t.errors.revisionFailed],
  );

  // ── Chat thread helpers ──────────────────────────────────────────────────

  function makeThread(title: string): ChatThread {
    const now = Date.now();
    return { id: crypto.randomUUID(), title, messages: [], createdAt: now, updatedAt: now };
  }

  function stripMessages(msgs: ChatMessage[]): StoredChatMessage[] {
    return stripMessagesForStorage(msgs);
  }

  const restoreMessages = useCallback(
    (thread: ChatThread): ChatMessage[] => {
      if (!thread.messages.length) return makeInitialMessages(locale);
      return [
        makeInitialMessages(locale)[0],
        ...thread.messages.map((m) => ({
          id: newChatMessageId(),
          role: m.role,
          content: m.content,
          ...(m.isError ? { isError: true } : {}),
          ...(m.sources ? { sources: m.sources } : {}),
          ...(m.passages ? { passages: m.passages } : {}),
          ...(m.followUps ? { followUps: m.followUps } : {}),
          ...(m.researchTopic ? { researchTopic: m.researchTopic } : {}),
        })),
      ];
    },
    [locale],
  );

  const persistActiveThreadNow = useCallback(
    (msgs?: ChatMessage[]) => {
      const payload = msgs ?? messagesRef.current;
      if (!projectId || !activeChatIdRef.current || !threadHasUserMessages(payload)) return;
      const stored = stripMessages(payload);
      const updated = chatThreadsRef.current.map((th) =>
        th.id === activeChatIdRef.current ? { ...th, messages: stored, updatedAt: Date.now() } : th,
      );
      chatThreadsRef.current = updated;
      setChatThreads(updated);
      persistChatThreads(projectId, updated, onChatPersistError);
    },
    [projectId, onChatPersistError],
  );

  const handleStopChat = useCallback(() => {
    if (!chatAbortRef.current) return;
    chatAbortRef.current.abort();
    setChatLoading(false);
    setAuditInProgress(false);
    setAuditSectionProgress(null);
    resetChatStreamProgress();
    setMessages((prev) => {
      const idx = prev.findLastIndex((m) => m.role === "assistant" && m.isStreaming);
      if (idx === -1) return prev;
      const next = [...prev];
      const msg = next[idx] as ChatMessage;
      next[idx] = {
        ...msg,
        isStreaming: false,
        content: msg.content.trim() || t.chatStream.stopped,
      };
      return next;
    });
  }, [t.chatStream.stopped]);

  const handleNewChat = useCallback(() => {
    handleStopChat();
    flushPendingEditsToThread();
    if (!threadHasUserMessages(messages)) {
      setMessages(makeInitialMessages(locale));
      setChatInput("");
      const active = chatThreadsRef.current.find((th) => th.id === activeChatIdRef.current);
      if (active) restorePendingFromThread(active);
      return;
    }
    const tCopy = editorCopy(locale);
    const snapshotted = snapshotActiveThread(
      chatThreadsRef.current,
      activeChatIdRef.current,
      messages,
    );
    const newThread = makeThread(tCopy.sidebar.defaultChatTitle);
    setChatThreads([newThread, ...getPersistedThreads(snapshotted)]);
    setActiveChatId(newThread.id);
    setMessages(makeInitialMessages(locale));
    setChatInput("");
    restorePendingFromThread(newThread);
  }, [messages, locale, handleStopChat, flushPendingEditsToThread, restorePendingFromThread]);

  const handleSwitchChat = useCallback(
    (id: string) => {
      if (id === activeChatIdRef.current) return;
      handleStopChat();
      flushPendingEditsToThread();
      const snapshotted = snapshotActiveThread(
        chatThreadsRef.current,
        activeChatIdRef.current,
        messages,
      );
      const target = snapshotted.find((th) => th.id === id);
      if (!target) return;
      const merged = [
        target,
        ...getPersistedThreads(snapshotted).filter((th) => th.id !== target.id),
      ];
      setChatThreads(merged);
      setActiveChatId(id);
      setMessages(restoreMessages(target));
      restorePendingFromThread(target);
      if (projectId && getPersistedThreads(merged).length > 0) {
        persistChatThreads(projectId, merged, onChatPersistError);
      }
    },
    [
      messages,
      projectId,
      handleStopChat,
      flushPendingEditsToThread,
      restorePendingFromThread,
      restoreMessages,
      onChatPersistError,
    ],
  );

  const handleRenameChat = useCallback(
    (id: string, title: string) => {
      const updated = chatThreadsRef.current.map((th) =>
        th.id === id ? { ...th, title, updatedAt: Date.now() } : th,
      );
      setChatThreads(updated);
      if (projectId) {
        const renamed = updated.find((th) => th.id === id);
        if (renamed && isPersistedThread(renamed)) {
          persistChatThreads(projectId, updated, onChatPersistError);
        }
      }
    },
    [projectId, onChatPersistError],
  );

  const handleDeleteChat = useCallback(
    (id: string) => {
      handleStopChat();
      const tCopy = editorCopy(locale);
      const filtered = chatThreadsRef.current.filter((th) => th.id !== id);
      const persisted = getPersistedThreads(filtered);
      if (persisted.length === 0) {
        const newThread = makeThread(tCopy.sidebar.defaultChatTitle);
        setChatThreads([newThread]);
        setActiveChatId(newThread.id);
        setMessages(makeInitialMessages(locale));
        restorePendingFromThread(newThread);
        if (projectId) persistChatThreads(projectId, [], onChatPersistError);
        return;
      }
      setChatThreads(persisted);
      if (id === activeChatIdRef.current) {
        const next = persisted[0];
        setActiveChatId(next.id);
        setMessages(restoreMessages(next));
        restorePendingFromThread(next);
      }
      if (projectId) persistChatThreads(projectId, persisted, onChatPersistError);
    },
    [
      projectId,
      locale,
      handleStopChat,
      restorePendingFromThread,
      restoreMessages,
      onChatPersistError,
    ],
  );

  // Debounced backup save while typing / streaming
  useEffect(() => {
    if (!projectId || !activeChatId) return;
    if (!threadHasUserMessages(messages)) return;
    const timer = setTimeout(() => {
      persistActiveThreadNow(messagesRef.current);
    }, 2000);
    return () => clearTimeout(timer);
  }, [messages, projectId, activeChatId, persistActiveThreadNow]);

  useEffect(() => {
    if (!projectId) return;
    const flushOnLeave = () => {
      flushPendingEditsToThread();
      persistActiveThreadNow(messagesRef.current);
    };
    window.addEventListener("beforeunload", flushOnLeave);
    window.addEventListener("pagehide", flushOnLeave);
    return () => {
      window.removeEventListener("beforeunload", flushOnLeave);
      window.removeEventListener("pagehide", flushOnLeave);
    };
  }, [projectId, persistActiveThreadNow, flushPendingEditsToThread]);

  // Leaving the editor mid-answer must not keep the request and its reveal loop running in the
  // background. Persist the partial reply the way Stop does (the request's own `finally` can no
  // longer update state after unmount), then abort.
  const abortChatOnUnmountRef = useLatestRef(() => {
    chatSmoothStreamRef.current?.dispose();
    chatSmoothStreamRef.current = null;
    const abort = chatAbortRef.current;
    if (!abort) return;
    chatAbortRef.current = null;
    const next = closeAbortedReply(messagesRef.current, abortedReplyPlaceholderRef.current());
    if (next) persistActiveThreadNow(next);
    abort.abort();
  });
  useEffect(() => () => abortChatOnUnmountRef.current(), [abortChatOnUnmountRef]);

  useEffect(() => {
    if (!threadHasUserMessages(messages)) {
      setMessages(makeInitialMessages(locale));
    }
    // Only sync welcome copy when locale changes on a fresh thread
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);

  useEffect(() => {
    latexSyncRef.current = resetChatLatexSync();
  }, [projectId]);

  const openChatPanel = useCallback(() => {
    setChatOpen(true);
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches) {
      showMobileChat();
    }
  }, [showMobileChat]);

  const queueChatFollowUp = useCallback(
    (prefill: string) => {
      setChatComposerMode("normal");
      setChatInput(prefill);
      openChatPanel();
    },
    [openChatPanel],
  );

  const chatInputRef = useLatestRef(chatInput);
  const offeredRedoRef = useRef("");
  /** Offer in the chat to try `rejected` again; false when there is nothing to offer. */
  const offerRedo = useCallback(
    (rejected: Pick<PendingEdit, "local">[], prompt: string): boolean => {
      if (!offersRedo(rejected, chatInputRef.current, offeredRedoRef.current)) return false;
      offeredRedoRef.current = prompt;
      queueChatFollowUp(prompt);
      return true;
    },
    [chatInputRef, queueChatFollowUp],
  );

  const handleClearChatSelectionContext = useCallback(() => {
    setChatSelectionContext(null);
    setChatComposerMode("normal");
    setSelection("");
  }, [setSelection]);

  const syncChatStreamProgress = useCallback(() => {
    setChatStreamProgress({ ...getChatStreamProgressSnapshot() });
  }, []);

  const handleSend = useCallback(async () => {
    const ctx = sendCtxRef.current;
    const logicLaunch = logicAuditLaunchRef.current;
    if (logicLaunch) logicAuditLaunchRef.current = null;
    const editLaunch = agentEditLaunchRef.current;
    if (editLaunch) agentEditLaunchRef.current = null;
    const askLaunch = askLaunchRef.current;
    askLaunchRef.current = null;

    const raw = logicLaunch?.message ?? editLaunch?.message ?? askLaunch ?? ctx.chatInput.trim();
    if (!raw || ctx.chatLoading || !projectId) return;

    const parsedPreview = logicLaunch
      ? { task: "logic" as const, message: logicLaunch.message, command: "logic" as const }
      : editLaunch
        ? { task: "edit" as const, message: editLaunch.message, command: "edit" as const }
        : askLaunch
          ? { task: "ask" as const, message: askLaunch, command: "ask" as const }
          : parseChatSlashCommand(raw, locale);
    const isLogicAuditTask = Boolean(logicLaunch) || parsedPreview.task === "logic";

    const tCopy = editorCopy(locale);
    if (!activeChatIdRef.current) {
      const initial = makeThread(tCopy.sidebar.defaultChatTitle);
      flushSync(() => {
        setChatThreads([initial]);
        setActiveChatId(initial.id);
      });
    }

    const parsed = parsedPreview;
    const text = parsed.message;
    const activeSelection = ctx.chatSelectionContext?.text ?? ctx.selection;
    const sentSelection = ctx.chatSelectionContext;
    const casualChat = isCasualChatMessage(text);
    const task =
      ctx.chatComposerMode === "quick-edit" && !casualChat && !answersFromPapers(parsed.task)
        ? ("edit" as const)
        : (parsed.task ?? inferManuscriptEditTask(text) ?? undefined);
    const userDisplay =
      logicLaunch?.userDisplay ??
      editLaunch?.userDisplay ??
      (parsed.command ? `/${parsed.command} · ${text}` : raw);
    const logicAuditMode = logicLaunch?.mode ?? (task === "logic" ? "quick" : undefined);
    const logicAuditScope =
      logicLaunch?.scope ?? parsed.logicAuditScope ?? (task === "logic" ? "selected" : undefined);
    const logicAuditSections = logicLaunch?.sections;
    const sectionOptions = listLogicAuditSectionOptions(parseLatexOutline(ctx.mainLatexSource));
    const targetSectionCount = logicLaunch
      ? logicLaunch.targetSectionCount
      : logicAuditTargetSectionCount(
          logicAuditMode ?? "quick",
          logicAuditScope ?? "selected",
          logicAuditSections?.length ?? 0,
          sectionOptions.length,
          sectionOptions,
        );
    openChatPanel();
    chatAbortRef.current?.abort();
    const abort = new AbortController();
    chatAbortRef.current = abort;

    const sentMainFile = ctx.mainFile;
    const sentActiveFile = ctx.activeFile;
    const sentMainLatex = ctx.mainLatexSource;
    const sentActiveLatex = ctx.latex;
    const fileSnapshotsAtSend = new Map<string, string>();
    fileSnapshotsAtSend.set(sentMainFile, sentMainLatex);
    fileSnapshotsAtSend.set(sentActiveFile, sentActiveLatex);
    for (const f of ctx.projectFiles) {
      fileSnapshotsAtSend.set(f.path, f.content);
    }

    const conversationHistory = buildConversationHistory(messagesRef.current);

    // Auto-title + persist thread on first user message
    const activeThread = chatThreadsRef.current.find((th) => th.id === activeChatIdRef.current);
    const hasUserMessages = threadHasUserMessages(messagesRef.current);
    if (activeThread && !hasUserMessages) {
      const autoTitle =
        activeThread.title === tCopy.sidebar.defaultChatTitle
          ? text.slice(0, 40) + (text.length > 40 ? "…" : "")
          : activeThread.title;
      const userMsg: StoredChatMessage = { role: "user", content: userDisplay };
      const updated = chatThreadsRef.current.map((th) =>
        th.id === activeChatIdRef.current
          ? { ...th, title: autoTitle, messages: [userMsg], updatedAt: Date.now() }
          : th,
      );
      chatThreadsRef.current = updated;
      setChatThreads(updated);
      if (projectId) persistChatThreads(projectId, updated, onChatPersistError);
    }

    flushSync(() => {
      resetChatStreamProgress();
      syncChatStreamProgress();
      setMessages((prev) => [
        ...prev,
        { id: newChatMessageId(), role: "user", content: userDisplay },
        {
          id: newChatMessageId(),
          role: "assistant",
          content: "",
          reasoning: "",
          activities: [],
          aiSteps: [],
          streamLabel: t.chatStream.processing,
          streamElapsedSec: null,
          isStreaming: true,
          // From the first word on, so no link or image from an abstract renders while it streams.
          ...(answersFromPapers(task) ? { sources: [] } : {}),
        },
      ]);
    });
    // A follow-up question is sent by its button: keep whatever is being typed.
    if (!askLaunch) setChatInput("");
    setChatComposerMode("normal");
    // Selection was already snapshotted into the request — drop the chip so the next turn starts clean.
    setChatSelectionContext(null);
    setSelection("");
    if (task === "logic") {
      sideEffects.setToolsOpen(true);
      sideEffects.setToolsTab("logic");
      setLogicAuditScopeHint(logicAuditScope ?? "selected");
      logicAuditPartialCountRef.current = 0;
      setAuditSectionProgress({ completed: 0, total: targetSectionCount });
      setAuditInProgress(true);
    }
    setChatLoading(true);
    const replacesPendingEdits = task === "edit" || task === "style" || task === "template";
    if (replacesPendingEdits) {
      setPendingSuggestion(null);
      setPendingEdits(null);
      setActiveEditId(null);
    }

    const patchAssistant = (updater: (msg: ChatMessage) => ChatMessage) => {
      setMessages((prev) => {
        const next = [...prev];
        let idx = next.findLastIndex((m) => m.role === "assistant" && m.isStreaming);
        if (idx === -1) {
          idx = next.findLastIndex((m) => m.role === "assistant");
        }
        if (idx === -1) return prev;
        next[idx] = updater(next[idx] as ChatMessage);
        return next;
      });
    };

    chatSmoothStreamRef.current?.dispose();
    // Plain (batched) state update: the reveal runs once per animation frame, and forcing a
    // synchronous re-render of the whole editor from inside every frame blocked input.
    chatSmoothStreamRef.current = createSmoothStream((displayed) => {
      patchAssistant((msg) => ({ ...msg, content: displayed, isError: false }));
    });

    const CHAT_STREAM_TIMEOUT_MS =
      task === "logic"
        ? logicAuditClientTimeoutMs(logicAuditMode ?? "quick", logicAuditScope ?? "selected")
        : agentChatStreamTimeoutMs(task, ctx.llmModel || undefined);
    let chatTimedOut = false;
    const chatTimeoutId = setTimeout(() => {
      if (!abort.signal.aborted) {
        chatTimedOut = true;
        abort.abort();
      }
    }, CHAT_STREAM_TIMEOUT_MS);

    /** Text kept in the reply when the request is aborted before any content arrived. */
    const abortedReplyPlaceholder = () => {
      const partialSections = logicAuditPartialCountRef.current;
      return task === "logic" && partialSections > 0
        ? chatTimedOut
          ? t.logicAudit.partialChatTimeout(partialSections)
          : t.logicAudit.partialChatStopped(partialSections)
        : chatTimedOut
          ? t.chatStream.timeout
          : t.chatStream.stopped;
    };
    // The `finally` below cannot persist once the editor has unmounted (state updates are dropped),
    // so the unmount cleanup persists the partial reply through this, exactly as Stop would.
    abortedReplyPlaceholderRef.current = abortedReplyPlaceholder;

    const mainHash = contentFingerprint(sentMainLatex);
    const activeHash = contentFingerprint(sentActiveLatex);

    const streamCallbacks = (resyncRef: { required: boolean }) => ({
      onActivity: (activityText: string) => {
        if (isProgressNoiseActivity(activityText)) return;
        pushChatStreamActivity(activityText);
      },
      onState: (state: ChatAiStatePayload) => {
        pushChatStreamState(state);
        if (task === "logic" && state.step_id === "logic-cross" && state.status === "done") {
          setAuditSectionProgress((prev) =>
            prev ? { ...prev, completed: Math.min(prev.total, prev.completed + 1) } : prev,
          );
        }
        if (isProgressNoiseStep(state.step_id)) return;

        const important = isImportantFeedEvent(state);
        const applyUpdate = () => {
          patchAssistant((msg) => {
            const aiSteps = applyAiState(msg.aiSteps ?? [], state);
            const active = filterDisplaySteps(aiSteps).find((s) => s.status === "active");
            const activities = important
              ? appendImportantFeedLine(msg.activities ?? [], state)
              : (msg.activities ?? []);
            return {
              ...msg,
              activities,
              aiSteps,
              streamLabel:
                state.status === "active" && state.detail
                  ? `${state.label}: ${state.detail}`
                  : (active?.label ?? state.label),
              streamElapsedSec:
                typeof state.elapsed_sec === "number" ? state.elapsed_sec : msg.streamElapsedSec,
            };
          });
          syncChatStreamProgress();
        };

        if (important) {
          flushSync(applyUpdate);
        } else {
          applyUpdate();
        }
      },
      onToken: (delta: string) => {
        const progress = getChatStreamProgressSnapshot();
        const isLogicAudit = progress.steps.some((s) => s.id.startsWith("logic-"));
        if (isLogicAudit) return;
        chatSmoothStreamRef.current?.push(delta);
      },
      onReasoning: (delta: string) => {
        if (task === "logic") return;
        patchAssistant((msg) => ({
          ...msg,
          reasoning: `${msg.reasoning ?? ""}${delta}`,
        }));
      },
      onLogicSection: (section: NonNullable<LogicAuditReport["sections"]>[number]) => {
        logicAuditPartialCountRef.current += 1;
        setAuditSectionProgress((prev) =>
          prev
            ? { ...prev, completed: logicAuditPartialCountRef.current }
            : { completed: logicAuditPartialCountRef.current, total: targetSectionCount },
        );
        flushSync(() => {
          sideEffects.setLogicAuditReport((prev) => mergeLogicSectionReport(prev, section));
          sideEffects.setToolsOpen(true);
        });
      },
      onDone: (result: ChatResult) => {
        chatSmoothStreamRef.current?.flush();
        const progress = getChatStreamProgressSnapshot();
        const finalSteps = filterDisplaySteps(progress.steps.length ? progress.steps : []);
        const hasLogicReport = Boolean(result.logic_audit_report?.sections?.length);
        patchAssistant((msg) => ({
          ...msg,
          content: result.response || (hasLogicReport ? "" : msg.content),
          isStreaming: false,
          isError: false,
          aiSteps: filterDisplaySteps(msg.aiSteps ?? []).length
            ? filterDisplaySteps(msg.aiSteps ?? [])
            : finalSteps,
          activities: msg.activities?.length ? msg.activities : progress.activities,
          ...(result.sources?.length ? { sources: result.sources } : {}),
          ...(result.passages?.length ? { passages: result.passages } : {}),
          ...(result.follow_ups?.length ? { followUps: result.follow_ups } : {}),
          ...(result.research_topic ? { researchTopic: result.research_topic } : {}),
        }));
        const edits = (result.edits ?? []).filter((e) => e?.replacement_text && e?.original_text);
        const selectionAnchor =
          sentSelection && sentSelection.end > sentSelection.start ? sentSelection : null;
        const contentForEditFile = (filePath: string) =>
          fileSnapshotsAtSend.get(filePath) ??
          (filePath === sentActiveFile
            ? sentActiveLatex
            : filePath === sentMainFile
              ? sentMainLatex
              : "");
        if (edits.length > 0) {
          const mapped: PendingEdit[] = edits.map((e) => {
            const editFile = e.file || sentMainFile;
            const fileContent = contentForEditFile(editFile);
            const hasBackendAnchor =
              e.selection_start != null &&
              e.selection_end != null &&
              e.selection_end > e.selection_start;
            const anchor = hasBackendAnchor
              ? { start: e.selection_start!, end: e.selection_end! }
              : editFile === sentActiveFile
                ? selectionAnchor
                : null;
            return {
              id: e.id,
              file: editFile,
              section: e.section,
              applyMode: (e.apply_mode ?? result.apply_mode ?? "selection") as
                "selection" | "document",
              originalText: anchor ? fileContent.slice(anchor.start, anchor.end) : e.original_text,
              replacementText: anchor
                ? clampSelectionReplacement(
                    fileContent.slice(anchor.start, anchor.end),
                    e.replacement_text,
                  )
                : e.replacement_text,
              description: e.description,
              flags: result.integrity_flags ?? [],
              revisionId: result.revision_id || undefined,
              accepted: false,
              selectionStart: anchor?.start,
              selectionEnd: anchor?.end,
              sourceFingerprint: contentFingerprint(
                fileSnapshotsAtSend.get(editFile) ?? fileContent,
              ),
            };
          });
          setPendingEdits(mapped);
          setActiveEditId(mapped[0]?.id ?? null);
        } else if (result.suggestion && result.original_text) {
          const suggestionFile = sentActiveFile;
          const fileContent = contentForEditFile(suggestionFile);
          setPendingSuggestion({
            file: suggestionFile,
            originalText: selectionAnchor?.text ?? result.original_text,
            suggestion: selectionAnchor
              ? clampSelectionReplacement(selectionAnchor.text, result.suggestion)
              : result.suggestion,
            diff: result.diff ?? "",
            flags: result.integrity_flags ?? [],
            applyMode: selectionAnchor ? "selection" : (result.apply_mode ?? "selection"),
            revisionId: result.revision_id || undefined,
            selectionStart: selectionAnchor?.start,
            selectionEnd: selectionAnchor?.end,
            sourceFingerprint: contentFingerprint(
              fileSnapshotsAtSend.get(suggestionFile) ?? fileContent,
            ),
          });
        }
        if (result.citation_results?.length) {
          sideEffects.setCitationResults(result.citation_results);
          sideEffects.setCitationSummary(result.response || result.analysis || "");
          const unverified = result.citation_results.filter((r) => r?.status !== "verified").length;
          if (unverified > 0) {
            sideEffects.setToolsTab("citations");
            sideEffects.setToolsOpen(true);
          }
        }
        if (result.structure_suggestions?.length) {
          sideEffects.setStructureSuggestions(
            result.structure_suggestions as StructureSuggestion[],
          );
          const actionable = result.structure_suggestions.filter(
            (s) => s?.severity === "warning" || s?.severity === "error",
          );
          if (actionable.length > 0) {
            sideEffects.setToolsTab("structure");
            sideEffects.setToolsOpen(true);
          }
        }
        if (result.logic_audit_report?.sections?.length) {
          const isGate =
            (result.logic_audit_report as { meta?: Record<string, unknown> }).meta?.audit_mode ===
            "gate";
          if (!isGate) {
            sideEffects.setLogicAuditReport(result.logic_audit_report);
            sideEffects.lastPanelAuditFingerprintRef.current = logicAuditFingerprint(sentMainLatex);
            sideEffects.setToolsOpen(true);
            sideEffects.setToolsTab("logic");
          }
        }
        if (result.revision_id) {
          void refreshRevisions();
        }
      },
      onError: (message: string, meta?: { code?: string; reason?: string }) => {
        if (meta?.code === CHAT_CONTENT_RESYNC_CODE && !abort.signal.aborted) {
          resyncRef.required = true;
          return;
        }
        chatSmoothStreamRef.current?.dispose();
        chatSmoothStreamRef.current = null;
        patchAssistant((msg) => ({
          ...msg,
          content: message,
          isStreaming: false,
          isError: true,
        }));
      },
    });

    try {
      let streamCompleted = false;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const forceFullPayload = attempt > 0;
        const resyncRef = { required: false };
        const syncState = forceFullPayload ? resetChatLatexSync() : latexSyncRef.current;
        const latexPayload = buildChatLatexPayload(
          sentMainLatex,
          sentActiveLatex,
          sentActiveFile,
          sentMainFile,
          syncState,
          forceFullPayload,
        );

        await streamChat(
          text,
          {
            sessionId: projectId,
            latexContent: latexPayload.latexContent,
            latexContentHash: latexPayload.latexContentHash,
            activeFileContent: latexPayload.activeFileContent,
            activeFileContentHash: latexPayload.activeFileContentHash,
            activeFile: sentActiveFile,
            mainFile: sentMainFile,
            selection: activeSelection,
            selectionStart: sentSelection?.start,
            selectionEnd: sentSelection?.end,
            locale,
            task,
            llm_provider: ctx.llmProvider || undefined,
            llm_model: ctx.llmModel || undefined,
            integrity_strictness: ctx.integrityStrictness,
            ...(task === "logic" && logicAuditMode ? { logic_audit_mode: logicAuditMode } : {}),
            ...(task === "logic" && logicAuditScope ? { logic_audit_scope: logicAuditScope } : {}),
            ...(task === "logic" && logicAuditScope !== "full" && logicAuditSections?.length
              ? { logic_audit_sections: logicAuditSections }
              : {}),
            conversationHistory,
            ...(answersFromPapers(task)
              ? { askOptions: { ...ctx.askOptions, bibContent: bibSource(ctx.projectFiles) } }
              : {}),
          },
          streamCallbacks(resyncRef),
          abort.signal,
        );

        if (resyncRef.required && attempt === 0 && !abort.signal.aborted) {
          latexSyncRef.current = resetChatLatexSync();
          continue;
        }

        if (!resyncRef.required) {
          latexSyncRef.current = nextChatLatexSync(
            latexSyncRef.current,
            mainHash,
            activeHash,
            sentActiveFile,
            latexPayload,
          );
        }
        streamCompleted = true;
        break;
      }
      if (!streamCompleted && !abort.signal.aborted) {
        patchAssistant((msg) => ({
          ...msg,
          content: t.chatStream.resyncFailed,
          isStreaming: false,
          isError: true,
        }));
      }
    } finally {
      clearTimeout(chatTimeoutId);
      chatSmoothStreamRef.current?.dispose();
      chatSmoothStreamRef.current = null;
      finishChatStreamProgress();
      syncChatStreamProgress();
      setChatLoading(false);
      setAuditInProgress(false);
      setAuditSectionProgress(null);
      chatAbortRef.current = null;
      setMessages((prev) => {
        if (abort.signal.aborted) {
          const next = closeAbortedReply(prev, abortedReplyPlaceholder());
          if (!next) return prev;
          persistActiveThreadNow(next);
          return next;
        }
        const idx = prev.findLastIndex((m) => m.role === "assistant");
        if (idx === -1) return prev;
        const next = [...prev];
        const msg = next[idx] as ChatMessage;
        if (msg.isError && msg.content.trim()) {
          next[idx] = { ...msg, isStreaming: false };
          persistActiveThreadNow(next);
          return next;
        }
        next[idx] = {
          ...msg,
          isStreaming: false,
          content: msg.content.trim() || llmUserErrorMsg(locale),
        };
        persistActiveThreadNow(next);
        return next;
      });
      // Scrolling to the final answer is handled by ChatMessages (only if the user is at the bottom).
    }
  }, [
    locale,
    projectId,
    t.chatStream.timeout,
    t.chatStream.stopped,
    t.chatStream.resyncFailed,
    t.chatStream.processing,
    t.logicAudit,
    setSelection,
    openChatPanel,
    persistActiveThreadNow,
    onChatPersistError,
    refreshRevisions,
    syncChatStreamProgress,
    sideEffects,
  ]);

  const resolveFileContent = useCallback(
    (filePath: string): string => {
      if (filePath === activeFile) return latex;
      if (filePath === mainFile) return mainLatexSource;
      return projectFiles.find((f) => f.path === filePath)?.content ?? "";
    },
    [activeFile, mainFile, latex, mainLatexSource, projectFiles],
  );

  /**
   * Queue edits built on the client behind the same Human Gate as agent edits: they show in the
   * pending-edits diff and only apply on Accept. One the model wrote (a Related Work draft) has a
   * server revision; the others are marked `local`.
   * Edits with an id already pending are replaced, everything else pending is kept.
   */
  const proposeLocalEdits = useCallback((edits: PendingEdit[]) => {
    if (!edits.length) return;
    const ids = new Set(edits.map((e) => e.id));
    const queued = edits.map((edit) => (edit.revisionId ? edit : { ...edit, local: true }));
    setPendingEdits((prev) => [...(prev ?? []).filter((e) => !ids.has(e.id)), ...queued]);
    setActiveEditId(edits[0].id);
  }, []);

  /**
   * Files were renamed or deleted: what waits for review follows them, in every conversation.
   * `outdated` holds the ids of edits that are taken back because of it.
   */
  const followFileChanges = useCallback((changes: FileChange[], outdated: string[] = []) => {
    const follow = (edits: PendingEdit[]) =>
      edits.flatMap((edit) => {
        if (outdated.includes(edit.id)) return [];
        const file = followPath(edit.file, changes);
        return file === null ? [] : [file === edit.file ? edit : { ...edit, file }];
      });
    setPendingEdits((prev) => {
      const next = follow(prev ?? []);
      return next.length ? next : null;
    });
    setPendingSuggestion((prev) => {
      const file = prev && followPath(prev.file, changes);
      return file === null ? null : { ...prev!, file };
    });
    if (!chatThreadsRef.current.some((thread) => thread.pendingEdits)) return;
    const threads = chatThreadsRef.current.map((thread) =>
      thread.pendingEdits ? { ...thread, pendingEdits: follow(thread.pendingEdits) } : thread,
    );
    chatThreadsRef.current = threads;
    setChatThreads(threads);
  }, []);

  const applyEditToProject = useCallback(
    (
      edit: PendingEdit,
    ): { nextActiveLatex: string | null; nextProjectFiles: ProjectFile[] | null } => {
      const { nextActiveLatex, nextProjectFiles } = applyEditToProjectFiles({
        edit,
        activeFile,
        mainFile,
        latex,
        mainLatexSource,
        projectFiles,
      });
      if (nextProjectFiles) setProjectFiles(nextProjectFiles);
      if (nextActiveLatex) recordNow(nextActiveLatex);
      return { nextActiveLatex, nextProjectFiles };
    },
    [activeFile, mainFile, latex, mainLatexSource, projectFiles, setProjectFiles, recordNow],
  );

  const runLogicAuditFromPanel = useCallback(
    (mode: LogicAuditMode, scope: LogicAuditScope, sections: string[]) => {
      if (chatLoading || auditInProgress || scoreAuditLoading || !projectId) return;
      if (scope !== "full" && sections.length === 0) return;
      const full = scope === "full";
      const auditCopy = t.logicAudit.panelLaunch;
      const sectionOptions = listLogicAuditSectionOptions(parseLatexOutline(mainLatexSource));
      const targetSectionCount = logicAuditTargetSectionCount(
        mode,
        scope,
        sections.length,
        sectionOptions.length,
        sectionOptions,
      );
      logicAuditLaunchRef.current = {
        mode: "quick",
        scope,
        sections,
        targetSectionCount,
        userDisplay: full ? auditCopy.displayQuickFull : auditCopy.displayQuick,
        message: full ? auditCopy.messageFull : auditCopy.messageQuickSelected,
      };
      setLogicAuditScopeHint(scope);
      openChatPanel();
      void handleSend();
    },
    [
      chatLoading,
      auditInProgress,
      scoreAuditLoading,
      projectId,
      t.logicAudit.panelLaunch,
      mainLatexSource,
      openChatPanel,
      handleSend,
    ],
  );

  const runAgentEdit = useCallback(
    (message: string, userDisplay?: string) => {
      if (chatLoading || auditInProgress || !projectId) return;
      const section = message.trim();
      if (!section) return;
      agentEditLaunchRef.current = {
        message: section,
        userDisplay: userDisplay ?? `/${locale === "vi" ? "edit" : "edit"} · ${section}`,
      };
      openChatPanel();
      void handleSend();
    },
    [chatLoading, auditInProgress, projectId, locale, openChatPanel, handleSend],
  );

  const askQuestion = useCallback(
    (question: string) => {
      askLaunchRef.current = question;
      void handleSend();
    },
    [handleSend],
  );

  const composerHint = useMemo(() => {
    if (chatLoading || chatInput.trim()) return null;
    if (pendingEdits?.length) return t.chatDock.hintPendingEdits;
    if (chatSelectionContext?.text?.trim() || selection.trim()) return null;
    if (chatComposerMode === "quick-edit") return null;
    return t.chatDock.hintEditScope;
  }, [
    chatLoading,
    chatInput,
    pendingEdits,
    chatSelectionContext,
    selection,
    chatComposerMode,
    t.chatDock.hintPendingEdits,
    t.chatDock.hintEditScope,
  ]);

  /**
   * A file changed while the paper is edited live (anyone's typing, an accepted edit): move the
   * pending edits and the inline suggestion with it, so they still apply to their passage.
   */
  const rebasePending = useCallback(
    (path: string, before: string, after: string, delta: TextDelta) => {
      setPendingEdits((prev) => {
        if (!prev) return prev;
        const next = rebaseEdits(prev, path, before, after, delta);
        return next === prev ? prev : next;
      });
      setPendingSuggestion((prev) => {
        if (!prev) return prev;
        const adapted = {
          ...prev,
          applyMode: prev.applyMode ?? ("selection" as const),
          replacementText: prev.suggestion,
        };
        const moved = rebaseEdit(adapted, path, before, after, delta);
        if (moved === adapted) return prev; // not this file, or already stale
        const { replacementText, ...rest } = moved;
        return { ...prev, ...rest, suggestion: replacementText } satisfies PendingSuggestion;
      });
    },
    [],
  );

  const handleAcceptSuggestion = useCallback(() => {
    // The rule of the Accept button, for the keys too: an empty answer would delete the passage.
    if (!pendingSuggestion?.suggestion || hasBlockingIntegrityFlags(pendingSuggestion.flags))
      return;
    const fileContent = resolveFileContent(pendingSuggestion.file || mainFile);
    if (
      pendingSuggestion.sourceFingerprint &&
      contentFingerprint(fileContent) !== pendingSuggestion.sourceFingerprint
    ) {
      toast.error(t.pendingEdits.staleOnAccept);
      return;
    }
    const pseudoEdit = suggestionToPendingEdit(pendingSuggestion, mainFile);
    const { nextActiveLatex, nextProjectFiles } = applyEditToProjectFiles({
      edit: pseudoEdit,
      activeFile,
      mainFile,
      latex,
      mainLatexSource,
      projectFiles,
    });
    if (!nextActiveLatex && !nextProjectFiles) return;
    if (nextActiveLatex) recordNow(nextActiveLatex);
    if (nextProjectFiles) setProjectFiles(nextProjectFiles);
    const revisionId = pendingSuggestion.revisionId;
    setPendingSuggestion(null);
    reportRevisionAction(revisionId, "accepted");
    onAfterEditAccepted?.({
      files: nextProjectFiles ?? projectFiles,
      latex: nextActiveLatex ?? latex,
      changedPaths: [pseudoEdit.file || mainFile],
      editIds: [],
    });
    if (autoCompile && nextActiveLatex) {
      runCompileAfterEdit(nextActiveLatex);
    }
    setMessages((prev) => [
      ...prev,
      {
        id: newChatMessageId(),
        role: "assistant",
        content: autoCompile ? t.chatStream.acceptAppliedCompile : t.chatStream.acceptApplied,
      },
    ]);
  }, [
    pendingSuggestion,
    resolveFileContent,
    mainFile,
    activeFile,
    latex,
    mainLatexSource,
    projectFiles,
    setProjectFiles,
    recordNow,
    reportRevisionAction,
    autoCompile,
    runCompileAfterEdit,
    t.pendingEdits.staleOnAccept,
    t.chatStream.acceptAppliedCompile,
    t.chatStream.acceptApplied,
    onAfterEditAccepted,
  ]);

  const handleRejectSuggestion = useCallback(() => {
    const revisionId = pendingSuggestion?.revisionId;
    const section =
      pendingSuggestion?.applyMode === "document" ? t.chatStream.rejectScopeDocument : undefined;
    setPendingSuggestion(null);
    reportRevisionAction(revisionId, "rejected");
    const offered = offerRedo(
      [{}],
      buildEditRedoPrompt({
        section,
        scope: t.chatStream.rejectScopeStyle,
        locale,
      }),
    );
    if (!offered) return;
    setMessages((prev) => [
      ...prev,
      {
        id: newChatMessageId(),
        role: "assistant",
        content: t.chatStream.rejectSuggestionHint,
      },
    ]);
  }, [
    pendingSuggestion,
    reportRevisionAction,
    offerRedo,
    locale,
    t.chatStream.rejectScopeDocument,
    t.chatStream.rejectScopeStyle,
    t.chatStream.rejectSuggestionHint,
  ]);

  const handleAcceptEdit = useCallback(
    (editId: string) => {
      if (!pendingEdits) return;
      const edit = pendingEdits.find((e) => e.id === editId);
      if (!edit || hasBlockingIntegrityFlags(edit.flags)) return;
      const path = edit.file || mainFile;
      const fileContent = resolveFileContent(path);
      if (!canApplyPendingEdit(edit, fileContent)) {
        toast.error(t.pendingEdits.staleOnAccept);
        return;
      }
      const { nextActiveLatex: nextLatex, nextProjectFiles } = applyEditToProject(edit);
      const others = pendingEdits.filter((e) => e.id !== editId);
      const changed =
        path === activeFile ? nextLatex : nextProjectFiles?.find((f) => f.path === path)?.content;
      // While the paper is edited live, `rebasePending` hears of this change like of any other.
      const remaining =
        liveEditing || !changed
          ? others
          : rebaseEdits(others, path, fileContent, changed, deltaBetween(fileContent, changed));
      setPendingEdits(remaining.length ? remaining : null);
      setActiveEditId(remaining[0]?.id ?? null);
      reportRevisionAction(edit.revisionId, "accepted");
      onAfterEditAccepted?.({
        files: nextProjectFiles ?? projectFiles,
        latex: nextLatex ?? latex,
        changedPaths: [path],
        editIds: [edit.id],
      });
      if (nextLatex) {
        runCompileAfterEdit(nextLatex);
      }
    },
    [
      pendingEdits,
      applyEditToProject,
      reportRevisionAction,
      runCompileAfterEdit,
      resolveFileContent,
      mainFile,
      activeFile,
      liveEditing,
      projectFiles,
      latex,
      t.pendingEdits.staleOnAccept,
      onAfterEditAccepted,
    ],
  );

  const handleRejectEdit = useCallback(
    (editId: string) => {
      if (!pendingEdits) return;
      const edit = pendingEdits.find((e) => e.id === editId);
      const remaining = pendingEdits.filter((e) => e.id !== editId);
      setPendingEdits(remaining.length ? remaining : null);
      setActiveEditId(remaining[0]?.id ?? null);
      reportRevisionAction(edit?.revisionId, "rejected");
      if (edit) {
        offerRedo(
          [edit],
          buildEditRedoPrompt({
            section: edit.section,
            description: edit.description,
            locale,
          }),
        );
      }
    },
    [pendingEdits, reportRevisionAction, offerRedo, locale],
  );

  const handleAcceptAllEdits = useCallback(() => {
    if (!pendingEdits?.length) return;
    if (pendingEdits.some((e) => hasBlockingIntegrityFlags(e.flags))) return;
    const { contents, applied } = applyEditsInTurn(
      pendingEdits.map((edit) => ({ ...edit, file: edit.file || mainFile })),
      resolveFileContent,
    );
    if (!applied.length) {
      toast.error(t.pendingEdits.staleOnAccept);
      return;
    }
    if (applied.length < pendingEdits.length) {
      toast.warning(t.pendingEdits.staleWarning);
    }
    const nextLatex = contents.get(activeFile) ?? latex;
    const files = projectFiles.map((f) => {
      const content = contents.get(f.path);
      return content === undefined ? f : { ...f, content };
    });
    for (const edit of applied) reportRevisionAction(edit.revisionId, "accepted");
    if (nextLatex !== latex) {
      recordNow(nextLatex);
    }
    setProjectFiles(files);
    setPendingEdits(null);
    setActiveEditId(null);
    onAfterEditAccepted?.({
      files,
      latex: nextLatex,
      changedPaths: applied.map((edit) => edit.file),
      editIds: applied.map((edit) => edit.id),
    });
    if (nextLatex !== latex) {
      runCompileAfterEdit(nextLatex);
    }
  }, [
    pendingEdits,
    latex,
    projectFiles,
    setProjectFiles,
    mainFile,
    activeFile,
    recordNow,
    runCompileAfterEdit,
    resolveFileContent,
    reportRevisionAction,
    onAfterEditAccepted,
    t.pendingEdits.staleOnAccept,
    t.pendingEdits.staleWarning,
  ]);

  const handleRejectAllEdits = useCallback(() => {
    if (pendingEdits?.length) {
      for (const edit of pendingEdits) {
        reportRevisionAction(edit.revisionId, "rejected");
      }
    }
    setPendingEdits(null);
    setActiveEditId(null);
    offerRedo(
      pendingEdits ?? [],
      buildEditRedoPrompt({
        scope: t.chatStream.rejectScopeAllEdits,
        locale,
      }),
    );
  }, [locale, pendingEdits, offerRedo, reportRevisionAction, t.chatStream.rejectScopeAllEdits]);

  const hydrateChatFromProject = useCallback(
    (rawThreads: ChatThread[] | undefined): ChatThread[] => {
      skipNextEditPersistRef.current = true;
      const persisted = (rawThreads ?? []).filter(isPersistedThread);
      if (persisted.length) {
        setChatThreads(persisted);
        const first = persisted[0];
        setActiveChatId(first.id);
        setMessages(restoreMessages(first));
        restorePendingFromThread(first);
        return persisted;
      }
      const initial = makeThread(editorCopy(locale).sidebar.defaultChatTitle);
      setChatThreads([initial]);
      setActiveChatId(initial.id);
      setMessages(makeInitialMessages(locale));
      return [];
    },
    [locale, restorePendingFromThread, restoreMessages],
  );

  useEffect(() => {
    if (!projectId || !activeChatId) return;
    // Hydration sets activeChatId, which fires this effect with no real
    // inline-edit change to persist. Skip that run to avoid a redundant
    // PATCH /papers on open (which otherwise races the session sync write).
    if (skipNextEditPersistRef.current) {
      skipNextEditPersistRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      const updated = flushPendingEditsToThread();
      if (getPersistedThreads(updated).length > 0) {
        persistChatThreads(projectId, updated, onChatPersistError);
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [
    pendingEdits,
    activeEditId,
    activeChatId,
    projectId,
    flushPendingEditsToThread,
    onChatPersistError,
  ]);

  const handleProviderChange = useCallback(
    (p: LLMProvider) => {
      setLlmProvider(p);
      const info = providers.find((x) => x.id === p);
      if (info) setLlmModel(pickFirstFreeModel(info));
    },
    [providers, setLlmProvider, setLlmModel],
  );

  const chatProps = useMemo(
    () => ({
      messages,
      chatInput,
      onChatInputChange: setChatInput,
      onSend: handleSend,
      onStop: handleStopChat,
      chatEndRef,
      chatLoading,
      streamProgress: chatStreamProgress,
      providers,
      llmProvider,
      llmModel,
      onProviderChange: handleProviderChange,
      onModelChange: setLlmModel,
      onNewChat: handleNewChat,
      onOpenChat: () => setChatOpen(true),
      onCloseChat: () => setChatOpen(false),
      chatComposerMode,
      chatSelectionContext,
      onClearChatSelectionContext: handleClearChatSelectionContext,
      onUndo: undo,
      onRedo: redo,
      canUndo,
      canRedo,
      pendingSuggestion,
      onAcceptSuggestion: handleAcceptSuggestion,
      onRejectSuggestion: handleRejectSuggestion,
      composerHint,
    }),
    [
      messages,
      chatInput,
      handleSend,
      handleStopChat,
      chatLoading,
      chatStreamProgress,
      providers,
      llmProvider,
      llmModel,
      handleProviderChange,
      setLlmModel,
      handleNewChat,
      chatComposerMode,
      chatSelectionContext,
      handleClearChatSelectionContext,
      undo,
      redo,
      canUndo,
      canRedo,
      pendingSuggestion,
      handleAcceptSuggestion,
      handleRejectSuggestion,
      composerHint,
    ],
  );

  return {
    rebasePending,
    messages,
    setMessages,
    chatThreads,
    activeChatId,
    chatInput,
    setChatInput,
    chatOpen,
    setChatOpen,
    chatLoading,
    auditInProgress,
    auditSectionProgress,
    logicAuditScopeHint,
    chatStreamProgress,
    chatEndRef,
    chatSelectionContext,
    setChatSelectionContext,
    chatComposerMode,
    setChatComposerMode,
    pendingEdits,
    pendingSuggestion,
    activeEditId,
    setActiveEditId,
    resolveFileContent,
    proposeLocalEdits,
    followFileChanges,
    handleNewChat,
    handleSwitchChat,
    handleRenameChat,
    handleDeleteChat,
    handleSend,
    handleStopChat,
    openChatPanel,
    queueChatFollowUp,
    handleClearChatSelectionContext,
    handleAcceptSuggestion,
    handleRejectSuggestion,
    handleAcceptEdit,
    handleRejectEdit,
    handleAcceptAllEdits,
    handleRejectAllEdits,
    runLogicAuditFromPanel,
    runAgentEdit,
    askOptions,
    setAskOptions,
    askQuestion,
    hydrateChatFromProject,
    persistActiveThreadNow,
    chatProps,
  };
}
