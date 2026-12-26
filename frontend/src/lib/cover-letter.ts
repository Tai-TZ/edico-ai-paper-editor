/** The letter to the editor: what the author fills in, and the letter it makes. No React, no network. */
import type { UiLanguage } from "@/lib/locale-store";
import type { ResearcherProfile } from "@/lib/researcher-profile";
import { fileSlug } from "@/lib/save-file";

export const ARTICLE_TYPES = ["research", "review", "short", "case", "other"] as const;
export type ArticleType = (typeof ARTICLE_TYPES)[number];

/** Promises only the authors can make: none is ever ticked for them. */
export const STATEMENTS = ["original", "approved", "noConflict"] as const;
export type StatementId = (typeof STATEMENTS)[number];

/** What the author writes, with the longest text each takes. */
export const TEXT_LIMITS = {
  editor: 120,
  study: 2000,
  findings: 2000,
  fit: 2000,
  notes: 2000,
  name: 200,
  affiliation: 300,
  email: 200,
} as const;
export const TITLE_LIMIT = 400;
export const JOURNAL_LIMIT = 300;

export type CoverLetter = Record<keyof typeof TEXT_LIMITS, string> & {
  articleType: ArticleType;
  statements: StatementId[];
  /** Left out: the language of the title. */
  language?: UiLanguage;
  /** Left out: the title in the paper, also when it changes later. */
  title?: string;
  /** Left out: the paper's target journal, also when it changes later. */
  journal?: string;
};

/** What the letter takes from the paper. */
export type LetterSource = { title: string; abstract: string; journal: string; publisher: string };

export function newCoverLetter(
  profile: Pick<ResearcherProfile, "name" | "email" | "affiliation"> | null,
): CoverLetter {
  return {
    editor: "",
    articleType: "research",
    study: "",
    findings: "",
    fit: "",
    notes: "",
    statements: [],
    name: profile?.name ?? "",
    affiliation: profile?.affiliation ?? "",
    email: profile?.email ?? "",
  };
}

/** `metadata.cover_letter` read defensively (null when absent or malformed). */
export function parseCoverLetter(value: unknown): CoverLetter | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const saved = value as Record<string, unknown>;
  const letter = newCoverLetter(null);
  const text = (key: string, limit: number) =>
    typeof saved[key] === "string" ? (saved[key] as string).slice(0, limit) : undefined;
  for (const key of Object.keys(TEXT_LIMITS) as (keyof typeof TEXT_LIMITS)[]) {
    letter[key] = text(key, TEXT_LIMITS[key]) ?? "";
  }
  const { statements } = saved;
  if (Array.isArray(statements))
    letter.statements = STATEMENTS.filter((s) => statements.includes(s));
  letter.articleType = ARTICLE_TYPES.find((type) => type === saved.articleType) ?? "research";
  if (saved.language === "en" || saved.language === "vi") letter.language = saved.language;
  letter.title = text("title", TITLE_LIMIT);
  letter.journal = text("journal", JOURNAL_LIMIT);
  return letter;
}

