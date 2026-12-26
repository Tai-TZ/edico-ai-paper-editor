import { describe, expect, it } from "vitest";

import { createCompileQueue } from "./compile-queue";

/** A project whose compiles end when the test says so. */
function setup() {
  const project = { text: "first" };
  const compiled: Array<{ text: string; force: boolean }> = [];
  const ends: Array<() => void> = [];
  const queue = createCompileQueue((force) => {
    compiled.push({ text: project.text, force });
    return new Promise<void>((resolve) => ends.push(resolve));
  });
  const endCompile = async () => {
    ends.shift()?.();
    await new Promise((resolve) => setTimeout(resolve));
  };
  return { project, compiled, queue, endCompile };
}

describe("createCompileQueue", () => {
  it("compiles the text as it is when the compile starts, not when it was asked for", async () => {
    const { project, compiled, queue, endCompile } = setup();
    queue.ask(true);
    project.text = "second";
    queue.ask(true);
    project.text = "third";
    await endCompile();
    expect(compiled.map((c) => c.text)).toEqual(["first", "third"]);
  });

  it("runs one compile at a time and one more for everything asked meanwhile", async () => {
    const { compiled, queue, endCompile } = setup();
    queue.ask(false);
    queue.ask(false);
    queue.ask(true);
    queue.ask(false);
    expect(compiled).toHaveLength(1);
    await endCompile();
    expect(compiled.map((c) => c.force)).toEqual([false, true]);
    await endCompile();
    expect(compiled).toHaveLength(2);
  });

  it("starts again after a compile that failed", async () => {
    let calls = 0;
    const queue = createCompileQueue(async () => {
      calls += 1;
      throw new Error("offline");
    });
    await queue.ask(true).catch(() => {});
    await queue.ask(true).catch(() => {});
    expect(calls).toBe(2);
  });

  it("forgets what waits when another project opens", async () => {
    const { compiled, queue, endCompile } = setup();
    queue.ask(true);
    queue.ask(true);
    queue.forget();
    await endCompile();
    expect(compiled).toHaveLength(1);
  });
});
