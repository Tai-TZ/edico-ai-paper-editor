/** Creating, renaming and deleting the files of a paper: names, what moves, and who mentions it. */

import { isCommented } from "@/lib/project-includes";
import { normalizeAssetName, type ProjectAsset, type ProjectFile } from "@/lib/project-store";

/** A file or image got a new name, or was deleted (`to` is null). */
export type FileChange = { from: string; to: string | null };

const NEW_FILE_EXTENSIONS = [".tex", ".latex", ".bib"];
const MAX_PATH = 200;
/** Characters TeX, or one of the systems a paper travels to, does not take in a file name. */
const FORBIDDEN_RE = /[\\{}%#~$^&"<>|:*?\p{Cc}]/u;
/** The compile service takes only these in the main file's name. */
const MAIN_FILE_RE = /^[A-Za-z0-9._/-]+$/;

const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const extensionOf = (path: string) => /\.[^./]+$/.exec(path)?.[0] ?? "";
const depthOf = (path: string) => path.split("/").length;

/** Every text file and image of a project. */
export const projectPaths = (files: readonly ProjectFile[], assets: readonly ProjectAsset[]) => [
  ...files.map((file) => file.path),
  ...assets.map((asset) => asset.name),
];

// ─── Names ───────────────────────────────────────────────────────────────────

export type NameProblem =
  | "empty"
  | "characters"
  | "long"
  | "newExtension"
  | "keepExtension"
  | "taken"
  | "insideItself"
  | "mainCharacters";

type CheckedName =
  { path: string; problem?: undefined } | { path?: undefined; problem: NameProblem };

function cleanPath(input: string): string {
  const parts = input
    .normalize("NFC")
    .replace(/\\/g, "/")
    .split("/")
    .map((part) => part.trim());
  return parts.filter((part) => part && part !== ".").join("/");
}

function characterProblem(path: string): NameProblem | null {
  if (!path) return "empty";
  if (path.length > MAX_PATH) return "long";
  const hidden = path.split("/").some((part) => part.startsWith("."));
  return hidden || FORBIDDEN_RE.test(path) ? "characters" : null;
}

const isTaken = (path: string, taken: string[]) =>
  taken.some((other) => normalizeAssetName(other).toLowerCase() === path.toLowerCase());

/** Whether the paper can be compiled from this file. */
export const canBeMainFile = (path: string) =>
  /\.(?:tex|latex)$/i.test(path) && MAIN_FILE_RE.test(path);

/** The path for a new text file. Without an extension it is a `.tex` file. */
export function checkNewFile(input: string, paths: string[]): CheckedName {
  let path = cleanPath(input);
  const problem = characterProblem(path);
  if (problem) return { problem };
  if (!extensionOf(path)) path += ".tex";
  if (!NEW_FILE_EXTENSIONS.includes(extensionOf(path).toLowerCase())) {
    return { problem: "newExtension" };
  }
  return isTaken(path, paths) ? { problem: "taken" } : { path };
}

/** The new path of a file or folder. A file keeps its extension, also when it is not typed. */
export function checkMove(
  input: string,
  from: string,
  { isFolder, mainFile, paths }: { isFolder: boolean; mainFile: string; paths: string[] },
): CheckedName {
  let path = cleanPath(input);
  const problem = characterProblem(path);
  if (problem) return { problem };
  if (isFolder && path.startsWith(`${from}/`)) return { problem: "insideItself" };
  const extension = isFolder ? "" : extensionOf(from);
  if (extension && !path.toLowerCase().endsWith(extension.toLowerCase())) {
    if (extensionOf(path)) return { problem: "keepExtension" };
    path += extension;
  }
  const changes = changesUnder(paths, from, path);
  const others = paths.filter((other) => !changes.some((change) => change.from === other));
  if (changes.some((change) => isTaken(change.to ?? "", others))) return { problem: "taken" };
  const main = followPath(mainFile, changes);
  if (main && main !== mainFile && !canBeMainFile(main)) return { problem: "mainCharacters" };
  return { path };
}

// ─── What changes ────────────────────────────────────────────────────────────

/** Moves (or deletes) `path`, a file or everything in a folder. */
export function changesUnder(paths: string[], path: string, to: string | null): FileChange[] {
  const changes = paths.flatMap((stored): FileChange[] => {
    const name = normalizeAssetName(stored);
    if (name !== path && !name.startsWith(`${path}/`)) return [];
    return [{ from: stored, to: to === null ? null : to + name.slice(path.length) }];
  });
  // A folder may move up into the one that holds it: its files first, then those of its folders.
  return changes.sort((a, b) => depthOf(a.from) - depthOf(b.from));
}

/** Where a path went: its new name, itself when nothing happened to it, null when it is gone. */
export function followPath(path: string, changes: FileChange[]): string | null {
  const name = normalizeAssetName(path);
  const change = changes.find(({ from }) => normalizeAssetName(from) === name);
  return change ? change.to : path;
}

export function followFiles<File extends { path: string }>(
  files: File[],
  changes: FileChange[],
): File[] {
  return files.flatMap((file) => {
    const path = followPath(file.path, changes);
    return path === null ? [] : [path === file.path ? file : { ...file, path }];
  });
}

export function followAssets(assets: ProjectAsset[], changes: FileChange[]): ProjectAsset[] {
  return assets.flatMap((asset) => {
    const name = followPath(asset.name, changes);
    return name === null ? [] : [name === asset.name ? asset : { ...asset, name }];
  });
}

/** Files that left a shared paper, matched with new ones of the same text: those were renamed. */
export function matchMoves(gone: Map<string, string>, fresh: Map<string, string>): FileChange[] {
  const left = new Map(fresh);
  return [...gone].map(([from, content]) => {
    const to = [...left].find(([, text]) => text === content)?.[0] ?? null;
    if (to) left.delete(to);
    return { from, to };
  });
}

// ─── Mentions in the text ────────────────────────────────────────────────────

/** The extensions each command adds when the text leaves them out, in the order TeX tries them. */
const MENTIONS: Record<string, string[]> = {
  input: [".tex"],
  include: [".tex"],
  subfile: [".tex"],
  includegraphics: [".pdf", ".png", ".jpg", ".jpeg", ".eps"],
  includepdf: [".pdf"],
  bibliography: [".bib"],
  addbibresource: [],
  bibliographystyle: [".bst"],
  usepackage: [".sty"],
  RequirePackage: [".sty"],
  documentclass: [".cls"],
};
const NEEDS_FOLDER = new Set(["input", "include", "subfile"]);
const LISTS = new Set(["bibliography", "usepackage", "RequirePackage"]);
const MENTION_RE = new RegExp(
  `\\\\(${Object.keys(MENTIONS).join("|")})\\*?\\s{0,5}(?:\\[[^\\][]{0,500}\\]\\s{0,5})?\\{([^{}]{1,1000})\\}`,
  "g",
);

/** The project file a command means. Figures, styles and .bib files are also found by name alone. */
function mentioned(command: string, name: string, paths: string[]): string | null {
  const wanted = [name, ...MENTIONS[command].map((extension) => name + extension)];
  const exact = wanted.find((path) => paths.includes(path));
  if (exact || NEEDS_FOLDER.has(command) || name.includes("/")) return exact ?? null;
  return (
    wanted.flatMap((file) => paths.find((path) => baseName(path) === file) ?? []).at(0) ?? null
  );
}

/** `to`, written the way the text wrote `from`. */
function rewritten(name: string, from: string, to: string): string {
  const path = !name.includes("/") && from.includes("/") ? baseName(to) : to;
  const extension = extensionOf(from);
  return name.endsWith(extension) ? path : path.slice(0, path.length - extension.length);
}

export type MentionEdit = { path: string; before: string; after: string; count: number };

/**
 * The files whose text names something in `changes`, with the new names filled in (a deleted file
 * keeps its name in the text and is only counted). `paths` is what the project held before.
 */
export function updateMentions(
  files: ProjectFile[],
  paths: string[],
  changes: FileChange[],
): MentionEdit[] {
  const known = paths.map(normalizeAssetName);
  return files.flatMap((file) => {
    let count = 0;
    const update = (command: string, written: string) => {
      const name = normalizeAssetName(written.trim());
      const from = mentioned(command, name, known);
      const to = from && followPath(from, changes);
      if (!from || to === from) return written;
      const next = to ? rewritten(name, from, to) : name;
      if (to && next === name) return written; // still found by its name, in another folder
      count += 1;
      return to ? written.replace(written.trim(), () => next) : written;
    };
    const after = file.content.replace(MENTION_RE, (whole, command: string, args: string, at) => {
      if (isCommented(file.content, at)) return whole;
      const names = LISTS.has(command) ? args.split(",") : [args];
      const updated = names.map((name) => update(command, name)).join(",");
      return `${whole.slice(0, -args.length - 1)}${updated}}`;
    });
    return count ? [{ path: file.path, before: file.content, after, count }] : [];
  });
}

const namesIn = (text: string) =>
  [...text.matchAll(MENTION_RE)].flatMap(([, , names]) => (names ?? "").split(","));

/** One rename, with what the project held before it. */
export type Rename = { paths: string[]; changes: FileChange[] };

/**
 * `updateMentions` for the last of several renames. The text of the files in `waiting` has not
 * followed the earlier ones yet, so those are filled in as well.
 */
export function updateMentionsInTurn(
  files: ProjectFile[],
  renames: Rename[],
  waiting: ReadonlySet<string>,
): MentionEdit[] {
  return files.flatMap(({ path, content }) => {
    let after = content;
    for (const { paths, changes } of waiting.has(path) ? renames : renames.slice(-1)) {
      after = updateMentions([{ path, content: after }], paths, changes)[0]?.after ?? after;
    }
    if (after === content) return [];
    const before = namesIn(content);
    const count = namesIn(after).filter((name, i) => name !== before[i]).length;
    return [{ path, before: content, after, count }];
  });
}
