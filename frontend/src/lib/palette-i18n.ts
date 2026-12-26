import type { UiLanguage } from "@/lib/locale-store";

/** The buttons and the frame of the tool finder. What it lists is in palette-tools-i18n. */
export type PaletteCopy = {
  title: string;
  label: string;
  placeholder: string;
  keys: string;
  loadError: string;
};

const EN: PaletteCopy = {
  title: "Find a tool",
  label: "Find a tool, a section or a file",
  placeholder: "What do you want to do?",
  keys: "Arrow keys to move, Enter to choose, Esc to close.",
  loadError: "The list did not load. Check your connection, then reload the page.",
};

const VI: PaletteCopy = {
  title: "Tìm công cụ",
  label: "Tìm công cụ, đề mục hoặc file",
  placeholder: "Bạn muốn làm gì?",
  keys: "Phím mũi tên để di chuyển, Enter để chọn, Esc để đóng.",
  loadError: "Không tải được danh sách. Kiểm tra kết nối mạng rồi tải lại trang.",
};

export function paletteCopy(locale: UiLanguage): PaletteCopy {
  return locale === "vi" ? VI : EN;
}
