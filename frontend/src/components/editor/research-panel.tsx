import { useState } from "react";

import { useLocale } from "@/components/locale-context";
import type { ResearchRelatedResponse } from "@/lib/api/research-api";
import type { CiteTarget } from "@/lib/cite-insert";
import type { ProjectFile } from "@/lib/project-store";
import { researchCopy } from "@/lib/research-i18n";
import { ResearchCiteSection, type CiteWorkHandler } from "./research-cite-section";
import { ResearchLandscapeSection } from "./research-landscape-section";
import { ResearchReferencesSection } from "./research-references-section";
import { ResearchRelatedSection } from "./research-related-section";
import { cachedResearchResult } from "./use-research";

type ResearchPanelProps = {
  projectId: string;
  projectFiles: ProjectFile[];
  mainFile: string;
  onAddBibEntry?: (path: string, entry: string, key: string) => boolean;
  onReplaceBibEntry?: (path: string, key: string, entry: string) => boolean;
  citeTarget?: CiteTarget | null;
  onCiteWork?: CiteWorkHandler;
  onClearCiteTarget?: () => void;
};

/** Tools → Research: related work and overlap, topic gaps, reference health (OpenAlex, no LLM). */
export function ResearchPanel({
  projectId,
  projectFiles,
  mainFile,
  onAddBibEntry,
  onReplaceBibEntry,
  citeTarget = null,
  onCiteWork,
  onClearCiteTarget,
}: ResearchPanelProps) {
  const { locale } = useLocale();
  const t = researchCopy(locale);
  const [suggestions, setSuggestions] = useState<string[]>(
    () => cachedResearchResult<ResearchRelatedResponse>(`${projectId}:related`)?.key_terms ?? [],
  );

  const onRelated = (result: ResearchRelatedResponse) => setSuggestions(result.key_terms);

  return (
    <div className="tools-section space-y-6">
      <div>
        <h2 className="tools-section-title mb-1">{t.tab}</h2>
        <p className="text-[11px] leading-relaxed text-muted-foreground">{t.intro}</p>
        <p className="mt-1 text-[10px] text-muted-foreground">{t.source}</p>
      </div>
      <ResearchCiteSection
        projectFiles={projectFiles}
        mainFile={mainFile}
        target={citeTarget}
        onCiteWork={onCiteWork}
        onClear={onClearCiteTarget}
      />
      <div className="border-t border-border/60 pt-4">
        <ResearchRelatedSection
          key={`related-${projectId}`}
          projectId={projectId}
          projectFiles={projectFiles}
          mainFile={mainFile}
          onAddBibEntry={onAddBibEntry}
          onResult={onRelated}
        />
      </div>
      <div className="border-t border-border/60 pt-4">
        <ResearchLandscapeSection
          key={`landscape-${projectId}`}
          projectId={projectId}
          suggestions={suggestions}
        />
      </div>
      <div className="border-t border-border/60 pt-4">
        <ResearchReferencesSection
          key={`references-${projectId}`}
          projectId={projectId}
          projectFiles={projectFiles}
          onAddBibEntry={onAddBibEntry}
          onReplaceBibEntry={onReplaceBibEntry}
        />
      </div>
    </div>
  );
}
