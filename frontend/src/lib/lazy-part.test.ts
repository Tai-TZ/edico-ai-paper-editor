import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { lazyPart, preloadWhenIdle } from "./lazy-part";

type NoteProps = { text: string };
const Note: ComponentType<NoteProps> = ({ text }) => createElement("p", null, text);

/** What a page shows in one synchronous pass, as after a click. */
const show = (part: ComponentType<NoteProps>) =>
  renderToStaticMarkup(createElement(part, { text: "hello" }));

describe("lazyPart", () => {
  it("shows nothing until its code is there, then renders at once", async () => {
    const part = lazyPart(async () => Note, vi.fn());
    expect(show(part)).toBe("");
    await part.preload();
    expect(show(part)).toBe("<p>hello</p>");
  });

  it("downloads its code once", async () => {
    const load = vi.fn(async () => Note);
    const part = lazyPart(load, vi.fn());
    await Promise.all([part.preload(), part.preload()]);
    await part.preload();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("downloads again after a failure", async () => {
    const load = vi.fn(async () => Note);
    load.mockRejectedValueOnce(new Error("offline"));
    const part = lazyPart(load, vi.fn());
    await expect(part.preload()).rejects.toThrow("offline");
    await part.preload();
    expect(show(part)).toBe("<p>hello</p>");
  });
});

describe("preloadWhenIdle", () => {
  const tick = () => new Promise((resolve) => setTimeout(resolve));

  it("fetches the parts in order and goes on after a failure", async () => {
    vi.stubGlobal("requestIdleCallback", (run: () => void) => setTimeout(run));
    const fetched: string[] = [];
    const part = (name: string, failure?: Error) => ({
      preload: async () => {
        fetched.push(name);
        if (failure) throw failure;
      },
    });
    await preloadWhenIdle(
      [part("tools", new Error("offline")), part("share")],
      new AbortController().signal,
    );
    expect(fetched).toEqual(["tools", "share"]);
  });

  it("waits for the browser to be idle and stops when the page is left", async () => {
    let idle = () => {};
    vi.stubGlobal("requestIdleCallback", (run: () => void) => void (idle = run));
    const preload = vi.fn(async () => {});
    const leaving = new AbortController();
    void preloadWhenIdle([{ preload }, { preload }], leaving.signal);

    await tick();
    expect(preload).not.toHaveBeenCalled();
    idle();
    await tick();
    expect(preload).toHaveBeenCalledTimes(1);
    leaving.abort();
    idle();
    await tick();
    expect(preload).toHaveBeenCalledTimes(1);
  });
});
