import type { ProjectFile } from "@/lib/project-store";

/**
 * The project's files with the open file's text in them. A file the project does not list yet (a
 * bibliography uploaded as an asset) joins it once it has text.
 */
export function withOpenFile(files: ProjectFile[], path: string, content: string): ProjectFile[] {
  if (files.some((file) => file.path === path)) {
    return files.map((file) => (file.path === path ? { ...file, content } : file));
  }
  return content ? [...files, { path, content }] : files;
}

/**
 * What a save sends: the main file's text, the open file, and every file in `alsoChanged` (a .bib
 * entry added while main.tex is open must reach the server too).
 */
export function contentPatch(
  files: ProjectFile[],
  mainFile: string,
  openFile: string,
  alsoChanged: string[] = [],
): { latex?: string; files?: ProjectFile[] } {
  const paths = new Set([openFile, ...alsoChanged]);
  const changed = files.filter((file) => paths.has(file.path));
  const main = files.find((file) => file.path === mainFile);
  return { ...(main && { latex: main.content }), ...(changed.length && { files: changed }) };
}
