import dictionaryUrl from "../../../assets/spelling/english.txt?url";
import { createSpellingChecker, knownFrom, type SpellingChecker } from "./check";
import { readEnglishWords } from "./english";
import { toLinePlaces } from "./lines";
import type { SpellingAnswer, SpellingRequest } from "./messages";

const page = self as unknown as {
  onmessage: ((event: MessageEvent<SpellingRequest>) => void) | null;
  postMessage: (answer: SpellingAnswer) => void;
};

async function load(): Promise<SpellingChecker> {
  const response = await fetch(dictionaryUrl);
  if (!response.ok) throw new Error(`Word list: ${response.status}`);
  return createSpellingChecker(readEnglishWords(await response.text()));
}

let loading: Promise<SpellingChecker> | null = null;
let known: ReadonlySet<string> = new Set();
let newestCheck = 0;

page.onmessage = async ({ data }) => {
  if (data.kind === "known") {
    known = new Set([...knownFrom(data.bibliography), ...data.words]);
    return;
  }
  if (data.kind === "check") newestCheck = data.id;
  let checker: SpellingChecker;
  try {
    checker = await (loading ??= load());
  } catch {
    loading = null;
    page.postMessage({ kind: "failed" });
    return;
  }
  if (data.kind === "suggest") {
    const words = checker.suggest(data.word, data.vietnamese);
    page.postMessage({ kind: "suggested", id: data.id, words });
    return;
  }
  // While the word list was on its way, the text may have changed.
  if (data.id !== newestCheck) return;
  const found = checker.check(data.text, known).filter(({ end }) => end !== data.writingAt);
  page.postMessage({ kind: "checked", id: data.id, found: toLinePlaces(data.text, found) });
};
