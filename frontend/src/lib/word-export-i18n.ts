import type { UiLanguage } from "@/lib/researcher-profile";

export type WordExportCopy = {
  title: string;
  description: string;
  style: string;
  styles: Record<"ieee" | "apa" | "vancouver", string>;
  download: string;
  downloading: string;
  warnings: string;
};

const EN: WordExportCopy = {
  title: "Word review copy",
  description:
    "A .docx of the last saved version for supervisors and co-authors who comment in Word: headings, text, lists, tables, figures, numbered references and a reference list. Equations stay as LaTeX source; layout differs from the PDF.",
  style: "References",
  styles: { ieee: "IEEE", apa: "APA 7", vancouver: "Vancouver" },
  download: "Download Word (.docx)",
  downloading: "Preparing…",
  warnings: "Not carried over:",
};

const VI: WordExportCopy = {
  title: "Bản Word để góp ý",
  description:
    "File .docx của bản đã lưu gần nhất, cho người hướng dẫn và đồng tác giả góp ý trên Word: đề mục, nội dung, danh sách, bảng, hình, tham chiếu có đánh số và danh mục tài liệu. Công thức giữ dạng LaTeX; bố cục khác bản PDF.",
  style: "Kiểu tài liệu",
  styles: { ieee: "IEEE", apa: "APA 7", vancouver: "Vancouver" },
  download: "Tải bản Word (.docx)",
  downloading: "Đang tạo…",
  warnings: "Chưa chuyển được:",
};

export function wordExportCopy(locale: UiLanguage): WordExportCopy {
  return locale === "vi" ? VI : EN;
}
