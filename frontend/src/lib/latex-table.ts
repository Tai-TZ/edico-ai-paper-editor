/**
 * Cells pasted from a spreadsheet (Excel, Google Sheets, Numbers) or a CSV file, turned into a
 * LaTeX `table` environment. Deterministic, no LLM: the numbers in the table are exactly the
 * numbers pasted.
 */

export const MAX_TABLE_ROWS = 500;
export const MAX_TABLE_COLS = 40;

export type TableAlign = "l" | "c" | "r";

export type ParsedTable = {
  rows: string[][];
  /** Rows or columns past the limits were dropped. */
  truncated: boolean;
};

export type LatexTableOptions = {
  header: boolean;
  booktabs: boolean;
  /** Escape LaTeX special characters; off when the cells already hold LaTeX (e.g. `$\alpha$`). */
  escape: boolean;
  caption: string;
  label: string;
  /** One per column; missing ones are guessed from the cells. */
  align?: TableAlign[];
};

/** Tab when the text has one (spreadsheets copy as TSV), else the more consistent of `,` and `;`. */
export function detectDelimiter(text: string): "\t" | "," | ";" {
  if (text.includes("\t")) return "\t";
  const lines = text
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .slice(0, 20);
  const score = (sep: string) => {
    const counts = lines.map((line) => line.split(sep).length - 1);
    if (!counts.length || counts.some((c) => c === 0)) return 0;
    return counts.every((c) => c === counts[0]) ? counts[0] + 1000 : counts[0];
  };
  return score(";") > score(",") ? ";" : ",";
}

/** Split delimited text into rows, honouring quoted fields ("a, b" and "" for a quote). */
export function parseDelimited(text: string, delimiter = detectDelimiter(text)): ParsedTable {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let truncated = false;
  const src = text.replace(/\r\n?/g, "\n");

  const endCell = () => {
    if (row.length < MAX_TABLE_COLS) row.push(cell.trim());
    else truncated = true;
    cell = "";
  };
  const endRow = () => {
    endCell();
    if (row.some((c) => c !== "")) {
      if (rows.length < MAX_TABLE_ROWS) rows.push(row);
      else truncated = true;
    }
    row = [];
  };

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell.trim() === "") {
      cell = "";
      quoted = true;
    } else if (ch === delimiter) endCell();
    else if (ch === "\n") endRow();
    else cell += ch;
  }
  if (cell !== "" || row.length) endRow();

  const width = Math.max(0, ...rows.map((r) => r.length));
  return { rows: rows.map((r) => [...r, ...Array<string>(width - r.length).fill("")]), truncated };
}

const SPECIAL: Record<string, string> = {
  "\\": "\\textbackslash{}",
  "&": "\\&",
  "%": "\\%",
  $: "\\$",
  "#": "\\#",
  _: "\\_",
  "{": "\\{",
  "}": "\\}",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
};

export function escapeLatexCell(value: string): string {
  return value.replace(/[\\&%$#_{}~^]/g, (ch) => SPECIAL[ch]!);
}

// A number as spreadsheets show it, spaces removed: 1,234.5 · 3,5 · 12.5% · -0.3 · ±0.02 · 3e-4.
// The parts are disjoint (digits/commas, then "." digits, then an exponent), so no backtracking.
const NUMERIC = /^[-+−±]?(?:\d[\d,]*)?(?:\.\d+)?(?:[eE][-+]?\d{1,3})?%?$/;

function isNumeric(cell: string): boolean {
  const v = cell.replace(/\s+/g, "");
  return v.length > 0 && v.length <= 40 && /\d/.test(v) && NUMERIC.test(v);
}

/** Right-align a column whose body cells are all numbers (empty cells allowed), else left. */
export function guessAlignment(rows: string[][], header: boolean): TableAlign[] {
  const body = header ? rows.slice(1) : rows;
  const width = rows[0]?.length ?? 0;
  return Array.from({ length: width }, (_, col) => {
    const cells = body.map((r) => r[col] ?? "").filter((c) => c.trim());
    return cells.length && cells.every(isNumeric) ? "r" : "l";
  });
}

/** A label key from a caption: "Main results (n=40)" → "tab:main-results-n-40". */
export function suggestTableLabel(caption: string): string {
  const slug = caption
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .slice(0, 5)
    .join("-");
  return `tab:${slug || "table"}`;
}

/** The `table` environment for `rows`, indented with two spaces. */
export function buildLatexTable(rows: string[][], options: LatexTableOptions): string {
  if (!rows.length) return "";
  const width = rows[0]!.length;
  const guessed = guessAlignment(rows, options.header);
  const align = Array.from({ length: width }, (_, i) => options.align?.[i] ?? guessed[i]!);
  const cell = (v: string) => (options.escape ? escapeLatexCell(v) : v);
  const line = (r: string[]) => `    ${r.map(cell).join(" & ")} \\\\`;
  const rule = (kind: "top" | "mid" | "bottom") =>
    options.booktabs ? `    \\${kind}rule` : "    \\hline";

  const out = ["\\begin{table}[htbp]", "  \\centering"];
  const caption = options.caption.trim();
  if (caption) out.push(`  \\caption{${options.escape ? escapeLatexCell(caption) : caption}}`);
  const label = options.label.trim();
  if (label) out.push(`  \\label{${label.replace(/[{}\\%#\s]/g, "")}}`);
  out.push(`  \\begin{tabular}{${align.join("")}}`, rule("top"));
  if (options.header) {
    out.push(line(rows[0]!), rule("mid"));
    for (const r of rows.slice(1)) out.push(line(r));
  } else {
    for (const r of rows) out.push(line(r));
  }
  out.push(rule("bottom"), "  \\end{tabular}", "\\end{table}");
  return out.join("\n");
}

/** True when the preamble loads booktabs (also inside a list: `\usepackage{array,booktabs}`). */
export function hasBooktabs(source: string): boolean {
  const preamble = (source.split("\\begin{document}")[0] ?? source)
    .split("\n")
    .map((line) => line.replace(/(^|[^\\])%.*/, "$1"))
    .join("\n");
  for (const match of preamble.matchAll(/\\usepackage(?:\[[^\]]*\])?\{([^}]*)\}/g)) {
    if (match[1]!.split(",").some((name) => name.trim() === "booktabs")) return true;
  }
  return false;
}

/** Where to add `\usepackage{booktabs}`: just before `\begin{document}`; null when there is none. */
export function planBooktabsImport(
  source: string,
): { originalText: string; replacementText: string } | null {
  const marker = "\\begin{document}";
  if (!source.includes(marker)) return null;
  return { originalText: marker, replacementText: `\\usepackage{booktabs}\n${marker}` };
}
