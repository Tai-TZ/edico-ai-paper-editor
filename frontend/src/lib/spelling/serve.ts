import { knownFrom, type SpellingChecker } from "./check";
import { toLinePlaces } from "./lines";
import type { SpellingAnswer, SpellingRequest } from "./messages";

/** The worker's side of the talk with the page. */
export type SpellingPort = {
  onmessage: ((event: MessageEvent<SpellingRequest>) => void) | null;
  postMessage: (answer: SpellingAnswer) => void;
};

/** Answers the page. `load` gets the word list, when it is first needed and again after a failure. */
export function serveSpelling(port: SpellingPort, load: () => Promise<SpellingChecker>) {
  let loading: Promise<SpellingChecker> | null = null;
  let known: ReadonlySet<string> = new Set();
  let newestCheck = 0;

  const answer = async (request: SpellingRequest) => {
    if (request.kind === "known") {
      known = new Set([...knownFrom(request.bibliography), ...request.words]);
      return;
    }
    if (request.kind === "check") newestCheck = request.id;
    let checker: SpellingChecker;
    try {
      checker = await (loading ??= load());
    } catch {
      loading = null;
      port.postMessage({ kind: "failed" });
      return;
    }
    if (request.kind === "suggest") {
      const words = checker.suggest(request.word, request.vietnamese);
      port.postMessage({ kind: "suggested", id: request.id, words });
      return;
    }
    // While the word list was on its way, the text may have changed.
    if (request.id !== newestCheck) return;
    const { id, text, writingAt } = request;
    const found = checker.check(text, known).filter(({ end }) => end !== writingAt);
    port.postMessage({ kind: "checked", id, found: toLinePlaces(text, found) });
  };

  port.onmessage = ({ data }) => void answer(data);
}
