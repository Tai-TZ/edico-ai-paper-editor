import { PALETTE_TOOLS } from "./tools";
import type { PaletteToolId } from "@/lib/palette-tools-i18n";

const RECENT_STORAGE_KEY = "edico-palette-recent";
const MAX_RECENT = 4;

const KNOWN = new Map<string, PaletteToolId>(PALETTE_TOOLS.map(({ id }) => [id, id]));

/** The tools chosen last in the palette, newest first. Kept in this browser. */
export function readRecentTools(): PaletteToolId[] {
  try {
    const stored = localStorage.getItem(RECENT_STORAGE_KEY) ?? "";
    return stored.split(",").flatMap((id) => KNOWN.get(id) ?? []);
  } catch {
    return [];
  }
}

export function rememberTool(id: PaletteToolId): void {
  const recent = [id, ...readRecentTools().filter((other) => other !== id)].slice(0, MAX_RECENT);
  try {
    localStorage.setItem(RECENT_STORAGE_KEY, recent.join(","));
  } catch {
    // Storage is full or refused: the palette works without it.
  }
}
