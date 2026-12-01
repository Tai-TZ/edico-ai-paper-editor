import type { UiLanguage } from "@/lib/researcher-profile";

export type TableCopy = {
  button: string;
  buttonTitle: string;
  title: string;
  description: string;
  pasteLabel: string;
  pastePlaceholder: string;
  size: (rows: number, cols: number) => string;
  truncated: (rows: number, cols: number) => string;
  header: string;
  booktabs: string;
  booktabsHint: string;
  escape: string;
  escapeHint: string;
  caption: string;
  label: string;
  preview: string;
  insert: string;
  cancel: string;
  empty: string;
  editDescription: (rows: number, cols: number) => string;
  booktabsDescription: string;
  noDocument: string;
  cursorInPreamble: string;
};

const EN: TableCopy = {
  button: "Table",
  buttonTitle: "Paste a table from Excel, Google Sheets or CSV",
  title: "Insert a table",
  description:
    "Paste cells copied from a spreadsheet or a CSV file. The table goes in at the cursor as a change you accept or reject.",
  pasteLabel: "Cells",
  pastePlaceholder: "Copy cells in Excel or Google Sheets, then paste here (Ctrl+V)",
  size: (rows, cols) => `${rows} ${rows === 1 ? "row" : "rows"} × ${cols} columns`,
  truncated: (rows, cols) => `Only the first ${rows} rows and ${cols} columns are kept.`,
  header: "First row is a header",
  booktabs: "Publication style rules (booktabs)",
  booktabsHint: "Adds \\usepackage{booktabs} if the paper does not load it yet.",
  escape: "Escape special characters (& % $ # _)",
  escapeHint: "Turn off when the cells already contain LaTeX, such as $\\alpha$.",
  caption: "Caption",
  label: "Label",
  preview: "LaTeX",
  insert: "Insert table",
  cancel: "Cancel",
  empty: "Paste cells to see the LaTeX.",
  editDescription: (rows, cols) => `Insert a ${rows} × ${cols} table`,
  booktabsDescription: "Load booktabs for the table rules",
  noDocument: "Open a .tex file and place the cursor where the table should go.",
  cursorInPreamble: "Place the cursor after \\begin{document}, where the table should go.",
};

const VI: TableCopy = {
  button: "Bảng",
  buttonTitle: "Dán bảng từ Excel, Google Sheets hoặc CSV",
  title: "Chèn bảng",
  description:
    "Dán các ô đã sao chép từ bảng tính hoặc file CSV. Bảng được chèn tại con trỏ dưới dạng thay đổi để bạn chấp nhận hoặc từ chối.",
  pasteLabel: "Các ô",
  pastePlaceholder: "Sao chép các ô trong Excel hoặc Google Sheets rồi dán vào đây (Ctrl+V)",
  size: (rows, cols) => `${rows} hàng × ${cols} cột`,
  truncated: (rows, cols) => `Chỉ giữ ${rows} hàng và ${cols} cột đầu tiên.`,
  header: "Hàng đầu là tiêu đề",
  booktabs: "Kẻ bảng kiểu xuất bản (booktabs)",
  booktabsHint: "Thêm \\usepackage{booktabs} nếu bài chưa nạp gói này.",
  escape: "Thoát ký tự đặc biệt (& % $ # _)",
  escapeHint: "Tắt khi các ô đã chứa LaTeX, ví dụ $\\alpha$.",
  caption: "Chú thích",
  label: "Nhãn",
  preview: "LaTeX",
  insert: "Chèn bảng",
  cancel: "Hủy",
  empty: "Dán các ô để xem LaTeX.",
  editDescription: (rows, cols) => `Chèn bảng ${rows} × ${cols}`,
  booktabsDescription: "Nạp booktabs cho đường kẻ bảng",
  noDocument: "Mở một file .tex và đặt con trỏ ở chỗ muốn chèn bảng.",
  cursorInPreamble: "Đặt con trỏ sau \\begin{document}, ở chỗ muốn chèn bảng.",
};

export function tableCopy(locale: UiLanguage): TableCopy {
  return locale === "vi" ? VI : EN;
}
