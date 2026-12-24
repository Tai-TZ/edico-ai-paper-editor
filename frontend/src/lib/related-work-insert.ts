/** Where a Related Work draft goes: pure text positions, nothing of the author's is replaced. */

export type TexFile = { path: string; content: string };

export type RelatedWorkPlan = {
  file: string;
  /** Offset in the file's current text at which `text` is inserted. */
  position: number;
  text: string;
  /** False when the draft extends a Related Work section the paper already has. */
  newSection: boolean;
};

type Heading = { command: string; level: number; title: string; start: number; end: number };

const LEVELS: Record<string, number> = { chapter: 0, section: 1, subsection: 2 };
// Bounded quantifiers, as in structure-skeleton.ts.
const HEADING_RE =
  /\\(chapter|section|subsection)\*?\s{0,5}(?:\[[^\][\n]{0,300}\]\s{0,5})?\{([^}\n]{0,500})\}/g;
const TAIL_RE =
  /\\appendix\b|\\bibliographystyle\{|\\bibliography\{|\\printbibliography\b|\\begin\{thebibliography\}|\\end\{document\}/g;
const INCLUDE_RE = /\\(?:input|include|subfile)\s{0,5}\{([^{}\n]{1,300})\}/g;
const TEX_RE = /\.(?:tex|latex)$/i;

const RELATED_RE =
  /related\s{1,3}(?:works?|stud|research|literature)|literature\s{1,3}review|(?:prior|previous)\s{1,3}work|(?:nghiên cứu|công trình) liên quan/i;
// "Tổng quan" alone names this section, "Tổng quan mô hình" is about the author's own method.
const VIETNAMESE_SURVEY_RE =
  /^tổng quan(?:$| (?:về )?(?:các |tình hình )?(?:nghiên cứu|tài liệu|lý thuyết|công trình))/i;
const COMPARISON_RE = /^(?:compar|so sánh)/i;
const INTRODUCTION_RE = /introduction|giới thiệu|mở đầu|đặt vấn đề/i;
const VIETNAMESE_INTRODUCTION_RE = /giới thiệu|mở đầu|đặt vấn đề/i;

function isRelatedWork(title: string): boolean {
  if (COMPARISON_RE.test(title)) return false; // a part of the results
  return RELATED_RE.test(title) || VIETNAMESE_SURVEY_RE.test(title);
}

function isCommented(content: string, index: number): boolean {
  const lineStart = content.lastIndexOf("\n", index - 1) + 1;
  return /(^|[^\\])%/.test(content.slice(lineStart, index));
}

function headings(content: string): Heading[] {
  return [...content.matchAll(HEADING_RE)]
    .filter((m) => !isCommented(content, m.index))
    .map((m) => ({
      command: m[1],
      level: LEVELS[m[1]],
      title: m[2].trim(),
      start: m.index,
      end: m.index + m[0].length,
    }));
}

/** Start of the bibliography, appendix or document end after `from`; -1 without one. */
function tailAfter(content: string, from: number): number {
  for (const match of content.matchAll(TAIL_RE)) {
    if (match.index >= from && !isCommented(content, match.index)) return match.index;
  }
  return -1;
}

/** The project files `content` pulls in, and where. */
function includes(files: TexFile[], content: string): { file: TexFile; index: number }[] {
  return [...content.matchAll(INCLUDE_RE)].flatMap((match) => {
    if (isCommented(content, match.index)) return [];
    const name = match[1].trim().replace(/^\.\//, "");
    const file = files.find((f) => f.path === name) ?? files.find((f) => f.path === `${name}.tex`);
    return file ? [{ file, index: match.index }] : [];
  });
}

/** `root` and the files it is made of, in reading order: an unused draft is not a place to write. */
function includedFiles(files: TexFile[], root: TexFile, found: TexFile[] = []): TexFile[] {
  if (found.includes(root)) return found;
  found.push(root);
  for (const { file } of includes(files, root.content)) includedFiles(files, file, found);
  return found;
}

/** `block` as its own paragraph at the end of `content.slice(0, limit)`. */
function insertBefore(content: string, limit: number, block: string) {
  const position = content.slice(0, limit).trimEnd().length;
  const rest = content.slice(position);
  const after = /^\s*\n\s*\n/.test(rest) ? "" : /^\s*\n/.test(rest) ? "\n" : "\n\n";
  return { position, text: `${position ? "\n\n" : ""}${block}${after}` };
}

/** The end of the section `heading` opens: the next one (here or in a file read here), the tail, or the file's end. */
function sectionEnd(files: TexFile[], content: string, heading: Heading): number {
  const closes = (h: Heading) => h.level <= heading.level;
  const next = headings(content).find((h) => h.start > heading.start && closes(h));
  const elsewhere = includes(files, content).find(
    ({ file, index }) =>
      index >= heading.end &&
      includedFiles(files, file).some((f) => headings(f.content).some(closes)),
  );
  const tail = tailAfter(content, heading.end);
  return Math.min(
    next?.start ?? content.length,
    elsewhere?.index ?? content.length,
    tail === -1 ? content.length : tail,
  );
}

/**
 * The end of the paper's Related Work section; without one, a new section after the Introduction,
 * else before the bibliography. `null` when the main file has none of these.
 */
export function planRelatedWork(
  files: TexFile[],
  mainFile: string,
  body: string,
): RelatedWorkPlan | null {
  const texFiles = files.filter((f) => TEX_RE.test(f.path));
  const main = texFiles.find((f) => f.path === mainFile);
  if (!main) return null;
  const included = includedFiles(texFiles, main);
  const label = "\\label{sec:related-work}";
  const labelLine = included.some((f) => f.content.includes(label)) ? "" : `${label}\n`;

  for (const [matches, newSection] of [
    [isRelatedWork, false],
    [(title: string) => INTRODUCTION_RE.test(title), true],
  ] as const) {
    for (const { path, content } of included) {
      const heading = headings(content).find((h) => matches(h.title));
      if (!heading) continue;
      const title = VIETNAMESE_INTRODUCTION_RE.test(heading.title)
        ? "Nghiên cứu liên quan"
        : "Related Work";
      const block = newSection
        ? `\\${heading.command}{${title}}\n${labelLine}\n${body.trim()}`
        : body.trim();
      const at = insertBefore(content, sectionEnd(texFiles, content, heading), block);
      return { file: path, newSection, ...at };
    }
  }

  const tail = tailAfter(main.content, Math.max(0, main.content.indexOf("\\begin{document}")));
  if (tail === -1) return null;
  const block = `\\section{Related Work}\n${labelLine}\n${body.trim()}`;
  return { file: main.path, newSection: true, ...insertBefore(main.content, tail, block) };
}
