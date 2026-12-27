/** English, American and British, from the word list `scripts/build_dictionary.py` makes. */

export type EnglishWords = {
  has: (word: string) => boolean;
  /** Whether it is the name of someone or something; also given in small letters. */
  isName: (word: string) => boolean;
  /** The words that differ in few letters, the likeliest first. */
  near: (word: string) => string[];
  /** Whether a common word is one slip away: the word is then hardly a term of the field. */
  isSlip: (word: string) => boolean;
};

const PREFIXES =
  /^(?:anti|auto|bi|bio|co|counter|cross|cyber|de|down|electro|geo|hetero|homo|hyper|hypo|in|infra|inter|intra|macro|mega|meta|micro|mid|mis|mono|multi|nano|neuro|non|out|over|para|photo|poly|post|pre|proto|pseudo|quasi|re|semi|spatio|sub|super|tele|thermo|trans|tri|ultra|un|under|uni|up)(?=[a-z]{4})/;
/** The part before a hyphen can stand for itself: `multi-head`, `socio-economic`. */
const BEFORE_HYPHEN =
  /^(?:ante|anti|audio|auto|bi|bio|co|contra|cyber|de|eco|electro|ex|extra|geo|hetero|homo|hydro|hyper|hypo|infra|inter|intra|iso|macro|mega|meta|micro|mid|mini|mis|mono|multi|nano|neo|neuro|non|omni|para|photo|physio|poly|post|pre|pro|proto|pseudo|psycho|quasi|re|semi|socio|spatio|sub|super|tele|thermo|trans|tri|ultra|un|uni|vice)$/;

const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const LONGEST = 40;

/** One letter gone, added, changed, or two swapped. */
function* oneSlipFrom(word: string): Generator<string> {
  for (let i = 0; i <= word.length; i += 1) {
    const before = word.slice(0, i);
    const after = word.slice(i);
    if (after) yield before + after.slice(1);
    if (after.length > 1 && after[0] !== after[1]) {
      yield before + after[1] + after[0] + after.slice(2);
    }
    for (const letter of LETTERS) {
      yield before + letter + after;
      if (after && letter !== after[0]) yield before + letter + after.slice(1);
    }
  }
}

const VOWELS = "aeiouy";
const SAME_SOUND = ["sc", "sz", "ck", "gj", "fv", "iy"];
/** Changing one letter for another: less when people often take one for the other. */
function swapCost(a: string, b: string): number {
  if (a === b) return 0;
  if (VOWELS.includes(a) && VOWELS.includes(b)) return 0.7;
  return SAME_SOUND.some((pair) => pair.includes(a) && pair.includes(b)) ? 0.8 : 1.1;
}

/** A letter too many or too few beside the same letter, and two letters the wrong way round. */
const DOUBLED = 0.6;
const TURNED_ROUND = 0.6;

/**
 * How far two words are apart. Swapped letters, a doubled letter and a wrong vowel are the usual
 * slips and cost less. Infinity once it is sure to be over `limit`.
 */
export function wordDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return Infinity;
  let twoBack: number[] = [];
  // The cost of making the first letters of `b` from nothing.
  let last = [0];
  for (let j = 0; j < b.length; j += 1) last.push(last[j]! + (b[j] === b[j - 1] ? DOUBLED : 1));
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i]!;
    const row = [last[0]! + (x === a[i - 1] ? DOUBLED : 1)];
    let least = row[0]!;
    for (let j = 0; j < b.length; j += 1) {
      const y = b[j]!;
      let cost = Math.min(
        last[j]! + swapCost(x, y),
        last[j + 1]! + (x === a[i - 1] || x === a[i + 1] ? DOUBLED : 1),
        row[j]! + (y === b[j - 1] || y === b[j + 1] ? DOUBLED : 1),
      );
      if (i > 0 && j > 0 && x === b[j - 1] && a[i - 1] === y) {
        cost = Math.min(cost, twoBack[j - 1]! + TURNED_ROUND);
      }
      row.push(cost);
      if (cost < least) least = cost;
    }
    if (least > limit) return Infinity;
    twoBack = last;
    last = row;
  }
  const distance = last.at(-1)!;
  return distance <= limit ? distance : Infinity;
}

function unpack(block: string): string[] {
  let word = "";
  return block
    .split(/\s+/)
    .filter(Boolean)
    .map((line) => {
      word = word.slice(0, parseInt(line[0]!, 36)) + line.slice(1);
      return word;
    });
}

/** A word this much further away than the nearest one is not worth showing. */
const MUCH_LESS_LIKELY = 0.5;

export function readEnglishWords(packed: string): EnglishWords {
  const [commonBlock = "", otherBlock = "", nameBlock = ""] = packed.trim().split("\n\n");
  const commonWords = unpack(commonBlock);
  const common = new Set(commonWords);
  const all = new Set([...commonWords, ...unpack(otherBlock)]);
  const names = new Set(unpack(nameBlock));

  const has = (word: string): boolean => {
    if (all.has(word)) return true;
    const owner = /^(.+)['\u2019]s?$/.exec(word)?.[1];
    if (owner) return has(owner);
    if (word.includes("\u2019")) return all.has(word.replace("\u2019", "'"));
    const prefix = PREFIXES.exec(word)?.[0];
    return prefix !== undefined && all.has(word.slice(prefix.length));
  };

  const isSlip = (word: string): boolean => {
    if (word.length > LONGEST) return false;
    for (const near of oneSlipFrom(word)) if (common.has(near)) return true;
    return false;
  };

  const near = (word: string): string[] => {
    if (word.length > LONGEST) return [];
    const limit = word.length <= 4 ? 1.1 : 2;
    const found: { word: string; cost: number }[] = [];
    for (const one of all) {
      const distance = wordDistance(word, one, limit);
      if (distance === Infinity) continue;
      const firstLetter = one[0] === word[0] ? 0 : 0.4;
      found.push({ word: one, cost: distance + firstLetter + (common.has(one) ? 0 : 0.4) });
    }
    // `performace` is one word, though `perform` and `ace` are two.
    const sure = found.some(({ cost }) => cost <= 1);
    for (let i = 2; i <= word.length - 2 && !sure; i += 1) {
      const [left, right] = [word.slice(0, i), word.slice(i)];
      if (common.has(left) && common.has(right)) {
        // `inthe`, `thispaper`; two short pieces of a wrong word are words by chance.
        found.push({
          word: `${left} ${right}`,
          cost: Math.min(left.length, right.length) > 3 ? 1 : 1.5,
        });
      }
    }
    found.sort((a, b) => a.cost - b.cost);
    const most = (found[0]?.cost ?? 0) + MUCH_LESS_LIKELY;
    return found.filter(({ cost }) => cost <= most).map((one) => one.word);
  };

  return { has, isName: (word) => names.has(word), near, isSlip };
}

export const standsBeforeHyphen = (word: string) => BEFORE_HYPHEN.test(word);
