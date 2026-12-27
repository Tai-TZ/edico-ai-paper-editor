/**
 * Alt+/ (Option+/ on a Mac), as for the tool finder of Google Docs. Free in the browsers and in the
 * editor: Ctrl/Cmd+/ comments a line in other LaTeX editors, Ctrl/Cmd+K is quick edit here.
 */
export const PALETTE_KEYS = "alt+/";

/** The key beside it: the line being written, in the PDF. */
export const SHOW_IN_PDF_KEYS = "alt+.";

/** As in VS Code: long lines of the source wrap, or run off the side. */
export const LINE_WRAP_KEYS = "alt+Z";

type KeyPress = Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey">;

/** Alt and a key, or the character that Option and the key type on a Mac. */
const isAltAnd = (event: KeyPress, ...keys: string[]) =>
  event.altKey && !event.ctrlKey && !event.metaKey && keys.includes(event.key);

export const isPaletteShortcut = (event: KeyPress) => isAltAnd(event, "/", "÷");
export const isShowInPdfShortcut = (event: KeyPress) => isAltAnd(event, ".", "≥");
export const isLineWrapShortcut = (event: KeyPress) => isAltAnd(event, "z", "Ω");

export const isMac = () => /mac|iphone|ipad/i.test(navigator.platform);

const MAC_KEYS: Record<string, string> = { mod: "⌘", shift: "⇧", alt: "⌥" };
const OTHER_KEYS: Record<string, string> = { mod: "Ctrl", shift: "Shift", alt: "Alt" };
const MAC_ORDER = ["alt", "shift", "mod"];

/** "mod+shift+Z" as the system writes it: Ctrl+Shift+Z, or ⇧⌘Z on a Mac. */
export function formatKeys(keys: string, mac: boolean): string {
  const parts = keys.split("+");
  if (!mac) return parts.map((part) => OTHER_KEYS[part] ?? part).join("+");
  const key = parts.pop() ?? "";
  parts.sort((a, b) => MAC_ORDER.indexOf(a) - MAC_ORDER.indexOf(b));
  return [...parts.map((part) => MAC_KEYS[part]), key].join("");
}
