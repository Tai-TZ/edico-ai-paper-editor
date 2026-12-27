import dictionaryUrl from "../../../assets/spelling/english.txt?url";
import { createSpellingChecker } from "./check";
import { readEnglishWords } from "./english";
import { serveSpelling, type SpellingPort } from "./serve";

serveSpelling(self as unknown as SpellingPort, async () => {
  const response = await fetch(dictionaryUrl);
  if (!response.ok) throw new Error(`Word list: ${response.status}`);
  return createSpellingChecker(readEnglishWords(await response.text()));
});
