import { describe, expect, it } from "vitest";

import { createSpellingChecker, type SpellingChecker } from "./check";
import { readEnglishWords } from "./english";
import type { SpellingAnswer, SpellingRequest } from "./messages";
import { serveSpelling, type SpellingPort } from "./serve";

// Front-coded: every line starts with how many letters it shares with the word before.
const checker = createSpellingChecker(readEnglishWords("0all\n0method\n0the\n1his\n0works"));

function start(load: () => Promise<SpellingChecker>) {
  const answers: SpellingAnswer[] = [];
  const port: SpellingPort = { onmessage: null, postMessage: (answer) => answers.push(answer) };
  serveSpelling(port, load);
  const ask = async (...requests: SpellingRequest[]) => {
    for (const data of requests) port.onmessage!({ data } as MessageEvent<SpellingRequest>);
    await new Promise((resolve) => setTimeout(resolve));
    return answers.splice(0);
  };
  return ask;
}

const check = (id: number, text: string, writingAt: number | null = null): SpellingRequest => ({
  kind: "check",
  id,
  text,
  writingAt,
});

describe("serveSpelling", () => {
  it("says where the misspelled words are, but not the one being written", async () => {
    const ask = start(async () => checker);
    const found = [{ line: 1, start: 4, end: 9, vietnamese: false }];
    expect(await ask(check(1, "this\nthe methd works"))).toEqual([
      { kind: "checked", id: 1, found },
    ]);
    expect(await ask(check(2, "the methd", 9))).toEqual([{ kind: "checked", id: 2, found: [] }]);
  });

  it("answers only the newest check when several waited for the word list", async () => {
    const ask = start(async () => checker);
    const answers = await ask(check(1, "methd"), check(2, "this works"));
    expect(answers).toEqual([{ kind: "checked", id: 2, found: [] }]);
  });

  it("accepts the words of the bibliography and of the person", async () => {
    const ask = start(async () => checker);
    const answers = await ask(
      { kind: "known", bibliography: "title = {The Zorblax}", words: ["fooness"] },
      check(1, "the zorblax fooness works"),
    );
    expect(answers).toEqual([{ kind: "checked", id: 1, found: [] }]);
  });

  it("corrects a word", async () => {
    const ask = start(async () => checker);
    const [answer] = await ask({ kind: "suggest", id: 3, word: "Methd", vietnamese: false });
    expect(answer).toEqual({ kind: "suggested", id: 3, words: ["Method"] });
  });

  it("says when the word list did not come, and asks for it again the next time", async () => {
    let online = false;
    const ask = start(async () => {
      if (!online) throw new Error("offline");
      return checker;
    });
    expect(await ask(check(1, "methd"))).toEqual([{ kind: "failed" }]);
    online = true;
    expect(await ask(check(2, "this"))).toEqual([{ kind: "checked", id: 2, found: [] }]);
  });
});
