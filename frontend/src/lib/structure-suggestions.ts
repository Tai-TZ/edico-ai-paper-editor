import { parseLatexOutline } from "@/lib/latex-outline";
import type { UiLanguage } from "@/lib/locale-store";

export type StructureSuggestion = {
  type?: string;
  section?: string;
  message?: string;
  severity?: string;
};

export function findSectionOutlineLine(latex: string, sectionName: string): number | null {
  const target = sectionName.trim().toLowerCase();
  if (!target) return null;
  const items = parseLatexOutline(latex);
  const exact = items.find((item) => item.label.trim().toLowerCase() === target);
  if (exact) return exact.line;
  const partial = items.find(
    (item) =>
      item.label.trim().toLowerCase().includes(target) ||
      target.includes(item.label.trim().toLowerCase()),
  );
  return partial?.line ?? null;
}

type PromptCopy = {
  wholePaper: string;
  previousSuggestion: string;
  add: (section: string) => string;
  expand: (section: string, detail: string) => string;
  reorder: (section: string, detail: string) => string;
  improve: (section: string, detail: string) => string;
  redo: (target: string, hint: string) => string;
  section: (name: string) => string;
};

const withDetail = (text: string, detail: string) => (detail ? `${text}: ${detail}` : text);

// These become the author's own chat message, so they follow the interface language.
const PROMPTS: Record<UiLanguage, PromptCopy> = {
  en: {
    wholePaper: "the paper",
    previousSuggestion: "the last suggestion",
    add: (section) =>
      `Add the missing ${section ? `${section} ` : ""}section, following the IMRAD structure`,
    expand: (section, detail) =>
      withDetail(`Expand ${section} so it covers what a paper needs`, detail),
    reorder: (section, detail) => withDetail(`Reorganize ${section}`, detail),
    improve: (section, detail) => withDetail(`Improve ${section}`, detail),
    redo: (target, hint) =>
      `Try again with ${withDetail(target, hint)}. The last version was not right, please change it this way: `,
    section: (name) => `the ${name} section`,
  },
  vi: {
    wholePaper: "bài báo",
    previousSuggestion: "gợi ý trước",
    add: (section) => `Thêm section ${section || "còn thiếu"} theo khung IMRAD`,
    expand: (section, detail) => withDetail(`Mở rộng ${section} cho đủ nội dung học thuật`, detail),
    reorder: (section, detail) => withDetail(`Sắp xếp lại cấu trúc ${section}`, detail),
    improve: (section, detail) => withDetail(`Cải thiện ${section}`, detail),
    redo: (target, hint) =>
      `Thử lại ${withDetail(target, hint)}. Lần trước chưa ổn, hãy chỉnh theo ý tôi: `,
    section: (name) => `phần ${name}`,
  },
};

function structureInstruction(suggestion: StructureSuggestion, locale: UiLanguage): string {
  const copy = PROMPTS[locale];
  const name = (suggestion.section ?? "").trim();
  const target = name ? copy.section(name) : copy.wholePaper;
  const detail = (suggestion.message ?? "").trim();
  switch ((suggestion.type ?? "").toLowerCase()) {
    case "missing":
      return copy.add(name);
    case "length":
      return copy.expand(target, detail);
    case "misplaced":
      return copy.reorder(target, detail);
    default:
      return copy.improve(target, detail);
  }
}

const EDIT_TYPES = new Set(["missing", "length", "misplaced"]);

/** Prefill slash command for a structure suggestion. */
export function buildStructureAskPrompt(
  suggestion: StructureSuggestion,
  locale: UiLanguage,
): string {
  const isEdit = EDIT_TYPES.has((suggestion.type ?? "").toLowerCase());
  const detail = (suggestion.message ?? "").trim();
  if (!isEdit && detail) return `/structure ${detail}`;
  return `${isEdit ? "/edit" : "/structure"} ${structureInstruction(suggestion, locale)}`;
}

/** Direct edit instruction for one-click structure fixes (task=edit, no slash). */
export function buildStructureEditMessage(
  suggestion: StructureSuggestion,
  locale: UiLanguage,
): string {
  return structureInstruction(suggestion, locale);
}

export function buildEditRedoPrompt(opts: {
  section?: string;
  description?: string;
  scope?: string;
  locale: UiLanguage;
}): string {
  const copy = PROMPTS[opts.locale];
  const section = opts.section?.trim();
  const hint = opts.description?.trim() || opts.scope?.trim() || "";
  return `/edit ${copy.redo(section ? copy.section(section) : copy.previousSuggestion, hint)}`;
}
