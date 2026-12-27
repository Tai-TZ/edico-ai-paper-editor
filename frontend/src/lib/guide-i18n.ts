import type { UiLanguage } from "@/lib/researcher-profile";

export type GuideDemoId =
  "projects" | "editor" | "chat" | "compile" | "defense" | "account" | "slash" | "tools" | "score";

export type GuideStep = {
  id: GuideDemoId;
  step: string;
  title: string;
  description: string;
  bullets?: string[];
};

export type GuideDemoLabels = {
  projectsChrome: string;
  newBtn: string;
  editorChrome: string;
  files: string;
  source: string;
  preview: string;
  compileChrome: string;
  compileBtn: string;
  compiling: string;
  defenseChrome: string;
  council: string;
  accountChrome: string;
  plan: string;
  profile: string;
  slashChrome: string;
  slashInput: string;
  slashMenuLogic: string;
  slashMenuLogicFull: string;
  slashMenuEdit: string;
  toolsChrome: string;
  toolsTabInfo: string;
  toolsTabStructure: string;
  toolsTabLogic: string;
  toolsTabCitations: string;
  toolsTabVersions: string;
  toolsAutoCompile: string;
  scoreChrome: string;
  scoreOverall: string;
  scoreStructure: string;
  scoreLogic: string;
  scoreCitations: string;
  scorePeerReview: string;
};

export type GuideSection = {
  title: string;
  lede: string;
  steps: GuideStep[];
};

export type GuidePageContent = {
  title: string;
  lede: string;
  demo: GuideDemoLabels;
  intro: GuideSection;
  editor: GuideSection;
  onboarding: {
    title: string;
    lede: string;
    stepOf: (current: number, total: number) => string;
    prev: string;
    next: string;
    done: string;
    skip: string;
    fullGuide: string;
  };
  cta: string;
};

