import { collabCopy } from "@/lib/collab-i18n";
import { editorCopy } from "@/lib/editor-i18n";
import type { UiLanguage } from "@/lib/locale-store";
import { paletteListCopy, paletteToolText } from "@/lib/palette-tools-i18n";
import { peerReviewCopy } from "@/lib/peer-review-i18n";
import { preflightCopy } from "@/lib/preflight-i18n";
import { researchCopy } from "@/lib/research-i18n";
import type { ToolsTab } from "../types";
import type { PaletteRow } from "./blocks";
import { formatKeys } from "./shortcut";
import { PALETTE_TOOLS, unmetNeed, type Available, type PaletteTool } from "./tools";

export type RowText = {
  title: string;
  /** What it does. */
  text?: string;
  /** Its shortcut, or where to find it without the palette. */
  where?: string;
  /** What to do before it can be used. */
  need?: string;
};

/** The name on the tab itself, so that the two never differ. */
function tabName(tab: ToolsTab, locale: UiLanguage): string {
  const { tools } = editorCopy(locale);
  const names: Record<ToolsTab, string> = {
    info: tools.projectInfo,
    structure: tools.structure,
    logic: tools.logicAudit,
    peerReview: peerReviewCopy(locale).tab,
    citations: tools.citations,
    research: researchCopy(locale).tab,
    preflight: preflightCopy(locale).tab,
    comments: collabCopy(locale).comments.tab,
    versions: tools.versions,
  };
  return names[tab];
}

const TOOLS: ReadonlyMap<string, PaletteTool> = new Map(
  PALETTE_TOOLS.map((tool) => [tool.id, tool]),
);

export function rowText(
  row: PaletteRow,
  { locale, available, mac }: { locale: UiLanguage; available: Available; mac: boolean },
): RowText {
  const t = paletteListCopy(locale);
  switch (row.kind) {
    case "tool": {
      const tool = TOOLS.get(row.id)!;
      const { title, text } = paletteToolText(locale)[row.id];
      const { target } = tool;
      const need = unmetNeed(tool, available);
      let where: string;
      if (tool.keys) where = formatKeys(tool.keys, mac);
      else if ("tab" in target) where = tabName(target.tab, locale);
      else if ("chat" in target) where = `/${target.chat}`;
      else if ("page" in target) where = target.newTab ? t.places.newTab : t.places.page;
      else where = target.place === "project" ? tabName("info", locale) : t.places[target.place];
      return { title, text, where, need: need && t.needs[need] };
    }
    case "section":
      return { title: row.label, where: `${row.file}, ${t.line(row.line)}` };
    case "file":
      return { title: row.path };
    case "all":
      return { title: t.showAll(PALETTE_TOOLS.length) };
    case "search":
      return { title: t.searchPaper(row.query), text: t.searchPaperText };
    case "ask":
      return {
        title: t.askDico(row.query),
        text: t.askDicoText,
        need: available.model ? undefined : t.needs.model,
      };
  }
}
