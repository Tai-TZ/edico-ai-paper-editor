import type { UiLanguage } from "@/lib/locale-store";

export type ToolText = {
  title: string;
  /** What it does, in words a newcomer understands. */
  text: string;
  /** Other words people type for it, separated by commas. Searched, never shown. */
  words: string;
};

const EN = {
  quickEdit: {
    title: "Edit the selected text with AI",
    text: "Make a passage shorter, clearer or better written, then accept or reject it.",
    words:
      "rewrite, rephrase, paraphrase, polish, improve, grammar, proofread, shorten, translate a passage, academic tone, quick edit",
  },
  editCommand: {
    title: "Ask Dico to edit the paper",
    text: "Describe the change in chat. The result waits for you to accept it.",
    words: "change a section, rewrite the introduction, rewrite the abstract, ai edit",
  },
  insertTable: {
    title: "Insert a table",
    text: "Paste cells from Excel, Google Sheets or a CSV file. Edico writes the LaTeX.",
    words: "make a table, spreadsheet, csv, tabular, rows and columns, booktabs, data",
  },
  insertImage: {
    title: "Insert an image",
    text: "Choose an image. Edico adds it to the project and writes the figure at the cursor.",
    words:
      "figure, insert picture, insert figure, add image, photo, paste image, screenshot, chart, diagram, logo, png, jpg, svg, includegraphics",
  },
  bold: {
    title: "Bold",
    text: "For the selected words, the word at the cursor, or what you type next.",
    words: "bold text, textbf, strong, make bold, formatting",
  },
  italic: {
    title: "Italic",
    text: "For the selected words, the word at the cursor, or what you type next.",
    words: "italic text, italics, textit, emph, emphasis, slanted, formatting",
  },
  commentOut: {
    title: "Leave these lines out, or put them back",
    text: "Puts % before the lines, so they stay in the file but not in the PDF.",
    words: "comment out, uncomment, percent sign, hide lines, disable, skip lines",
  },
  newFile: {
    title: "New file",
    text: "Add an empty .tex or .bib file, for example one for each chapter.",
    words: "create a file, blank file, new chapter, new section, split into files, bib file",
  },
  uploadFiles: {
    title: "Upload files",
    text: "Add images, .tex, .bib or style files to the project.",
    words: "add a file, attach, import files, cls, sty, bst, bib, eps",
  },
  findReplace: {
    title: "Find and replace",
    text: "Search every file of the project and replace what you find.",
    words: "search, look for a word, rename, replace all, change a word everywhere",
  },
  askDico: {
    title: "Ask Dico a question",
    text: "Get help with LaTeX, ideas or wording. The paper is not changed.",
    words: "assistant, explain, brainstorm, advice, equation, formula, math symbol, latex question",
  },
  versions: {
    title: "See earlier versions",
    text: "Save a named version, compare it with today's text, or bring it back.",
    words: "history, backup, restore an old version, revert, snapshot, checkpoint, compare",
  },
  save: {
    title: "Save",
    text: "Save every file of the project now.",
    words: "save now, keep, store",
  },
  undo: {
    title: "Undo",
    text: "Take back the last change in the text.",
    words: "go back, mistake",
  },
  redo: {
    title: "Redo",
    text: "Put back a change you undid.",
    words: "repeat, forward",
  },

  compile: {
    title: "Compile the paper",
    text: "Turn the LaTeX text into a PDF you can read.",
    words: "make a pdf, build, render, preview, see the result, run latex, pdflatex, xelatex",
  },
  showInPdf: {
    title: "Show this line in the PDF",
    text: "Go to the place in the PDF where the cursor's line is printed.",
    words:
      "synctex, find in pdf, jump to pdf, source to pdf, where is this printed, forward search",
  },
  fixCompile: {
    title: "Fix the compile error with AI",
    text: "Puts the error in the chat box so Dico can suggest a fix.",
    words:
      "latex error, does not compile, broken, failed, undefined control sequence, missing brace, debug, problem",
  },
  structure: {
    title: "Fix missing or misplaced sections",
    text: "What /structure found, with buttons to add or move a section.",
    words: "outline, imrad, headings, order of sections, reorder, skeleton, organize",
  },
  structureCommand: {
    title: "Check the structure",
    text: "Dico compares your sections with a standard paper (IMRAD).",
    words: "outline, missing section, order of sections, introduction methods results",
  },
  logic: {
    title: "Check the argument",
    text: "Finds claims without evidence and sections that contradict each other.",
    words: "logic audit, reasoning, weak claim, unsupported claim, contradiction, consistency",
  },
  logicQuick: {
    title: "Check the argument of the main sections",
    text: "Dico reads two or three sections and leaves comments. Nothing is changed.",
    words: "logic audit, quick scan, claims, evidence",
  },
  logicFull: {
    title: "Check the argument of the whole paper",
    text: "Dico reads up to 20 sections and leaves comments. This takes longer.",
    words: "logic audit, full scan, claims, evidence",
  },
  verifyCitations: {
    title: "Check that references are real",
    text: "Looks up every work you cite in public registries to catch invented ones.",
    words:
      "verify citations, fake references, made up, hallucinated, citation verification, does this source exist",
  },
  citationCommand: {
    title: "Check references from the chat",
    text: "Looks up every work you cite, started from the chat box.",
    words: "verify citations, bibliography",
  },
  citationRelevance: {
    title: "Check that sources support the text",
    text: "AI compares each source's abstract with the sentence that cites it.",
    words: "citation relevance, wrong citation, irrelevant source, does the source say this",
  },
  referenceHealth: {
    title: "Find retracted or outdated references",
    text: "Finds withdrawn papers and preprints that have since been published.",
    words: "reference health, retraction, withdrawn, old references, recent references, preprint",
  },
  comments: {
    title: "Read the comments",
    text: "Notes from the people who work on this paper with you.",
    words: "feedback, remarks, discussion, threads, supervisor comments",
  },
  commentSelection: {
    title: "Comment on the selected text",
    text: "Leave a note or a suggested wording for the others.",
    words: "annotate, add a comment, feedback, suggest a change, mention",
  },
  wordCount: {
    title: "Count the words",
    text: "Words, headings, figures and formulas in the main file.",
    words: "word count, how many words, how long, length, word limit, statistics",
  },

  askLiterature: {
    title: "Ask the literature",
    text: "Ask a question and get an answer with numbered sources.",
    words: "research question, what is known, evidence, answer with sources, what do papers say",
  },
  researchTopic: {
    title: "Research a topic in depth",
    text: "A report with sources. It can become your Related Work section.",
    words:
      "literature review, survey, deep research, write related work, background, state of the art",
  },
  relatedWork: {
    title: "Find related work",
    text: "Papers close to yours, and how much they overlap with it.",
    words:
      "find papers, similar papers, search papers, literature search, prior work, novelty, is my idea new, overlap",
  },
  citeSelection: {
    title: "Find a source for the selected sentence",
    text: "Papers that could support the sentence, ready to cite.",
    words: "cite this sentence, citation needed, support a claim",
  },
  topicGaps: {
    title: "Find gaps in the topic",
    text: "Counts which topics, and which pairs of topics, have few papers.",
    words:
      "research gap, topic idea, choose a topic, what to study, trend, landscape, open problem",
  },
  addReference: {
    title: "Add a reference",
    text: "Paste a DOI or an arXiv number or link. Edico fills in the rest.",
    words: "add a citation, cite a paper, doi, arxiv id, new source, bib entry",
  },
  importReferences: {
    title: "Import many references",
    text: "From Zotero, Mendeley or Google Scholar, an RIS file or a list of DOIs.",
    words: "bibtex, ris, endnote, doi list, reference manager, library, bulk, paste references",
  },
  formatReferences: {
    title: "Format the reference list",
    text: "Writes the list in IEEE, APA or Vancouver style.",
    words: "bibliography style, works cited, citation style, reference style, apa, ieee, vancouver",
  },

  whereToSubmit: {
    title: "Choose where to submit",
    text: "Journals and conferences that published papers like yours.",
    words: "which journal, venue, where can i publish, publisher, target journal, conference",
  },
  preflight: {
    title: "Check before you submit",
    text: "Catches broken references, missing statements and names left in a blind paper.",
    words:
      "preflight, checklist, submission check, ready to submit, anonymous, double blind, final check",
  },
  coverLetter: {
    title: "Prepare a cover letter",
    text: "The letter to the editor that goes with your paper, as text or a Word file.",
    words:
      "letter to the editor, submission letter, dear editor, cover note, covering letter, journal letter",
  },
  downloadPdf: {
    title: "Download the PDF",
    text: "Shows a score and what to fix first, then saves the file.",
    words: "export pdf, save pdf, score, print, get the pdf",
  },
  downloadSource: {
    title: "Download the LaTeX source",
    text: "A zip of the .tex, .bib and figures, as arXiv and journals ask for.",
    words: "zip, upload to arxiv, submit to arxiv, source files, tex files, overleaf, export",
  },
  downloadWord: {
    title: "Download a Word copy",
    text: "A .docx for people who comment in Word. The paper stays in LaTeX.",
    words: "docx, microsoft word, convert to word, export",
  },
  share: {
    title: "Share the paper",
    text: "Invite co-authors to edit or comment, or send a view-only link.",
    words: "invite my supervisor, coauthor, collaborate, team, link, permission, send",
  },
  aiStatement: {
    title: "State how AI was used",
    text: "A text saying how AI helped with this paper, for journals that ask.",
    words: "disclosure, declaration, chatgpt, generative ai, ai policy, ethics statement",
  },
  replyReviewers: {
    title: "Reply to reviewers",
    text: "Paste their comments and get a draft answer to each point.",
    words: "peer review, rebuttal, response letter, revision, referee, reviewer comments",
  },
  markedChanges: {
    title: "Show changes since a version",
    text: "A PDF or .tex file with the changes marked, for a revision.",
    words: "track changes, diff, latexdiff, marked copy, highlight changes, redline",
  },
  defense: {
    title: "Practice your defense",
    text: "A mock committee reads the paper and asks you questions.",
    words: "thesis defense, viva, rehearsal, mock exam, committee, presentation questions",
  },
  planDeadline: {
    title: "Plan from a deadline",
    text: "Pick the day you must submit. The days left are shared out over the steps.",
    words: "schedule, timeline, calendar, due date, time left, planning",
  },

  firstPaper: {
    title: "Learn to write a first paper",
    text: "Eight steps from a question to a published paper.",
    words: "beginner, new here, how to start, tutorial, basics, how to write a paper, help",
  },
  latexGuide: {
    title: "Read the LaTeX guide",
    text: "Which files to upload, how to start and how to preview.",
    words: "latex help, learn latex, supported files",
  },
  userGuide: {
    title: "Read the user guide",
    text: "What each part of Edico does, step by step.",
    words: "help, manual, documentation, instructions, how to use, support",
  },
  tour: {
    title: "Take the editor tour",
    text: "A short introduction to this screen.",
    words: "onboarding, welcome, first time, what is this, help",
  },
  theme: {
    title: "Switch between light and dark",
    text: "Changes the colors of the whole app.",
    words: "dark mode, light mode, night mode, theme, appearance, color",
  },
  language: {
    title: "Switch to Vietnamese (Tiếng Việt)",
    text: "Changes the language of the app, not of your paper.",
    words: "language, english, translate the interface",
  },
  lineWrap: {
    title: "Wrap long lines, or stop",
    text: "Wrapped lines continue on the next row instead of running off the side.",
    words:
      "word wrap, soft wrap, line wrap, wrapping, long lines, scroll sideways, horizontal scroll",
  },
  nextMisspelling: {
    title: "Go to the next misspelled word",
    text: "Shows what it may have been meant to be. English and Vietnamese.",
    words: "spelling, spell check, spellcheck, typo, misspelling, spelling mistake, orthography",
  },
  spelling: {
    title: "Turn the spelling check on or off",
    text: "Underlines misspelled English and Vietnamese words as you write.",
    words: "red underline, squiggle, dictionary, autocorrect, typos",
  },
  autoCompile: {
    title: "Turn auto-compile on or off",
    text: "Compiles by itself when you save or accept a change.",
    words: "automatic, auto preview, live preview",
  },
  profile: {
    title: "Open your profile",
    text: "Your field, citation style, AI model and auto-save.",
    words: "settings, preferences, account, options, name, affiliation, orcid",
  },
  plan: {
    title: "See plans and prices",
    text: "What the free plan includes and what Pro adds.",
    words: "price, upgrade, subscription, billing, payment, limit, quota",
  },
  projects: {
    title: "Open another project",
    text: "All your papers. You also start a new one there.",
    words:
      "new paper, new project, my papers, templates, import a word file, import a pdf, switch paper",
  },
} satisfies Record<string, ToolText>;

