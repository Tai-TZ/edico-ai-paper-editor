const BODY = "\\begin{document}";

/** True when the preamble loads the package (also inside a list: `\usepackage{array,booktabs}`). */
export function loadsPackage(source: string, name: string): boolean {
  const preamble = (source.split(BODY)[0] ?? source)
    .split("\n")
    .map((line) => line.replace(/(^|[^\\])%.*/, "$1"))
    .join("\n");
  for (const match of preamble.matchAll(/\\usepackage(?:\[[^\]]*\])?\{([^}]*)\}/g)) {
    if (match[1]!.split(",").some((loaded) => loaded.trim() === name)) return true;
  }
  return false;
}

/** Loads the package just before `\begin{document}`; null when the file has none. */
export function planPackageImport(
  source: string,
  name: string,
): { originalText: string; replacementText: string } | null {
  if (!source.includes(BODY)) return null;
  return { originalText: BODY, replacementText: `\\usepackage{${name}}\n${BODY}` };
}
