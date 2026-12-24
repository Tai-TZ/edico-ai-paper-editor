import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readRecentTools, rememberTool } from "./recent";

const KEY = "edico-palette-recent";

describe("recent tools", () => {
  const stored = new Map<string, string>();

  beforeEach(() => {
    stored.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("start empty", () => {
    expect(readRecentTools()).toEqual([]);
  });

  it("keep the last four, newest first, each once", () => {
    for (const id of ["save", "compile", "share", "preflight", "save", "theme"] as const) {
      rememberTool(id);
    }
    expect(readRecentTools()).toEqual(["theme", "save", "preflight", "share"]);
  });

  it("leave out tools that no longer exist", () => {
    stored.set(KEY, "compile,oldTool,,share");
    expect(readRecentTools()).toEqual(["compile", "share"]);
  });

  it("do without storage when the browser refuses it", () => {
    const refuse = () => {
      throw new DOMException("denied", "SecurityError");
    };
    vi.stubGlobal("localStorage", { getItem: refuse, setItem: refuse });
    expect(() => rememberTool("save")).not.toThrow();
    expect(readRecentTools()).toEqual([]);
  });
});
