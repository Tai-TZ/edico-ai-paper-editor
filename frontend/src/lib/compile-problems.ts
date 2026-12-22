/**
 * TeX's log as a list of problems the author can act on: what went wrong, where, and a code the
 * UI explains (`compile-problems-i18n.ts`). Deterministic; anything not recognised keeps TeX's
 * own words under the code "other".
 */

import { COMMAND_PACKAGES, ENVIRONMENT_PACKAGES, closestCommand } from "@/lib/latex-commands";
import type { ProjectFile } from "@/lib/project-store";

export type ProblemCode =
  | "undefinedCommand"
  | "undefinedEnvironment"
  | "mismatchedEnvironment"
  | "missingMath"
  | "unbalancedBraces"
  | "unfinishedArgument"
  | "missingPackageFile"
  | "missingFile"
  | "alignmentTab"
  | "doubleScript"
  | "unicodeCharacter"
  | "strayItem"
  | "alreadyDefined"
  | "optionClash"
  | "noLineToEnd"
  | "missingBeginDocument"
  | "undefinedReference"
  | "undefinedCitation"
  | "duplicateLabel"
  | "other";

export type CompileProblem = {
  severity: "error" | "warning";
  code: ProblemCode;
  /** TeX's message. */
  message: string;
  /** Project file, once known. */
  file: string | null;
  line: number | null;
  /** The command, environment, file or key the message is about. */
  subject: string;
  /** Package to load for an undefined command or environment. */
  packageName?: string;
  /** Likely spelling of an undefined command. */
  didYouMean?: string;
};

export const MAX_PROBLEMS = 100;
/** TeX shows the offending line ("l.42 …") within a few lines of the message. */
const CONTEXT_LINES = 14;

