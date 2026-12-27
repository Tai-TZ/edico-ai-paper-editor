import { describe, expect, it } from "vitest";

import {
  editingActionOf,
  formatKeys,
  isLineWrapShortcut,
  isNextMisspellingShortcut,
  isPaletteShortcut,
  isShowInPdfShortcut,
} from "./shortcut-keys";

type Held = Partial<Record<"altKey" | "ctrlKey" | "metaKey" | "shiftKey", boolean>>;

const press = (key: string, held: Held) => ({
  key,
  shiftKey: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  ...held,
});

describe("isPaletteShortcut", () => {
  it("is Alt and slash, also as a Mac types it", () => {
    expect(isPaletteShortcut(press("/", { altKey: true }))).toBe(true);
    expect(isPaletteShortcut(press("÷", { altKey: true }))).toBe(true);
  });

  it("leaves typing and other shortcuts alone", () => {
    expect(isPaletteShortcut(press("/", {}))).toBe(false);
    expect(isPaletteShortcut(press("÷", {}))).toBe(false);
    expect(isPaletteShortcut(press("/", { ctrlKey: true }))).toBe(false);
    expect(isPaletteShortcut(press("a", { altKey: true }))).toBe(false);
    // AltGr arrives as Ctrl+Alt on Windows and types a character.
    expect(isPaletteShortcut(press("/", { altKey: true, ctrlKey: true }))).toBe(false);
  });
});

describe("isShowInPdfShortcut", () => {
  it("is Alt and the full stop, also as a Mac types it", () => {
    expect(isShowInPdfShortcut(press(".", { altKey: true }))).toBe(true);
    expect(isShowInPdfShortcut(press("≥", { altKey: true }))).toBe(true);
    expect(isShowInPdfShortcut(press(".", {}))).toBe(false);
    expect(isShowInPdfShortcut(press("/", { altKey: true }))).toBe(false);
  });
});

describe("isLineWrapShortcut", () => {
  it("is Alt and Z, also as a Mac types it, and never undo", () => {
    expect(isLineWrapShortcut(press("z", { altKey: true }))).toBe(true);
    expect(isLineWrapShortcut(press("Ω", { altKey: true }))).toBe(true);
    expect(isLineWrapShortcut(press("z", {}))).toBe(false);
    expect(isLineWrapShortcut(press("z", { metaKey: true }))).toBe(false);
    expect(isLineWrapShortcut(press("z", { altKey: true, ctrlKey: true }))).toBe(false);
  });
});

describe("isNextMisspellingShortcut", () => {
  it("is Ctrl or Command and the quote, never typing one", () => {
    expect(isNextMisspellingShortcut(press("'", { ctrlKey: true }), false)).toBe(true);
    expect(isNextMisspellingShortcut(press("'", { metaKey: true }), true)).toBe(true);
    expect(isNextMisspellingShortcut(press("'", { ctrlKey: true }), true)).toBe(false);
    expect(isNextMisspellingShortcut(press("'", {}), false)).toBe(false);
    expect(isNextMisspellingShortcut(press("'", { ctrlKey: true, altKey: true }), false)).toBe(
      false,
    );
  });
});

describe("editingActionOf", () => {
  it("goes by Ctrl, or by Command on a Mac", () => {
    expect(editingActionOf(press("b", { ctrlKey: true }), false)).toBe("bold");
    expect(editingActionOf(press("I", { ctrlKey: true }), false)).toBe("italic");
    expect(editingActionOf(press("/", { metaKey: true }), true)).toBe("comment");
    expect(editingActionOf(press("/", { ctrlKey: true, shiftKey: true }), false)).toBe("comment");
  });

  it("leaves other keys alone", () => {
    expect(editingActionOf(press("b", {}), false)).toBeNull();
    // Moves the caret back on a Mac
    expect(editingActionOf(press("b", { ctrlKey: true }), true)).toBeNull();
    expect(editingActionOf(press("b", { metaKey: true }), false)).toBeNull();
    // Opens the bookmarks bar or the developer tools
    expect(editingActionOf(press("B", { ctrlKey: true, shiftKey: true }), false)).toBeNull();
    expect(editingActionOf(press("I", { ctrlKey: true, shiftKey: true }), false)).toBeNull();
    // AltGr
    expect(editingActionOf(press("/", { ctrlKey: true, altKey: true }), false)).toBeNull();
  });
});

describe("formatKeys", () => {
  it("writes them as each system does", () => {
    expect(formatKeys("mod+shift+Z", false)).toBe("Ctrl+Shift+Z");
    expect(formatKeys("mod+shift+Z", true)).toBe("⇧⌘Z");
    expect(formatKeys("mod+K", false)).toBe("Ctrl+K");
    expect(formatKeys("mod+K", true)).toBe("⌘K");
    expect(formatKeys("alt+/", false)).toBe("Alt+/");
    expect(formatKeys("alt+/", true)).toBe("⌥/");
    expect(formatKeys("alt+Z", true)).toBe("⌥Z");
  });
});
