import type { UiLanguage } from "@/lib/researcher-profile";

export type ProjectSearchCopy = {
  title: string;
  open: string;
  find: string;
  replaceWith: string;
  caseSensitive: string;
  wholeWord: string;
  previous: string;
  next: string;
  close: string;
  count: (total: number, files: number, truncated: boolean) => string;
  none: string;
  replaceFile: (path: string) => string;
  replaceAll: string;
  replaceHint: string;
  queued: (count: number, files: number) => string;
  editSection: string;
  editDescription: (query: string, replacement: string, count: number) => string;
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const EN: ProjectSearchCopy = {
  title: "Find in project",
  open: "Find and replace in the project (Ctrl+F)",
  find: "Find",
  replaceWith: "Replace with",
  caseSensitive: "Match case",
  wholeWord: "Whole word",
  previous: "Previous match (Shift+Enter)",
  next: "Next match (Enter)",
  close: "Close (Esc)",
  count: (total, files, truncated) =>
    `${truncated ? `First ${total} matches` : plural(total, "match", "matches")} in ${plural(files, "file")}`,
  none: "No matches in this project.",
  replaceFile: (path) => `Replace in ${path}`,
  replaceAll: "Replace all",
  replaceHint: "You review the changes before they apply.",
  queued: (count, files) =>
    `${plural(count, "replacement")} in ${plural(files, "file")} ready to review.`,
  editSection: "Replace",
  editDescription: (query, replacement, count) =>
    `Replace “${query}” with “${replacement}” (${count}×)`,
};

const VI: ProjectSearchCopy = {
  title: "Tìm trong dự án",
  open: "Tìm và thay thế trong dự án (Ctrl+F)",
  find: "Tìm",
  replaceWith: "Thay bằng",
  caseSensitive: "Phân biệt hoa thường",
  wholeWord: "Nguyên từ",
  previous: "Kết quả trước (Shift+Enter)",
  next: "Kết quả tiếp (Enter)",
  close: "Đóng (Esc)",
  count: (total, files, truncated) =>
    `${truncated ? `${total} kết quả đầu tiên` : `${total} kết quả`} trong ${files} file`,
  none: "Không có kết quả nào trong dự án.",
  replaceFile: (path) => `Thay trong ${path}`,
  replaceAll: "Thay tất cả",
  replaceHint: "Bạn duyệt các thay đổi trước khi áp dụng.",
  queued: (count, files) => `${count} chỗ thay trong ${files} file đang chờ duyệt.`,
  editSection: "Thay thế",
  editDescription: (query, replacement, count) =>
    `Thay “${query}” bằng “${replacement}” (${count} chỗ)`,
};

export function projectSearchCopy(locale: UiLanguage): ProjectSearchCopy {
  return locale === "vi" ? VI : EN;
}
