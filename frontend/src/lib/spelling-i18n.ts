import type { UiLanguage } from "@/lib/locale-store";
import type { SpellingStatus } from "@/lib/spelling/messages";

export type SpellingCopy = {
  /** The list of corrections, for a screen reader. */
  fixesFor: (word: string) => string;
  noFixes: string;
  accept: (word: string) => string;
  status: (status: SpellingStatus) => string;
  /** What is checked, and where. */
  about: string;
  next: string;
  turnOn: string;
  turnOff: string;
  toggled: (on: boolean) => string;
  /** Heading of the words the person accepted. */
  accepted: (count: number) => string;
  /** On the button beside each of them. */
  forget: (word: string) => string;
  /** Answers to someone looking for the next mistake. */
  nothingToShow: Record<"off" | "checking" | "failed" | "found" | "elsewhere", string>;
};

const EN: SpellingCopy = {
  fixesFor: (word) => `Corrections for “${word}”`,
  noFixes: "No similar word found",
  accept: (word) => `Always accept “${word}”`,
  status: (status) =>
    typeof status === "number"
      ? `Spelling: ${status ? status.toLocaleString("en") : "none found"}`
      : { off: "Spelling: off", checking: "Spelling", failed: "Spelling: not loaded" }[status],
  about: "Checks English and Vietnamese in your browser. Formulas, code and names are left out.",
  next: "Next misspelled word",
  turnOn: "Check spelling",
  turnOff: "Stop checking spelling",
  toggled: (on) => (on ? "Spelling is checked." : "Spelling is no longer checked."),
  accepted: (count) => (count === 1 ? "1 word you accept" : `${count} words you accept`),
  forget: (word) => `Stop accepting “${word}”`,
  nothingToShow: {
    off: "Spelling is not being checked.",
    checking: "The spelling is still being checked. Try again in a moment.",
    failed: "The word list did not load. Check your connection, then type to try again.",
    found: "No misspelled words found in this file.",
    elsewhere: "Open a .tex file you can edit to check its spelling.",
  },
};

const VI: SpellingCopy = {
  fixesFor: (word) => `Gợi ý sửa “${word}”`,
  noFixes: "Không tìm thấy từ nào gần giống",
  accept: (word) => `Luôn coi “${word}” là đúng`,
  status: (status) =>
    typeof status === "number"
      ? `Chính tả: ${status ? `${status.toLocaleString("vi")} chỗ` : "không thấy lỗi"}`
      : { off: "Chính tả: tắt", checking: "Chính tả", failed: "Chính tả: chưa tải được" }[status],
  about:
    "Kiểm tra tiếng Anh và tiếng Việt ngay trong trình duyệt. Công thức, mã và tên riêng được bỏ qua.",
  next: "Từ sai kế tiếp",
  turnOn: "Bật kiểm tra chính tả",
  turnOff: "Tắt kiểm tra chính tả",
  toggled: (on) => (on ? "Đã bật kiểm tra chính tả." : "Đã tắt kiểm tra chính tả."),
  accepted: (count) => `${count} từ bạn coi là đúng`,
  forget: (word) => `Không coi “${word}” là đúng nữa`,
  nothingToShow: {
    off: "Kiểm tra chính tả đang tắt.",
    checking: "Đang kiểm tra chính tả. Bạn thử lại sau giây lát.",
    failed: "Chưa tải được danh sách từ. Kiểm tra kết nối mạng, rồi gõ tiếp để thử lại.",
    found: "Không thấy từ nào sai chính tả trong tệp này.",
    elsewhere: "Hãy mở một tệp .tex mà bạn sửa được để kiểm tra chính tả.",
  },
};

export const spellingCopy = (locale: UiLanguage): SpellingCopy => (locale === "vi" ? VI : EN);