export type PaletteToolId = keyof typeof EN;

const VI: Record<PaletteToolId, ToolText> = {
  quickEdit: {
    title: "Sửa đoạn đang chọn bằng AI",
    text: "Viết gọn hơn, rõ hơn, đúng ngữ pháp hơn, rồi bạn chấp nhận hoặc từ chối.",
    words: "viết lại, diễn đạt lại, ngữ pháp, rút gọn, văn phong, sửa câu, dịch đoạn văn",
  },
  editCommand: {
    title: "Nhờ Dico sửa bài",
    text: "Tả thay đổi bạn muốn trong chat. Kết quả chờ bạn chấp nhận.",
    words: "sửa một phần, viết lại mở đầu, viết lại tóm tắt",
  },
  insertTable: {
    title: "Chèn bảng",
    text: "Dán các ô từ Excel, Google Sheets hoặc file CSV. Edico viết phần LaTeX.",
    words: "thêm bảng, tạo bảng, kẻ bảng, bảng số liệu, bảng tính",
  },
  insertImage: {
    title: "Chèn hình",
    text: "Chọn một hình. Edico thêm hình vào dự án và viết phần LaTeX tại con trỏ.",
    words: "ảnh, chèn ảnh, thêm ảnh, thêm hình, hình ảnh, dán ảnh, chụp màn hình, biểu đồ, sơ đồ",
  },
  bold: {
    title: "In đậm",
    text: "Cho chữ đang bôi đen, từ ở con trỏ, hoặc chữ bạn sắp gõ.",
    words: "chữ đậm, tô đậm, bôi đậm, làm đậm, textbf, định dạng chữ",
  },
  italic: {
    title: "In nghiêng",
    text: "Cho chữ đang bôi đen, từ ở con trỏ, hoặc chữ bạn sắp gõ.",
    words: "chữ nghiêng, làm nghiêng, textit, emph, nhấn mạnh, định dạng chữ",
  },
  commentOut: {
    title: "Tạm bỏ các dòng này, hoặc lấy lại",
    text: "Thêm % ở đầu dòng: dòng còn trong file nhưng không in ra PDF.",
    words: "ẩn dòng, chú thích dòng, bỏ dòng, tắt dòng, dấu phần trăm, comment out, uncomment",
  },
  newFile: {
    title: "Tạo tệp mới",
    text: "Thêm một tệp .tex hoặc .bib trống, ví dụ mỗi chương một tệp.",
    words: "tạo file mới, file trống, thêm chương, tách chương, chia bài thành nhiều file",
  },
  uploadFiles: {
    title: "Tải file lên",
    text: "Thêm hình, file .tex, .bib hoặc file định dạng vào dự án.",
    words: "thêm file, thêm tệp, tải tệp lên, đính kèm",
  },
  findReplace: {
    title: "Tìm và thay thế",
    text: "Tìm trong mọi file của dự án và thay chỗ tìm được.",
    words: "tìm kiếm, tìm một từ, đổi từ, thay hết, thay tất cả",
  },
  askDico: {
    title: "Hỏi Dico",
    text: "Hỏi về LaTeX, ý tưởng hay cách viết. Bài của bạn không bị sửa.",
    words:
      "trò chuyện, trợ lý, giải thích, gợi ý, tư vấn, hỏi đáp, công thức, phương trình, ký hiệu toán",
  },
  versions: {
    title: "Xem các phiên bản cũ",
    text: "Lưu một bản có tên, so với bài hiện tại hoặc khôi phục.",
    words: "lịch sử, sao lưu, khôi phục bản cũ, bản trước, quay lại bản cũ, so sánh bản",
  },
  save: {
    title: "Lưu",
    text: "Lưu mọi file của dự án ngay bây giờ.",
    words: "lưu bài, lưu lại, ghi lại",
  },
  undo: {
    title: "Hoàn tác",
    text: "Bỏ thay đổi vừa rồi trong bài.",
    words: "quay lại, lùi lại, bấm nhầm",
  },
  redo: {
    title: "Làm lại",
    text: "Lấy lại thay đổi vừa hoàn tác.",
    words: "tiến tới, lặp lại",
  },

  compile: {
    title: "Biên dịch bài",
    text: "Biến phần chữ LaTeX thành file PDF để đọc.",
    words: "tạo pdf, dựng pdf, xem trước, xem kết quả, chạy latex",
  },
  showInPdf: {
    title: "Xem dòng này trong PDF",
    text: "Tới đúng chỗ trong PDF in ra dòng con trỏ đang đứng.",
    words: "synctex, tìm trong pdf, nhảy tới pdf, từ mã nguồn sang pdf, dòng này nằm đâu",
  },
  fixCompile: {
    title: "Sửa lỗi biên dịch bằng AI",
    text: "Đưa lỗi vào ô chat để Dico gợi ý cách sửa.",
    words: "lỗi, lỗi latex, báo lỗi, không biên dịch được, hỏng, gỡ lỗi",
  },
  structure: {
    title: "Sửa phần thiếu hoặc sai thứ tự",
    text: "Kết quả của /structure, có nút thêm hoặc dời một phần.",
    words: "cấu trúc, dàn ý, bố cục, imrad, đề mục, thứ tự các phần, sắp xếp lại, khung bài",
  },
  structureCommand: {
    title: "Kiểm tra cấu trúc",
    text: "Dico so các phần của bài với khung bài báo chuẩn (IMRAD).",
    words: "dàn ý, bố cục, thiếu phần, thứ tự các phần, khung bài",
  },
  logic: {
    title: "Kiểm tra lập luận",
    text: "Tìm luận điểm thiếu bằng chứng và những phần mâu thuẫn nhau.",
    words: "kiểm tra logic, lý lẽ, luận điểm yếu, mâu thuẫn, nhất quán",
  },
  logicQuick: {
    title: "Kiểm tra lập luận các phần chính",
    text: "Dico đọc hai hoặc ba phần rồi để lại nhận xét, không sửa bài.",
    words: "kiểm tra logic nhanh, luận điểm, bằng chứng",
  },
  logicFull: {
    title: "Kiểm tra lập luận cả bài",
    text: "Dico đọc tối đa 20 phần rồi để lại nhận xét. Mất nhiều thời gian hơn.",
    words: "kiểm tra logic toàn bài, luận điểm, bằng chứng",
  },
  verifyCitations: {
    title: "Kiểm tra trích dẫn có thật",
    text: "Tra từng tài liệu bạn trích trong cơ sở dữ liệu công khai để bắt nguồn bịa.",
    words: "xác minh trích dẫn, trích dẫn giả, nguồn bịa, nguồn ảo, tài liệu không tồn tại",
  },
  citationCommand: {
    title: "Kiểm tra trích dẫn từ ô chat",
    text: "Tra từng tài liệu bạn trích, gọi từ ô chat.",
    words: "xác minh trích dẫn",
  },
  citationRelevance: {
    title: "Kiểm tra nguồn có khớp câu trích",
    text: "AI so tóm tắt của từng nguồn với câu trích nguồn đó.",
    words: "độ liên quan của trích dẫn, trích sai, trích nhầm, nguồn không liên quan",
  },
  referenceHealth: {
    title: "Tìm tài liệu bị rút hoặc đã cũ",
    text: "Tìm bài đã bị rút và bản preprint nay đã xuất bản chính thức.",
    words:
      "bài bị rút, rút lại, tài liệu cũ, tài liệu mới, preprint, chất lượng tài liệu tham khảo",
  },
  comments: {
    title: "Xem bình luận",
    text: "Góp ý của những người cùng làm bài này.",
    words: "nhận xét, góp ý, phản hồi, trao đổi, ghi chú của thầy cô",
  },
  commentSelection: {
    title: "Bình luận đoạn đang chọn",
    text: "Để lại ghi chú hoặc câu đề xuất cho người cùng làm bài.",
    words: "ghi chú, thêm bình luận, góp ý, đề xuất sửa, nhắc tên",
  },
  wordCount: {
    title: "Đếm số từ",
    text: "Số từ, đề mục, hình và công thức trong file chính.",
    words: "đếm chữ, bao nhiêu từ, số chữ, độ dài, giới hạn từ, thống kê",
  },

  askLiterature: {
    title: "Hỏi các bài nghiên cứu",
    text: "Đặt câu hỏi và nhận câu trả lời có đánh số nguồn.",
    words: "câu hỏi nghiên cứu, bằng chứng, câu trả lời có nguồn, nghiên cứu nói gì",
  },
  researchTopic: {
    title: "Nghiên cứu sâu một chủ đề",
    text: "Báo cáo có nguồn, dùng được để viết phần Related Work.",
    words: "tổng quan tài liệu, tổng quan nghiên cứu, khảo sát, cơ sở lý thuyết, viết related work",
  },
  relatedWork: {
    title: "Tìm nghiên cứu liên quan",
    text: "Các bài gần với bài của bạn và mức độ trùng ý.",
    words:
      "tìm bài báo, tìm tài liệu, bài tương tự, nghiên cứu trước, trùng đề tài, tính mới, related work",
  },
  citeSelection: {
    title: "Tìm nguồn cho câu đang chọn",
    text: "Các bài có thể làm nguồn cho câu đó, sẵn để trích dẫn.",
    words: "trích dẫn câu này, cần dẫn nguồn, tìm nguồn",
  },
  topicGaps: {
    title: "Tìm khoảng trống nghiên cứu",
    text: "Đếm xem chủ đề và cặp chủ đề nào còn ít bài.",
    words: "chọn đề tài, ý tưởng đề tài, hướng nghiên cứu, xu hướng, đề tài mới",
  },
  addReference: {
    title: "Thêm tài liệu tham khảo",
    text: "Dán DOI, số hoặc link arXiv. Edico điền phần còn lại.",
    words: "trích dẫn, thêm trích dẫn, trích dẫn bài báo, thêm nguồn, doi, arxiv",
  },
  importReferences: {
    title: "Nhập nhiều tài liệu cùng lúc",
    text: "Từ Zotero, Mendeley, Google Scholar, file RIS hoặc danh sách DOI.",
    words:
      "nhập tài liệu tham khảo, thư viện, bibtex, ris, endnote, danh sách doi, dán tài liệu tham khảo",
  },
  formatReferences: {
    title: "Định dạng danh sách tài liệu tham khảo",
    text: "Viết danh sách theo kiểu IEEE, APA hoặc Vancouver.",
    words: "định dạng tài liệu tham khảo, kiểu trích dẫn, danh mục tài liệu, apa, ieee, vancouver",
  },

  whereToSubmit: {
    title: "Chọn nơi nộp bài",
    text: "Tạp chí và hội nghị đã đăng các bài gần với bài của bạn.",
    words: "nộp ở đâu, tạp chí, hội nghị, hội thảo, đăng bài, công bố, gửi bài",
  },
  preflight: {
    title: "Kiểm tra trước khi nộp",
    text: "Bắt tham chiếu hỏng, khai báo còn thiếu và tên bị lộ trong bài ẩn danh.",
    words: "preflight, soát lại, danh sách kiểm tra, ẩn danh, phản biện kín, sẵn sàng nộp",
  },
  coverLetter: {
    title: "Soạn thư gửi tòa soạn",
    text: "Lá thư cho biên tập viên gửi kèm bài, chép được hoặc tải thành file Word.",
    words: "cover letter, thư cho biên tập, thư ngỏ, thư nộp bài, thư giới thiệu bài, dear editor",
  },
  downloadPdf: {
    title: "Tải PDF về",
    text: "Xem điểm và chỗ nên sửa trước, rồi lưu file.",
    words: "tải xuống, xuất pdf, lưu pdf, chấm điểm, in bài",
  },
  downloadSource: {
    title: "Tải mã nguồn LaTeX",
    text: "File zip gồm .tex, .bib và hình, như arXiv và các tạp chí yêu cầu.",
    words: "tải file zip, nộp arxiv, đưa lên arxiv, file tex, xuất mã nguồn, overleaf",
  },
  downloadWord: {
    title: "Tải bản Word",
    text: "File .docx cho người góp ý bằng Word. Bài gốc vẫn là LaTeX.",
    words: "docx, chuyển sang word, xuất word",
  },
  share: {
    title: "Chia sẻ bài",
    text: "Mời đồng tác giả cùng sửa hoặc góp ý, hay gửi link chỉ xem.",
    words: "mời đồng tác giả, mời giảng viên, thầy cô, cùng viết, nhóm, gửi link, phân quyền",
  },
  aiStatement: {
    title: "Khai báo việc dùng AI",
    text: "Đoạn văn nói AI đã giúp gì trong bài, cho tạp chí có yêu cầu.",
    words: "khai báo ai, chatgpt, công khai dùng ai, chính sách ai",
  },
  replyReviewers: {
    title: "Trả lời phản biện",
    text: "Dán nhận xét của họ và nhận bản nháp trả lời từng ý.",
    words: "người phản biện, reviewer, thư phản hồi, sửa theo phản biện, bình duyệt",
  },
  markedChanges: {
    title: "Đánh dấu thay đổi so với bản cũ",
    text: "File PDF hoặc .tex có tô các chỗ đã sửa, để nộp lại.",
    words: "tô chỗ sửa, latexdiff, bản có đánh dấu, track changes, nộp lại",
  },
  defense: {
    title: "Tập bảo vệ trước hội đồng",
    text: "Hội đồng giả lập đọc bài và đặt câu hỏi cho bạn.",
    words: "phản biện, bảo vệ luận văn, bảo vệ khóa luận, câu hỏi hội đồng, thuyết trình",
  },
  planDeadline: {
    title: "Lập kế hoạch từ hạn nộp",
    text: "Chọn ngày phải nộp. Số ngày còn lại được chia cho từng bước.",
    words: "deadline, lịch làm việc, tiến độ, thời gian còn lại, lên kế hoạch",
  },

  firstPaper: {
    title: "Học viết bài báo đầu tiên",
    text: "Tám bước từ một câu hỏi đến bài được đăng.",
    words:
      "người mới, bắt đầu từ đâu, chưa biết gì, cách viết bài báo, nhập môn, hướng dẫn, trợ giúp",
  },
  latexGuide: {
    title: "Đọc hướng dẫn LaTeX",
    text: "Cần tải file nào, bắt đầu ra sao và xem trước thế nào.",
    words: "học latex, trợ giúp latex, file hỗ trợ",
  },
  userGuide: {
    title: "Đọc hướng dẫn sử dụng",
    text: "Từng phần của Edico làm gì, theo từng bước.",
    words: "trợ giúp, cách dùng, hỗ trợ",
  },
  tour: {
    title: "Xem giới thiệu màn hình này",
    text: "Vài bước ngắn để làm quen với trình soạn thảo.",
    words: "làm quen, lần đầu, chào mừng, trợ giúp",
  },
  theme: {
    title: "Đổi giao diện sáng hoặc tối",
    text: "Đổi màu của cả ứng dụng.",
    words: "chế độ tối, chế độ sáng, nền tối, nền đen, ban đêm, màu sắc",
  },
  language: {
    title: "Đổi sang tiếng Anh (English)",
    text: "Đổi ngôn ngữ của ứng dụng, không đổi ngôn ngữ của bài.",
    words: "ngôn ngữ, giao diện tiếng anh, tiếng việt",
  },
  lineWrap: {
    title: "Bật hoặc tắt tự xuống dòng",
    text: "Khi bật, dòng dài nối tiếp ở hàng dưới, không phải cuộn ngang để đọc.",
    words: "ngắt dòng, xuống hàng, dòng dài, tràn dòng, cuộn ngang, word wrap",
  },
  nextMisspelling: {
    title: "Đến từ sai chính tả kế tiếp",
    text: "Kèm gợi ý từ đúng, cho cả tiếng Anh và tiếng Việt.",
    words: "chính tả, soát lỗi, kiểm tra chính tả, lỗi gõ, gõ sai, viết sai",
  },
  spelling: {
    title: "Bật hoặc tắt kiểm tra chính tả",
    text: "Gạch chân từ tiếng Anh và tiếng Việt viết sai trong lúc bạn viết.",
    words: "gạch đỏ, gạch chân đỏ, từ điển, tự sửa",
  },
  autoCompile: {
    title: "Bật hoặc tắt tự biên dịch",
    text: "Tự biên dịch khi bạn lưu hoặc chấp nhận một thay đổi.",
    words: "tự động biên dịch, xem trước tự động",
  },
  profile: {
    title: "Mở hồ sơ của bạn",
    text: "Ngành, kiểu trích dẫn, mô hình AI và tự lưu.",
    words: "cài đặt, tùy chọn, thiết lập, tài khoản, nơi công tác",
  },
  plan: {
    title: "Xem các gói và giá",
    text: "Gói miễn phí có gì và gói Pro thêm gì.",
    words: "nâng cấp, thanh toán, hạn mức, gói pro, hết lượt",
  },
  projects: {
    title: "Mở dự án khác",
    text: "Tất cả bài của bạn, cũng là nơi tạo bài mới.",
    words: "bài mới, tạo dự án, danh sách bài, mẫu, nhập file word, nhập file pdf, đổi bài",
  },
};

