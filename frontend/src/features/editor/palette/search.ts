/**
 * Text search for the palette: tools, sections of the paper and project files, ranked together.
 * Pure, and bounded for any input: a pasted chapter costs no more than a few words.
 */

export type SearchEntry = {
  id: string;
  /** Names, in every language the person may type. */
  titles: readonly string[];
  /** Other words for the same thing. */
  keywords?: readonly string[];
  /** Plain-word descriptions. */
  details?: readonly string[];
};

export type SearchResult = {
  /** Best first; equals keep the order of the index. */
  ids: string[];
  /** False when no entry has every word: these are only the closest. */
  exact: boolean;
};

/** A word in lower case, without its diacritics, and without a plural s. */
type Word = { raw: string; plain: string; stem: string };
type Field = { words: Word[]; text: string; weight: number };
export type SearchIndex = readonly { id: string; fields: Field[] }[];

const MAX_QUERY_CHARS = 100;
const MAX_QUERY_WORDS = 8;
const MAX_FIELD_CHARS = 300;
/** Shorter words turn up inside too many others, or are too short to guess at. */
const MIN_INSIDE = 4;
const MIN_FORGIVING = 5;

const TITLE_WEIGHT = 10;
const KEYWORD_WEIGHT = 6;
const DETAIL_WEIGHT = 2;
/** For each word of a search phrase typed in full: as good as a name, but a name wins the tie. */
const PHRASE_WEIGHT = 9.75;
/** A word that differs only in diacritics nobody typed. */
const UNACCENTED = 0.9;

function toWords(text: string, maxChars: number): Word[] {
  return text
    .slice(0, maxChars)
    .normalize("NFC")
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .map((raw) => {
      const plain = raw
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d");
      return { raw, plain, stem: plain.length > 3 ? plain.replace(/s$/, "") : plain };
    })
    .filter((word) => word.plain);
}

const spaced = (words: Word[]) => ` ${words.map((word) => word.plain).join(" ")} `;

/** The small words of a question ("how do I…", "làm sao để…") say nothing about its subject. */
const SMALL_WORDS = new Set(
  toWords(
    "a an the to of in on for and or my me i do does how can is it with what want need please " +
      "làm sao để thế nào như tôi mình em muốn cần cách giúp cho của là một các những ở và hoặc",
    MAX_FIELD_CHARS,
  ).flatMap((word) => [word.raw, word.plain]),
);

export function buildSearchIndex(entries: readonly SearchEntry[]): SearchIndex {
  const field = (weight: number) => (text: string) => {
    const words = toWords(text, MAX_FIELD_CHARS);
    return { words, text: spaced(words), weight };
  };
  return entries.map(({ id, titles, keywords = [], details = [] }) => ({
    id,
    fields: [
      ...titles.map(field(TITLE_WEIGHT)),
      ...keywords.map(field(KEYWORD_WEIGHT)),
      ...details.map(field(DETAIL_WEIGHT)),
    ],
  }));
}

/** True when `word` begins with `typed`, give or take one missing, extra, wrong or swapped letter. */
function nearlyBegins(word: string, typed: string): boolean {
  let at = 0;
  while (at < typed.length && word[at] === typed[at]) at += 1;
  const rest = typed.slice(at);
  return (
    word.startsWith(rest, at + 1) ||
    word.startsWith(rest.slice(1), at) ||
    word.startsWith(rest.slice(1), at + 1) ||
    word.startsWith(`${rest[1] ?? ""}${rest[0] ?? ""}${rest.slice(2)}`, at)
  );
}

/** From 0 to 1. */
function matchWord(typed: Word, word: Word, forgiving = false): number {
  let match = 0;
  if (word.stem === typed.stem) match = 1;
  else if (word.plain.startsWith(typed.stem)) match = 0.75;
  else if (typed.stem.length >= MIN_INSIDE && word.plain.includes(typed.stem)) match = 0.4;
  else if (forgiving && nearlyBegins(word.plain, typed.stem)) match = 0.4;
  if (typed.raw === typed.plain) return word.raw === word.plain ? match : match * UNACCENTED;
  // Diacritics that were typed count: "tải" is "tải về" before it is "tài liệu".
  return word.raw.startsWith(typed.raw) ? match : match / 2;
}

function scoreWord(typed: Word, fields: Field[], forgiving = false): number {
  let best = 0;
  for (const { words, weight } of fields) {
    // One word of a short name says more than one word of a long name.
    const value = weight + 1 / words.length;
    if (value <= best) continue;
    for (const word of words) best = Math.max(best, value * matchWord(typed, word, forgiving));
  }
  return best;
}

/** What the words are worth together, in the order they were typed. */
function scorePhrase(typed: Word[], fields: Field[]): { full: number; bonus: number } {
  const phrase = spaced(typed).trimEnd();
  let full = 0;
  let bonus = 0;
  for (const { words, text, weight } of fields) {
    // One of the entry's names or search phrases, word for word.
    const inFull =
      words.length === typed.length &&
      words.every((word, i) => matchWord(typed[i]!, word) >= UNACCENTED);
    if (inFull) full = PHRASE_WEIGHT * typed.length;
    // Side by side.
    if (typed.length > 1 && text.includes(phrase)) bonus = Math.max(bonus, weight / 2);
  }
  return { full, bonus };
}

/**
 * A word that no entry has is tried again allowing one typing slip, then left out. When some
 * entries have every remaining word, only those are returned; otherwise the closest ones.
 */
export function searchEntries(index: SearchIndex, query: string): SearchResult {
  const typed = toWords(query, MAX_QUERY_CHARS).slice(0, MAX_QUERY_WORDS);
  const subject = typed.filter((word) => !SMALL_WORDS.has(word.raw));
  const sought = subject.length ? subject : typed;

  const columns = sought
    .map((word) => {
      const scores = index.map(({ fields }) => scoreWord(word, fields));
      if (scores.some(Boolean) || word.plain.length < MIN_FORGIVING) return scores;
      return index.map(({ fields }) => scoreWord(word, fields, true));
    })
    .filter((scores) => scores.some(Boolean));

  const rows = index.flatMap(({ id, fields }, row) => {
    const scores = columns.map((column) => column[row] ?? 0);
    const sum = scores.reduce((total, score) => total + score, 0);
    if (!sum) return [];
    const phrases = [typed, sought].map((words) => scorePhrase(words, fields));
    const full = Math.max(...phrases.map((phrase) => phrase.full));
    const bonus = Math.max(...phrases.map((phrase) => phrase.bonus));
    return [{ id, score: Math.max(sum, full) + bonus, complete: scores.every(Boolean) }];
  });
  const complete = rows.filter((row) => row.complete);
  const best = rows.reduce((most, row) => Math.max(most, row.score), 0);
  const kept = complete.length ? complete : rows.filter((row) => row.score >= best / 2);
  return {
    ids: kept.sort((a, b) => b.score - a.score).map((row) => row.id),
    exact: complete.length > 0 && columns.length === sought.length,
  };
}
