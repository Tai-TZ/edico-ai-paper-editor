import {
  memo,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { HelpCircle, X } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useLocale } from "@/components/locale-context";
import { CitationRelevancePanel } from "@/components/editor/citation-relevance-panel";
import { LogicAuditPanel } from "@/components/editor/logic-audit-panel";
import { PeerReviewPanel } from "@/components/editor/peer-review-panel";
import { StructureSuggestionsPanel } from "@/components/editor/structure-suggestions-panel";
import { Switch } from "@/components/ui/switch";
import { verifyCitations, type LogicAuditReport, type RevisionRecord } from "@/lib/api/academic";
import type { LLMProvider } from "@/lib/api/academic";
import type {
  PreflightFinding,
  PreflightProfileInput,
  PreflightReport,
} from "@/lib/api/preflight-api";
import { editorCopy, revisionActionLabel, translateCitationSummary } from "@/lib/editor-i18n";
import { peerReviewCopy } from "@/lib/peer-review-i18n";
import { preflightCopy } from "@/lib/preflight-i18n";
import { buildCitationFixPrompt } from "@/lib/citation-prompts";
import {
  formatTimeAgo,
  parseApiTimestamp,
  type ProjectAsset,
  type ProjectFile,
} from "@/lib/project-store";
import { ReferencesPanel } from "@/components/editor/references-panel";
import { AddReferencePanel } from "@/components/editor/add-reference-panel";
import { ImportReferencesPanel } from "@/components/editor/import-references-panel";
import { ResearchPanel } from "@/components/editor/research-panel";
import { TargetVenueBanner } from "@/components/editor/target-venue-banner";
import { researchCopy } from "@/lib/research-i18n";
import { SourceExportSection } from "@/components/editor/source-export-section";
import { WordExportSection } from "@/components/editor/word-export-section";
import { collectPreflightBibContent } from "@/lib/preflight-panel";
import type { LogicAuditMode, LogicAuditScope } from "@/lib/logic-audit";
import type { StructureSuggestion } from "@/lib/structure-suggestions";
import { countDiffStats } from "../lib/editor-project-stats";
import { paperStats } from "../lib/paper-stats";
import type { ToolsTab } from "../types";
import type { CiteTarget } from "@/lib/cite-insert";
import type { TargetVenue } from "@/lib/api/research-api";
import type { ResearchSnapshot } from "@/lib/research";
import type { CiteWorkHandler } from "@/components/editor/research-cite-section";
import { PreflightPanel } from "./PreflightPanel";

