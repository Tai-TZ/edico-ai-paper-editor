import type { ArticleType, LetterPart, PublisherAdvice, StatementId } from "@/lib/cover-letter";
import type { UiLanguage } from "@/lib/locale-store";

type Field = { label: string; hint?: string };

export type CoverLetterCopy = {
  title: string;
  intro: string;
  start: string;
  open: string;
  close: string;
  checkFirst: string;
  advice: Record<PublisherAdvice["id"], string>;
  adviceLink: string;
  language: string;
  languages: Record<UiLanguage, string>;
  fields: {
    editor: Field;
    journal: Field;
    title: Field;
    articleType: Field;
    study: Field;
    findings: Field;
    fit: Field;
    notes: Field;
    name: Field;
    affiliation: Field;
    email: Field;
  };
  articleTypes: Record<ArticleType, string>;
  abstract: string;
  copiedFromAbstract: string;
  draft: string;
  draftHint: string;
  /** What is written in the chat box; the person sends it. */
  draftRequest: (journal: string, letterLanguage: UiLanguage) => string;
  statements: string;
  statementsHint: string;
  statement: Record<StatementId, string>;
  sender: string;
  preview: string;
  missing: (parts: LetterPart[]) => string;
  complete: string;
  length: (words: number) => string;
  long: string;
  copy: string;
  copied: string;
  copyFailed: string;
  download: string;
  downloading: string;
  saving: string;
  saved: string;
  saveFailed: string;
  noFacts: string;
};

const EN_PARTS: Record<LetterPart, string> = {
  title: "the paper's title",
  journal: "the journal",
  study: "what you asked and did",
  findings: "what you found",
  fit: "why this journal",
  name: "your name",
  original: "the sentence that it is not published or submitted elsewhere",
  approved: "the sentence that all authors agree",
  noConflict: "the sentence on competing interests",
};

const EN: CoverLetterCopy = {
  title: "Cover letter",
  intro:
    "Many journals take a short letter to the editor with the paper. Edico sets it up from your paper; you write what only you know.",
  start: "Write the letter",
  open: "Open the letter",
  close: "Close",
  checkFirst: "Not every journal asks for one. Look in its instructions for authors first.",
  advice: {
    elsevier:
      "Elsevier says to leave author statements, funding and suggested reviewers out of the letter. They are asked for separately.",
    springerNature:
      "Springer Nature wants two sentences in every letter: not published or submitted elsewhere, and approved by all authors.",
    taylorFrancis:
      "Taylor & Francis wants at most one page, with a sentence that the paper is not published or submitted elsewhere, and one on competing interests.",
    bmj: "BMJ wants to know about related papers, earlier submissions and earlier reviews. Write them under “What the editor should know”.",
  },
  adviceLink: "Read its advice",
  language: "Language of the letter",
  languages: { en: "English", vi: "Vietnamese" },
  fields: {
    editor: {
      label: "Editor's name",
      hint: "On the journal's website. Without a name, the letter greets the editor in general.",
    },
    journal: { label: "Journal" },
    title: { label: "Title of the paper" },
    articleType: { label: "Type of article" },
    study: {
      label: "What you asked and did",
      hint: "Two or three sentences: the question, and how you answered it.",
    },
    findings: {
      label: "What you found, and why it matters",
      hint: "Two or three sentences, with the one result to remember.",
    },
    fit: {
      label: "Why this journal",
      hint: "What can its readers use? Name a topic the journal covers.",
    },
    notes: {
      label: "What the editor should know (optional)",
      hint: "A preprint, a related paper under review, earlier reviews, an invitation.",
    },
    name: { label: "Your name" },
    affiliation: { label: "Affiliation" },
    email: { label: "Email" },
  },
  articleTypes: {
    research: "Research article",
    review: "Review article",
    short: "Short communication",
    case: "Case report",
    other: "Something else (not named in the letter)",
  },
  abstract: "Read the paper's abstract again",
  copiedFromAbstract:
    "A sentence here is the same as in the abstract. Taylor & Francis advises not to copy the abstract into the letter.",
  draft: "Ask Dico for a draft",
  draftHint: "Opens the chat with the question ready. You copy what you like.",
  draftRequest: (journal, letterLanguage) =>
    `/chat Draft three short parts of a cover letter${journal ? ` to ${journal}` : ""}, using only what my paper says: (1) what we asked and did, (2) what we found and why it matters, (3) what readers of the journal can use. Two or three sentences each, in ${letterLanguage === "vi" ? "Vietnamese" : "English"}, without copying sentences from the abstract. If the paper does not say something, tell me instead of guessing.`,
  statements: "Statements",
  statementsHint: "Tick only what is true for this paper. Edico cannot check it.",
  statement: {
    original: "Not published elsewhere, and not under consideration by another journal",
    approved: "All authors approved the manuscript and agree with this submission",
    noConflict: "No competing interests to declare",
  },
  sender: "Who signs",
  preview: "Your letter",
  missing: (parts) => `Still missing: ${parts.map((part) => EN_PARTS[part]).join("; ")}.`,
  complete: "All parts are there. Read it once more before you send it.",
  length: (words) => `About ${words} ${words === 1 ? "word" : "words"}.`,
  long: "This may take more than one page. Elsevier and Taylor & Francis advise one page at most.",
  copy: "Copy",
  copied: "Copied",
  copyFailed: "Could not copy. Select the letter and copy it by hand.",
  download: "Download Word file",
  downloading: "Preparing…",
  saving: "Saving…",
  saved: "Saved with the paper",
  saveFailed: "The letter is not saved yet.",
  noFacts: "Could not read the title and abstract from the paper.",
};

