import type { UiLanguage } from "@/lib/locale-store";

export type AskCopy = {
  searchIn: string;
  scopeAll: string;
  scopeLibrary: string;
  sources: (n: number) => string;
  othersRead: (n: number) => string;
  noneCited: string;
  abstractsOnly: string;
  followUps: string;
  openSource: (n: number, title: string) => string;
  selectSentence: string;
};

const EN: AskCopy = {
  searchIn: "Search in",
  scopeAll: "All papers",
  scopeLibrary: "My .bib only",
  sources: (n) => (n === 1 ? "1 source" : `${n} sources`),
  othersRead: (n) =>
    n === 1 ? "1 more paper read, not cited" : `${n} more papers read, not cited`,
  noneCited: "This answer cites none of the papers found. Treat it with care.",
  abstractsOnly: "Written from abstracts, not full papers. Open a paper before you cite it.",
  followUps: "Ask next",
  openSource: (n, title) => `Open source ${n}: ${title}`,
  selectSentence: "Select the sentence to cite in a .tex file, then press Cite again.",
};

const VI: AskCopy = {
  searchIn: "Tìm trong",
  scopeAll: "Tất cả bài báo",
  scopeLibrary: "Chỉ .bib của tôi",
  sources: (n) => `${n} nguồn`,
  othersRead: (n) => `${n} bài khác đã đọc, không dẫn`,
  noneCited: "Câu trả lời này không dẫn bài nào đã tìm thấy. Hãy đọc thận trọng.",
  abstractsOnly: "Viết từ phần tóm tắt, không phải toàn văn. Hãy mở bài đọc trước khi trích dẫn.",
  followUps: "Hỏi tiếp",
  openSource: (n, title) => `Mở nguồn ${n}: ${title}`,
  selectSentence: "Hãy bôi đen câu cần trích dẫn trong file .tex, rồi bấm Trích dẫn lại.",
};

export function askCopy(locale: UiLanguage): AskCopy {
  return locale === "vi" ? VI : EN;
}
