import type { UiLanguage } from "@/lib/researcher-profile";

export type HistoryCopy = {
  title: string;
  intro: string;
  namePlaceholder: string;
  save: string;
  saving: string;
  saved: string;
  empty: string;
  automatic: string;
  autoHint: string;
  unnamed: string;
  by: (name: string) => string;
  files: (n: number) => string;
  compare: string;
  hideCompare: string;
  restore: string;
  restoreTitle: string;
  rename: string;
  renamePrompt: string;
  delete: string;
  confirmDelete: string;
  failed: string;
  comparingWith: (label: string) => string;
  noChanges: string;
  onlyInVersion: string;
  onlyNow: string;
  lines: (added: number, removed: number) => string;
  beforeRestore: (label: string) => string;
  restoreDescription: (label: string) => string;
  restoreSection: string;
  restoreQueued: (n: number) => string;
  restoreNothing: string;
  restoreMissing: (paths: string) => string;
  readOnly: string;
};

const EN: HistoryCopy = {
  title: "Version history",
  intro:
    "Save a named version before a big change or a submission. Edico also keeps the text as it was before each editing spell. Figures are not versioned.",
  namePlaceholder: "Name this version (e.g. Submitted to ICML)",
  save: "Save version",
  saving: "Saving…",
  saved: "Version saved",
  empty: "No versions yet.",
  automatic: "Before edits",
  autoHint:
    "Kept automatically before an editing spell; the newest 50 are kept. Name it to keep it.",
  unnamed: "Saved version",
  by: (name) => `by ${name}`,
  files: (n) => `${n} ${n === 1 ? "file" : "files"}`,
  compare: "Compare",
  hideCompare: "Hide",
  restore: "Restore",
  restoreTitle: "Bring this version's text back as changes you accept or reject",
  rename: "Name",
  renamePrompt: "Name for this version",
  delete: "Delete",
  confirmDelete: "Delete this version? This cannot be undone.",
  failed: "Could not load the version history.",
  comparingWith: (label) => `Changes since “${label}” (red: then, green: now)`,
  noChanges: "The text is the same as in this version.",
  onlyInVersion: "Only in this version (deleted since)",
  onlyNow: "Added since this version",
  lines: (added, removed) => `+${added} −${removed}`,
  beforeRestore: (label) => `Before restoring “${label}”`,
  restoreDescription: (label) => `Restore “${label}”`,
  restoreSection: "Version history",
  restoreQueued: (n) =>
    `${n} ${n === 1 ? "file is" : "files are"} ready to review. Accept to restore. The current text was saved as a version first.`,
  restoreNothing: "The text already matches this version.",
  restoreMissing: (paths) => `Not restored (no longer in the project): ${paths}`,
  readOnly: "Viewers and commenters can compare versions; editors save and restore them.",
};

const VI: HistoryCopy = {
  title: "Lịch sử phiên bản",
  intro:
    "Lưu một phiên bản có tên trước khi sửa lớn hoặc nộp bài. Edico cũng tự giữ văn bản như trước mỗi đợt chỉnh sửa. Hình ảnh không được lưu phiên bản.",
  namePlaceholder: "Đặt tên phiên bản (vd. Đã nộp ICML)",
  save: "Lưu phiên bản",
  saving: "Đang lưu…",
  saved: "Đã lưu phiên bản",
  empty: "Chưa có phiên bản nào.",
  automatic: "Trước khi sửa",
  autoHint: "Tự giữ trước mỗi đợt chỉnh sửa; giữ 50 bản mới nhất. Đặt tên để giữ lâu dài.",
  unnamed: "Phiên bản đã lưu",
  by: (name) => `bởi ${name}`,
  files: (n) => `${n} file`,
  compare: "So sánh",
  hideCompare: "Ẩn",
  restore: "Khôi phục",
  restoreTitle: "Đưa văn bản của phiên bản này về dưới dạng thay đổi để chấp nhận hoặc từ chối",
  rename: "Đặt tên",
  renamePrompt: "Tên phiên bản",
  delete: "Xóa",
  confirmDelete: "Xóa phiên bản này? Không thể hoàn tác.",
  failed: "Không tải được lịch sử phiên bản.",
  comparingWith: (label) => `Thay đổi kể từ “${label}” (đỏ: khi đó, xanh: bây giờ)`,
  noChanges: "Văn bản giống hệt phiên bản này.",
  onlyInVersion: "Chỉ có trong phiên bản này (đã xóa sau đó)",
  onlyNow: "Thêm sau phiên bản này",
  lines: (added, removed) => `+${added} −${removed}`,
  beforeRestore: (label) => `Trước khi khôi phục “${label}”`,
  restoreDescription: (label) => `Khôi phục “${label}”`,
  restoreSection: "Lịch sử phiên bản",
  restoreQueued: (n) =>
    `${n} file sẵn sàng để xem lại. Chấp nhận để khôi phục. Văn bản hiện tại đã được lưu thành một phiên bản trước.`,
  restoreNothing: "Văn bản đã giống phiên bản này.",
  restoreMissing: (paths) => `Không khôi phục (không còn trong dự án): ${paths}`,
  readOnly: "Người xem và người bình luận so sánh được phiên bản; người sửa mới lưu và khôi phục.",
};

export function historyCopy(locale: UiLanguage): HistoryCopy {
  return locale === "vi" ? VI : EN;
}
