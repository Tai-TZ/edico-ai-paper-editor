import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { planSectionReorder } from "@/lib/section-reorder";
import { toast } from "sonner";

import {
  fetchCitationRegistry,
  fetchRevisions,
  type LLMProvider,
  type LogicAuditReport,
  type ProviderInfo,
  type RevisionRecord,
} from "@/lib/api/academic";
import { editorCopy } from "@/lib/editor-i18n";
import { findCiteKeyLine } from "@/lib/citation-prompts";
import { resolveLogicIssueLine } from "@/lib/logic-audit";
import {
  formatPaperScoreGateError,
  logicAuditFingerprint,
  needsScoreGateAudit,
  runQuickLogicAuditForScore,
  SCORE_GATE_AUDIT_TIMEOUT_MS,
} from "@/lib/paper-score-audit";
import {
  buildStructureEditMessage,
  findSectionOutlineLine,
  type StructureSuggestion,
} from "@/lib/structure-suggestions";
import type { UiLanguage, ResearcherProfile } from "@/lib/researcher-profile";
import { planBibliographyEdit } from "@/lib/bibliography-insert";
import { planBibAppend } from "@/lib/api/citation-format-api";
import { planBibReplace } from "@/lib/research";
import { planCiteInsertion, type CiteCommand, type CiteTarget } from "@/lib/cite-insert";
import { askCopy } from "@/lib/ask-i18n";
import type { ResearchDraft } from "@/lib/api/research-api";
import { planRelatedWork } from "@/lib/related-work-insert";
import { researchCopy } from "@/lib/research-i18n";
import { referencesCopy } from "@/lib/references-i18n";
import { contentFingerprint } from "@/lib/pending-edit-utils";
import { planSectionSkeleton } from "@/lib/structure-skeleton";
import type { PendingEdit, ToolsTab } from "../types";
import type { EditorChatSideEffects } from "./useEditorChat";

export type EditorToolsChatBridge = {
  queueChatFollowUp: (prefill: string) => void;
  runAgentEdit: (message: string, userDisplay?: string) => void;
  openChatPanel: () => void;
  /** Queue client-built edits behind the Accept/Reject gate (see useEditorChat.proposeLocalEdits). */
  proposeLocalEdits: (edits: PendingEdit[]) => void;
  /** Current content of a project file (active buffer for the active file). */
  resolveFileContent: (path: string) => string;
  /** Make `path` the active file, so its proposed edit is the diff on screen. */
  openFile: (path: string) => void;
};

export type UseEditorToolsOptions = {
  projectId: string | undefined;
  locale: UiLanguage;
  mainLatexSource: string;
  mainFile: string;
  activeFile: string;
  integrityStrictness: ResearcherProfile["integrity_strictness"];
  llmProvider: LLMProvider;
  llmModel: string;
  providers: ProviderInfo[];
  switchActiveFile: (path: string) => void;
  jumpToOutlineLine: (line: number) => void;
  exportOpen: boolean;
  chatBridgeRef: MutableRefObject<EditorToolsChatBridge>;
  setMobileToolsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  panelAuditFingerprintFromBoot?: string | null;
  gateAuditFingerprintFromBoot?: string | null;
  bootLogicAuditReport?: LogicAuditReport | null;
  bootGateAuditReport?: LogicAuditReport | null;
};

const SCORE_AUDIT_TIMEOUT_MS = SCORE_GATE_AUDIT_TIMEOUT_MS;

