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
  add: {
    title: string;
    description: string;
    label: string;
    placeholder: string;
    lookup: string;
    looking: string;
    sources: Record<"crossref" | "datacite" | "arxiv", string>;
    invalid: string;
    notFound: string;
    unavailable: string;
    duplicate: (key: string) => string;
    addTo: (file: string) => string;
    retracted: string;
    addRetracted: (file: string) => string;
    noBibFile: string;
    copyBibtex: string;
    copyCite: string;
    proposed: string;
    editDescription: (key: string) => string;
  };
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
  add: {
    title: "Add a reference",
    description:
      "Paste a DOI or an arXiv ID (or its link). The entry is built from the CrossRef, DataCite or arXiv record, never guessed.",
    label: "DOI or arXiv ID",
    placeholder: "10.1109/CVPR.2016.90 or 1706.03762",
    lookup: "Look up",
    looking: "Looking up…",
    sources: { crossref: "CrossRef", datacite: "DataCite", arxiv: "arXiv" },
    invalid: "That does not look like a DOI (10.xxxx/…) or an arXiv ID (2101.00001).",
    notFound: "No record was found for this identifier. Check it on the publisher's page.",
    unavailable: "The registry did not answer. Try again in a moment.",
    duplicate: (key) => `Already in your bibliography as ${key}.`,
    addTo: (file) => `Add to ${file}`,
    retracted:
      "Retracted: OpenAlex (Retraction Watch) marks this work as retracted. Cite it only to discuss the retraction, and say so in the text.",
    addRetracted: (file) => `Add to ${file} anyway`,
    noBibFile: "This project has no .bib file. Copy the entry into a new refs.bib.",
    copyBibtex: "Copy BibTeX",
    copyCite: "Copy \\cite",
    proposed: "Proposed as an edit to the .bib file. Accept it to add the entry.",
    editDescription: (key) => `Add reference ${key} (from its registry record)`,
  },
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
  add: {
    title: "Thêm tài liệu tham khảo",
    description:
      "Dán DOI hoặc mã arXiv (hoặc đường link). Mục BibTeX được tạo từ bản ghi CrossRef, DataCite hoặc arXiv, không phỏng đoán.",
    label: "DOI hoặc mã arXiv",
    placeholder: "10.1109/CVPR.2016.90 hoặc 1706.03762",
    lookup: "Tra cứu",
    looking: "Đang tra cứu…",
    sources: { crossref: "CrossRef", datacite: "DataCite", arxiv: "arXiv" },
    invalid: "Đây không giống một DOI (10.xxxx/…) hay mã arXiv (2101.00001).",
    notFound: "Không tìm thấy bản ghi cho mã này. Hãy kiểm tra lại trên trang của nhà xuất bản.",
    unavailable: "Cơ sở dữ liệu chưa phản hồi. Hãy thử lại sau ít phút.",
    duplicate: (key) => `Đã có trong danh mục với khóa ${key}.`,
    addTo: (file) => `Thêm vào ${file}`,
    retracted:
      "Đã bị rút: OpenAlex (Retraction Watch) đánh dấu công trình này đã bị rút. Chỉ trích dẫn khi bàn về việc bị rút, và ghi rõ điều đó trong bài.",
    addRetracted: (file) => `Vẫn thêm vào ${file}`,
    noBibFile: "Dự án chưa có file .bib. Hãy sao chép mục này vào một file refs.bib mới.",
    copyBibtex: "Sao chép BibTeX",
    copyCite: "Sao chép \\cite",
    proposed: "Đã đề xuất thành chỉnh sửa file .bib. Hãy chấp nhận để thêm mục này.",
    editDescription: (key) => `Thêm tài liệu ${key} (từ bản ghi gốc)`,
  },
};

export function referencesCopy(locale: UiLanguage): ReferencesCopy {
  return locale === "vi" ? VI : EN;
}
