import { toUserFacingMessage } from "@/lib/api/api-errors";
import { lookupReference } from "@/lib/api/citation-format-api";
import type { ResearchWork } from "@/lib/api/research-api";
import type { UiLanguage } from "@/lib/locale-store";
import { isBibFile, type ProjectFile } from "@/lib/project-store";
import { bibSource, workIdentifier } from "@/lib/research";
import { researchCopy } from "@/lib/research-i18n";

/** `bib` is null when the project already has the work under `key`. */
export type WorkBibEntry =
  { key: string; bib: { path: string; entry: string } | null } | { error: string };

/** The .bib entry for a work, from the DOI / arXiv registry record rather than the search result. */
export async function workBibEntry(
  work: Pick<ResearchWork, "doi" | "arxiv_id">,
  projectFiles: ProjectFile[],
  locale: UiLanguage,
): Promise<WorkBibEntry> {
  const t = researchCopy(locale).work;
  const identifier = workIdentifier(work);
  if (!identifier) return { error: t.noIdentifier };
  try {
    const found = await lookupReference({
      identifier,
      bibContent: bibSource(projectFiles),
      locale,
    });
    if (!found.found) return { error: t.lookupFailed };
    if (found.is_retracted) return { error: t.retractedWarning };
    if (found.duplicate_key) return { key: found.duplicate_key, bib: null };
    const path = projectFiles.find((f) => isBibFile(f.path))?.path;
    if (!path) return { error: t.noBibFile };
    return { key: found.key, bib: { path, entry: found.bibtex } };
  } catch (err: unknown) {
    return { error: toUserFacingMessage(err, locale) };
  }
}