/** Letters only Vietnamese has ("đ" and "ă" are Croatian and Romanian too). */
const VIETNAMESE = /[ơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i;

export function letterLanguage(letter: CoverLetter, source: LetterSource): UiLanguage {
  return letter.language ?? (VIETNAMESE.test(source.title.normalize("NFC")) ? "vi" : "en");
}

type Wording = {
  date: (day: Date) => string;
  greeting: (editor: string) => string;
  articleTypes: Record<ArticleType, string>;
  opening: (title: string, type: string, journal: string) => string;
  statements: Record<StatementId, (journal: string) => string>;
  thanks: string;
  close: string;
  corresponding: string;
};

const WORDING: Record<UiLanguage, Wording> = {
  en: {
    date: (day) =>
      day.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
    greeting: (editor) => `Dear ${editor || "Editor"},`,
    articleTypes: {
      research: "a research article",
      review: "a review article",
      short: "a short communication",
      case: "a case report",
      other: "",
    },
    opening: (title, type, journal) =>
      [
        title
          ? `Please find enclosed the manuscript “${title}”,`
          : "Please find enclosed a manuscript,",
        type ? `submitted as ${type}` : "submitted",
        `for consideration in ${journal || "your journal"}.`,
      ].join(" "),
    statements: {
      original: () =>
        "The manuscript has not been published elsewhere and is not under consideration by another journal.",
      approved: (journal) =>
        `All authors have approved the manuscript and agree with its submission to ${journal || "your journal"}.`,
      noConflict: () => "There are no competing interests to declare.",
    },
    thanks: "Thank you for considering this manuscript.",
    close: "Sincerely,",
    corresponding: "Corresponding author",
  },
  vi: {
    date: (day) => `Ngày ${day.getDate()} tháng ${day.getMonth() + 1} năm ${day.getFullYear()}`,
    greeting: (editor) => `Kính gửi ${editor || "Ban biên tập"},`,
    articleTypes: {
      research: "bài nghiên cứu",
      review: "bài tổng quan",
      short: "bài thông báo ngắn",
      case: "bài báo cáo ca",
      other: "",
    },
    opening: (title, type, journal) =>
      [
        `Xin gửi tới ${journal || "quý tạp chí"} bản thảo`,
        title ? ` “${title}”` : "",
        type ? ` (${type})` : "",
        ", kính mong quý tạp chí xem xét đăng.",
      ].join(""),
    statements: {
      original: () =>
        "Bản thảo chưa được công bố ở nơi nào khác và không đang được tạp chí nào khác xem xét.",
      approved: (journal) =>
        `Tất cả tác giả đã đồng ý với nội dung bản thảo và với việc gửi bản thảo tới ${journal || "quý tạp chí"}.`,
      noConflict: () => "Không có xung đột lợi ích nào cần khai báo.",
    },
    thanks: "Xin cảm ơn quý tạp chí đã dành thời gian xem xét bản thảo.",
    close: "Trân trọng,",
    corresponding: "Tác giả liên hệ",
  },
};

const line = (text: string) => text.replace(/\s+/g, " ").trim();
const lines = (...parts: string[]) => parts.map(line).filter(Boolean).join("\n");

/** Title and journal as the letter has them: what the author typed, else what the paper says. */
export function letterSubject(letter: CoverLetter, source: LetterSource) {
  return {
    title: line(letter.title ?? source.title),
    journal: line(letter.journal ?? source.journal),
  };
}

/** The whole letter. A part that is not written yet is left out, never shown as a blank to fill in. */
export function letterText(letter: CoverLetter, source: LetterSource, today: Date): string {
  const w = WORDING[letterLanguage(letter, source)];
  const { title, journal } = letterSubject(letter, source);
  const editor = line(letter.editor);
  const name = line(letter.name);
  return [
    w.date(today),
    lines(editor, journal),
    w.greeting(editor),
    w.opening(title, w.articleTypes[letter.articleType], journal),
    letter.study.trim(),
    letter.findings.trim(),
    letter.fit.trim(),
    letter.notes.trim(),
    letter.statements.map((id) => w.statements[id](journal)).join(" "),
    w.thanks,
    lines(w.close, name, name && w.corresponding, letter.affiliation, letter.email),
  ]
    .filter(Boolean)
    .join("\n\n");
}

export type PublisherAdvice = {
  id: "elsevier" | "springerNature" | "taylorFrancis" | "bmj";
  /** The page the advice was read on, 2026-12-26. */
  url: string;
  /** Sentences the publisher asks every letter to have. */
  wants: readonly StatementId[];
};

export const COVER_LETTER_PUBLISHERS: readonly (PublisherAdvice & { name: RegExp })[] = [
  {
    id: "elsevier",
    name: /\belsevier\b/i,
    url: "https://www.elsevier.support/publishing/answer/what-should-be-included-in-a-cover-letter",
    wants: [],
  },
  {
    id: "springerNature",
    name: /\bspringer\b|\bnature (?:portfolio|publishing)\b|\bbiomed central\b/i,
    url: "https://support.nature.com/en/support/solutions/articles/6000245674-cover-letter",
    wants: ["original", "approved"],
  },
  {
    id: "taylorFrancis",
    name: /\btaylor (?:&|and) francis\b|\broutledge\b/i,
    url: "https://authorservices.taylorandfrancis.com/publishing-your-research/making-your-submission/writing-a-journal-article-cover-letter/",
    wants: ["original"],
  },
  {
    id: "bmj",
    name: /^bmj\b/i,
    url: "https://authors.bmj.com/writing-and-formatting/writing-a-cover-letter",
    wants: [],
  },
];

/** What a publisher says about cover letters, if it is one we have read. */
export function publisherAdvice(publisher: string): PublisherAdvice | null {
  return COVER_LETTER_PUBLISHERS.find(({ name }) => name.test(publisher)) ?? null;
}

/** The advice for this letter: none when the author typed another journal than the paper's target. */
export function letterAdvice(letter: CoverLetter, source: LetterSource): PublisherAdvice | null {
  const { journal } = letterSubject(letter, source);
  return journal === line(source.journal) ? publisherAdvice(source.publisher) : null;
}

export type LetterPart = "title" | "journal" | "study" | "findings" | "fit" | "name" | StatementId;

export function missingParts(letter: CoverLetter, source: LetterSource): LetterPart[] {
  const has = { ...letter, ...letterSubject(letter, source) };
  const parts = ["title", "journal", "study", "findings", "fit", "name"] as const;
  return [
    ...parts.filter((part) => !has[part].trim()),
    ...(letterAdvice(letter, source)?.wants ?? []).filter((id) => !letter.statements.includes(id)),
  ];
}

const words = (text: string) =>
  text
    .normalize("NFC")
    .toLowerCase()
    .match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

export const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** About as many words as fit on one page with the date, the names and the greeting. */
export const ONE_PAGE_WORDS = 400;

const COPIED_RUN = 12;

/** Whether `text` repeats a dozen words in a row from `source`. */
export function repeats(text: string, source: string): boolean {
  const runs = (from: string) => {
    const all = words(from);
    return all.slice(COPIED_RUN - 1).map((_, i) => all.slice(i, i + COPIED_RUN).join(" "));
  };
  const known = new Set(runs(source));
  return known.size > 0 && runs(text).some((run) => known.has(run));
}

export function coverLetterFilename(title: string): string {
  return ["cover-letter", fileSlug(title)].filter(Boolean).join("-") + ".docx";
}
