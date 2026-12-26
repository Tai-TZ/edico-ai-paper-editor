import type { ReferenceStyle } from "@/lib/api/citation-format-api";
import type { UiLanguage } from "@/lib/researcher-profile";

export type ReferencesCopy = {
  title: string;
  description: string;
  styleLabel: string;
  styles: Record<ReferenceStyle, string>;
  includeUncited: string;
  sentenceCase: string;
  sentenceCaseHint: string;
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
  bulk: {
    title: string;
    description: string;
    label: string;
    placeholder: string;
    read: string;
    reading: (done: number, total: number) => string;
    formats: Record<"bibtex" | "ris" | "identifiers", string>;
    nothing: string;
    tooMany: (max: number) => string;
    newEntry: string;
    renamed: (from: string) => string;
    duplicate: (key: string) => string;
    failed: string;
    failReasons: Record<"invalid_identifier" | "not_found" | "unavailable" | "error", string>;
    target: string;
    add: (n: number, file: string) => string;
    proposed: (n: number) => string;
    editDescription: (n: number) => string;
    clear: string;
  };
};

const EN: ReferencesCopy = {
  title: "Reference list",
  description:
    "Format the bibliography in a citation style from your .bib entries only. Nothing is looked up or invented: a missing field stays missing and is listed below.",
  styleLabel: "Style",
  styles: { ieee: "IEEE", apa: "APA 7", vancouver: "Vancouver" },
  includeUncited: "Include uncited entries",
  sentenceCase: "Sentence-case titles",
  sentenceCaseHint:
    "APA and Vancouver capitalise only the first word of a title (and after a colon). Acronyms stay; protect proper nouns in your .bib with braces, e.g. {Vietnam}, or they are lowercased too.",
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
    noBibFile:
      "This project has no .bib file. To add entries, create refs.bib with New file above the file tree.",
    copyBibtex: "Copy BibTeX",
    copyCite: "Copy \\cite",
    proposed: "Proposed as an edit to the .bib file. Accept it to add the entry.",
    editDescription: (key) => `Add reference ${key} (from its registry record)`,
  },
  bulk: {
    title: "Import many references",
    description:
      'Paste BibTeX (Zotero, Mendeley, Google Scholar), an RIS file from a journal\'s "Download citation", or a list of DOIs and arXiv IDs. Works already in your bibliography are skipped, taken keys get a letter, and everything is added in one change you accept or reject.',
    label: "References to import",
    placeholder: "@article{…}  or  TY  - JOUR …  or one DOI / arXiv ID per line",
    read: "Read",
    reading: (done, total) => `Looking up ${done} of ${total}…`,
    formats: { bibtex: "BibTeX", ris: "RIS", identifiers: "DOI / arXiv list" },
    nothing: "No references found in the text.",
    tooMany: (max) => `Only the first ${max} identifiers are looked up at once.`,
    newEntry: "New",
    renamed: (from) => `key ${from} was taken`,
    duplicate: (key) => `Already in your bibliography as ${key}`,
    failed: "Not found",
    failReasons: {
      invalid_identifier: "not a DOI or arXiv ID",
      not_found: "no record found",
      unavailable: "registry did not answer",
      error: "lookup failed",
    },
    target: "Add to",
    add: (n, file) => `Add ${n} ${n === 1 ? "reference" : "references"} to ${file}`,
    proposed: (n) => `Proposed ${n} ${n === 1 ? "reference" : "references"} as one edit to review.`,
    editDescription: (n) => `Import ${n} ${n === 1 ? "reference" : "references"}`,
    clear: "Clear",
  },
};

const VI: ReferencesCopy = {
  title: "Danh mục tài liệu tham khảo",
  description:
    "Định dạng danh mục theo một kiểu trích dẫn, chỉ từ các mục trong file .bib. Không tra cứu hay tự thêm gì: trường nào thiếu vẫn để thiếu và được liệt kê bên dưới.",
  styleLabel: "Kiểu",
  styles: { ieee: "IEEE", apa: "APA 7", vancouver: "Vancouver" },
  includeUncited: "Gồm cả mục chưa được trích dẫn",
  sentenceCase: "Tiêu đề viết hoa kiểu câu",
  sentenceCaseHint:
    "APA và Vancouver chỉ viết hoa chữ đầu tiêu đề (và chữ đầu sau dấu hai chấm). Từ viết tắt được giữ; hãy bọc tên riêng trong .bib bằng ngoặc nhọn, vd. {Vietnam}, nếu không chúng cũng bị viết thường.",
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
    noBibFile:
      "Dự án chưa có file .bib. Để thêm mục, hãy tạo refs.bib bằng nút Tạo tệp mới ở cây tệp.",
    copyBibtex: "Sao chép BibTeX",
    copyCite: "Sao chép \\cite",
    proposed: "Đã đề xuất thành chỉnh sửa file .bib. Hãy chấp nhận để thêm mục này.",
    editDescription: (key) => `Thêm tài liệu ${key} (từ bản ghi gốc)`,
  },
  bulk: {
    title: "Nhập nhiều tài liệu",
    description:
      'Dán BibTeX (Zotero, Mendeley, Google Scholar), file RIS từ nút "Download citation" của tạp chí, hoặc danh sách DOI và arXiv ID. Tài liệu đã có trong danh mục được bỏ qua, khóa bị trùng được thêm chữ cái, và tất cả được thêm trong một thay đổi để bạn chấp nhận hoặc từ chối.',
    label: "Tài liệu cần nhập",
    placeholder: "@article{…}  hoặc  TY  - JOUR …  hoặc mỗi dòng một DOI / arXiv ID",
    read: "Đọc",
    reading: (done, total) => `Đang tra ${done}/${total}…`,
    formats: { bibtex: "BibTeX", ris: "RIS", identifiers: "Danh sách DOI / arXiv" },
    nothing: "Không tìm thấy tài liệu nào trong đoạn đã dán.",
    tooMany: (max) => `Mỗi lần chỉ tra ${max} mã đầu tiên.`,
    newEntry: "Mới",
    renamed: (from) => `khóa ${from} đã có`,
    duplicate: (key) => `Đã có trong danh mục với khóa ${key}`,
    failed: "Không tìm thấy",
    failReasons: {
      invalid_identifier: "không phải DOI hay arXiv ID",
      not_found: "không có bản ghi",
      unavailable: "nguồn tra cứu không phản hồi",
      error: "tra cứu lỗi",
    },
    target: "Thêm vào",
    add: (n, file) => `Thêm ${n} tài liệu vào ${file}`,
    proposed: (n) => `Đã đề xuất ${n} tài liệu trong một thay đổi để bạn xem lại.`,
    editDescription: (n) => `Nhập ${n} tài liệu`,
    clear: "Xóa",
  },
};

export function referencesCopy(locale: UiLanguage): ReferencesCopy {
  return locale === "vi" ? VI : EN;
}
