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
  /** The places of the user's own paper that an answer names. */
  passages: {
    title: string;
    open: (n: number, file: string, line: number) => string;
    gone: (file: string) => string;
  };
  draft: {
    start: string;
    hint: string;
    working: string;
    stop: string;
    stopped: string;
    proposed: (skipped: number) => string;
    noPlace: string;
    section: string;
    description: (papers: number) => string;
    newNumbers: (numbers: string) => string;
  };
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
  passages: {
    title: "In your paper",
    open: (n, file, line) => `Open passage ${n}: ${file}, line ${line}`,
    gone: (file) => `${file} is no longer in this project.`,
  },
  draft: {
    start: "Draft Related Work",
    hint: "Written from the cited papers. You accept or reject every change.",
    working: "Checking references and writing the draft",
    stop: "Stop",
    stopped: "Stopped. Nothing was proposed.",
    proposed: (skipped) =>
      `The draft was sent to the editor as pending changes. Check it against the papers, then accept or reject.${
        skipped
          ? ` ${skipped === 1 ? "1 paper was" : `${skipped} papers were`} left out: no DOI or arXiv record could be retrieved.`
          : ""
      }`,
    noPlace:
      "No place for the section was found in the main file. Add an Introduction or a bibliography, then try again.",
    section: "Related Work",
    description: (papers) =>
      papers === 1 ? "Related Work draft from 1 paper" : `Related Work draft from ${papers} papers`,
    newNumbers: (numbers) => `Not in any of the abstracts: ${numbers}. Check before accepting.`,
  },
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
  passages: {
    title: "Trong bài của bạn",
    open: (n, file, line) => `Mở đoạn ${n}: ${file}, dòng ${line}`,
    gone: (file) => `${file} không còn trong dự án này.`,
  },
  draft: {
    start: "Viết nháp Related Work",
    hint: "Viết từ các bài đã dẫn. Bạn chấp nhận hoặc từ chối từng thay đổi.",
    working: "Đang kiểm tra tài liệu và viết nháp",
    stop: "Dừng",
    stopped: "Đã dừng. Chưa có gì được đề xuất.",
    proposed: (skipped) =>
      `Đã đưa bản nháp vào trình soạn thảo để bạn duyệt. Hãy đối chiếu với các bài báo rồi chấp nhận hoặc từ chối.${
        skipped ? ` Đã bỏ ${skipped} bài vì không lấy được bản ghi DOI hoặc arXiv.` : ""
      }`,
    noPlace:
      "Không tìm thấy chỗ đặt mục này trong file chính. Hãy thêm phần Introduction hoặc danh mục tài liệu rồi thử lại.",
    section: "Related Work",
    description: (papers) => `Bản nháp Related Work từ ${papers} bài báo`,
    newNumbers: (numbers) =>
      `Không có trong phần tóm tắt của bài nào: ${numbers}. Hãy kiểm tra trước khi chấp nhận.`,
  },
};

export function askCopy(locale: UiLanguage): AskCopy {
  return locale === "vi" ? VI : EN;
}
