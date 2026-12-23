import type { UiLanguage } from "@/lib/locale-store";

/** Copy for the public read-only page behind a share link. */
export type ShareViewCopy = {
  defaultTitle: string;
  sharedView: string;
  readOnly: string;
  unavailable: string;
  notFound: string;
  backToEdico: string;
};

const EN: ShareViewCopy = {
  defaultTitle: "Shared manuscript",
  sharedView: "Shared view",
  readOnly: "Read only",
  unavailable: "Link unavailable",
  notFound: "This link does not exist, or the owner has turned it off.",
  backToEdico: "Back to Edico",
};

const VI: ShareViewCopy = {
  defaultTitle: "Bản thảo được chia sẻ",
  sharedView: "Bản chia sẻ",
  readOnly: "Chỉ xem",
  unavailable: "Không mở được liên kết",
  notFound: "Liên kết không tồn tại hoặc chủ bài đã tắt chia sẻ.",
  backToEdico: "Về trang Edico",
};

export function shareViewCopy(locale: UiLanguage): ShareViewCopy {
  return locale === "vi" ? VI : EN;
}
