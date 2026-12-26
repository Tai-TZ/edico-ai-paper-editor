import type { UiLanguage } from "@/lib/locale-store";

/** Reasons an uploaded folder or Overleaf ZIP cannot become a project. */
export type ImportErrorsCopy = {
  zipTooLarge: (sizeMb: number, limitMb: number) => string;
  zipUnreadable: string;
  zipEmpty: string;
  filesFound: (names: string) => string;
  zipOnlyPdf: string;
  zipNoTex: string;
  noTexSelected: string;
  nothingUsable: string;
  imagesTooLarge: (limitMb: number) => string;
};

const EN: ImportErrorsCopy = {
  zipTooLarge: (size, limit) => `The ZIP is too large (${size} MB). The limit is ${limit} MB.`,
  zipUnreadable:
    "Could not read the ZIP. In Overleaf, export it with Menu → Download → Source (ZIP).",
  zipEmpty: "The ZIP is empty or has no usable files.",
  filesFound: (names) => `Files found: ${names}.`,
  zipOnlyPdf:
    "This ZIP holds only the compiled PDF, not the .tex source. In Overleaf, use Menu → Download → Source (ZIP).",
  zipNoTex:
    "There is no .tex file. In Overleaf, export the Source (ZIP), not the PDF or a compiled ZIP.",
  noTexSelected: "No .tex file found. Choose at least the main LaTeX file.",
  nothingUsable:
    "None of these files can go into the paper. Choose .tex, .bib, images, PDF, .cls, .sty or .bst files.",
  imagesTooLarge: (limit) =>
    `The images of one paper can take ${limit} MB in all, and this would be more. Use smaller images, or delete those you no longer need.`,
};

const VI: ImportErrorsCopy = {
  zipTooLarge: (size, limit) => `ZIP quá lớn (${size} MB). Giới hạn ${limit} MB.`,
  zipUnreadable: "Không đọc được ZIP. Hãy export từ Overleaf: Menu → Download → Source (ZIP).",
  zipEmpty: "ZIP trống hoặc không có file hợp lệ.",
  filesFound: (names) => `File tìm thấy: ${names}.`,
  zipOnlyPdf:
    "ZIP này chỉ có PDF đã biên dịch, không có source .tex. Trên Overleaf: Menu → Download → Source (ZIP).",
  zipNoTex:
    "Không thấy file .tex. Hãy export Source (ZIP) từ Overleaf, không phải PDF hay ZIP đã biên dịch.",
  noTexSelected: "Không tìm thấy file .tex. Hãy chọn ít nhất một file LaTeX chính.",
  nothingUsable:
    "Không tệp nào trong số này dùng được cho bài. Hãy chọn .tex, .bib, hình ảnh, PDF, .cls, .sty hoặc .bst.",
  imagesTooLarge: (limit) =>
    `Ảnh của một bài chiếm tối đa ${limit} MB, thêm nữa thì vượt mức này. Hãy dùng ảnh nhỏ hơn, hoặc xoá ảnh không còn cần.`,
};

export function importErrorsCopy(locale: UiLanguage): ImportErrorsCopy {
  return locale === "vi" ? VI : EN;
}
