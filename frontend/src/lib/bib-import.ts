/**
 * Importing many references at once: BibTeX exported from Zotero, Mendeley, Google Scholar or a
 * publisher, RIS files (the "Download citation" button on most journal sites), or a list of DOIs
 * and arXiv IDs to look up. Deterministic: entries are copied or converted field by field, never
 * completed or guessed.
 */

export type ImportFormat = "bibtex" | "ris" | "identifiers";

export type ImportedEntry = {
  key: string;
  bibtex: string;
  title: string;
  doi: string;
};

export const MAX_IMPORT_ENTRIES = 300;
export const MAX_IDENTIFIERS = 25;

const BIBTEX_START = /@([A-Za-z]{2,30})\s*[{(]/g;
const SKIPPED_TYPES = new Set(["comment", "preamble", "string"]);

export function detectFormat(text: string): ImportFormat {
  if (/@[A-Za-z]{2,30}\s*[{(]/.test(text)) return "bibtex";
  if (/^TY {2}- /m.test(text)) return "ris";
  return "identifiers";
}

/** The DOI in canonical form (lowercase, no resolver prefix), or "" when `value` holds none. */
export function normalizeDoi(value: string): string {
  const match = /10\.\d{4,9}\/[^\s"{}<>]{1,300}/.exec(value);
  if (!match) return "";
  // Punctuation that ends the sentence or link the DOI sat in is not part of it.
  let doi = match[0];
  while (doi && ".,;)]".includes(doi[doi.length - 1]!)) doi = doi.slice(0, -1);
  return doi.toLowerCase();
}

/** One field of a BibTeX entry, whitespace collapsed; "" when absent. */
export function fieldValue(body: string, name: string): string {
  // `name = {…}` or `name = "…"`; values may hold one level of nested braces.
  const re = new RegExp(
    `(?:^|[,\\s])${name}\\s*=\\s*(?:\\{((?:[^{}]|\\{[^{}]*\\}){0,4000})\\}|"([^"]{0,4000})")`,
    "i",
  );
  const match = re.exec(body);
  return (match?.[1] ?? match?.[2] ?? "").replace(/\s+/g, " ").trim();
}

/**
 * Every entry in pasted BibTeX, with its key, title and DOI (brace-matched, @comment skipped).
 * `limit` caps a paste; pass Infinity to read a bibliography the project already has.
 */
export function parseBibtex(text: string, limit = MAX_IMPORT_ENTRIES): ImportedEntry[] {
  const out: ImportedEntry[] = [];
  BIBTEX_START.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = BIBTEX_START.exec(text)) && out.length < limit) {
    const type = match[1]!.toLowerCase();
    const open = match.index + match[0].length - 1;
    const close = text[open] === "(" ? ")" : "}";
    let depth = 0;
    let end = -1;
    for (let i = open; i < text.length; i += 1) {
      const ch = text[i];
      if (ch === "{" || (close === ")" && ch === "(")) depth += 1;
      else if (ch === "}" || (close === ")" && ch === ")")) {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    if (end < 0) break; // unbalanced: stop at the last complete entry
    BIBTEX_START.lastIndex = end + 1;
    if (SKIPPED_TYPES.has(type)) continue;
    const body = text.slice(open + 1, end);
    const comma = body.indexOf(",");
    const key = (comma >= 0 ? body.slice(0, comma) : body).trim();
    if (!key || /[\s{}]/.test(key)) continue;
    out.push({
      key,
      bibtex: text.slice(match.index, end + 1).trim(),
      title: fieldValue(body, "title"),
      doi: normalizeDoi(fieldValue(body, "doi")),
    });
  }
  return out;
}

const RIS_TYPES: Record<string, string> = {
  JOUR: "article",
  JFULL: "article",
  EJOUR: "article",
  MGZN: "article",
  NEWS: "article",
  CONF: "inproceedings",
  CPAPER: "inproceedings",
  BOOK: "book",
  EBOOK: "book",
  CHAP: "incollection",
  ECHAP: "incollection",
  THES: "phdthesis",
  RPRT: "techreport",
  UNPB: "unpublished",
};

// Text from an RIS file goes inside braces in the .bib, then through LaTeX: every character LaTeX
// treats as special is escaped (a backslash too, so a record cannot carry a command such as
// \input), and stray braces are dropped so the entry stays balanced. One pass, so an escape is
// never escaped again.
const BIB_SPECIAL: Record<string, string> = {
  "\\": "\\textbackslash{}",
  "&": "\\&",
  "%": "\\%",
  $: "\\$",
  "#": "\\#",
  _: "\\_",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
  "{": "",
  "}": "",
};

/** A value kept verbatim (URL, page range): only what could end the field or start a command goes. */
function verbatimBibValue(value: string): string {
  return value.replace(/[{}\\]/g, "").trim();
}

function escapeBibValue(value: string): string {
  return value
    .replace(/[\\&%$#_~^{}]/g, (ch) => BIB_SPECIAL[ch]!)
    .replace(/\s+/g, " ")
    .trim();
}

function asciiWord(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

const TITLE_STOPWORDS = new Set(["a", "an", "the", "on", "of", "in", "for", "and", "to", "with"]);

/** `surname` + `year` + first meaningful title word, ASCII only: "vaswani2017attention". */
export function makeKey(author: string, year: string, title: string): string {
  const surname =
    asciiWord((author.split(",")[0] ?? author).trim().split(/\s+/).pop() ?? "") || "ref";
  const word = title
    .split(/\s+/)
    .map(asciiWord)
    .find((w) => w.length > 1 && !TITLE_STOPWORDS.has(w));
  return `${surname}${/\d{4}/.exec(year)?.[0] ?? ""}${word ?? ""}`;
}

/** Records of an RIS file as BibTeX entries (one per `TY … ER` record). */
export function parseRis(text: string): ImportedEntry[] {
  const out: ImportedEntry[] = [];
  let record: [string, string][] = [];
  const flush = () => {
    if (record.length && out.length < MAX_IMPORT_ENTRIES) {
      const entry = risToBibtex(record);
      if (entry) out.push(entry);
    }
    record = [];
  };
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const match = /^([A-Z][A-Z0-9]) {2}- ?(.*)$/.exec(raw);
    if (!match) continue;
    const [, tag, value] = match;
    if (tag === "ER") flush();
    else record.push([tag!, value!.trim()]);
  }
  flush();
  return out;
}

function risToBibtex(record: [string, string][]): ImportedEntry | null {
  const all = (...tags: string[]) => record.filter(([t]) => tags.includes(t)).map(([, v]) => v);
  const first = (...tags: string[]) => all(...tags).find(Boolean) ?? "";
  const type = RIS_TYPES[first("TY")] ?? "misc";
  const title = first("TI", "T1", "CT");
  const authors = all("AU", "A1", "A2").filter(Boolean);
  const year = /\d{4}/.exec(first("PY", "Y1", "DA"))?.[0] ?? "";
  if (!title && !authors.length) return null;
  const container = first("T2", "JO", "JF", "JA", "BT");
  const start = first("SP");
  const end = first("EP");
  const doi = normalizeDoi(first("DO", "M3", "UR"));
  const fields: [string, string][] = [
    ["author", authors.map(escapeBibValue).join(" and ")],
    ["title", escapeBibValue(title)],
    [
      type === "inproceedings" || type === "incollection" ? "booktitle" : "journal",
      type === "book" || type === "misc" ? "" : escapeBibValue(container),
    ],
    ["year", year],
    ["volume", escapeBibValue(first("VL"))],
    ["number", escapeBibValue(first("IS"))],
    [
      "pages",
      start && end ? `${verbatimBibValue(start)}--${verbatimBibValue(end)}` : escapeBibValue(start),
    ],
    ["publisher", escapeBibValue(first("PB"))],
    ["doi", doi],
    ["url", doi ? "" : verbatimBibValue(first("UR"))],
  ];
  const key = makeKey(authors[0] ?? "", year, title);
  const body = fields
    .filter(([, value]) => value)
    .map(([name, value]) => `  ${name} = {${value}}`)
    .join(",\n");
  return { key, bibtex: `@${type}{${key},\n${body}\n}`, title, doi };
}

/** DOIs and arXiv IDs in a pasted list (one per line, links accepted), without repeats. */
export function parseIdentifiers(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of text.split(/[\n,;]+/)) {
    const value = line.trim();
    if (!value) continue;
    const doi = normalizeDoi(value);
    const arxiv = /(?:arxiv\.org\/(?:abs|pdf)\/|arxiv:\s*)?(\d{4}\.\d{4,5}(?:v\d{1,3})?)/i.exec(
      value,
    );
    const id = doi || (arxiv ? arxiv[1]!.toLowerCase() : "");
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export type Planned =
  | { status: "new"; entry: ImportedEntry; renamedFrom?: string }
  | { status: "duplicate"; entry: ImportedEntry; existingKey: string };

/** Keys and DOIs already in the project's .bib files. */
export function existingReferences(bib: string): { keys: Set<string>; dois: Map<string, string> } {
  const entries = parseBibtex(bib, Infinity);
  return {
    keys: new Set(entries.map((e) => e.key.toLowerCase())),
    dois: new Map(entries.filter((e) => e.doi).map((e) => [e.doi, e.key])),
  };
}

/**
 * Which entries to add: a DOI already in the bibliography (or earlier in the paste) is a
 * duplicate; a key that is taken gets a letter ("smith2020" → "smith2020b"), its text rewritten.
 */
export function planImport(entries: ImportedEntry[], existingBib: string): Planned[] {
  const { keys, dois } = existingReferences(existingBib);
  const out: Planned[] = [];
  for (const entry of entries) {
    const existingKey = entry.doi ? dois.get(entry.doi) : undefined;
    if (existingKey) {
      out.push({ status: "duplicate", entry, existingKey });
      continue;
    }
    let key = entry.key;
    for (let n = 1; keys.has(key.toLowerCase()); n += 1) {
      key = `${entry.key}${String.fromCharCode(97 + Math.min(n, 25))}${n > 25 ? n : ""}`;
    }
    keys.add(key.toLowerCase());
    if (entry.doi) dois.set(entry.doi, key);
    if (key === entry.key) {
      out.push({ status: "new", entry });
    } else {
      const open = entry.bibtex.indexOf(entry.key);
      const bibtex =
        open >= 0
          ? entry.bibtex.slice(0, open) + key + entry.bibtex.slice(open + entry.key.length)
          : entry.bibtex;
      out.push({ status: "new", entry: { ...entry, key, bibtex }, renamedFrom: entry.key });
    }
  }
  return out;
}
