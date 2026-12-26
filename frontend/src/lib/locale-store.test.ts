import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { applyLocale, getStoredLocale, parseLocale, subscribeLocale } from "./locale-store";

describe("locale store", () => {
  const stored = new Map<string, string>();
  const page = { documentElement: { lang: "en" }, cookie: "" };

  beforeEach(() => {
    stored.clear();
    page.documentElement.lang = "en";
    page.cookie = "";
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("document", page);
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("starts in English", () => {
    expect(getStoredLocale()).toBe("en");
  });

  it("remembers the choice in the browser and shows it on the page", () => {
    applyLocale("vi");
    expect(getStoredLocale()).toBe("vi");
    expect(page.documentElement.lang).toBe("vi");
  });

  it("leaves a cookie the server can read the language from", () => {
    applyLocale("vi");
    expect(page.cookie).toMatch(/^edico-locale=vi; path=\/; max-age=\d+; SameSite=Lax$/);
    expect(parseLocale("vi")).toBe("vi");
    expect(parseLocale(undefined)).toBe("en");
    expect(parseLocale("<script>")).toBe("en");
  });

  it("tells the page when the language changes, until it stops listening", () => {
    const listener = vi.fn();
    const stop = subscribeLocale(listener);
    applyLocale("vi");
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    applyLocale("en");
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
