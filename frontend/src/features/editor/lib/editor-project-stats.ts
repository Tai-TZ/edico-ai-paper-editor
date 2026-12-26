export function parseCompileErrorLine(error: string): number | undefined {
  const lineMatch = error.match(/:(\d+):/);
  if (lineMatch) return Number.parseInt(lineMatch[1], 10);
  const latexMatch = error.match(/l\.(\d+)/);
  if (latexMatch) return Number.parseInt(latexMatch[1], 10);
  return undefined;
}

export function countDiffStats(original: string, suggestion: string) {
  const o = original.length;
  const s = suggestion.length;
  if (s >= o) return { additions: s - o, deletions: 0 };
  return { additions: 0, deletions: o - s };
}
