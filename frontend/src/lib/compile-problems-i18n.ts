import type { CompileProblem, ProblemCode } from "@/lib/compile-problems";
import type { UiLanguage } from "@/lib/researcher-profile";

export type CompileProblemsCopy = {
  title: (errors: number, warnings: number) => string;
  /** The PDF was made in spite of errors: what is missing may not be obvious. */
  pdfWithErrors: string;
  /** The last compile failed; the PDF on screen is an older one. */
  stalePdf: string;
  showProblems: string;
  place: (file: string | null, line: number | null) => string;
  goTo: string;
  rawLog: string;
  noLog: string;
  close: string;
  loadPackage: (name: string) => string;
  didYouMean: (command: string) => string;
  hints: Record<Exclude<ProblemCode, "other">, (subject: string) => string>;
};

const EN: CompileProblemsCopy = {
  title: (errors, warnings) =>
    [
      errors ? `${errors} ${errors === 1 ? "error" : "errors"}` : "",
      warnings ? `${warnings} ${warnings === 1 ? "warning" : "warnings"}` : "",
    ]
      .filter(Boolean)
      .join(", ") || "Compile log",
  pdfWithErrors:
    "The PDF was made in spite of these errors, so parts of it may be missing or wrong.",
  stalePdf: "The last compile failed. This PDF is from the compile before it.",
  showProblems: "Show what went wrong",
  place: (file, line) => [file, line ? `line ${line}` : ""].filter(Boolean).join(", "),
  goTo: "Go to the line",
  rawLog: "Full compile log",
  noLog: "No log output.",
  close: "Close log",
  loadPackage: (name) => `Add \\usepackage{${name}} before \\begin{document}.`,
  didYouMean: (command) => `Did you mean \\${command}?`,
  hints: {
    undefinedCommand: (s) =>
      `LaTeX does not know ${s || "a command on this line"}. Check the spelling, or load the package that defines it.`,
    undefinedEnvironment: (s) =>
      `LaTeX does not know the “${s}” environment. Check the name, or load its package.`,
    mismatchedEnvironment: (s) =>
      `\\begin{${s}} is closed by a different \\end. Add \\end{${s}} or fix the name.`,
    missingMath: () =>
      "Something here only works in math mode. Put it between $ signs; in plain text write \\_ for an underscore and \\^{} for a caret.",
    unbalancedBraces: () =>
      "A brace has no partner. Count the { and } on this line and just above.",
    unfinishedArgument: () =>
      "An argument was never closed. Look for a missing } above this line; most arguments cannot contain a blank line.",
    missingPackageFile: (s) =>
      `The package or class “${s}” is not installed here. Check the name, or upload its .sty or .cls file.`,
    missingFile: (s) => `“${s}” is not in the project. Check the path, or upload the file.`,
    alignmentTab: () =>
      "There is an & outside a table, or a row with more & than columns. In plain text write \\&.",
    doubleScript: () => "Two superscripts or two subscripts in a row. Group them: x^{a^b}.",
    unicodeCharacter: (s) =>
      `The font set-up cannot print ${s || "this character"}. For Vietnamese, add \\usepackage[utf8]{vietnam}, or compile with XeLaTeX or LuaLaTeX.`,
    strayItem: () => "\\item only works inside a list such as itemize or enumerate.",
    alreadyDefined: (s) =>
      `\\${s.replace(/^\\/, "")} exists already. Use \\renewcommand, or choose another name.`,
    optionClash: (s) =>
      `“${s}” is loaded twice with different options. Keep one \\usepackage and give it every option.`,
    noLineToEnd: () =>
      "A \\\\ has no line to end. Leave a blank line to start a new paragraph instead.",
    missingBeginDocument: () => "There is text before \\begin{document}. Move it below.",
    undefinedReference: (s) =>
      `No \\label{${s}} exists in the paper, so the number prints as “??”.`,
    undefinedCitation: (s) => `“${s}” is not in the bibliography, so the citation prints as “?”.`,
    duplicateLabel: (s) =>
      `\\label{${s}} is used more than once; references may show the wrong number.`,
  },
};