const FILE_LINE_ERROR = /^(?:\.\/)?([^\s:][^:]{0,300}\.[A-Za-z]{1,8}):(\d{1,7}): (.{1,2000})$/;
const PLAIN_ERROR = /^! (.{1,2000})$/;
const SOURCE_LINE = /^l\.(\d{1,7}) ?(.{0,2000})$/;
const WARNING =
  /^(?:LaTeX|Package [A-Za-z]{1,40}) Warning: (Reference|Citation|Label) [`'"]([^'"]{1,300})['"] (.{1,300})$/;
const ENGINE_BANNER = /^This is (?:pdf|Xe|Lua|LuaHB|e-|p|up)?TeX, Version/gm;
/** What TeX says when it gives up; the error before it is the one to show. */
const CONSEQUENCE = /^(?:Emergency stop|==> Fatal error occurred|Interruption)/;

const ERROR_RULES: { code: ProblemCode; pattern: RegExp }[] = [
  { code: "undefinedCommand", pattern: /^Undefined control sequence/ },
  { code: "undefinedEnvironment", pattern: /Environment (\S{1,60}) undefined/ },
  { code: "mismatchedEnvironment", pattern: /\\begin\{([^}]{1,60})\} .{0,200}ended by/ },
  { code: "missingPackageFile", pattern: /File [`']([^']{1,200})\.(?:sty|cls)' not found/ },
  { code: "missingFile", pattern: /File [`']([^']{1,300})' not found/ },
  { code: "missingFile", pattern: /Unable to load picture or PDF file '([^']{1,300})'/ },
  { code: "missingMath", pattern: /^(?:Missing \$ inserted|.{0,200}allowed only in math mode)/ },
  {
    code: "unfinishedArgument",
    pattern: /^(?:Runaway argument|Paragraph ended before|File ended)/,
  },
  { code: "unbalancedBraces", pattern: /^(?:Missing [{}] inserted|Extra \}|Too many \}'s)/ },
  { code: "alignmentTab", pattern: /^(?:Misplaced alignment tab|Extra alignment tab)/ },
  { code: "doubleScript", pattern: /^Double (?:super|sub)script/ },
  { code: "unicodeCharacter", pattern: /Unicode character (.{1,40}?) ?(?:\(|not set up)/ },
  { code: "strayItem", pattern: /Lonely \\item|missing \\item/ },
  { code: "alreadyDefined", pattern: /Command \\?(\S{1,60}) already defined/ },
  { code: "optionClash", pattern: /Option clash for package (\S{1,60}?)\.?$/ },
  { code: "noLineToEnd", pattern: /There's no line here to end/ },
  { code: "missingBeginDocument", pattern: /Missing \\begin\{document\}/ },
];

const WARNING_CODES: Record<string, ProblemCode> = {
  Reference: "undefinedReference",
  Citation: "undefinedCitation",
  Label: "duplicateLabel",
};

function describeError(message: string, context: string): Omit<CompileProblem, "file" | "line"> {
  const text = message.replace(
    /^(?:LaTeX|Package [A-Za-z-]{1,40}|Class [A-Za-z-]{1,40}) Error: /,
    "",
  );
  const base = { severity: "error" as const, message };
  for (const { code, pattern } of ERROR_RULES) {
    const match = pattern.exec(text);
    if (!match) continue;
    if (code === "undefinedCommand") {
      // TeX breaks the line right after the command it did not know.
      const name = /\\([A-Za-z@]{1,60})\s{0,5}$/.exec(context)?.[1] ?? "";
      const packageName = COMMAND_PACKAGES.get(name);
      return {
        ...base,
        code,
        subject: name ? `\\${name}` : "",
        packageName,
        didYouMean: packageName ? undefined : (closestCommand(name) ?? undefined),
      };
    }
    const subject = match[1] ?? "";
    return {
      ...base,
      code,
      subject,
      packageName: code === "undefinedEnvironment" ? ENVIRONMENT_PACKAGES.get(subject) : undefined,
    };
  }
  return { ...base, code: "other", subject: "" };
}

/** The last TeX run in the log: earlier passes report references the last one resolved. */
function lastRun(log: string): string {
  let from = 0;
  for (const match of log.matchAll(ENGINE_BANNER)) from = match.index;
  return log.slice(from);
}

function projectPath(reported: string, files: ProjectFile[]): string | null {
  const path = reported.replace(/\\/g, "/").replace(/^\.\//, "");
  return files.some((file) => file.path === path) ? path : null;
}

/** Errors first, in the order TeX met them, then unresolved references and citations. */
export function parseCompileProblems(log: string): CompileProblem[] {
  const lines = lastRun(log).split(/\r?\n/);
  const errors: CompileProblem[] = [];
  const warnings: CompileProblem[] = [];
  const seen = new Set<string>();
  const add = (list: CompileProblem[], problem: CompileProblem) => {
    const key = [problem.code, problem.file, problem.line, problem.subject, problem.message].join(
      "\0",
    );
    if (seen.has(key) || errors.length + warnings.length >= MAX_PROBLEMS) return;
    seen.add(key);
    list.push(problem);
  };

  for (let i = 0; i < lines.length; i += 1) {
    const located = FILE_LINE_ERROR.exec(lines[i]!);
    const message = located?.[3] ?? PLAIN_ERROR.exec(lines[i]!)?.[1];
    if (message) {
      if (CONSEQUENCE.test(message.trim())) continue;
      let source: RegExpExecArray | null = null;
      for (let j = i + 1; j < Math.min(lines.length, i + CONTEXT_LINES) && !source; j += 1) {
        if (PLAIN_ERROR.test(lines[j]!) || FILE_LINE_ERROR.test(lines[j]!)) break;
        source = SOURCE_LINE.exec(lines[j]!);
      }
      const line = located?.[2] ?? source?.[1];
      add(errors, {
        ...describeError(message.trim(), source?.[2] ?? ""),
        file: located?.[1] ?? null,
        line: line ? Number(line) : null,
      });
      continue;
    }
    const warning = WARNING.exec(lines[i]!);
    if (warning) {
      const [, kind, subject, rest] = warning;
      if (kind === "Label" ? !/multiply defined/.test(rest!) : !/undefined/.test(rest!)) continue;
      const line = /input line (\d{1,7})/.exec(rest!)?.[1];
      add(warnings, {
        severity: "warning",
        code: WARNING_CODES[kind!]!,
        message: `${kind} "${subject}" ${rest}`,
        file: null,
        line: line ? Number(line) : null,
        subject: subject!,
      });
    }
  }
  return [...errors, ...warnings];
}

/** Whether `\cmd{…key…}` names `key`, for the reference, citation or label commands. */
function namesKey(line: string, code: ProblemCode, key: string): boolean {
  if (!line.includes(key)) return false;
  const command =
    code === "duplicateLabel" ? "label" : code === "undefinedCitation" ? "cite" : "ref";
  for (const match of line.matchAll(
    /\\([A-Za-z]{1,40})\*?(?:\[[^[\]]{0,300}\]){0,2}\{([^{}]{1,1000})\}/g,
  )) {
    if (!match[1]!.toLowerCase().includes(command)) continue;
    if (match[2]!.split(",").some((part) => part.trim() === key)) return true;
  }
  return false;
}

/**
 * Point each problem at a project file. Errors carry TeX's file name (dropped when it is a package
 * or generated file, which the author cannot open). Warnings only carry a line number, so the
 * command naming the key is looked up in the source: on that line if some file has it there, else
 * its first use.
 */
export function locateProblems(problems: CompileProblem[], files: ProjectFile[]): CompileProblem[] {
  const texFiles = files.filter((file) => !/\.bib$/i.test(file.path));
  let split: { path: string; lines: string[] }[] | null = null;
  return problems.map((problem) => {
    if (problem.file) {
      const path = projectPath(problem.file, files);
      return path ? { ...problem, file: path } : problem;
    }
    if (problem.severity === "error") {
      // An engine without file names in its messages: certain only when there is one file.
      return texFiles.length === 1 && problem.line
        ? { ...problem, file: texFiles[0]!.path }
        : problem;
    }
    split ??= texFiles.map(({ path, content }) => ({ path, lines: content.split(/\r?\n/) }));
    const { line, code, subject } = problem;
    if (line) {
      const exact = split.find((file) => namesKey(file.lines[line - 1] ?? "", code, subject));
      if (exact) return { ...problem, file: exact.path };
    }
    for (const file of split) {
      const at = file.lines.findIndex((text) => namesKey(text, code, subject));
      if (at >= 0) return { ...problem, file: file.path, line: at + 1 };
    }
    return problem;
  });
}
