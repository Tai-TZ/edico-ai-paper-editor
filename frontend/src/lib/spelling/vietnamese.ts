/**
 * Vietnamese is written one syllable at a time, and the parts of a syllable fit together by rules:
 * a consonant, a rhyme and a tone mark over one certain vowel. So no word list is needed to tell
 * that `nghành`, `đuợc` or `hòan` are not right.
 */

/** Grave, acute, tilde, hook above, dot below. */
const TONES = "\u0300\u0301\u0303\u0309\u0323";
const ACUTE = "\u0301";
const DOT = "\u0323";
const MARKS = /[\u0300-\u036f]/g;
const TONE = /[\u0300\u0301\u0303\u0309\u0323]/g;

const words = (text: string) => text.trim().split(/\s+/);

const ONSETS = words("ngh ng nh gh gi kh ph th tr ch qu b c d đ g h k l m n p r s t v x");

const PLAIN_RHYMES = new Set(
  words(`
    a ac ach ai am an ang anh ao ap at au ay  ă ăc ăm ăn ăng ăp ăt  âc âm ân âng âp ât âu ây
    e ec em en eng eo ep et  ê êch êm ên ênh êp êt êu  i ich im in inh ip it iu
    ia iêc iêm iên iêng iêp iêt iêu  o oc oi om on ong op ot oong ooc
    ô ôc ôi ôm ôn ông ôp ôt ôông  ơ ơi ơm ơn ơp ơt  u uc ui um un ung up ut
    ua uôc uôi uôm uôn uông uôt  ư ưc ưi ưng ưt ưu ưm ưn  ưa ươc ươi ươm ươn ương ươp ươt ươu
  `),
);
/** With the lips rounded first: `oa` in `hoa`, `uy` in `thuỷ`. */
const ROUNDED_RHYMES = new Set(
  words(`
    oa oac oach oai oam oan oang oanh oao oap oat oay  oăc oăm oăn oăng oăt  oe oen oeo oet oem
    uân uâng uât uây  uê uêch uênh uên uêt  uơ uơt  uy uya uych uynh uyt uyu uyên uyêt uyn uyp
  `),
);
const RHYMES_AFTER_Q = new Set(
  words(`
    a ac ach ai an ang anh ao ap at au ay  ăc ăm ăn ăng ăp ăt  ân âng ât âu ây
    e ec en eo et  ê ên êt êch ênh êu  ơ ơi ơt  i in it  y ych yn ynh yt yên yêt  ôc
  `),
);
/** Where the word has no consonant before the rhyme, `iê` is written `yê`. */
const RHYMES_ALONE = new Set(["y", "yêm", "yên", "yêng", "yêt", "yêu"]);
/** `giếng` is `g` with `iêng`: the i is written once. */
const RHYMES_AFTER_G = new Set(["i", "in", "iêc", "iêm", "iên", "iêng", "iêt", "iêu"]);

const FRONT_VOWEL = /^[eêiy]/;

function fits(onset: string, rhyme: string): boolean {
  switch (onset) {
    case "qu":
      return RHYMES_AFTER_Q.has(rhyme);
    case "":
      if (RHYMES_ALONE.has(rhyme)) return true;
      return !rhyme.startsWith("iê") && (PLAIN_RHYMES.has(rhyme) || ROUNDED_RHYMES.has(rhyme));
    case "k":
      return FRONT_VOWEL.test(rhyme) && (rhyme === "y" || PLAIN_RHYMES.has(rhyme));
    case "gh":
    case "ngh":
      return FRONT_VOWEL.test(rhyme) && PLAIN_RHYMES.has(rhyme);
    case "c":
      return !FRONT_VOWEL.test(rhyme) && PLAIN_RHYMES.has(rhyme);
    case "ng":
      return !FRONT_VOWEL.test(rhyme) && (PLAIN_RHYMES.has(rhyme) || ROUNDED_RHYMES.has(rhyme));
    case "g":
      if (RHYMES_AFTER_G.has(rhyme)) return true;
      return !FRONT_VOWEL.test(rhyme) && (PLAIN_RHYMES.has(rhyme) || ROUNDED_RHYMES.has(rhyme));
    case "gi":
      return !/^[iy]/.test(rhyme) && PLAIN_RHYMES.has(rhyme);
    default:
      return rhyme === "y" || PLAIN_RHYMES.has(rhyme) || ROUNDED_RHYMES.has(rhyme);
  }
}

