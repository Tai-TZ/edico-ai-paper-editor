import type { UiLanguage } from "@/lib/locale-store";

/** Labels of small controls that appear on many pages, often only as a tooltip or for screen readers. */
export type ControlsCopy = {
  close: string;
  openMenu: string;
  closeMenu: string;
  preferences: string;
  interfaceLanguage: string;
  switchToLight: string;
  switchToDark: string;
  lightMode: string;
  darkMode: string;
  light: string;
  dark: string;
  showPassword: string;
  hidePassword: string;
  projectName: string;
  renameProject: string;
  undo: string;
  redo: string;
  previousPage: string;
  nextPage: string;
  zoomIn: string;
  zoomOut: string;
  notifications: string;
  tryAgain: string;
};

const EN: ControlsCopy = {
  close: "Close",
  openMenu: "Open menu",
  closeMenu: "Close menu",
  preferences: "Preferences",
  interfaceLanguage: "Interface language",
  switchToLight: "Switch to light mode",
  switchToDark: "Switch to dark mode",
  lightMode: "Light mode",
  darkMode: "Dark mode",
  light: "Light",
  dark: "Dark",
  showPassword: "Show password",
  hidePassword: "Hide password",
  projectName: "Project name",
  renameProject: "Rename project",
  undo: "Undo (Ctrl+Z)",
  redo: "Redo (Ctrl+Shift+Z)",
  previousPage: "Previous page",
  nextPage: "Next page",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  notifications: "Notifications",
  tryAgain: "Try again",
};

const VI: ControlsCopy = {
  close: "Đóng",
  openMenu: "Mở menu",
  closeMenu: "Đóng menu",
  preferences: "Tùy chọn hiển thị",
  interfaceLanguage: "Ngôn ngữ giao diện",
  switchToLight: "Chuyển sang giao diện sáng",
  switchToDark: "Chuyển sang giao diện tối",
  lightMode: "Giao diện sáng",
  darkMode: "Giao diện tối",
  light: "Sáng",
  dark: "Tối",
  showPassword: "Hiện mật khẩu",
  hidePassword: "Ẩn mật khẩu",
  projectName: "Tên dự án",
  renameProject: "Đổi tên dự án",
  undo: "Hoàn tác (Ctrl+Z)",
  redo: "Làm lại (Ctrl+Shift+Z)",
  previousPage: "Trang trước",
  nextPage: "Trang sau",
  zoomIn: "Phóng to",
  zoomOut: "Thu nhỏ",
  notifications: "Thông báo",
  tryAgain: "Thử lại",
};

export function controlsCopy(locale: UiLanguage): ControlsCopy {
  return locale === "vi" ? VI : EN;
}
