import { describe, expect, it } from "vitest";

import { formatKeys, isLineWrapShortcut, isPaletteShortcut, isShowInPdfShortcut } from "./shortcut";

const press = (key: string, held: Partial<Record<"altKey" | "ctrlKey" | "metaKey", boolean>>) => ({
  key,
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
