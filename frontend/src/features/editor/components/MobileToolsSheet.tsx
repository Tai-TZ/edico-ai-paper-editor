import { X } from "lucide-react";
import type { ReactNode } from "react";
import type { ProjectAsset, ProjectFile } from "@/lib/project-store";
import { useLocale } from "@/components/locale-context";
import { controlsCopy } from "@/lib/controls-i18n";
import { editorCopy } from "@/lib/editor-i18n";
import type { LLMProvider, LogicAuditReport, RevisionRecord } from "@/lib/api/academic";
import type {
  PreflightFinding,
  PreflightProfileInput,
  PreflightReport,
} from "@/lib/api/preflight-api";
import type { LogicAuditMode, LogicAuditScope } from "@/lib/logic-audit";
import type { StructureSuggestion } from "@/lib/structure-suggestions";
import type { ToolsTab } from "../types";
import type { CiteTarget } from "@/lib/cite-insert";
import type { TargetVenue } from "@/lib/api/research-api";
import type { ResearchSnapshot } from "@/lib/research";
import type { CiteWorkHandler } from "@/components/editor/research-cite-section";
import { ToolsPanel } from "../lazy-parts";

export function MobileToolsSheet({
  onClose,
  latex,
  projectId,
  autoCompile,
  onAutoCompileChange,
  revisions,
  citationResults,
  citationSummary,
  logicAuditReport,
  structureSuggestions,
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
  projectFiles = [],
  projectAssets = [],
  compiledBbl = null,
  projectName = "",
  mainFile = "main.tex",
  onAskDicoCitation,
  onRunLogicAudit,
  logicAuditLoading,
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
  commentsPanel = null,
  commentsLabel,
  historyPanel = null,
  coverLetterPanel = null,
}: {
  onClose: () => void;
  latex: string;
  projectId: string;
  autoCompile: boolean;
  onAutoCompileChange: (enabled: boolean) => void;
  revisions: RevisionRecord[];
  citationResults: Record<string, unknown>[];
  citationSummary: string;
  logicAuditReport: LogicAuditReport | null;
  structureSuggestions: StructureSuggestion[];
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
  projectFiles?: ProjectFile[];
  projectAssets?: ProjectAsset[];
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
  /** Shared paper: the Comments tab. */
  commentsPanel?: ReactNode;
  commentsLabel?: string;
  historyPanel?: ReactNode;
  coverLetterPanel?: ReactNode;
}) {
  const { locale } = useLocale();
  const t = editorCopy(locale);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background md:hidden">
      <header className="flex shrink-0 items-center justify-between border-b border-border/50 px-4 py-3 safe-area-pt">
        <h2 className="text-sm font-semibold">{t.mobile.tools}</h2>
        <button
          type="button"
          onClick={onClose}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-border/50 text-muted-foreground transition hover:bg-secondary"
          aria-label={controlsCopy(locale).close}
        >
          <X className="h-4 w-4" />
        </button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <ToolsPanel
          latex={latex}
          projectId={projectId}
          autoCompile={autoCompile}
          onAutoCompileChange={onAutoCompileChange}
          revisions={revisions}
          citationResults={citationResults}
          citationSummary={citationSummary}
          logicAuditReport={logicAuditReport}
          structureSuggestions={structureSuggestions}
          toolsTab={toolsTab}
          onToolsTabChange={onToolsTabChange}
          onJumpToStructureSection={onJumpToStructureSection}
          canJumpToStructureSection={canJumpToStructureSection}
          onAskDicoStructure={onAskDicoStructure}
          onApplyStructureFix={onApplyStructureFix}
          onInsertStructureSkeleton={onInsertStructureSkeleton}
          onReorderSections={onReorderSections}
          onInsertBibliography={onInsertBibliography}
          onAddBibEntry={onAddBibEntry}
          onAddBibEntries={onAddBibEntries}
          onReplaceBibEntry={onReplaceBibEntry}
          citeTarget={citeTarget}
          onCiteWork={onCiteWork}
          onClearCiteTarget={onClearCiteTarget}
          targetVenue={targetVenue}
          onTargetVenueChange={onTargetVenueChange}
          researchSnapshot={researchSnapshot}
          onResearchSnapshotChange={onResearchSnapshotChange}
          projectFiles={projectFiles}
          projectAssets={projectAssets}
          compiledBbl={compiledBbl}
          projectName={projectName}
          mainFile={mainFile}
          onAskDicoCitation={onAskDicoCitation}
          onRunLogicAudit={onRunLogicAudit}
          logicAuditLoading={logicAuditLoading}
          logicAuditReportStale={logicAuditReportStale}
          logicAuditProgressDetail={logicAuditProgressDetail}
          logicAuditSectionProgress={logicAuditSectionProgress}
          logicAuditEngineAvailable={logicAuditEngineAvailable}
          logicAuditScopeHint={logicAuditScopeHint}
          onCancelLogicAudit={onCancelLogicAudit}
          onJumpToLogicIssue={onJumpToLogicIssue}
          onAskDicoLogic={onAskDicoLogic}
          canJumpToLogicIssue={canJumpToLogicIssue}
          onCitationsUpdated={onCitationsUpdated}
          llmProvider={llmProvider}
          llmModel={llmModel}
          preflightReport={preflightReport}
          preflightLoading={preflightLoading}
          preflightError={preflightError}
          preflightProfile={preflightProfile}
          onPreflightProfileChange={onPreflightProfileChange}
          onRunPreflight={onRunPreflight}
          onJumpToPreflightFinding={onJumpToPreflightFinding}
          canJumpToPreflightFinding={canJumpToPreflightFinding}
          preflightPageCount={preflightPageCount}
          preflightHasPdf={preflightHasPdf}
          commentsPanel={commentsPanel}
          commentsLabel={commentsLabel}
          historyPanel={historyPanel}
          coverLetterPanel={coverLetterPanel}
        />
      </div>
    </div>
  );
}