const VI: CompileProblemsCopy = {
  title: (errors, warnings) =>
    [errors ? `${errors} lỗi` : "", warnings ? `${warnings} cảnh báo` : ""]
      .filter(Boolean)
      .join(", ") || "Log biên dịch",
  pdfWithErrors: "PDF vẫn được tạo dù có các lỗi này, nên có thể thiếu hoặc sai một số phần.",
  stalePdf: "Lần biên dịch gần nhất bị lỗi. PDF này là của lần trước đó.",
  showProblems: "Xem lỗi",
  place: (file, line) => [file, line ? `dòng ${line}` : ""].filter(Boolean).join(", "),
  goTo: "Đi tới dòng này",
  rawLog: "Log biên dịch đầy đủ",
  noLog: "Không có log.",
  close: "Đóng log",
  loadPackage: (name) => `Thêm \\usepackage{${name}} trước \\begin{document}.`,
  didYouMean: (command) => `Có phải bạn muốn viết \\${command}?`,
  hints: {
    undefinedCommand: (s) =>
      `LaTeX không biết ${s || "một lệnh ở dòng này"}. Kiểm tra chính tả, hoặc nạp gói định nghĩa lệnh đó.`,
    undefinedEnvironment: (s) =>
      `LaTeX không biết môi trường “${s}”. Kiểm tra tên, hoặc nạp gói của nó.`,
    mismatchedEnvironment: (s) =>
      `\\begin{${s}} được đóng bằng một \\end khác. Thêm \\end{${s}} hoặc sửa lại tên.`,
    missingMath: () =>
      "Chỗ này có thứ chỉ dùng được trong chế độ toán. Đặt nó giữa hai dấu $; trong văn bản thường, viết \\_ cho dấu gạch dưới và \\^{} cho dấu mũ.",
    unbalancedBraces: () => "Có dấu ngoặc nhọn bị lẻ. Đếm lại { và } ở dòng này và ngay phía trên.",
    unfinishedArgument: () =>
      "Có tham số chưa được đóng. Tìm dấu } bị thiếu phía trên dòng này; đa số tham số không được chứa dòng trống.",
    missingPackageFile: (s) =>
      `Gói hoặc class “${s}” chưa được cài ở đây. Kiểm tra tên, hoặc tải file .sty hay .cls lên.`,
    missingFile: (s) => `“${s}” không có trong dự án. Kiểm tra đường dẫn, hoặc tải file lên.`,
    alignmentTab: () =>
      "Có dấu & nằm ngoài bảng, hoặc một hàng có nhiều & hơn số cột. Trong văn bản thường, viết \\&.",
    doubleScript: () =>
      "Có hai chỉ số trên hoặc hai chỉ số dưới liền nhau. Gom chúng lại: x^{a^b}.",
    unicodeCharacter: (s) =>
      `Cấu hình font hiện tại không in được ${s || "ký tự này"}. Với tiếng Việt, thêm \\usepackage[utf8]{vietnam}, hoặc biên dịch bằng XeLaTeX hay LuaLaTeX.`,
    strayItem: () => "\\item chỉ dùng được trong danh sách như itemize hoặc enumerate.",
    alreadyDefined: (s) =>
      `\\${s.replace(/^\\/, "")} đã tồn tại. Dùng \\renewcommand, hoặc chọn tên khác.`,
    optionClash: (s) =>
      `“${s}” được nạp hai lần với tùy chọn khác nhau. Giữ một \\usepackage và gom mọi tùy chọn vào đó.`,
    noLineToEnd: () =>
      "Có \\\\ không có dòng nào để ngắt. Để một dòng trống nếu muốn sang đoạn mới.",
    missingBeginDocument: () => "Có nội dung nằm trước \\begin{document}. Chuyển nó xuống dưới.",
    undefinedReference: (s) => `Trong bài không có \\label{${s}}, nên số tham chiếu in ra là “??”.`,
    undefinedCitation: (s) =>
      `“${s}” không có trong danh mục tài liệu, nên trích dẫn in ra là “?”.`,
    duplicateLabel: (s) =>
      `\\label{${s}} được dùng nhiều hơn một lần; tham chiếu có thể hiện sai số.`,
  },
};

export function compileProblemsCopy(locale: UiLanguage): CompileProblemsCopy {
  return locale === "vi" ? VI : EN;
}

/** The explanation shown under a problem; null when only TeX's own message is known. */
export function problemHint(problem: CompileProblem, copy: CompileProblemsCopy): string | null {
  if (problem.code === "other") return null;
  const advice = problem.packageName
    ? copy.loadPackage(problem.packageName)
    : problem.didYouMean
      ? copy.didYouMean(problem.didYouMean)
      : "";
  return [copy.hints[problem.code](problem.subject), advice].filter(Boolean).join(" ");
}
