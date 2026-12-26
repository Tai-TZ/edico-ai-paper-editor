import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { applyTheme, getStoredTheme, subscribeTheme } from "./theme-store";

describe("theme store", () => {
  const stored = new Map<string, string>();
  const classes = new Set<string>();

  beforeEach(() => {
    stored.clear();
    classes.clear();
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("document", {
      documentElement: {
        classList: {
          toggle: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name)),
        },
      },
    });
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("remembers the choice and paints the page with it", () => {
    expect(getStoredTheme()).toBe("light");
    applyTheme("dark");
    expect(getStoredTheme()).toBe("dark");
    expect([...classes]).toEqual(["dark"]);
    applyTheme("light");
    expect([...classes]).toEqual([]);
  });

  it("tells the page when the theme changes, until it stops listening", () => {
    const listener = vi.fn();
    const stop = subscribeTheme(listener);
    applyTheme("dark");
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    applyTheme("light");
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