const EN: GuidePageContent = {
  title: "User Guide",
  lede: "Start with the six-step tour, then dive into slash commands, Tools, compile, scoring, and defense rehearsal.",
  demo: {
    projectsChrome: "Your Projects",
    newBtn: "+ New",
    editorChrome: "main.tex",
    files: "Files",
    source: "LaTeX",
    preview: "PDF",
    compileChrome: "Compile & export",
    compileBtn: "Compile",
    compiling: "Building PDF…",
    defenseChrome: "Defense rehearsal",
    council: "Review council",
    accountChrome: "Workspace sidebar",
    plan: "Plan",
    profile: "Profile",
    slashChrome: "Dico chat, slash commands",
    slashInput: "/logic",
    slashMenuLogic: "/logic: quick claim–evidence scan",
    slashMenuLogicFull: "/logic full: full manuscript scan",
    slashMenuEdit: "/edit: change a section",
    toolsChrome: "Tools panel",
    toolsTabInfo: "Info",
    toolsTabStructure: "Structure",
    toolsTabLogic: "Logic",
    toolsTabCitations: "Citations",
    toolsTabVersions: "Versions",
    toolsAutoCompile: "Auto-compile on save",
    scoreChrome: "Publication readiness",
    scoreOverall: "Overall",
    scoreStructure: "Structure",
    scoreLogic: "Logic",
    scoreCitations: "Citations",
    scorePeerReview: "Peer review",
  },
  intro: {
    title: "Getting started",
    lede: "Six steps to use Edico: Projects, the editor desk, and the workspace sidebar.",
    steps: [
      {
        id: "projects",
        step: "01",
        title: "Create or import a project",
        description:
          "Open Projects from the sidebar. Use + New to start a blank or sample IEEEtran IMRaD manuscript, or import an Overleaf ZIP or project folder. Click a row to open the editor.",
      },
      {
        id: "editor",
        step: "02",
        title: "Edit in the desk layout",
        description:
          "The file tree is on the left: its New file button adds a section or a reference list, and the menu on each file renames, moves or deletes it. The LaTeX source is in the center, the PDF on the right after Compile, and the Dico chat below the source. To add a figure, paste an image into the source or drop it on the line where it should go: Edico writes the LaTeX, and you write the caption.",
      },
      {
        id: "chat",
        step: "03",
        title: "Chat with Dico, then accept or refuse",
        description:
          "Ask Dico to polish style, check citations, or review logic. Each edit is shown first and reaches the paper only when you accept it.",
      },
      {
        id: "compile",
        step: "04",
        title: "Compile PDF & export",
        description:
          "Click Compile in the toolbar to build a PDF preview. Export opens the publication-readiness score and PDF download.",
      },
      {
        id: "defense",
        step: "05",
        title: "Defense rehearsal",
        description:
          "From a project row (graduation cap) or the editor toolbar, open Defense to practice a mock viva. Your paper PDF appears beside the council chat.",
      },
      {
        id: "account",
        step: "06",
        title: "Profile & plan",
        description:
          "Profile: name, affiliation, research field, and LLM preferences. Plan: view quota and upgrade to Pro. Language and theme toggles live in the sidebar footer.",
      },
    ],
  },
  editor: {
    title: "Editor in depth",
    lede: "Slash commands, the Tools drawer, compile workflow, publication score, and the defense council agent.",
    steps: [
      {
        id: "slash",
        step: "01",
        title: "Slash commands in chat",
        description:
          "In the Dico chat box, type / to open the command palette. Pick a command or keep typing to filter, e.g. /logic full, /edit shorten the abstract.",
        bullets: [
          "/logic: quick claim–evidence scan on 2–3 IMRAD sections (Gemini 2.5 Flash)",
          "/logic full: full manuscript scan (Gemini 3.5 Flash, up to 20 sections, Tools → Logic)",
          "/structure: IMRAD outline check; results also appear in Tools → Structure",
          "/citation: match \\cite{...} keys to your bibliography",
          "/edit <instruction>: targeted rewrite; highlight LaTeX first to scope the edit",
          "/chat: Q&A only; does not modify the manuscript",
        ],
      },
      {
        id: "tools",
        step: "02",
        title: "Tools panel",
        description:
          "Open Tools from the editor toolbar (wrench icon). Five tabs keep project stats, structure hints, logic audit, citations, and AI revision history in one place.",
        bullets: [
          "Info: word/figure/math counts, auto-compile toggle, link to researcher profile",
          "Structure: missing or reordered IMRAD sections; jump to source or ask Dico to fix",
          "Logic: run Quick audit, track progress, jump to flagged lines, ask Dico per issue",
          "Citations: verify keys against metadata; fix one key or ask Dico to fix all gaps",
          "Versions: accepted/refused AI edits with diff stats and timestamps",
          "Typing: Ctrl+B is bold, Ctrl+I italic, and Ctrl+/ leaves lines out of the PDF (Command on a Mac). Enter adds the next \\item of a list, and Tab indents",
          "Misspelled English and Vietnamese words are underlined in red. Click one for corrections, or press Ctrl+' (Command on a Mac) to go to the next. The check runs in your browser",
          "Long lines wrap in the editor. To keep each line on one row, click Line wrap at the bottom or press Alt+Z (Option+Z on a Mac)",
          "Cannot find something? Press Alt+/ (Option+/ on a Mac) or the compass button at the top, then type what you want to do",
        ],
      },
      {
        id: "compile",
        step: "03",
        title: "Compile & PDF preview",
        description:
          "Compile builds your manuscript on the server (TeX Live). The PDF panel updates when the build succeeds; enable auto-compile in Tools → Info to rebuild after each save.",
        bullets: [
          "Toolbar Compile: full PDF build; status and log appear in the preview header",
          "From the PDF to the source: double-click a word to open its LaTeX line. The other way: Alt+. (Option+. on a Mac) shows the cursor's line in the PDF",
          "Compiler auto-detect: pdflatex or xelatex from your preamble",
          "Find in PDF: search text inside the preview panel",
          "Export: download PDF; if no fresh build exists you are prompted to compile first",
        ],
      },
      {
        id: "score",
        step: "04",
        title: "Publication readiness score",
        description:
          "Export or the Score button opens a gate that scores your manuscript before download. An agent skim may run when enabled. Wait for the audit animation to finish.",
        bullets: [
          "Overall ring: 0–100 with grade band (green / amber / red)",
          "Structure: IMRAD completeness and section fill",
          "Logic: uses your latest logic audit when available",
          "Citations: verified vs missing bibliography keys",
          "Peer review: optional agent dimension when audit completes",
          "Placeholder/template manuscripts score low until real research content replaces sample text",
        ],
      },
      {
        id: "defense",
        step: "05",
        title: "Defense council agent",
        description:
          "Defense opens a split view: council chat on one side, your compiled paper PDF on the other. The agent plays examiners. Ask follow-ups, cite passages, or restart the session.",
        bullets: [
          "Start session: proactive opening questions from the council, or type your own",
          "PDF sync: Refresh paper pulls the latest compile from the editor",
          "Turn quota: Free and Pro plans have daily limits; timer shows next reset",
          "Stop / send: interrupt a long reply or continue the dialogue",
          "Resume: return to a previous defense thread or start fresh",
          "Mobile: switch between Council and PDF tabs",
        ],
      },
    ],
  },
  onboarding: {
    title: "Editor tour",
    lede: "Five quick steps for slash commands, Tools, compile, scoring, and defense rehearsal.",
    stepOf: (current, total) => `Step ${current} of ${total}`,
    prev: "Back",
    next: "Next",
    done: "Start editing",
    skip: "Skip tour",
    fullGuide: "Open full guide",
  },
  cta: "Go to your projects",
};