export function paletteToolText(locale: UiLanguage): Record<PaletteToolId, ToolText> {
  return locale === "vi" ? VI : EN;
}

/** Everything the list says besides the tools themselves. */
const LIST_EN = {
  blocks: {
    recent: "Used lately",
    next: "Good next steps",
    write: "Write",
    check: "Check",
    find: "Find literature",
    submit: "Submit",
    learn: "Learn and set up",
    commands: "Chat commands",
    tools: "Tools",
    sections: "Sections",
    files: "Files",
  },
  /** Why these next steps. */
  stages: {
    error: "The last compile stopped at an error.",
    selection: "For the text you selected.",
    blank: "This paper has little text yet.",
    uncited: "This paper cites nothing yet.",
    uncompiled: "This paper has no PDF yet.",
    draft: "Worth doing before you submit.",
  },
  /** Why a tool cannot be used now, and what to do about it. */
  needs: {
    edit: "Your role on this paper cannot change it.",
    source: "Open a .tex file first.",
    caret: "First put the cursor in the text, where it should go.",
    selection: "Select some text in the paper first.",
    model: "This server has no AI model set up.",
    compileError: "The last compile left no error to fix.",
    undo: "There is nothing to undo.",
    redo: "There is nothing to redo.",
    pdf: "Compile the paper first.",
    shared: "Invite someone to this paper first.",
    comment: "Your role on this paper can read, not comment.",
  },
  places: {
    toolbar: "Toolbar",
    editor: "Editor",
    preview: "PDF preview",
    files: "Files",
    header: "Top bar",
    page: "Page",
    newTab: "New tab",
  },
  listLabel: "Tools, sections and files",
  line: (line: number) => `line ${line}`,
  showAll: (count: number) => `Show all ${count} tools`,
  closest: "No exact match. These come closest.",
  nothing: "No tool, section or file has that name.",
  searchPaper: (query: string) => `Find “${query}” in the paper`,
  searchPaperText: "Looks through every file of the project.",
  askDico: (query: string) => `Ask Dico about “${query}”`,
  askDicoText: "Writes it in the chat box. You send it.",
  results: (count: number) => (count === 1 ? "1 result" : `${count} results`),
  lineWrap: (on: boolean): string => (on ? "Long lines wrap." : "Long lines no longer wrap."),
  autoCompile: (on: boolean): string => (on ? "Auto compile is on." : "Auto compile is off."),
};