const VI_PARTS: Record<LetterPart, string> = {
  title: "tên bài",
  journal: "tên tạp chí",
  study: "bạn hỏi gì và làm thế nào",
  findings: "bạn tìm thấy gì",
  fit: "vì sao chọn tạp chí này",
  name: "tên của bạn",
  original: "câu bài chưa đăng và không gửi nơi khác",
  approved: "câu mọi tác giả đã đồng ý",
  noConflict: "câu về xung đột lợi ích",
};

const VI: CoverLetterCopy = {
  title: "Thư gửi tòa soạn",
  intro:
    "Nhiều tạp chí nhận kèm bài một lá thư ngắn cho biên tập viên. Edico dựng sẵn khung từ bài của bạn, bạn viết phần chỉ bạn biết.",
  start: "Soạn thư",
  open: "Mở thư",
  close: "Đóng",
  checkFirst: "Không phải tạp chí nào cũng cần thư. Hãy xem hướng dẫn cho tác giả trước.",
  advice: {
    elsevier:
      "Elsevier khuyên không đưa lời cam kết của tác giả, nguồn tài trợ và người phản biện đề xuất vào thư. Những thứ đó được hỏi riêng.",
    springerNature:
      "Springer Nature muốn thư nào cũng có hai câu: bài chưa đăng và không gửi nơi khác, và mọi tác giả đã đồng ý.",
    taylorFrancis:
      "Taylor & Francis muốn thư không quá một trang, có câu bài chưa đăng và không gửi nơi khác, và câu về xung đột lợi ích.",
    bmj: "BMJ muốn biết về các bài liên quan, những lần gửi trước và nhận xét phản biện cũ. Bạn viết ở ô “Điều biên tập viên nên biết”.",
  },
  adviceLink: "Đọc lời khuyên",
  language: "Ngôn ngữ của thư",
  languages: { en: "Tiếng Anh", vi: "Tiếng Việt" },
  fields: {
    editor: {
      label: "Tên biên tập viên",
      hint: "Tìm trên trang của tạp chí. Nếu để trống, thư chào chung ban biên tập.",
    },
    journal: { label: "Tạp chí" },
    title: { label: "Tên bài" },
    articleType: { label: "Loại bài" },
    study: {
      label: "Bạn hỏi gì và làm thế nào",
      hint: "Hai, ba câu: câu hỏi của bài, và cách bạn trả lời nó.",
    },
    findings: {
      label: "Bạn tìm thấy gì, vì sao đáng chú ý",
      hint: "Hai, ba câu, có một kết quả đáng nhớ nhất.",
    },
    fit: {
      label: "Vì sao chọn tạp chí này",
      hint: "Người đọc của tạp chí dùng được gì? Nêu một chủ đề tạp chí hay đăng.",
    },
    notes: {
      label: "Điều biên tập viên nên biết (không bắt buộc)",
      hint: "Bản thảo đã đăng trước (preprint), bài liên quan đang gửi nơi khác, nhận xét phản biện cũ, lời mời viết bài.",
    },
    name: { label: "Tên của bạn" },
    affiliation: { label: "Nơi công tác" },
    email: { label: "Email" },
  },
  articleTypes: {
    research: "Bài nghiên cứu",
    review: "Bài tổng quan",
    short: "Thông báo ngắn",
    case: "Báo cáo ca bệnh",
    other: "Loại khác (không ghi trong thư)",
  },
  abstract: "Xem lại tóm tắt của bài",
  copiedFromAbstract:
    "Có câu giống hệt trong tóm tắt. Taylor & Francis khuyên đừng chép tóm tắt vào thư.",
  draft: "Nhờ Dico viết nháp",
  draftHint: "Mở khung chat với câu hỏi viết sẵn. Bạn chép phần mình thấy hợp.",
  draftRequest: (journal, letterLanguage) =>
    `/chat Viết nháp ba phần ngắn cho thư gửi tòa soạn${journal ? ` ${journal}` : ""}, chỉ dùng điều có trong bài của tôi: (1) bài hỏi gì và làm thế nào, (2) tìm thấy gì và vì sao đáng chú ý, (3) người đọc của tạp chí dùng được gì. Mỗi phần hai, ba câu, viết bằng ${letterLanguage === "vi" ? "tiếng Việt" : "tiếng Anh"}, không chép câu nào từ tóm tắt. Điều gì bài không nói thì báo cho tôi, đừng đoán.`,
  statements: "Lời cam kết",
  statementsHint: "Chỉ đánh dấu điều đúng với bài này. Edico không kiểm tra được.",
  statement: {
    original: "Chưa đăng ở nơi nào khác và không đang gửi tạp chí khác",
    approved: "Mọi tác giả đã đồng ý với bản thảo và với việc gửi bài",
    noConflict: "Không có xung đột lợi ích cần khai báo",
  },
  sender: "Người ký thư",
  preview: "Lá thư của bạn",
  missing: (parts) => `Còn thiếu: ${parts.map((part) => VI_PARTS[part]).join("; ")}.`,
  complete: "Thư đã đủ các phần. Hãy đọc lại một lần trước khi gửi.",
  length: (words) => `Khoảng ${words} từ.`,
  long: "Thư có thể dài hơn một trang. Elsevier và Taylor & Francis khuyên tối đa một trang.",
  copy: "Chép",
  copied: "Đã chép",
  copyFailed: "Chưa chép được. Bạn hãy bôi đen lá thư rồi chép bằng tay.",
  download: "Tải file Word",
  downloading: "Đang tạo…",
  saving: "Đang lưu…",
  saved: "Đã lưu cùng bài",
  saveFailed: "Thư chưa được lưu.",
  noFacts: "Chưa đọc được tên bài và tóm tắt từ bài của bạn.",
};

export function coverLetterCopy(locale: UiLanguage): CoverLetterCopy {
  return locale === "vi" ? VI : EN;
}
