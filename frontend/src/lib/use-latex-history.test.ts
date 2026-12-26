import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  appendHistorySnapshot,
  caretAfterStep,
  createTextHistory,
  HISTORY_LIMITS,
} from "@/lib/use-latex-history";

describe("appendHistorySnapshot", () => {
  it("appends after the current index and drops the redo branch", () => {
    expect(appendHistorySnapshot(["a", "b", "c"], 1, "d")).toEqual({
      history: ["a", "b", "d"],
      index: 2,
    });
  });

  it("ignores a snapshot equal to the current one", () => {
    expect(appendHistorySnapshot(["a", "b"], 1, "b")).toBeNull();
  });

  it("drops the oldest snapshots past the entry limit", () => {
    const limits = { maxEntries: 3, maxChars: Number.POSITIVE_INFINITY };
    expect(appendHistorySnapshot(["a", "b", "c"], 2, "d", limits)).toEqual({
      history: ["b", "c", "d"],
      index: 2,
    });
  });

  it("drops the oldest snapshots past the character budget", () => {
    const limits = { maxEntries: 100, maxChars: 10 };
    expect(appendHistorySnapshot(["aaaa", "bbbb", "cccc"], 2, "dddd", limits)).toEqual({
      history: ["cccc", "dddd"],
      index: 1,
    });
  });

  it("always keeps the newest snapshot, even when it alone exceeds the budget", () => {
    const limits = { maxEntries: 100, maxChars: 3 };
    expect(appendHistorySnapshot(["a"], 0, "too long", limits)).toEqual({
      history: ["too long"],
      index: 0,
    });
  });

  it("stays bounded by the default limits over many edits", () => {
    let history = [""];
    let index = 0;
    for (let i = 1; i <= HISTORY_LIMITS.maxEntries + 50; i += 1) {
      const next = appendHistorySnapshot(history, index, `v${i}`);
      if (!next) throw new Error("unexpected duplicate snapshot");
      ({ history, index } = next);
    }
    expect(history).toHaveLength(HISTORY_LIMITS.maxEntries);
    expect(history.at(-1)).toBe(`v${HISTORY_LIMITS.maxEntries + 50}`);
    expect(index).toBe(HISTORY_LIMITS.maxEntries - 1);
  });
});

describe("createTextHistory", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const pause = () => vi.advanceTimersByTime(1000);

  it("makes one step of what is typed without a pause", () => {
    const history = createTextHistory("");
    history.type("a");
    history.type("ab");
    pause();
    history.type("abc");
    pause();
    history.undo();
    expect(history.read()).toEqual({ text: "ab", canUndo: true, canRedo: true });
    history.undo();
    expect(history.read()).toEqual({ text: "", canUndo: false, canRedo: true });
    history.redo();
    history.redo();
    expect(history.read()).toEqual({ text: "abc", canUndo: true, canRedo: false });
  });

  it("takes back what was just typed, and only that, without waiting for a pause", () => {
    const history = createTextHistory("");
    history.type("first");
    pause();
    history.type("first second");
    expect(history.read().canUndo).toBe(true);
    history.undo();
    expect(history.read().text).toBe("first");
    pause();
    history.redo();
    expect(history.read().text).toBe("first second");
  });

  it("can take back the first change made after a file is opened", () => {
    const history = createTextHistory("");
    history.reset("chapter");
    expect(history.read()).toEqual({ text: "chapter", canUndo: false, canRedo: false });
    history.type("chapter, pasted");
    pause();
    history.undo();
    expect(history.read().text).toBe("chapter");
  });

  it("keeps the first change made after an undo", () => {
    const history = createTextHistory("a");
    history.type("ab");
    pause();
    history.undo();
    history.type("a, pasted");
    pause();
    history.undo();
    expect(history.read().text).toBe("a");
    history.redo();
    expect(history.read()).toEqual({ text: "a, pasted", canUndo: true, canRedo: false });
  });

  it("makes an accepted edit one step, apart from what was typed just before it", () => {
    const history = createTextHistory("");
    history.type("typed");
    history.record("typed, edited");
    history.undo();
    expect(history.read().text).toBe("typed");
    history.undo();
    expect(history.read().text).toBe("");
  });

  it("drops what could be redone once something else is typed", () => {
    const history = createTextHistory("a");
    history.type("ab");
    history.undo();
    history.type("ac");
    expect(history.read().canRedo).toBe(false);
    history.redo();
    expect(history.read().text).toBe("ac");
  });
});

describe("caretAfterStep", () => {
  /** The caret is written as `|`. */
  const step = (before: string, after: string) => {
    const caret = before.indexOf("|");
    const at = caretAfterStep(before.replace("|", ""), after, caret);
    return at === null ? null : `${after.slice(0, at)}|${after.slice(at)}`;
  };

  it("stays where text was typed or deleted", () => {
    expect(step("one two| three", "one three")).toBe("one| three");
    expect(step("one| three", "one two three")).toBe("one two| three");
    expect(step("one new| three", "one old three")).toBe("one old| three");
  });

  it("tells equal letters and empty lines apart", () => {
    expect(step("hell|lo", "hello")).toBe("hel|lo");
    expect(step("one\n\n|\ntwo", "one\n\ntwo")).toBe("one\n|\ntwo");
    expect(step("one\n|\ntwo", "one\n\n\ntwo")).toBe("one\n\n|\ntwo");
  });

  it("goes to a change made elsewhere", () => {
    expect(step("one two six fo|ur", "one six four")).toBe("one |six four");
    expect(step("o|ne two six", "one six")).toBe("one |six");
  });

  it("has no place to go when nothing changed", () => {
    expect(step("one| two", "one two")).toBeNull();
  });
});
