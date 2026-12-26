/**
 * Alt+/ (Option+/ on a Mac), as for the tool finder of Google Docs. Free in the browsers and in the
 * editor: Ctrl/Cmd+/ comments a line in other LaTeX editors, Ctrl/Cmd+K is quick edit here.
 */
export const PALETTE_KEYS = "alt+/";

/** Option+/ types "÷" on a Mac. */
export function isPaletteShortcut(
  event: Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey">,
): boolean {
  if (!event.altKey || event.ctrlKey || event.metaKey) return false;
  return event.key === "/" || event.key === "÷";
}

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