const VI: GuidePageContent = {
  title: "Hướng dẫn sử dụng",
  lede: "Bắt đầu với tour sáu bước, sau đó đi sâu lệnh slash, Tools, biên dịch, chấm điểm và luyện phản biện.",
  demo: {
    projectsChrome: "Dự án của bạn",
    newBtn: "+ Mới",
    editorChrome: "main.tex",
    files: "File",
    source: "LaTeX",
    preview: "PDF",
    compileChrome: "Biên dịch & xuất",
    compileBtn: "Biên dịch",
    compiling: "Đang tạo PDF…",
    defenseChrome: "Luyện phản biện",
    council: "Hội đồng",
    accountChrome: "Sidebar workspace",
    plan: "Gói",
    profile: "Hồ sơ",
    slashChrome: "Chat Dico, lệnh slash",
    slashInput: "/logic",
    slashMenuLogic: "/logic: quét nhanh claim–evidence",
    slashMenuLogicFull: "/logic full: quét toàn bộ bài",
    slashMenuEdit: "/edit: sửa một phần cụ thể",
    toolsChrome: "Panel Tools",
    toolsTabInfo: "Thông tin",
    toolsTabStructure: "Cấu trúc",
    toolsTabLogic: "Logic",
    toolsTabCitations: "Trích dẫn",
    toolsTabVersions: "Phiên bản",
    toolsAutoCompile: "Tự biên dịch khi lưu",
    scoreChrome: "Sẵn sàng xuất bản",
    scoreOverall: "Tổng",
    scoreStructure: "Cấu trúc",
    scoreLogic: "Logic",
    scoreCitations: "Trích dẫn",
    scorePeerReview: "Phản biện",
  },
  intro: {
    title: "Bắt đầu",
    lede: "Sáu bước dùng Edico: Dự án, bàn editor và sidebar workspace.",
    steps: [
      {
        id: "projects",
        step: "01",
        title: "Tạo hoặc nhập dự án",
        description:
          "Mở Dự án từ sidebar. Dùng + Mới để tạo bản thảo IEEEtran IMRaD trống hoặc mẫu, hoặc nhập ZIP Overleaf / thư mục dự án. Click tên dự án để mở editor.",
      },
      {
        id: "editor",
        step: "02",
        title: "Biên tập trên bàn làm việc",
        description:
          "Cây tệp ở bên trái: nút Tạo tệp mới thêm một phần hoặc danh sách tài liệu tham khảo, còn menu ở mỗi tệp để đổi tên, chuyển chỗ hoặc xoá. Nguồn LaTeX ở giữa, PDF ở bên phải sau khi Biên dịch, và khung chat Dico nằm dưới phần nguồn. Muốn thêm hình, dán ảnh vào phần nguồn hoặc thả ảnh vào dòng muốn đặt: Edico viết phần LaTeX, bạn viết chú thích.",
      },
      {
        id: "chat",
        step: "03",
        title: "Chat với Dico, rồi chấp nhận hoặc từ chối",
        description:
          "Nhờ Dico chỉnh văn phong, kiểm tra trích dẫn hoặc logic. Mỗi chỗ sửa hiện ra để bạn xem, chỉ vào bài khi bạn chấp nhận.",
      },
      {
        id: "compile",
        step: "04",
        title: "Biên dịch PDF & xuất bản",
        description:
          "Nhấn Biên dịch trên toolbar để tạo PDF. Xuất mở điểm sẵn sàng xuất bản và tải PDF.",
      },
      {
        id: "defense",
        step: "05",
        title: "Luyện phản biện",
        description:
          "Từ dòng dự án (icon mũ tốt nghiệp) hoặc toolbar editor, mở Bảo vệ để luyện viva giả. PDF bài báo hiện cạnh chat hội đồng.",
      },
      {
        id: "account",
        step: "06",
        title: "Hồ sơ & gói",
        description:
          "Hồ sơ: tên, đơn vị, lĩnh vực, tùy chọn LLM. Gói: xem quota và nâng cấp Pro. Chuyển ngôn ngữ và giao diện ở footer sidebar.",
      },
    ],
  },
  editor: {
    title: "Editor chi tiết",
    lede: "Lệnh slash, drawer Tools, quy trình biên dịch, chấm điểm xuất bản và agent hội đồng phản biện.",
    steps: [
      {
        id: "slash",
        step: "01",
        title: "Lệnh nhanh slash (/) trong chat",
        description:
          "Trong ô chat Dico, gõ / để mở bảng lệnh. Chọn lệnh hoặc gõ tiếp để lọc, ví dụ /logic full, /edit rút gọn abstract.",
        bullets: [
          "/logic: quét nhanh claim–evidence 2–3 phần IMRAD (Gemini 2.5 Flash)",
          "/logic full: quét toàn bộ bài (Gemini 3.5 Flash, tối đa 20 section, Tools → Logic)",
          "/structure: kiểm tra outline IMRAD; kết quả cũng ở Tools → Cấu trúc",
          "/citation: đối chiếu \\cite{...} với bibliography",
          "/edit <yêu cầu>: sửa có mục tiêu; bôi đen LaTeX trước để giới hạn vùng sửa",
          "/chat: hỏi đáp thuần; không tự sửa bản thảo",
        ],
      },
      {
        id: "tools",
        step: "02",
        title: "Panel Tools",
        description:
          "Mở Tools trên toolbar editor (icon cờ lê). Năm tab gom thống kê dự án, gợi ý cấu trúc, logic audit, trích dẫn và lịch sử chỉnh sửa AI.",
        bullets: [
          "Thông tin: đếm từ/hình/công thức, bật tự biên dịch, link hồ sơ researcher",
          "Cấu trúc: section IMRAD thiếu/sai thứ tự; nhảy tới nguồn hoặc nhờ Dico sửa",
          "Logic: chạy Quick audit, theo dõi tiến độ, nhảy tới dòng lỗi, hỏi Dico từng issue",
          "Trích dẫn: xác minh key với metadata; sửa từng key hoặc nhờ Dico sửa hết",
          "Phiên bản: các chỗ sửa của AI bạn đã chấp nhận hoặc từ chối, kèm nội dung và thời gian",
          "Khi gõ: Ctrl+B in đậm, Ctrl+I in nghiêng, Ctrl+/ tạm bỏ dòng khỏi PDF (Command trên Mac). Enter thêm \\item kế tiếp của danh sách, Tab thụt dòng",
          "Từ tiếng Anh và tiếng Việt viết sai được gạch chân đỏ. Bấm vào từ đó để xem gợi ý, hoặc bấm Ctrl+' (Command trên Mac) để đến từ kế tiếp. Việc kiểm tra chạy ngay trong trình duyệt",
          "Dòng dài tự xuống dòng trong ô soạn thảo. Muốn mỗi dòng nằm trên đúng một hàng, bấm Tự xuống dòng ở thanh dưới cùng hoặc phím Alt+Z (Option+Z trên Mac)",
          "Không biết một công cụ nằm ở đâu? Bấm Alt+/ (Option+/ trên Mac) hoặc nút la bàn ở trên cùng, rồi gõ điều bạn muốn làm",
        ],
      },
      {
        id: "compile",
        step: "03",
        title: "Biên dịch & xem PDF",
        description:
          "Biên dịch build bản thảo trên server (TeX Live). Panel PDF cập nhật khi build thành công; bật tự biên dịch ở Tools → Thông tin để rebuild sau mỗi lần lưu.",
        bullets: [
          "Biên dịch trên toolbar: build PDF đầy đủ; trạng thái và log ở header preview",
          "Từ PDF về mã nguồn: nhấp đúp vào một từ để mở dòng LaTeX của nó. Ngược lại: Alt+. (Option+. trên máy Mac) cho xem dòng con trỏ đang đứng trong PDF",
          "Tự nhận compiler: pdflatex hoặc xelatex từ preamble",
          "Tìm trong PDF: search nội dung trong panel preview",
          "Xuất: tải PDF; nếu chưa build mới sẽ được nhắc biên dịch trước",
        ],
      },
      {
        id: "score",
        step: "04",
        title: "Chấm điểm sẵn sàng xuất bản",
        description:
          "Xuất hoặc nút Điểm mở cổng chấm điểm trước khi tải. Agent skim có thể chạy khi bật. Đợi animation audit hoàn tất.",
        bullets: [
          "Vòng tổng: 0–100 với mức màu (xanh / vàng / đỏ)",
          "Cấu trúc: độ đủ IMRAD và mức độ hoàn thiện section",
          "Logic: dùng logic audit mới nhất nếu có",
          "Trích dẫn: key đã xác minh vs thiếu trong bibliography",
          "Phản biện: chiều agent tùy chọn khi audit xong",
          "Bản mẫu/placeholder điểm thấp cho đến khi thay bằng nội dung nghiên cứu thật",
        ],
      },
      {
        id: "defense",
        step: "05",
        title: "Agent hội đồng phản biện",
        description:
          "Bảo vệ mở giao diện chia đôi: chat hội đồng một bên, PDF bài đã biên dịch bên kia. Agent đóng vai giám khảo. Hỏi tiếp, trích đoạn, hoặc bắt đầu lại phiên.",
        bullets: [
          "Bắt đầu phiên: câu hỏi mở đầu chủ động từ hội đồng, hoặc tự nhập",
          "Đồng bộ PDF: Làm mới bài kéo bản compile mới nhất từ editor",
          "Quota lượt: gói Free/Pro có giới hạn ngày; đồng hồ hiện lúc reset",
          "Dừng / gửi: ngắt câu trả lời dài hoặc tiếp tục hội thoại",
          "Tiếp tục: quay lại thread cũ hoặc phiên mới",
          "Mobile: chuyển tab Hội đồng và PDF",
        ],
      },
    ],
  },
  onboarding: {
    title: "Tour editor",
    lede: "Năm bước nhanh về lệnh slash, Tools, biên dịch, chấm điểm và luyện phản biện.",
    stepOf: (current, total) => `Bước ${current} / ${total}`,
    prev: "Quay lại",
    next: "Tiếp",
    done: "Bắt đầu biên tập",
    skip: "Bỏ qua",
    fullGuide: "Mở hướng dẫn đầy đủ",
  },
  cta: "Đến dự án của bạn",
};

export function guideCopy(lang: UiLanguage): GuidePageContent {
  return lang === "vi" ? VI : EN;
}
