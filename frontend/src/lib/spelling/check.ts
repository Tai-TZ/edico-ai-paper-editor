import { standsBeforeHyphen, type EnglishWords } from "./english";
import { proseParagraphs, type ProseWord } from "./prose";
import { hasVietnameseMarks, isSyllable, nearSyllables } from "./vietnamese";
import {
  COMMON_SYLLABLES,
  LOANWORDS,
  RIGHT_WORDS,
  WRONG_PAIRS,
  WRONG_SYLLABLES,
} from "./vietnamese-words";

/** A word, or a pair of them, that is likely misspelled. */
export type Misspelling = {
  start: number;
  end: number;
  /** The paragraph around it is in Vietnamese. */
  vietnamese: boolean;
};

export type SpellingChecker = {
  /** `known` are words that are right in this paper, in small letters. */
  check: (source: string, known: ReadonlySet<string>) => Misspelling[];
  /** What was meant, the likeliest first. */
  suggest: (word: string, vietnamese: boolean) => string[];
};

const MOST_SUGGESTIONS = 5;
/** In a paragraph of this many words, its own words tell the language; a shorter one follows the paper. */
const TELLING_LENGTH = 8;
const VIETNAMESE_SHARE = 0.15;
/** With more unknown words than this, the text is in a language not known here. */
const FOREIGN_SHARE = 0.35;
/** An unknown word written this often, and unlike any common one, is a term of the field. */
const TERM_COUNT = 3;

const LATIN = /^[\p{sc=Latin}\p{M}'\u2019]+$/u;
const ASCII_WORD = /^[a-z]+$/;
const ROMAN = /^[ivxlcdm]+$/;

const plain = (word: string) => word.normalize("NFC").toLowerCase();

const isVietnamese = (words: readonly ProseWord[]) =>
  words.filter(({ text }) => hasVietnameseMarks(text)).length >= words.length * VIETNAMESE_SHARE;

/** The words of a bibliography: its authors, and the terms of its titles. */
export function knownFrom(bibliography: string): string[] {
  return (bibliography.match(/[\p{L}\p{M}]{3,}/gu) ?? []).map(plain);
}

export function createSpellingChecker(english: EnglishWords): SpellingChecker {
  /** How often each word is in the text checked last. */
  let counts = new Map<string, number>();
  let inVietnamesePaper = false;
  const verdicts = new Map<string, boolean>();
  const common = new Map(COMMON_SYLLABLES.map((one, at) => [one, COMMON_SYLLABLES.length - at]));

  /** Whether a word is right wherever it stands. */
  const isWord = (word: string): boolean => {
    let right = verdicts.get(word);
    if (right === undefined) {
      right = english.has(word) || LOANWORDS.has(word) || ROMAN.test(word);
      verdicts.set(word, right);
    }
    return right;
  };

  const isWrong = ({ text, first, joined }: ProseWord, vietnamese: boolean): boolean => {
    if (text.length < 2 || !LATIN.test(text)) return false;
    // `BERT`, `LaTeX`, `mRNA`.
    if (/\p{Lu}/u.test(text.slice(1))) return false;
    const word = plain(text);
    const isName = /^\p{Lu}/u.test(text) && !first;
    if (hasVietnameseMarks(word) || (vietnamese && !ASCII_WORD.test(word))) {
      if (isSyllable(word)) return !isName && WRONG_SYLLABLES.has(word);
      return !isName && !isWord(word);
    }
    // `naïve` and `Schrödinger`, `d'Alembert`: not for the lists here to judge.
    if (isName || word.length < 3 || !ASCII_WORD.test(word.replace(/['\u2019]s?$/, "")))
      return false;
    if (isWord(word) || (joined && standsBeforeHyphen(word))) return false;
    if ((vietnamese || inVietnamesePaper) && isSyllable(word)) return false;
    // A sentence can start with a name, and `gaussian` comes from one.
    const capital = /^\p{Lu}/u.test(text);
    if ((capital || word.length > 5) && english.isName(word)) return false;
    if (capital) return word.length > 5 && english.isSlip(word);
    return (counts.get(word) ?? 0) < TERM_COUNT || english.isSlip(word);
  };

  const wrongPairs = (
    source: string,
    words: readonly ProseWord[],
    known: ReadonlySet<string>,
  ): Misspelling[] => {
    const found: Misspelling[] = [];
    const syllables = words.map(({ text }) => plain(text));
    for (let i = 0; i + 1 < words.length; i += 1) {
      const pair = `${syllables[i]} ${syllables[i + 1]}`;
      if (!WRONG_PAIRS.has(pair) || known.has(pair)) continue;
      const [start, end] = [words[i]!.start, words[i + 1]!.end];
      if (!/^ $/.test(source.slice(words[i]!.end, words[i + 1]!.start))) continue;
      if (RIGHT_WORDS.has(`${syllables[i - 1]} ${syllables[i]}`)) continue;
      if (RIGHT_WORDS.has(`${syllables[i + 1]} ${syllables[i + 2]}`)) continue;
      found.push({ start, end, vietnamese: true });
    }
    return found;
  };

  const check: SpellingChecker["check"] = (source, known) => {
    const paragraphs = proseParagraphs(source);
    const all = paragraphs.flat();
    counts = new Map();
    for (const { text } of all) {
      const word = plain(text);
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
    inVietnamesePaper = all.length > 0 && isVietnamese(all);

    const found: Misspelling[] = [];
    let unknown = 0;
    for (const words of paragraphs) {
      const telling = words.length >= TELLING_LENGTH;
      const vietnamese = telling ? isVietnamese(words) : inVietnamesePaper;
      const wrong = words.filter(
        (word) => isWrong(word, vietnamese) && !known.has(plain(word.text)),
      );
      if (telling && wrong.length > words.length * FOREIGN_SHARE) continue;
      unknown += wrong.length;
      const pairs = vietnamese ? wrongPairs(source, words, known) : [];
      const inPair = ({ start }: ProseWord) =>
        pairs.some((pair) => pair.start <= start && start < pair.end);
      found.push(
        ...pairs,
        ...wrong
          .filter((word) => !inPair(word))
          .map(({ start, end }) => ({ start, end, vietnamese })),
      );
    }
    if (unknown > all.length * FOREIGN_SHARE) return [];
    return found.sort((a, b) => a.start - b.start);
  };

  const suggest: SpellingChecker["suggest"] = (text, vietnamese) => {
    const word = plain(text);
    const listed = WRONG_PAIRS.get(word) ?? WRONG_SYLLABLES.get(word);
    let found: string[];
    if (listed) found = [listed];
    else {
      const used = (one: string) => (common.get(one) ?? 0) + (counts.get(one) ?? 0);
      const syllables =
        vietnamese || hasVietnameseMarks(word) ? nearSyllables(word, used).slice(0, 3) : [];
      found = [
        ...syllables,
        ...(ASCII_WORD.test(word.replace(/['\u2019]/g, "")) ? english.near(word) : []),
      ];
    }
    const capital = /^\p{Lu}/u.test(text);
    return [...new Set(found)]
      .slice(0, MOST_SUGGESTIONS)
      .map((one) => (capital ? one[0]!.toUpperCase() + one.slice(1) : one));
  };

  return { check, suggest };
}
