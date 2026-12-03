import { strToU8, zipSync, type Zippable } from "fflate";

import type { ProjectAsset, ProjectFile } from "@/lib/project-store";

const VERBATIM_BEGIN = /\\begin\{(verbatim|Verbatim|lstlisting|minted|alltt|comment)\*?\}/;
const URL_COMMAND = /\\(?:url|href|path)\s{0,3}\{/g;

/**
 * Index of the `%` that starts a comment on `line`, or -1. A `%` escaped by an odd number of
 * backslashes is text; one inside an unclosed `\url{…}` / `\href{…}` / `\path{…}` argument is part
 * of the URL ("%20"), because those commands read their argument verbatim.
 */
export function commentStart(line: string): number {
  const urlRanges: [number, number][] = [];
  for (const match of line.matchAll(URL_COMMAND)) {
    const open = (match.index ?? 0) + match[0].length - 1;
    const close = line.indexOf("}", open);
    urlRanges.push([open, close === -1 ? line.length : close]);
  }
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] !== "%") continue;
    let backslashes = 0;
    for (let j = i - 1; j >= 0 && line[j] === "\\"; j -= 1) backslashes += 1;
    if (backslashes % 2 === 1) continue;
    if (urlRanges.some(([a, b]) => i > a && i < b)) continue;
    return i;
  }
  return -1;
}

/**
 * arXiv-style comment removal (the same rules as arXiv's own cleaner): a line that is only a
 * comment is dropped; a trailing comment is cut but its `%` kept, so a line that ended in `%` (no
 * space at the line break) still does. Verbatim-like environments are copied untouched.
 */
export function stripLatexComments(source: string): string {
  const lines = source.split(/\r?\n/);
  const out: string[] = [];
  let verbatimEnd: string | null = null;
  for (const line of lines) {
    if (verbatimEnd) {
      out.push(line);
      if (line.includes(verbatimEnd)) verbatimEnd = null;
      continue;
    }
    const at = commentStart(line);
    const code = at === -1 ? line : line.slice(0, at);
    const begin = VERBATIM_BEGIN.exec(code);
    if (begin && !code.includes(`\\end{${begin[1]}}`)) verbatimEnd = `\\end{${begin[1]}}`;
    if (at === -1) out.push(line);
    else if (code.trim() !== "") out.push(`${code}%`);
    // else: a comment-only line is dropped entirely
  }
  return out.join("\n");
}

function isTexSource(path: string): boolean {
  return /\.(tex|latex|ltx)$/i.test(path);
}

function dataUrlBytes(dataUrl: string): Uint8Array | null {
  const comma = dataUrl.indexOf(",");
  if (comma === -1) return null;
  const meta = dataUrl.slice(0, comma);
  const payload = dataUrl.slice(comma + 1);
  if (meta.endsWith(";base64")) {
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
  return strToU8(decodeURIComponent(payload));
}

/** A path safe inside a zip: forward slashes, no leading slash, no `..` segments. */
function safeZipPath(path: string): string | null {
  const parts = path
    .replace(/\\/g, "/")
    .split("/")
    .filter((p) => p && p !== ".");
  if (!parts.length || parts.includes("..")) return null;
  return parts.join("/");
}

export type SourceExportOptions = {
  stripComments: boolean;
  /** Files that are not in the project, such as the compiled `main.bbl` arXiv needs. */
  extraFiles?: ProjectFile[];
};

/** `chapters/main.tex` → `chapters/main.bbl`: the name BibTeX gives the bibliography it writes. */
export function bblPathFor(mainFile: string): string {
  return mainFile.replace(/\.(tex|latex)$/i, "") + ".bbl";
}

/** Every project file and asset in one zip, ready for arXiv or a journal's source upload. */
export function buildSourceZip(
  files: ProjectFile[],
  assets: ProjectAsset[],
  { stripComments, extraFiles = [] }: SourceExportOptions,
): Uint8Array {
  const entries: Zippable = {};
  // Generated files (the compiled .bbl) never replace one the project has.
  const projectPaths = new Set(files.map((f) => safeZipPath(f.path)));
  for (const file of [
    ...files,
    ...extraFiles.filter((f) => !projectPaths.has(safeZipPath(f.path))),
  ]) {
    const path = safeZipPath(file.path);
    if (!path) continue;
    const content =
      stripComments && isTexSource(path) ? stripLatexComments(file.content) : file.content;
    entries[path] = strToU8(content);
  }
  for (const asset of assets) {
    const path = safeZipPath(asset.name);
    if (!path || path in entries) continue;
    const bytes = dataUrlBytes(asset.dataUrl);
    if (bytes) entries[path] = [bytes, { level: 0 }]; // images and PDFs are already compressed
  }
  return zipSync(entries, { level: 6 });
}

/** `"My Paper: v2"` → `"my-paper-v2-source.zip"`. */
export function sourceZipFilename(projectName: string): string {
  const slug = projectName
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug || "paper"}-source.zip`;
}
