import type { UiLanguage } from "@/lib/locale-store";

export type FiguresCopy = {
  button: string;
  buttonTitle: string;
  insert: string;
  dropHere: string;
  adding: (count: number) => string;
  inserted: (names: string[]) => string;
  /** The image is in the project, but there was no place for it in the text. */
  added: (names: string[]) => string;
  noPlace: string;
  noText: string;
  reviewFirst: string;
  unreadable: (names: string[]) => string;
  folder: string;
  failed: string;
  loadsPackage: string;
};

const list = (names: string[]) => names.join(", ");

const EN: FiguresCopy = {
  button: "Insert an image",
  buttonTitle: "Insert an image. You can also paste one, or drop it into the text",
  insert: "Insert into the text",
  dropHere: "The image goes here",
  adding: (count) => (count === 1 ? "Adding the image…" : `Adding ${count} images…`),
  inserted: (names) => `Inserted ${list(names)}. Now write the caption.`,
  added: (names) => `Added ${list(names)} to the project.`,
  noPlace: "Click in the text, below \\begin{document}, where the image should go.",
  noText: "Open a .tex file and click where the image should go.",
  reviewFirst: "Accept or reject the change on screen first, then insert the image.",
  unreadable: (names) =>
    `Could not read ${list(names)}. Save it as PNG, JPG or PDF, then add it again.`,
  folder: "A folder cannot be dropped here. Use the upload button above the file list.",
  failed: "Could not add the image. Try again.",
  loadsPackage: "Load graphicx, which images need",
};

const VI: FiguresCopy = {
  button: "Chèn hình",
  buttonTitle: "Chèn hình. Bạn cũng có thể dán hình, hoặc kéo thả vào bài",
  insert: "Chèn vào bài",
  dropHere: "Hình sẽ nằm ở đây",
  adding: (count) => (count === 1 ? "Đang thêm hình…" : `Đang thêm ${count} hình…`),
  inserted: (names) => `Đã chèn ${list(names)}. Giờ bạn viết chú thích cho hình.`,
  added: (names) => `Đã thêm ${list(names)} vào dự án.`,
  noPlace: "Hãy bấm vào chỗ muốn đặt hình trong bài, bên dưới \\begin{document}.",
  noText: "Hãy mở một tệp .tex rồi bấm vào chỗ muốn đặt hình.",
  reviewFirst: "Hãy chấp nhận hoặc từ chối thay đổi đang hiện trước, rồi chèn hình.",
  unreadable: (names) =>
    `Không đọc được ${list(names)}. Hãy lưu thành PNG, JPG hoặc PDF rồi thêm lại.`,
  folder: "Không thả cả thư mục vào đây được. Hãy dùng nút tải lên phía trên danh sách tệp.",
  failed: "Chưa thêm được hình. Hãy thử lại.",
  loadsPackage: "Nạp gói graphicx để hiện được hình",
};

export function figuresCopy(locale: UiLanguage): FiguresCopy {
  return locale === "vi" ? VI : EN;
}