export const ToolsPanel = memo(function ToolsPanel({
  latex,
  projectId,
  autoCompile,
  onAutoCompileChange,
  revisions,
  citationResults: citationResultsProp,
  citationSummary: citationSummaryProp,
  logicAuditReport: logicAuditReportProp,
  structureSuggestions = [],
  toolsTab,
  onToolsTabChange,
  onJumpToStructureSection,
  canJumpToStructureSection,
  onAskDicoStructure,
  onApplyStructureFix,
  onInsertStructureSkeleton,
  onReorderSections,
  onInsertBibliography,
  onAddBibEntry,
  onAddBibEntries,
  onReplaceBibEntry,
  citeTarget,
  onCiteWork,
  onClearCiteTarget,
  targetVenue = null,
  onTargetVenueChange,
  researchSnapshot = null,
  onResearchSnapshotChange,
  commentsPanel = null,
  historyPanel = null,
  coverLetterPanel = null,
  commentsLabel,
  projectFiles = [],
  projectAssets = [],
  compiledBbl = null,
  projectName = "",
  mainFile = "main.tex",
  onAskDicoCitation,
  onRunLogicAudit,
  logicAuditLoading = false,
  logicAuditReportStale = false,
  logicAuditProgressDetail = null,
  logicAuditSectionProgress = null,
  logicAuditEngineAvailable = true,
  logicAuditScopeHint = null,
  onCancelLogicAudit,
  onJumpToLogicIssue,
  onAskDicoLogic,
  canJumpToLogicIssue,
  onCitationsUpdated,
  onClose,
  llmProvider,
  llmModel,
  preflightReport,
  preflightLoading = false,
  preflightError = null,
  preflightProfile,
  onPreflightProfileChange,
  onRunPreflight,
  onJumpToPreflightFinding,
  canJumpToPreflightFinding,
  preflightPageCount = null,
  preflightHasPdf = false,
}: {
  latex: string;
  projectId: string;
  autoCompile: boolean;
  onAutoCompileChange: (enabled: boolean) => void;
  revisions: RevisionRecord[];
  citationResults: Record<string, unknown>[];
  citationSummary: string;
  logicAuditReport: LogicAuditReport | null;
  structureSuggestions?: StructureSuggestion[];
  toolsTab: ToolsTab;
  onToolsTabChange: (tab: ToolsTab) => void;
  onJumpToStructureSection: (sectionName: string) => void;
  canJumpToStructureSection: (sectionName: string) => boolean;
  onAskDicoStructure: (prefill: string) => void;
  onApplyStructureFix?: (suggestion: StructureSuggestion) => void;
  onInsertStructureSkeleton?: (suggestion: StructureSuggestion) => void;
  onReorderSections?: () => void;
  onInsertBibliography?: (block: string, styleLabel: string) => boolean;
  onAddBibEntry?: (path: string, entry: string, key: string) => boolean;
  onAddBibEntries?: (path: string, entries: string, count: number) => boolean;
  onReplaceBibEntry?: (path: string, key: string, entry: string) => boolean;
  citeTarget?: CiteTarget | null;
  onCiteWork?: CiteWorkHandler;
  onClearCiteTarget?: () => void;
  targetVenue?: TargetVenue | null;
  onTargetVenueChange?: (venue: TargetVenue | null) => void;
  researchSnapshot?: ResearchSnapshot | null;
  onResearchSnapshotChange?: (snapshot: ResearchSnapshot) => void;
  /** Tools → Comments (shared papers only). */
  commentsPanel?: ReactNode;
  /** Document history (saved versions), shown above the AI revision log on Versions. */
  historyPanel?: ReactNode;
  /** The letter to the editor, above the checks on Preflight (people who can edit). */
  coverLetterPanel?: ReactNode;
  commentsLabel?: string;
  projectFiles?: ProjectFile[];
  projectAssets?: ProjectAsset[];
  /** The .bbl of the last successful compile, for the arXiv source zip. */
  compiledBbl?: string | null;
  projectName?: string;
  mainFile?: string;
  onAskDicoCitation: (prefill: string, citeKey?: string) => void;
  onRunLogicAudit: (mode: LogicAuditMode, scope: LogicAuditScope, sections: string[]) => void;
  logicAuditLoading?: boolean;
  logicAuditReportStale?: boolean;
  logicAuditProgressDetail?: string | null;
  logicAuditSectionProgress?: { completed: number; total: number } | null;
  logicAuditEngineAvailable?: boolean;
  logicAuditScopeHint?: LogicAuditScope | null;
  onCancelLogicAudit?: () => void;
  onJumpToLogicIssue?: (sectionName: string, excerpt?: string) => void;
  onAskDicoLogic?: (prefill: string, sectionName: string, excerpt?: string) => void;
  canJumpToLogicIssue?: (sectionName: string, excerpt?: string) => boolean;
  onCitationsUpdated: (results: Record<string, unknown>[], summary: string) => void;
  /** Left out on a phone, where the sheet around the panel has its own close button. */
  onClose?: () => void;
  llmProvider?: LLMProvider;
  llmModel?: string;
  preflightReport: PreflightReport | null;
  preflightLoading?: boolean;
  preflightError?: string | null;
  preflightProfile: PreflightProfileInput;
  onPreflightProfileChange: (profile: PreflightProfileInput) => void;
  onRunPreflight: () => void;
  onJumpToPreflightFinding: (finding: PreflightFinding) => void;
  canJumpToPreflightFinding: (finding: PreflightFinding) => boolean;
  preflightPageCount?: number | null;
  preflightHasPdf?: boolean;
}) {
  const tab = toolsTab;
  const setTab = onToolsTabChange;
  const { locale } = useLocale();
  const t = editorCopy(locale);
  const [citationResults, setCitationResults] = useState(citationResultsProp);
  const [citationSummary, setCitationSummary] = useState(citationSummaryProp);
  const [citationLoading, setCitationLoading] = useState(false);

  // A tab opened from elsewhere (e.g. Comment on a selection) may sit past the visible edge of
  // the scrolling tab bar, as it does on phones: bring it into view.
  const tabNavRef = useRef<HTMLElement>(null);
  useEffect(() => {
    tabNavRef.current
      ?.querySelector<HTMLElement>(".tools-tab-btn.is-active")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [tab]);

  useEffect(() => {
    setCitationResults(citationResultsProp);
    setCitationSummary(citationSummaryProp);
  }, [citationResultsProp, citationSummaryProp]);

  const sortedRevisions = useMemo(
    () =>
      [...revisions].sort(
        (a, b) => parseApiTimestamp(b.created_at) - parseApiTimestamp(a.created_at),
      ),
    [revisions],
  );

  // Counting scans the whole paper: at background priority, and only when a file changed.
  const deferredFiles = useDeferredValue(projectFiles);
  const stats = useMemo(() => paperStats(deferredFiles, mainFile), [deferredFiles, mainFile]);

  const statCards: { label: string; value: number }[] = [
    { label: t.tools.stats.words, value: stats.words },
    { label: t.tools.stats.wordsInText, value: stats.wordsInText },
    { label: t.tools.stats.wordsInHeaders, value: stats.wordsInHeaders },
    { label: t.tools.stats.wordsInCaptions, value: stats.wordsInCaptions },
    { label: t.tools.stats.headers, value: stats.headers },
    { label: t.tools.stats.figures, value: stats.figures },
    { label: t.tools.stats.mathInlines, value: stats.mathInlines },
    { label: t.tools.stats.mathDisplayed, value: stats.mathDisplayed },
  ];

  const handleVerifyCitations = async () => {
    if (!projectId) return;
    setCitationLoading(true);
    try {
      // Every project .bib, not only an inline thebibliography: the session holds the main file only.
      const result = await verifyCitations(projectId, collectPreflightBibContent(projectFiles));
      setCitationResults(result.results);
      setCitationSummary(result.summary);
      onCitationsUpdated(result.results, result.summary);
    } catch {
      setCitationSummary(t.tools.citationVerifyError);
    } finally {
      setCitationLoading(false);
    }
  };

  return (
    <section className="tools-panel flex h-full min-h-0 flex-col bg-secondary/20">
      <div className="flex min-w-0 shrink-0 items-start gap-2 border-b border-border bg-card px-3 py-2">
        <nav
          ref={tabNavRef}
          className="tools-tab-nav flex min-w-0 flex-1 items-center gap-1 overflow-x-auto md:flex-wrap"
        >
          {(
            [
              { id: "info" as const, label: t.tools.projectInfo },
              { id: "structure" as const, label: t.tools.structure },
              { id: "logic" as const, label: t.tools.logicAudit },
              { id: "citations" as const, label: t.tools.citations },
              {
                id: "research" as const,
                label: researchSnapshot?.newIds.length
                  ? `${researchCopy(locale).tab} (${researchSnapshot.newIds.length})`
                  : researchCopy(locale).tab,
              },
              { id: "peerReview" as const, label: peerReviewCopy(locale).tab },
              { id: "preflight" as const, label: preflightCopy(locale).tab },
              { id: "versions" as const, label: t.tools.versions },
              ...(commentsPanel
                ? [{ id: "comments" as const, label: commentsLabel ?? "Comments" }]
                : []),
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`tools-tab-btn ${tab === item.id ? "is-active" : ""}`}
              aria-pressed={tab === item.id}
            >
              {item.label}
            </button>
          ))}
        </nav>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label={t.tools.close}
            title={t.tools.close}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      <div className="soft-scrollbar flex-1 overflow-y-auto p-4 md:p-5">
        {tab === "info" ? (
          <div className="tools-section">
            <h2 className="tools-section-title">{t.tools.settings}</h2>
            <div className="tools-setting-row">
              <div className="tools-setting-copy">
                <span className="tools-setting-label">{t.tools.autoCompile}</span>
                <span className="tools-setting-hint">{t.tools.autoCompileHint}</span>
              </div>
              <Switch
                id="tools-auto-compile"
                checked={autoCompile}
                onCheckedChange={onAutoCompileChange}
                aria-label={t.tools.autoCompile}
              />
            </div>

            <div className="tools-setting-row">
              <div className="tools-setting-copy">
                <span className="tools-setting-label">{t.tools.researcherProfile}</span>
                <span className="tools-setting-hint">{t.tools.researcherProfileHint}</span>
              </div>
              <Link
                to="/profile"
                className="rounded-md border border-border/60 px-2.5 py-1 text-xs font-medium transition hover:bg-secondary"
              >
                {t.tools.open}
              </Link>
            </div>

            <h2 className="tools-section-title mt-6">{t.tools.summary}</h2>
            <div className="tools-stat-grid">
              {statCards.map((card) => (
                <div key={card.label} className="tools-stat-card">
                  <span className="tools-stat-label">{card.label}</span>
                  <span className="tools-stat-value">{card.value}</span>
                </div>
              ))}
            </div>

            <SourceExportSection
              projectName={projectName}
              files={projectFiles}
              assets={projectAssets}
              mainFile={mainFile}
              compiledBbl={compiledBbl}
            />
            {projectId ? <WordExportSection paperId={projectId} /> : null}
          </div>
        ) : tab === "structure" ? (
          <div className="tools-section">
            <h2 className="tools-section-title">{t.tools.structure}</h2>
            <StructureSuggestionsPanel
              suggestions={structureSuggestions}
              onJumpToSection={onJumpToStructureSection}
              onAskDico={onAskDicoStructure}
              onApplyFix={onApplyStructureFix}
              onInsertSkeleton={onInsertStructureSkeleton}
              onReorder={onReorderSections}
              canJump={canJumpToStructureSection}
            />
          </div>
        ) : tab === "logic" ? (
          <div className="tools-section">
            <h2 className="tools-section-title">{t.tools.logicAudit}</h2>
            <LogicAuditPanel
              latex={latex}
              report={logicAuditReportProp}
              loading={logicAuditLoading}
              reportStale={logicAuditReportStale}
              progressDetail={logicAuditProgressDetail}
              sectionProgress={logicAuditSectionProgress}
              engineAvailable={logicAuditEngineAvailable}
              scopeHint={logicAuditScopeHint}
              onRun={onRunLogicAudit}
              onCancel={onCancelLogicAudit}
              onJumpToIssue={onJumpToLogicIssue}
              onAskDico={onAskDicoLogic}
              canJumpToIssue={canJumpToLogicIssue}
            />
          </div>
        ) : tab === "peerReview" ? (
          <div className="tools-section">
            <h2 className="tools-section-title">{peerReviewCopy(locale).title}</h2>
            <PeerReviewPanel
              key={projectId}
              projectId={projectId}
              latex={latex}
              llmProvider={llmProvider}
              llmModel={llmModel}
            />
          </div>
        ) : tab === "citations" ? (
          <div className="tools-section">
            <div className="flex items-center justify-between">
              <h2 className="tools-section-title mb-0">{t.tools.citationVerification}</h2>
              <button
                type="button"
                onClick={handleVerifyCitations}
                disabled={citationLoading}
                className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {citationLoading ? t.tools.verifying : t.tools.verifyCitations}
              </button>
            </div>
            {citationSummary && (
              <p className="mt-3 text-sm text-muted-foreground">
                {translateCitationSummary(locale, citationSummary)}
              </p>
            )}
            {citationResults.some((r) => r.status !== "verified") ? (
              <button
                type="button"
                className="mt-3 inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground transition hover:bg-primary/90"
                onClick={() => {
                  const first = citationResults.find((r) => r.status !== "verified");
                  onAskDicoCitation(
                    buildCitationFixPrompt(),
                    first?.key ? String(first.key) : undefined,
                  );
                }}
              >
                {t.tools.citationFixAll}
              </button>
            ) : null}
            <CitationRelevancePanel
              key={projectId}
              projectId={projectId}
              latex={latex}
              citationResults={citationResults}
            />
            <ul className="mt-4 space-y-2">
              {citationResults.map((r, i) => (
                <li
                  key={i}
                  className="rounded-lg border border-border/50 bg-card px-3 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span
                      className={
                        r.status === "verified"
                          ? "text-emerald-600 font-medium"
                          : "text-destructive font-medium"
                      }
                    >
                      {String(r.status)}: {String(r.key ?? "")}
                    </span>
                    {r.status !== "verified" ? (
                      <button
                        type="button"
                        className="shrink-0 rounded border border-border px-2 py-0.5 text-xs font-medium text-muted-foreground transition hover:bg-secondary"
                        onClick={() =>
                          onAskDicoCitation(
                            buildCitationFixPrompt(String(r.key ?? "")),
                            String(r.key ?? ""),
                          )
                        }
                      >
                        {t.tools.citationAskDico}
                      </button>
                    ) : null}
                  </div>
                  <p className="mt-1 text-muted-foreground">
                    {String(
                      r.title ||
                        (r.metadata as { title?: unknown } | undefined)?.title ||
                        t.tools.noTitleInBib,
                    )}
                  </p>
                </li>
              ))}
            </ul>
            <AddReferencePanel projectFiles={projectFiles} onAddBibEntry={onAddBibEntry} />
            <ImportReferencesPanel projectFiles={projectFiles} onAddBibEntries={onAddBibEntries} />
            <ReferencesPanel
              projectFiles={projectFiles}
              mainFile={mainFile}
              onInsertBibliography={onInsertBibliography}
            />
          </div>
        ) : tab === "research" ? (
          <ResearchPanel
            projectId={projectId}
            projectFiles={projectFiles}
            mainFile={mainFile}
            onAddBibEntry={onAddBibEntry}
            onReplaceBibEntry={onReplaceBibEntry}
            citeTarget={citeTarget}
            onCiteWork={onCiteWork}
            onClearCiteTarget={onClearCiteTarget}
            targetVenue={targetVenue}
            onTargetVenueChange={onTargetVenueChange}
            researchSnapshot={researchSnapshot}
            onResearchSnapshotChange={onResearchSnapshotChange}
          />
        ) : tab === "preflight" ? (
          <div className="tools-section">
            <h2 className="tools-section-title">{preflightCopy(locale).tab}</h2>
            <TargetVenueBanner
              venue={targetVenue}
              onChoose={() => setTab("research")}
              onClear={onTargetVenueChange ? () => onTargetVenueChange(null) : undefined}
            />
            {coverLetterPanel}
            <PreflightPanel
              latex={latex}
              report={preflightReport}
              loading={preflightLoading}
              error={preflightError}
              profile={preflightProfile}
              onProfileChange={onPreflightProfileChange}
              onRun={onRunPreflight}
              onJumpToFinding={onJumpToPreflightFinding}
              canJumpToFinding={canJumpToPreflightFinding}
              measuredPageCount={preflightPageCount}
              hasPdf={preflightHasPdf}
            />
          </div>
        ) : tab === "comments" && commentsPanel ? (
          <div className="tools-section">{commentsPanel}</div>
        ) : (
          <div className="tools-section">
            {historyPanel ? <div className="mb-6">{historyPanel}</div> : null}
            <div className="flex items-center gap-2">
              <h2 className="tools-section-title mb-0">{t.tools.aiRevisionHistory}</h2>
              <button
                className="flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground transition hover:bg-secondary hover:text-foreground"
                aria-label={t.tools.versionsHelp}
              >
                <HelpCircle className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{t.tools.revisionsHint}</p>

            {sortedRevisions.length === 0 ? (
              <p className="mt-4 text-xs text-muted-foreground">{t.tools.noRevisions}</p>
            ) : (
              <div className="mt-4 space-y-3">
                {sortedRevisions.map((rev, index) => {
                  const { additions, deletions } = countDiffStats(rev.original, rev.suggestion);
                  return (
                    <div
                      key={rev.id}
                      className="tools-version-entry flex-col items-stretch gap-2 !py-3"
                    >
                      <div className="flex items-center gap-2">
                        <span className="tools-version-pill">
                          #{sortedRevisions.length - index}
                        </span>
                        <span
                          className={`tools-version-pill ${
                            rev.action === "accepted"
                              ? "text-emerald-700"
                              : rev.action === "rejected"
                                ? "text-destructive"
                                : ""
                          }`}
                        >
                          {revisionActionLabel(locale, rev.action)}
                        </span>
                        {rev.section && (
                          <span className="text-xs text-muted-foreground">{rev.section}</span>
                        )}
                        <span className="ml-auto text-xs text-muted-foreground">
                          {formatTimeAgo(rev.created_at, locale)}
                        </span>
                      </div>
                      <p className="line-clamp-2 text-xs text-muted-foreground">{rev.original}</p>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="tools-diff">
                          <span className="text-emerald-600">+{additions}</span>
                          <span className="text-[color:var(--destructive)]">-{deletions}</span>
                        </span>
                        <span className="text-muted-foreground">{t.tools.charsVsOriginal}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
});
