import type { UiLanguage } from "@/lib/researcher-profile";
import type { NameProblem } from "@/lib/project-file-changes";

export type ProjectFilesCopy = {
  newFile: string;
  upload: string;
  actionsFor: (name: string) => string;
  newFileHere: string;
  insertImage: string;
  rename: string;
  setMain: string;
  delete: string;
  /** In place of "delete" on the main file, and on a folder that holds it. */
  mainStays: string;
  dialog: {
    newTitle: string;
    newHint: string;
    create: string;
    renameTitle: (name: string) => string;
    renameHint: string;
    save: string;
    name: string;
    cancel: string;
    problems: Record<NameProblem, string>;
  };
  deleteFile: (name: string) => string;
  deleteFolder: (name: string, files: number) => string;
  deletedText: string;
  deletedImages: string;
  stillUsed: (files: string[]) => string;
  created: (path: string) => string;
  includeHint: (command: string, mainFile: string) => string;
  copy: string;
  renamed: (path: string) => string;
  updateMentions: (count: number) => string;
  mentionsDescription: (count: number) => string;
  deleted: (path: string) => string;
  mainIsNow: (path: string) => string;
  mainName: string;
  deletedByOther: (path: string) => string;
  missing: (path: string) => string;
};

const EN: ProjectFilesCopy = {
  newFile: "New file",
  upload: "Upload files or a folder",
  actionsFor: (name) => `Actions for ${name}`,
  newFileHere: "New file in this folder",
  insertImage: "Insert into the text",
  rename: "Rename or move",
  setMain: "Compile from this file",
  delete: "Delete",
  mainStays: "The main file cannot be deleted",
  dialog: {
    newTitle: "New file",
    newHint:
      "For example sections/method.tex. Text files end in .tex, reference lists in .bib. A slash puts the file in a folder.",
    create: "Create file",
    renameTitle: (name) => `Rename or move ${name}`,
    renameHint: "A slash puts it in a folder, for example sections/method.tex.",
    save: "Save name",
    name: "Name",
    cancel: "Cancel",
    problems: {
      empty: "Enter a name.",
      characters: "Use letters, numbers, spaces, - and _. A name cannot start with a dot.",
      long: "Use a shorter name (200 characters at most).",
      newExtension: "New files end in .tex or .bib. Upload images and styles instead.",
      keepExtension: "Keep the ending of the old name.",
      taken: "Another file has this name.",
      insideItself: "A folder cannot move into itself.",
      mainCharacters:
        "The main file's name can only have letters without accents, numbers, - and _.",
    },
  },
  deleteFile: (name) => `Delete ${name}?`,
  deleteFolder: (name, files) =>
    `Delete the folder ${name} and its ${files === 1 ? "file" : `${files} files`}?`,
  deletedText: "You can bring text back from the Versions tool.",
  deletedImages: "Images and styles cannot be brought back.",
  stillUsed: (files) =>
    `Still used in ${files.join(", ")}. The paper may not compile until you change that text.`,
  created: (path) => `Created ${path}`,
  includeHint: (command, mainFile) =>
    `Add ${command} to ${mainFile} where this text should appear in the paper.`,
  copy: "Copy",
  renamed: (path) => `Renamed to ${path}`,
  updateMentions: (count) =>
    count === 1
      ? "One place in the text still has the old name. Review the change in the editor."
      : `${count} places in the text still have the old name. Review the changes in the editor.`,
  mentionsDescription: (count) =>
    `Write the new file name in ${count === 1 ? "one place" : `${count} places`}`,
  deleted: (path) => `Deleted ${path}`,
  mainIsNow: (path) => `The paper is now compiled from ${path}`,
  mainName:
    "Rename this file first: the main file's name can only have letters without accents, numbers, - and _.",
  deletedByOther: (path) => `Someone deleted ${path}, so the main file is open now.`,
  missing: (path) => `${path} is no longer in this project.`,
};

const VI: ProjectFilesCopy = {
  newFile: "Tạo tệp mới",
  upload: "Tải tệp hoặc thư mục lên",
  actionsFor: (name) => `Thao tác với ${name}`,
  newFileHere: "Tạo tệp trong thư mục này",
  insertImage: "Chèn vào bài",
  rename: "Đổi tên hoặc chuyển chỗ",
  setMain: "Biên dịch từ tệp này",
  delete: "Xoá",
  mainStays: "Không xoá được tệp chính",
  dialog: {
    newTitle: "Tạo tệp mới",
    newHint:
      "Ví dụ sections/method.tex. Tệp văn bản có đuôi .tex, danh sách tài liệu tham khảo có đuôi .bib. Dấu gạch chéo đặt tệp vào thư mục.",
    create: "Tạo tệp",
    renameTitle: (name) => `Đổi tên hoặc chuyển chỗ ${name}`,
    renameHint: "Dấu gạch chéo đặt tệp vào thư mục, ví dụ sections/method.tex.",
    save: "Lưu tên",
    name: "Tên",
    cancel: "Huỷ",
    problems: {
      empty: "Hãy nhập tên.",
      characters: "Chỉ dùng chữ, số, khoảng trắng, - và _. Tên không bắt đầu bằng dấu chấm.",
      long: "Hãy dùng tên ngắn hơn (tối đa 200 ký tự).",
      newExtension: "Tệp mới có đuôi .tex hoặc .bib. Hình ảnh và tệp định dạng thì tải lên.",
      keepExtension: "Hãy giữ nguyên phần đuôi của tên cũ.",
      taken: "Đã có tệp khác mang tên này.",
      insideItself: "Không chuyển thư mục vào chính nó được.",
      mainCharacters: "Tên tệp chính chỉ gồm chữ không dấu, số, - và _.",
    },
  },
  deleteFile: (name) => `Xoá ${name}?`,
  deleteFolder: (name, files) => `Xoá thư mục ${name} và ${files} tệp bên trong?`,
  deletedText: "Bạn có thể lấy lại văn bản trong công cụ Phiên bản.",
  deletedImages: "Hình ảnh và tệp định dạng thì không lấy lại được.",
  stillUsed: (files) =>
    `Vẫn đang được dùng trong ${files.join(", ")}. Bài có thể không biên dịch được cho đến khi bạn sửa chỗ đó.`,
  created: (path) => `Đã tạo ${path}`,
  includeHint: (command, mainFile) =>
    `Thêm ${command} vào ${mainFile}, ở chỗ bạn muốn phần này xuất hiện trong bài.`,
  copy: "Sao chép",
  renamed: (path) => `Đã đổi tên thành ${path}`,
  updateMentions: (count) =>
    `Còn ${count} chỗ trong bài dùng tên cũ. Hãy xem và duyệt thay đổi trong trình soạn thảo.`,
  mentionsDescription: (count) => `Ghi tên tệp mới vào ${count} chỗ`,
  deleted: (path) => `Đã xoá ${path}`,
  mainIsNow: (path) => `Bài giờ được biên dịch từ ${path}`,
  mainName: "Hãy đổi tên tệp này trước: tên tệp chính chỉ gồm chữ không dấu, số, - và _.",
  deletedByOther: (path) => `Có người vừa xoá ${path}, nên tệp chính được mở thay.`,
  missing: (path) => `${path} không còn trong dự án.`,
};

export const projectFilesCopy = (locale: UiLanguage) => (locale === "vi" ? VI : EN);