/** The vowels of a rhyme that may carry its tone mark. `hoà` and `hòa` are both in use. */
function toneSeats(rhyme: string): number[] {
  for (let i = rhyme.length - 1; i >= 0; i -= 1) if (/[ăâêôơư]/.test(rhyme[i]!)) return [i];
  const vowels = /^[aeiouy]+/.exec(rhyme)?.[0].length ?? 1;
  if (vowels === 1) return [0];
  if (rhyme.length > vowels) return [vowels - 1];
  if (vowels === 3) return [1];
  return /^(?:oa|oe|uy)$/.test(rhyme) ? [0, 1] : [0];
}

type Syllable = {
  /** Without the tone mark, but with those that make another letter: `đươc`. */
  letters: string;
  tone: string;
  /** The letter the tone mark is on. */
  seat: number;
};

const compose = (text: string) => text.normalize("NFC");

/** Null when it has more than one tone mark, or one that Vietnamese does not have. */
function readSyllable(word: string): Syllable | null {
  let letters = "";
  let tone = "";
  let seat = -1;
  for (const letter of compose(word.toLowerCase())) {
    const parts = letter.normalize("NFD");
    const mark = [...parts].find((part) => TONES.includes(part)) ?? "";
    if (mark) {
      if (tone) return null;
      tone = mark;
      seat = letters.length;
    }
    letters += compose(parts.replace(TONE, ""));
  }
  return { letters, tone, seat };
}

function* splits(letters: string): Generator<[onset: string, rhyme: string]> {
  for (const onset of ONSETS)
    if (letters.startsWith(onset)) yield [onset, letters.slice(onset.length)];
  yield ["", letters];
}

const isStopped = (rhyme: string) => /(?:c|ch|p|t)$/.test(rhyme);

function isRight({ letters, tone, seat }: Syllable): boolean {
  for (const [onset, rhyme] of splits(letters)) {
    if (!fits(onset, rhyme)) continue;
    if (isStopped(rhyme) && tone !== ACUTE && tone !== DOT) continue;
    if (!tone || toneSeats(rhyme).includes(seat - onset.length)) return true;
  }
  return false;
}

/** Whether a word could be a Vietnamese syllable, spelled as it should be. */
export function isSyllable(word: string): boolean {
  if (word.length > 14) return false;
  const syllable = readSyllable(word);
  return syllable !== null && isRight(syllable);
}

