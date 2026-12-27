import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { toggleLineWrap } from "./line-wrap";

describe("toggleLineWrap", () => {
  const stored = new Map<string, string>();
  beforeEach(() => {
    stored.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("turns wrapping off first, since it is on until then, and remembers it", () => {
    expect(toggleLineWrap()).toBe(false);
    expect([...stored.values()]).toEqual(["off"]);
    expect(toggleLineWrap()).toBe(true);
    expect([...stored.values()]).toEqual(["on"]);
  });
});
