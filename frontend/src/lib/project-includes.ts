/** Which files of a project a paper is made of: what its main file pulls in, directly or not. */

export type TexFile = { path: string; content: string };

const INCLUDE_RE = /\\(?:input|include|subfile)\s{0,5}\{([^{}\n]{1,300})\}/g;

export function isCommented(content: string, index: number): boolean {
  const lineStart = content.lastIndexOf("\n", index - 1) + 1;
  return /(^|[^\\])%/.test(content.slice(lineStart, index));
}

/** The project files `content` pulls in, and where. */
export function includes<File extends TexFile>(
  files: File[],
  content: string,
): { file: File; index: number }[] {
  return [...content.matchAll(INCLUDE_RE)].flatMap((match) => {
    if (isCommented(content, match.index)) return [];
    const name = match[1].trim().replace(/^\.\//, "");
    const file = files.find((f) => f.path === name) ?? files.find((f) => f.path === `${name}.tex`);
    return file ? [{ file, index: match.index }] : [];
  });
}

/** `root` and the files it is made of, in reading order. A draft nothing includes is not in it. */
export function includedFiles<File extends TexFile>(
  files: File[],
  root: File,
  found: File[] = [],
): File[] {
  if (found.includes(root)) return found;
  found.push(root);
  for (const { file } of includes(files, root.content)) includedFiles(files, file, found);
  return found;
}