/** Letters and marks that only Vietnamese puts together; those of French or Spanish do not count. */
const VIETNAMESE = /[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i;
export const hasVietnameseMarks = (word: string) => VIETNAMESE.test(compose(word));

const FAMILIES = ["aăâ", "eê", "oôơ", "uư", "dđ"];
const familyOf = (letter: string) => FAMILIES.find((family) => family.includes(letter)) ?? letter;
const bare = (letters: string) => letters.normalize("NFD").replace(MARKS, "").replace(/đ/g, "d");

const RESPELLED_CODAS: Record<string, string> = { n: "ng", ng: "n", c: "t", t: "c", nh: "n" };
const RESPELLED_ONSETS: Record<string, readonly string[]> = {
  ngh: ["ng"],
  ng: ["ngh"],
  gh: ["g"],
  g: ["gh"],
  k: ["c", "kh"],
  c: ["k", "qu"],
  q: ["qu"],
  qu: ["c"],
  f: ["ph"],
  j: ["gi"],
  w: ["qu"],
  z: ["d", "gi"],
};

/** All ways to put the marks of `ă â ê ô ơ ư đ` on the letters, those given first. */
function marked(letters: string): string[] {
  let all = [""];
  for (const letter of letters) {
    const family = familyOf(letter);
    all = all.flatMap((start) => [letter, ...family.replace(letter, "")].map((one) => start + one));
    if (all.length > 400) return [];
  }
  return all;
}

function write(letters: string, tone: string): string[] {
  const found: string[] = [];
  for (const [onset, rhyme] of splits(letters)) {
    if (!fits(onset, rhyme)) continue;
    if (isStopped(rhyme) && tone !== ACUTE && tone !== DOT) continue;
    // Of two seats the first is the older way, and still the usual one: `hòa`.
    const seat = onset.length + toneSeats(rhyme)[0]!;
    found.push(compose(letters.slice(0, seat + 1) + tone + letters.slice(seat + 1)));
  }
  return found;
}

/** The letters with one of them gone, two of them swapped or a common slip undone. */
function respelled(letters: string): string[] {
  const all: string[] = [];
  for (const [onset, rhyme] of splits(letters)) {
    for (const other of RESPELLED_ONSETS[onset] ?? []) all.push(other + rhyme);
  }
  const coda = /(?:ng|nh|n|c|t)$/.exec(letters)?.[0];
  if (coda) all.push(letters.slice(0, -coda.length) + RESPELLED_CODAS[coda]);
  if (letters.startsWith("iê")) all.push(`y${letters.slice(1)}`);
  const start = RESPELLED_ONSETS[letters[0] ?? ""];
  for (const other of start ?? []) all.push(other + letters.slice(1));
  for (let i = 0; i < letters.length; i += 1) {
    all.push(letters.slice(0, i) + letters.slice(i + 1));
    if (i > 0) {
      all.push(letters.slice(0, i - 1) + letters[i] + letters[i - 1] + letters.slice(i + 1));
    }
  }
  return all;
}

/**
 * Right syllables close to a wrong one, the closest first. `used` tells how often a syllable is in
 * the paper or in general use: of two that are as close, the one people write is meant.
 */
export function nearSyllables(word: string, used: (syllable: string) => number): string[] {
  const { letters, tones } = readLoose(word);
  const cost = new Map<string, number>();
  const offer = (candidates: readonly string[], price: number) => {
    for (const candidate of candidates) {
      const total = price - Math.min(1.5, Math.log10(1 + used(candidate)));
      if (total < (cost.get(candidate) ?? Infinity)) cost.set(candidate, total);
    }
  };
  const others = [...TONES, ""].filter((tone) => !tones.includes(tone));
  const offerAll = (spelled: string, price: number) => {
    for (const tone of tones) offer(write(spelled, tone), price);
    for (const tone of others) offer(write(spelled, tone), price + 1);
  };
  const changes = (spelled: string, from: string) =>
    [...spelled].filter((letter, i) => letter !== from[i]).length;

  for (const spelled of marked(letters)) offerAll(spelled, changes(spelled, letters));
  for (const near of respelled(letters)) {
    offerAll(near, 1);
    for (const spelled of marked(near)) {
      if (spelled !== near) offerAll(spelled, 1.5 + changes(spelled, near));
    }
  }
  cost.delete(compose(word.toLowerCase()));
  return [...cost.entries()]
    .filter(([candidate, price]) => price < 1 || used(candidate) > 0)
    .sort((a, b) => a[1] - b[1])
    .map(([candidate]) => candidate);
}

function readLoose(word: string): { letters: string; tones: string[] } {
  const parts = compose(word.toLowerCase()).normalize("NFD");
  const tones = [...new Set(parts.match(TONE) ?? [""])];
  return { letters: compose(parts.replace(TONE, "")), tones };
}

export { bare as withoutMarks };
