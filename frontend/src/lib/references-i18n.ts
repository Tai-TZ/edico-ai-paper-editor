import type { ReferenceStyle } from "@/lib/api/citation-format-api";
import type { UiLanguage } from "@/lib/researcher-profile";

export type ReferencesCopy = {
  title: string;
  description: string;
  styleLabel: string;
  styles: Record<ReferenceStyle, string>;
  includeUncited: string;
  format: string;
  formatting: string;
  noBib: string;
  empty: string;
  missingKeys: (keys: string) => string;
  missingFields: (fields: string) => string;
  uncited: string;
  copyText: string;
  copyLatex: string;
  insert: string;
  copied: string;
  copyError: string;
  inserted: string;
  noAnchor: string;
  bibtexHint: (style: string) => string;
  urlHint: string;
  titleCaseNote: string;
};

const EN: ReferencesCopy = {
  title: "Reference list",
  description:
    "Format the bibliography in a citation style from your .bib entries only. Nothing is looked up or invented: a missing field stays missing and is listed below.",
  styleLabel: "Style",
  styles: { ieee: "IEEE", apa: "APA 7", vancouver: "Vancouver" },
  includeUncited: "Include uncited entries",
  format: "Format references",
  formatting: "Formatting…",
  noBib: "This project has no .bib file yet. Add one to format its references.",
  empty: "No cited entries to format.",
  missingKeys: (keys) => `Cited but not in the bibliography: ${keys}`,
  missingFields: (fields) => `Missing: ${fields}`,
  uncited: "Not cited",
  copyText: "Copy text",
  copyLatex: "Copy LaTeX",
  insert: "Insert into document",
  copied: "Copied",
  copyError: "Could not copy to the clipboard.",
  inserted: "Proposed as an edit. Review the diff, then accept or reject it.",
  noAnchor: "The main file has no \\end{document} or bibliography command to place the list at.",
  bibtexHint: (style) =>
    `To keep using BibTeX instead, \\bibliographystyle{${style}} gives the closest result.`,
  urlHint: "Links use \\url, so the LaTeX version needs \\usepackage{url} or hyperref.",
  titleCaseNote:
    "Titles keep the capitalisation in your .bib. APA and Vancouver use sentence case, so adjust titles there if your venue checks it.",
};

const VI: ReferencesCopy = {
  title: "Danh mục tài liệu tham khảo",
  description:
    "Định dạng danh mục theo một kiểu trích dẫn, chỉ từ các mục trong file .bib. Không tra cứu hay tự thêm gì: trường nào thiếu vẫn để thiếu và được liệt kê bên dưới.",
  styleLabel: "Kiểu",
  styles: { ieee: "IEEE", apa: "APA 7", vancouver: "Vancouver" },
  includeUncited: "Gồm cả mục chưa được trích dẫn",
  format: "Định dạng danh mục",
  formatting: "Đang định dạng…",
  noBib: "Dự án chưa có file .bib. Hãy thêm một file để định dạng danh mục.",
  empty: "Không có mục nào được trích dẫn để định dạng.",
  missingKeys: (keys) => `Được trích dẫn nhưng không có trong danh mục: ${keys}`,
  missingFields: (fields) => `Thiếu: ${fields}`,
  uncited: "Chưa trích dẫn",
  copyText: "Sao chép văn bản",
  copyLatex: "Sao chép LaTeX",
  insert: "Chèn vào tài liệu",
  copied: "Đã sao chép",
  copyError: "Không sao chép được vào bộ nhớ tạm.",
  inserted: "Đã đề xuất thành một chỉnh sửa. Hãy xem diff rồi chấp nhận hoặc từ chối.",
  noAnchor: "File chính không có \\end{document} hoặc lệnh bibliography để đặt danh mục vào.",
  bibtexHint: (style) =>
    `Nếu muốn tiếp tục dùng BibTeX, \\bibliographystyle{${style}} cho kết quả gần nhất.`,
  urlHint: "Liên kết dùng \\url, nên bản LaTeX cần \\usepackage{url} hoặc hyperref.",
  titleCaseNote:
    "Tiêu đề giữ nguyên cách viết hoa trong file .bib. APA và Vancouver dùng kiểu viết hoa đầu câu, hãy chỉnh trong .bib nếu tạp chí kiểm tra điều này.",
};

export function referencesCopy(locale: UiLanguage): ReferencesCopy {
  return locale === "vi" ? VI : EN;
}