export function useEditorTools({
  projectId,
  locale,
  mainLatexSource,
  mainFile,
  activeFile,
  integrityStrictness,
  llmProvider,
  llmModel,
  providers,
  switchActiveFile,
  jumpToOutlineLine,
  exportOpen,
  chatBridgeRef,
  setMobileToolsOpen,
  panelAuditFingerprintFromBoot = null,
  gateAuditFingerprintFromBoot = null,
  bootLogicAuditReport = null,
  bootGateAuditReport = null,
}: UseEditorToolsOptions) {
  const t = useMemo(() => editorCopy(locale), [locale]);

  const [toolsOpen, setToolsOpen] = useState(false);
  const [toolsTab, setToolsTab] = useState<ToolsTab>("info");
  const [citeTarget, setCiteTarget] = useState<CiteTarget | null>(null);
  const [revisionHistory, setRevisionHistory] = useState<RevisionRecord[]>([]);
  const [citationResults, setCitationResults] = useState<Record<string, unknown>[]>([]);
  const [citationSummary, setCitationSummary] = useState("");
  const [logicAuditReport, setLogicAuditReport] = useState<LogicAuditReport | null>(
    bootLogicAuditReport,
  );
  const [gateAuditReport, setGateAuditReport] = useState<LogicAuditReport | null>(
    bootGateAuditReport,
  );
  const [structureSuggestions, setStructureSuggestions] = useState<StructureSuggestion[]>([]);
  const [scoreAuditLoading, setScoreAuditLoading] = useState(false);
  const [scoreAuditProgress, setScoreAuditProgress] = useState<string | null>(null);
  const [scoreAuditError, setScoreAuditError] = useState<string | null>(null);

  const scoreAuditAbortRef = useRef<AbortController | null>(null);
  const lastPanelAuditFingerprintRef = useRef<string | null>(panelAuditFingerprintFromBoot);
  const lastGateAuditFingerprintRef = useRef<string | null>(gateAuditFingerprintFromBoot);
  const scoreAuditAttemptedForRef = useRef<string | null>(null);

  const loadSessionAudit = useCallback(async (sessionId: string) => {
    const [revisions, citations] = await Promise.all([
      fetchRevisions(sessionId).catch(() => [] as RevisionRecord[]),
      fetchCitationRegistry(sessionId).catch(() => ({
        results: [] as Record<string, unknown>[],
        summary: "",
      })),
    ]);
    setRevisionHistory(revisions);
    setCitationResults(citations.results);
    setCitationSummary(citations.summary);
  }, []);

  const refreshRevisions = useCallback(() => {
    if (!projectId) return;
    void fetchRevisions(projectId)
      .then(setRevisionHistory)
      .catch(() => toast.error(t.errors.revisionFailed));
  }, [projectId, t.errors.revisionFailed]);

  useEffect(() => {
    if (!projectId || !toolsOpen) return;
    void loadSessionAudit(projectId);
  }, [projectId, toolsOpen, loadSessionAudit]);

  useEffect(() => {
    if (bootLogicAuditReport) {
      setLogicAuditReport(bootLogicAuditReport);
      lastPanelAuditFingerprintRef.current = panelAuditFingerprintFromBoot;
    }
    if (bootGateAuditReport) {
      setGateAuditReport(bootGateAuditReport);
      lastGateAuditFingerprintRef.current = gateAuditFingerprintFromBoot;
    }
  }, [
    bootLogicAuditReport,
    bootGateAuditReport,
    panelAuditFingerprintFromBoot,
    gateAuditFingerprintFromBoot,
  ]);

  // New results bring their tab forward. Not from the panel: it mounts each time it opens, so
  // results that were already there would take it away from the tab it was opened on.
  useEffect(() => {
    if (logicAuditReport?.sections?.length) setToolsTab("logic");
  }, [logicAuditReport]);

  useEffect(() => {
    if (structureSuggestions.length) setToolsTab("structure");
  }, [structureSuggestions]);

  const chatSideEffects = useMemo<EditorChatSideEffects>(
    () => ({
      setToolsOpen,
      setToolsTab,
      setLogicAuditReport,
      setCitationResults,
      setCitationSummary,
      setStructureSuggestions,
      lastPanelAuditFingerprintRef,
    }),
    [],
  );

  const auditReportStale = useMemo(
    () =>
      Boolean(
        logicAuditReport?.sections?.length &&
        lastPanelAuditFingerprintRef.current &&
        logicAuditFingerprint(mainLatexSource) !== lastPanelAuditFingerprintRef.current,
      ),
    [logicAuditReport, mainLatexSource],
  );

  const logicAuditProgressDetail = null;

  const logicAuditEngineAvailable = useMemo(
    () => providers.some((p) => p.id === "google"),
    [providers],
  );

  const runScoreGateAudit = useCallback(async () => {
    if (!projectId || scoreAuditLoading) return;

    if (!logicAuditEngineAvailable) {
      const fp = logicAuditFingerprint(mainLatexSource);
      scoreAuditAttemptedForRef.current = fp;
      setScoreAuditError(
        locale === "vi"
          ? "Cần Google AI provider — cấu hình trong Settings."
          : "Google AI provider required — configure in Settings.",
      );
      return;
    }

    scoreAuditAbortRef.current?.abort();
    const abort = new AbortController();
    scoreAuditAbortRef.current = abort;

    const fingerprint = logicAuditFingerprint(mainLatexSource);
    scoreAuditAttemptedForRef.current = fingerprint;

    setScoreAuditLoading(true);
    setScoreAuditError(null);
    setScoreAuditProgress(t.scoreGate.hintLoading);

    const timeoutId = setTimeout(() => {
      if (!abort.signal.aborted) {
        abort.abort();
        setScoreAuditLoading(false);
        setScoreAuditProgress(null);
        setScoreAuditError(
          locale === "vi"
            ? "Phản biện AI quá thời gian — thử lại hoặc chọn bài ngắn hơn."
            : "AI review timed out — try again or use a shorter manuscript.",
        );
      }
    }, SCORE_AUDIT_TIMEOUT_MS);

    try {
      const report = await runQuickLogicAuditForScore({
        latex: mainLatexSource,
        sessionId: projectId,
        integrityStrictness,
        llmProvider,
        llmModel,
        locale,
        signal: abort.signal,
        onProgress: (label) => setScoreAuditProgress(label),
      });
      if (abort.signal.aborted) return;
      if (report?.sections?.length) {
        setGateAuditReport(report);
        lastGateAuditFingerprintRef.current = fingerprint;
      } else {
        setGateAuditReport(null);
        setScoreAuditError(
          locale === "vi"
            ? "Không nhận được báo cáo phản biện — điểm dựa trên tiêu chí kỹ thuật."
            : "No peer review report — score uses technical criteria only.",
        );
      }
    } catch (error) {
      if (abort.signal.aborted) return;
      const message = error instanceof Error ? error.message : "";
      setGateAuditReport(null);
      setScoreAuditError(formatPaperScoreGateError(message, locale));
    } finally {
      clearTimeout(timeoutId);
      setScoreAuditLoading(false);
      setScoreAuditProgress(null);
      scoreAuditAbortRef.current = null;
    }
  }, [
    projectId,
    scoreAuditLoading,
    mainLatexSource,
    integrityStrictness,
    llmProvider,
    llmModel,
    locale,
    logicAuditEngineAvailable,
    t.scoreGate.hintLoading,
  ]);

  const retryScoreGateAudit = useCallback(() => {
    scoreAuditAttemptedForRef.current = null;
    setScoreAuditError(null);
    void runScoreGateAudit();
  }, [runScoreGateAudit]);

  const tryStartScoreGateAudit = useCallback(() => {
    if (!exportOpen) {
      scoreAuditAbortRef.current?.abort();
      scoreAuditAbortRef.current = null;
      scoreAuditAttemptedForRef.current = null;
      setScoreAuditLoading(false);
      setScoreAuditProgress(null);
      return;
    }
    if (!projectId || scoreAuditLoading) return;

    const fingerprint = logicAuditFingerprint(mainLatexSource);
    if (scoreAuditAttemptedForRef.current === fingerprint) return;
    if (
      !needsScoreGateAudit(mainLatexSource, gateAuditReport, lastGateAuditFingerprintRef.current)
    ) {
      return;
    }
    void runScoreGateAudit();
  }, [
    exportOpen,
    projectId,
    scoreAuditLoading,
    mainLatexSource,
    gateAuditReport,
    runScoreGateAudit,
  ]);

  /** Propose an empty skeleton for a missing IMRaD section (no LLM) behind the Accept/Reject gate. */
  const insertStructureSkeleton = useCallback(
    (suggestion: StructureSuggestion) => {
      const bridge = chatBridgeRef.current;
      const copy = editorCopy(locale).tools;
      const section = (suggestion.section ?? "").trim();
      const content = bridge.resolveFileContent(mainFile);
      const plan = planSectionSkeleton(content, section, copy.structureSkeletonTodo(section));
      if (!plan) {
        toast.error(copy.structureSkeletonNoAnchor);
        return;
      }
      bridge.proposeLocalEdits([
        {
          id: `structure-skeleton-${section.toLowerCase()}`,
          file: mainFile,
          section,
          applyMode: "selection",
          originalText: plan.originalText,
          replacementText: plan.replacementText,
          description: copy.structureSkeletonDescription(section),
          flags: [],
          accepted: false,
          sourceFingerprint: contentFingerprint(content),
        },
      ]);
      bridge.openFile(mainFile);
      setMobileToolsOpen(false);
    },
    [locale, mainFile, setMobileToolsOpen, chatBridgeRef],
  );

  /** Propose the main file's top-level sections in IMRaD order (moved, not rewritten) for review. */
  const reorderSections = useCallback(() => {
    const bridge = chatBridgeRef.current;
    const copy = editorCopy(locale).tools;
    const content = bridge.resolveFileContent(mainFile);
    const read = (name: string) => {
      for (const path of [name, `${name}.tex`]) {
        const text = bridge.resolveFileContent(path);
        if (text) return text;
      }
      return null;
    };
    const plan = planSectionReorder(content, read);
    if (!plan) {
      toast.info(copy.structureAlreadyOrdered);
      return;
    }
    bridge.proposeLocalEdits([
      {
        id: "structure-reorder",
        file: mainFile,
        section: "Structure",
        applyMode: "selection",
        exact: true,
        selectionStart: plan.start,
        selectionEnd: plan.end,
        originalText: plan.originalText,
        replacementText: plan.replacementText,
        description: copy.structureReorderDescription(plan.order.join(" → ")),
        flags: [],
        accepted: false,
        sourceFingerprint: contentFingerprint(content),
      },
    ]);
    bridge.openFile(mainFile);
    setMobileToolsOpen(false);
  }, [locale, mainFile, setMobileToolsOpen, chatBridgeRef]);

  /** Propose a formatted `thebibliography` block for the main file; false when it has no anchor. */
  const insertBibliography = useCallback(
    (block: string, styleLabel: string): boolean => {
      const bridge = chatBridgeRef.current;
      const content = bridge.resolveFileContent(mainFile);
      const plan = planBibliographyEdit(content, block);
      if (!plan) return false;
      bridge.proposeLocalEdits([
        {
          id: "formatted-bibliography",
          file: mainFile,
          section: "References",
          applyMode: "selection",
          originalText: plan.originalText,
          replacementText: plan.replacementText,
          description: editorCopy(locale).tools.referencesEditDescription(styleLabel),
          flags: [],
          accepted: false,
          sourceFingerprint: contentFingerprint(content),
        },
      ]);
      bridge.openFile(mainFile);
      setMobileToolsOpen(false);
      return true;
    },
    [locale, mainFile, setMobileToolsOpen, chatBridgeRef],
  );

  /** Propose appending a looked-up BibTeX entry to a .bib file (document edit behind Accept/Reject). */
  const addBibEntry = useCallback(
    (path: string, entry: string, key: string): boolean => {
      const bridge = chatBridgeRef.current;
      const content = bridge.resolveFileContent(path);
      const plan = planBibAppend(content, entry);
      bridge.proposeLocalEdits([
        {
          id: `add-bib-entry-${key}`,
          file: path,
          section: key,
          applyMode: plan.applyMode,
          originalText: plan.originalText,
          replacementText: plan.replacementText,
          description: referencesCopy(locale).add.editDescription(key),
          flags: [],
          accepted: false,
          sourceFingerprint: contentFingerprint(content),
        },
      ]);
      bridge.openFile(path);
      setMobileToolsOpen(false);
      return true;
    },
    [locale, setMobileToolsOpen, chatBridgeRef],
  );

  /** Propose appending several imported entries to a .bib file as one reviewed edit. */
  const addBibEntries = useCallback(
    (path: string, entries: string, count: number): boolean => {
      const bridge = chatBridgeRef.current;
      const content = bridge.resolveFileContent(path);
      const plan = planBibAppend(content, entries);
      bridge.proposeLocalEdits([
        {
          id: `import-bib-entries-${path}`,
          file: path,
          section: referencesCopy(locale).bulk.title,
          applyMode: plan.applyMode,
          originalText: plan.originalText,
          replacementText: plan.replacementText,
          description: referencesCopy(locale).bulk.editDescription(count),
          flags: [],
          accepted: false,
          sourceFingerprint: contentFingerprint(content),
        },
      ]);
      bridge.openFile(path);
      setMobileToolsOpen(false);
      return true;
    },
    [locale, setMobileToolsOpen, chatBridgeRef],
  );

  /**
   * Propose a Related Work draft: its text at the end of that section (or a new one), and the .bib
   * entries it needs. False when the paper has no place for it.
   */
  const proposeRelatedWork = useCallback(
    (draft: ResearchDraft, files: string[], bibPath: string): boolean => {
      const bridge = chatBridgeRef.current;
      const texFiles = files.map((path) => ({ path, content: bridge.resolveFileContent(path) }));
      const plan = planRelatedWork(texFiles, mainFile, draft.text);
      if (!plan) return false;
      const copy = askCopy(locale).draft;
      const edits: PendingEdit[] = [
        {
          id: "research-draft-section",
          file: plan.file,
          section: copy.section,
          applyMode: "selection",
          exact: true,
          selectionStart: plan.position,
          selectionEnd: plan.position,
          originalText: "",
          replacementText: plan.text,
          description: copy.description(draft.papers),
          flags: draft.flags.map((f) => ({ ...f, message: copy.newNumbers(f.message) })),
          revisionId: draft.revision_id || undefined,
          accepted: false,
          sourceFingerprint: contentFingerprint(bridge.resolveFileContent(plan.file)),
        },
      ];
      if (draft.bib_entries) {
        const bibContent = bridge.resolveFileContent(bibPath);
        const bibPlan = planBibAppend(bibContent, draft.bib_entries);
        edits.push({
          id: "research-draft-bib",
          file: bibPath,
          section: referencesCopy(locale).bulk.title,
          applyMode: bibPlan.applyMode,
          originalText: bibPlan.originalText,
          replacementText: bibPlan.replacementText,
          description: referencesCopy(locale).bulk.editDescription(draft.new_keys.length),
          flags: [],
          accepted: false,
          sourceFingerprint: contentFingerprint(bibContent),
        });
      }
      bridge.proposeLocalEdits(edits);
      bridge.openFile(plan.file);
      setMobileToolsOpen(false);
      return true;
    },
    [locale, mainFile, setMobileToolsOpen, chatBridgeRef],
  );

  const replaceBibEntry = useCallback(
    (path: string, key: string, entry: string): boolean => {
      const bridge = chatBridgeRef.current;
      const content = bridge.resolveFileContent(path);
      const plan = planBibReplace(content, key, entry);
      if (!plan) return false;
      bridge.proposeLocalEdits([
        {
          id: `replace-bib-entry-${key}`,
          file: path,
          section: key,
          applyMode: plan.applyMode,
          originalText: plan.originalText,
          replacementText: plan.replacementText,
          description: researchCopy(locale).references.replaceDescription(key),
          flags: [],
          accepted: false,
          sourceFingerprint: contentFingerprint(content),
        },
      ]);
      bridge.openFile(path);
      setMobileToolsOpen(false);
      return true;
    },
    [locale, setMobileToolsOpen, chatBridgeRef],
  );

  /** Open Tools → Research on "cite this sentence" for `target`. */
  const openCite = useCallback(
    (target: CiteTarget) => {
      setCiteTarget(target);
      setToolsOpen(true);
      setToolsTab("research");
      setMobileToolsOpen(false);
    },
    [setMobileToolsOpen],
  );

  /**
   * Propose citing `key` at the end of the target sentence, plus the .bib entry when it is new.
   * Both edits go through Accept/Reject. Returns "stale" when the sentence changed since selection.
   */
  const citeWork = useCallback(
    (
      target: CiteTarget,
      key: string,
      command: CiteCommand,
      bib: { path: string; entry: string } | null,
    ): "proposed" | "stale" => {
      const bridge = chatBridgeRef.current;
      const content = bridge.resolveFileContent(target.file);
      const plan = planCiteInsertion(content, target, key, command);
      if (!plan) return "stale";
      const copy = researchCopy(locale).cite;
      const edits: PendingEdit[] = [
        {
          id: `cite-${key}-${target.start}`,
          file: target.file,
          section: key,
          applyMode: "selection",
          originalText: plan.originalText,
          replacementText: plan.replacementText,
          selectionStart: plan.selectionStart,
          selectionEnd: plan.selectionEnd,
          description: copy.citeDescription(key),
          flags: [],
          accepted: false,
          sourceFingerprint: contentFingerprint(content),
        },
      ];
      if (bib) {
        const bibContent = bridge.resolveFileContent(bib.path);
        const bibPlan = planBibAppend(bibContent, bib.entry);
        edits.push({
          id: `add-bib-entry-${key}`,
          file: bib.path,
          section: key,
          applyMode: bibPlan.applyMode,
          originalText: bibPlan.originalText,
          replacementText: bibPlan.replacementText,
          description: referencesCopy(locale).add.editDescription(key),
          flags: [],
          accepted: false,
          sourceFingerprint: contentFingerprint(bibContent),
        });
      }
      bridge.proposeLocalEdits(edits);
      bridge.openFile(target.file);
      setMobileToolsOpen(false);
      return "proposed";
    },
    [locale, setMobileToolsOpen, chatBridgeRef],
  );

  const applyStructureFix = useCallback(
    (suggestion: StructureSuggestion) => {
      const bridge = chatBridgeRef.current;
      const section = (suggestion.section ?? "").trim();
      const message = buildStructureEditMessage(suggestion, locale);
      const display = section
        ? locale === "vi"
          ? `/edit · Sửa ngay: ${section}`
          : `/edit · Apply fix: ${section}`
        : `/edit · ${message.slice(0, 56)}`;
      bridge.runAgentEdit(message, display);
      setMobileToolsOpen(false);
      bridge.openChatPanel();
    },
    [locale, setMobileToolsOpen, chatBridgeRef],
  );

  const jumpToStructureSection = useCallback(
    (sectionName: string) => {
      const line = findSectionOutlineLine(mainLatexSource, sectionName);
      if (mainFile !== activeFile) {
        switchActiveFile(mainFile);
      }
      if (line) jumpToOutlineLine(line);
    },
    [mainLatexSource, mainFile, activeFile, switchActiveFile, jumpToOutlineLine],
  );

  const jumpToCitation = useCallback(
    (citeKey: string) => {
      const line = findCiteKeyLine(mainLatexSource, citeKey);
      if (mainFile !== activeFile) {
        switchActiveFile(mainFile);
      }
      if (line) jumpToOutlineLine(line);
    },
    [mainLatexSource, mainFile, activeFile, switchActiveFile, jumpToOutlineLine],
  );

  const askDicoCitation = useCallback(
    (prefill: string, citeKey?: string) => {
      if (citeKey?.trim()) {
        jumpToCitation(citeKey);
      }
      chatBridgeRef.current.queueChatFollowUp(prefill);
    },
    [jumpToCitation, chatBridgeRef],
  );

  const jumpToLogicIssue = useCallback(
    (sectionName: string, excerpt?: string) => {
      const line = resolveLogicIssueLine(mainLatexSource, sectionName, excerpt);
      if (mainFile !== activeFile) {
        switchActiveFile(mainFile);
      }
      if (line) jumpToOutlineLine(line);
    },
    [mainLatexSource, mainFile, activeFile, switchActiveFile, jumpToOutlineLine],
  );

  const canJumpToLogicIssue = useCallback(
    (sectionName: string, excerpt?: string) =>
      resolveLogicIssueLine(mainLatexSource, sectionName, excerpt) != null,
    [mainLatexSource],
  );

  const askDicoLogicIssue = useCallback(
    (prefill: string, sectionName: string, excerpt?: string) => {
      jumpToLogicIssue(sectionName, excerpt);
      chatBridgeRef.current.queueChatFollowUp(prefill);
    },
    [jumpToLogicIssue, chatBridgeRef],
  );

  const canJumpToStructureSection = useCallback(
    (sectionName: string) => findSectionOutlineLine(mainLatexSource, sectionName) != null,
    [mainLatexSource],
  );

  const toolsPanelProps = useMemo(
    () => ({
      revisions: revisionHistory,
      citationResults,
      citationSummary,
      logicAuditReport,
      structureSuggestions,
      toolsTab,
      onToolsTabChange: setToolsTab,
      onJumpToStructureSection: jumpToStructureSection,
      canJumpToStructureSection,
      onAskDicoStructure: (prefill: string) => chatBridgeRef.current.queueChatFollowUp(prefill),
      onApplyStructureFix: applyStructureFix,
      onInsertStructureSkeleton: insertStructureSkeleton,
      onReorderSections: reorderSections,
      onInsertBibliography: insertBibliography,
      onAddBibEntry: addBibEntry,
      onAddBibEntries: addBibEntries,
      onReplaceBibEntry: replaceBibEntry,
      citeTarget,
      onCiteWork: citeWork,
      onClearCiteTarget: () => setCiteTarget(null),
      onAskDicoCitation: askDicoCitation,
      onJumpToLogicIssue: jumpToLogicIssue,
      onAskDicoLogic: askDicoLogicIssue,
      canJumpToLogicIssue,
      logicAuditReportStale: auditReportStale,
      logicAuditProgressDetail,
      logicAuditEngineAvailable,
      onCitationsUpdated: (results: Record<string, unknown>[], summary: string) => {
        setCitationResults(results);
        setCitationSummary(summary);
      },
      llmProvider,
      llmModel,
    }),
    [
      llmProvider,
      llmModel,
      chatBridgeRef,
      revisionHistory,
      citationResults,
      citationSummary,
      logicAuditReport,
      structureSuggestions,
      toolsTab,
      jumpToStructureSection,
      canJumpToStructureSection,
      applyStructureFix,
      insertStructureSkeleton,
      reorderSections,
      insertBibliography,
      addBibEntry,
      addBibEntries,
      replaceBibEntry,
      citeTarget,
      citeWork,
      askDicoCitation,
      jumpToLogicIssue,
      askDicoLogicIssue,
      canJumpToLogicIssue,
      auditReportStale,
      logicAuditProgressDetail,
      logicAuditEngineAvailable,
    ],
  );

  const openCitationsTab = useCallback(() => {
    setToolsOpen(true);
    setToolsTab("citations");
    setMobileToolsOpen(false);
  }, [setMobileToolsOpen]);

  const openPreflightTab = useCallback(() => {
    setToolsOpen(true);
    setToolsTab("preflight");
    setMobileToolsOpen(false);
  }, [setMobileToolsOpen]);

  const exportDialogProps = useMemo(
    () => ({
      logicAuditReport: gateAuditReport,
      auditLoading: scoreAuditLoading,
      auditProgress: scoreAuditProgress,
      auditError: scoreAuditError,
      onRetryAudit: retryScoreGateAudit,
      onOpenCitationsTab: openCitationsTab,
      onOpenPreflightTab: openPreflightTab,
    }),
    [
      gateAuditReport,
      scoreAuditLoading,
      scoreAuditProgress,
      scoreAuditError,
      retryScoreGateAudit,
      openCitationsTab,
      openPreflightTab,
    ],
  );

  return {
    toolsOpen,
    setToolsOpen,
    toolsTab,
    setToolsTab,
    scoreAuditLoading,
    chatSideEffects,
    refreshRevisions,
    loadSessionAudit,
    toolsPanelProps,
    exportDialogProps,
    openCite,
    tryStartScoreGateAudit,
    addBibEntry,
    citeWork,
    proposeRelatedWork,
    retryScoreGateAudit,
  };
}