export type PaletteListCopy = typeof LIST_EN;

const LIST_VI: PaletteListCopy = {
  blocks: {
    recent: "Vừa dùng",
    next: "Nên làm tiếp",
    write: "Viết",
    check: "Kiểm tra",
    find: "Tìm tài liệu",
    submit: "Nộp bài",
    learn: "Học và cài đặt",
    commands: "Lệnh trong ô chat",
    tools: "Công cụ",
    sections: "Đề mục",
    files: "File",
  },
  stages: {
    error: "Lần biên dịch gần nhất dừng vì lỗi.",
    selection: "Cho đoạn bạn đang chọn.",
    blank: "Bài này còn ít chữ.",
    uncited: "Bài này chưa trích dẫn tài liệu nào.",
    uncompiled: "Bài này chưa có PDF.",
    draft: "Nên làm trước khi nộp bài.",
  },
  needs: {
    edit: "Vai trò của bạn trong bài này không được sửa bài.",
    source: "Hãy mở một file .tex trước.",
    caret: "Hãy đặt con trỏ vào chỗ muốn chèn trong bài trước.",
    selection: "Hãy bôi đen một đoạn trong bài trước.",
    model: "Máy chủ này chưa cài mô hình AI.",
    compileError: "Lần biên dịch gần nhất không có lỗi cần sửa.",
    undo: "Không có gì để hoàn tác.",
    redo: "Không có gì để làm lại.",
    pdf: "Hãy biên dịch bài trước.",
    shared: "Hãy mời người khác vào bài này trước.",
    comment: "Vai trò của bạn chỉ được đọc, không được bình luận.",
  },
  places: {
    toolbar: "Thanh công cụ",
    editor: "Trình soạn thảo",
    preview: "Bản xem PDF",
    files: "File",
    header: "Thanh trên cùng",
    page: "Trang",
    newTab: "Tab mới",
  },
  listLabel: "Công cụ, đề mục và file",
  line: (line) => `dòng ${line}`,
  showAll: (count) => `Xem cả ${count} công cụ`,
  closest: "Không có mục khớp hẳn. Đây là những mục gần nhất.",
  nothing: "Không có công cụ, đề mục hay file nào tên như vậy.",
  searchPaper: (query) => `Tìm “${query}” trong bài`,
  searchPaperText: "Tìm trong mọi file của dự án.",
  askDico: (query) => `Hỏi Dico về “${query}”`,
  askDicoText: "Ghi sẵn vào ô chat, bạn tự bấm gửi.",
  results: (count) => `${count} kết quả`,
  lineWrap: (on) => (on ? "Đã bật tự xuống dòng." : "Đã tắt tự xuống dòng."),
  autoCompile: (on) => (on ? "Đã bật tự biên dịch." : "Đã tắt tự biên dịch."),
};

export function paletteListCopy(locale: UiLanguage): PaletteListCopy {
  return locale === "vi" ? LIST_VI : LIST_EN;
}
