import type { UiLanguage } from "@/lib/researcher-profile";

export type MarketingPageSlug =
  | "workflow"
  | "features"
  | "integrity"
  | "latex-guide"
  | "about"
  | "contact"
  | "terms"
  | "privacy"
  | "ethics"
  | "data-use";

export type MarketingSection = {
  heading?: string;
  paragraphs?: string[];
  bullets?: string[];
  /** Things with a name and a sentence each. */
  items?: { title: string; body: string }[];
  /** External link shown under the text. */
  link?: { label: string; href: string };
};

export type MarketingPageContent = {
  title: string;
  lede: string;
  /** The sections happen one after the other, so they are numbered. */
  steps?: boolean;
  sections: MarketingSection[];
};

const ISSUES = "https://github.com/Tai-TZ/edico-ai-paper-editor/issues";

const EN: Record<MarketingPageSlug, MarketingPageContent> = {
  features: {
    title: "What Edico helps you with",
    lede: "One editor for the whole paper: writing it, checking it, defending it and sending it off.",
    sections: [
      {
        heading: "Writing",
        items: [
          {
            title: "Better wording",
            body: "Select a passage and ask for clearer, more academic English. The old and the new text are shown together.",
          },
          {
            title: "A LaTeX editor that helps",
            body: "Commands, labels and citation keys complete as you type. Compile errors are explained in plain words.",
          },
          {
            title: "Tables and figures",
            body: "Fill in a table like a spreadsheet. Paste or drop an image and the LaTeX for it is written.",
          },
          {
            title: "Templates",
            body: "Start from IEEE, Springer or Elsevier, or bring an Overleaf ZIP, a Word file or a PDF.",
          },
        ],
      },
      {
        heading: "Sources",
        items: [
          {
            title: "Find papers and cite them",
            body: "Ask a research question and get an answer with its sources. Add a reference from its DOI or arXiv number.",
          },
          {
            title: "Check the reference list",
            body: "Every reference is looked up. Papers that cannot be found, do not match or were retracted are pointed out.",
          },
          {
            title: "Reference styles",
            body: "Write the list in IEEE, APA or Vancouver style.",
          },
        ],
      },
      {
        heading: "Before you submit",
        items: [
          {
            title: "The argument",
            body: "Look for contradictions between sections, claims without support and figures nobody mentions.",
          },
          {
            title: "Defense rehearsal",
            body: "Dico reads the paper and asks questions the way a committee would, one after another.",
          },
          {
            title: "Submission check",
            body: "A list of what journals often send papers back for, each with the place in the text.",
          },
          {
            title: "Cover letter and AI statement",
            body: "A draft letter to the editor, and a statement of how AI was used in the paper.",
          },
        ],
      },
      {
        heading: "Working together",
        items: [
          {
            title: "Write at the same time",
            body: "Invite co-authors to edit, comment or only read. You see where each of them is typing.",
          },
          {
            title: "Every version kept",
            body: "Go back to an earlier version, or export a copy with the changes marked for the reviewers.",
          },
          {
            title: "Take it with you",
            body: "Export the PDF, the LaTeX source or a Word copy.",
          },
        ],
      },
    ],
  },
  workflow: {
    title: "How a paper goes through Edico",
    lede: "Four steps. You can stop after any of them and come back later.",
    steps: true,
    sections: [
      {
        heading: "Bring your paper",
        paragraphs: [
          "Start from a template, or import what you have: an Overleaf ZIP, a project folder, a Word file or a PDF.",
          "Figures, bibliography and style files come along.",
        ],
      },
      {
        heading: "Ask Dico",
        paragraphs: [
          "Say what you need in the chat, in English or Vietnamese: clearer wording, a missing section, a second look at the argument.",
          "The answer comes back as marked changes in your text, with the reason for them.",
        ],
      },
      {
        heading: "Accept or refuse",
        paragraphs: [
          "Read each change beside the original. Nothing reaches the paper until you accept it, and you can undo it afterwards.",
          "If a change brings in a number that was not there, Edico warns you first.",
        ],
      },
      {
        heading: "Compile and send",
        paragraphs: [
          "Compile to PDF next to the source, run the submission check, then export the PDF, the source or a Word copy.",
        ],
      },
    ],
  },
  integrity: {
    title: "AI is the editor. You are the author.",
    lede: "Edico works on how the paper says things. What it says stays yours.",
    sections: [
      {
        heading: "What Edico does",
        bullets: [
          "Shows every AI edit as a marked change and waits for you to accept it.",
          "Warns when an edit adds or removes numbers.",
          "Looks up your references and points out the ones that cannot be found or were retracted.",
          "Keeps earlier versions, so you can compare and go back.",
          "Drafts a statement of how AI was used, for journals that ask for one.",
        ],
      },
      {
        heading: "What stays with you",
        bullets: [
          "Reading each change before you accept it. AI can be wrong.",
          "The data, the results and the conclusions.",
          "Following the rules on AI of your journal and your institution.",
        ],
      },
    ],
  },
  "latex-guide": {
    title: "Starting with LaTeX files",
    lede: "Which files Edico reads, and what happens to them.",
    sections: [
      {
        heading: "Files you can bring",
        bullets: [
          "The paper: .tex or .latex",
          "Figures: .png, .jpg, .jpeg, .gif, .webp, .svg, .pdf, .eps",
          "Supporting files: .cls, .bst, .sty, .bib",
        ],
      },
      {
        heading: "Getting started",
        paragraphs: [
          "Sign in, open your projects and choose New. You can start from a template or import a project.",
          "Your work is saved to your account while you write.",
        ],
      },
      {
        heading: "Seeing the PDF",
        paragraphs: [
          "Press Compile. The PDF appears beside the source, and a double click on it takes you to the line it came from.",
        ],
      },
    ],
  },
  about: {
    title: "About Edico",
    lede: "Good research is sometimes turned down for how it is written. Edico is there to help with that part.",
    sections: [
      {
        paragraphs: [
          "It is a LaTeX editor with an AI assistant called Dico, made for students and researchers who write in English as a second language, and for anyone writing a first paper.",
          "Edico is designed and built by Tai Thanh Nguyen. The code is open on GitHub.",
        ],
        link: { label: "Edico on GitHub", href: "https://github.com/Tai-TZ/edico-ai-paper-editor" },
      },
    ],
  },
  contact: {
    title: "Contact",
    lede: "Questions, bugs and ideas all go to the same place.",
    sections: [
      {
        paragraphs: [
          "Open an issue on GitHub. For a bug, say what you did, what happened and which browser you use.",
        ],
        link: { label: "Open an issue on GitHub", href: ISSUES },
      },
    ],
  },
  terms: {
    title: "Terms of use",
    lede: "By using Edico you agree to use it for legitimate academic work.",
    sections: [
      {
        paragraphs: [
          "You keep ownership of your papers. Edico only makes suggestions, and you are responsible for the work you submit.",
          "Do not upload confidential or export-controlled material unless you are allowed to.",
        ],
      },
    ],
  },
  privacy: {
    title: "Privacy",
    lede: "What Edico keeps about you and your papers.",
    sections: [
      {
        paragraphs: [
          "Your name, email address and affiliation are stored in Edico's database with your account.",
          "Your papers are stored under your account. Signing out clears what Edico kept in this browser.",
        ],
      },
    ],
  },
  ethics: {
    title: "Ethics",
    lede: "The principles of academic integrity Edico is built on.",
    sections: [
      {
        bullets: [
          "Authors check every AI-assisted edit before they submit.",
          "Edico must not be used to make up data, results or citations.",
          "Who counts as an author, and what your institution allows, remains the author's responsibility.",
        ],
      },
    ],
  },
  "data-use": {
    title: "How your data is used",
    lede: "What happens to your paper and your chats.",
    sections: [
      {
        paragraphs: [
          "Text from your paper is sent to an AI provider only to answer what you ask for.",
          "Edico does not use your papers to train models. The AI provider that handles a request has its own policy.",
        ],
      },
    ],
  },
};

const VI: Record<MarketingPageSlug, MarketingPageContent> = {
  features: {
    title: "Edico giúp bạn những gì",
    lede: "Một trình soạn thảo cho cả chặng đường: viết bài, soát bài, tập bảo vệ và gửi đi.",
    sections: [
      {
        heading: "Viết",
        items: [
          {
            title: "Câu chữ rõ hơn",
            body: "Bôi đen một đoạn và nhờ viết lại bằng tiếng Anh học thuật. Câu cũ và câu mới hiện cạnh nhau.",
          },
          {
            title: "Trình soạn LaTeX biết giúp",
            body: "Tự gợi ý lệnh, nhãn và khoá trích dẫn khi gõ. Lỗi biên dịch được giải thích bằng lời dễ hiểu.",
          },
          {
            title: "Bảng và hình",
            body: "Điền bảng như điền trang tính. Dán hoặc kéo ảnh vào là có sẵn đoạn LaTeX.",
          },
          {
            title: "Mẫu bài",
            body: "Bắt đầu từ mẫu IEEE, Springer, Elsevier, hoặc mang theo ZIP Overleaf, tệp Word hay PDF.",
          },
        ],
      },
      {
        heading: "Tài liệu",
        items: [
          {
            title: "Tìm bài báo và trích dẫn",
            body: "Hỏi một câu hỏi nghiên cứu và nhận câu trả lời kèm nguồn. Thêm tài liệu từ DOI hoặc mã arXiv.",
          },
          {
            title: "Soát danh mục tham khảo",
            body: "Tra từng tài liệu, báo bài không tìm thấy, không khớp thông tin hoặc đã bị rút.",
          },
          {
            title: "Kiểu trích dẫn",
            body: "Viết danh mục theo kiểu IEEE, APA hoặc Vancouver.",
          },
        ],
      },
      {
        heading: "Trước khi nộp",
        items: [
          {
            title: "Lập luận",
            body: "Tìm chỗ các phần mâu thuẫn nhau, khẳng định thiếu dẫn chứng, hình không được nhắc tới.",
          },
          {
            title: "Tập bảo vệ",
            body: "Dico đọc bài rồi hỏi lần lượt từng câu như một hội đồng.",
          },
          {
            title: "Kiểm tra bản nộp",
            body: "Danh sách những lỗi hay khiến tạp chí trả bài về, kèm vị trí trong bài.",
          },
          {
            title: "Thư gửi và khai báo AI",
            body: "Soạn sẵn thư gửi ban biên tập và đoạn khai báo đã dùng AI thế nào.",
          },
        ],
      },
      {
        heading: "Làm chung",
        items: [
          {
            title: "Cùng viết một lúc",
            body: "Mời đồng tác giả vào sửa, góp ý hoặc chỉ đọc. Bạn thấy từng người đang gõ ở đâu.",
          },
          {
            title: "Giữ lại mọi phiên bản",
            body: "Quay về bản cũ, hoặc xuất bản có đánh dấu chỗ sửa để gửi người phản biện.",
          },
          {
            title: "Mang bài đi nơi khác",
            body: "Xuất PDF, mã nguồn LaTeX hoặc bản Word.",
          },
        ],
      },
    ],
  },
  workflow: {
    title: "Một bài báo đi qua Edico thế nào",
    lede: "Bốn bước. Bạn có thể dừng sau bất kỳ bước nào và quay lại sau.",
    steps: true,
    sections: [
      {
        heading: "Đưa bài vào",
        paragraphs: [
          "Bắt đầu từ một mẫu, hoặc nhập bài đang có: ZIP Overleaf, thư mục dự án, tệp Word hay PDF.",
          "Hình, danh mục tham khảo và tệp định dạng được mang theo.",
        ],
      },
      {
        heading: "Hỏi Dico",
        paragraphs: [
          "Nói điều bạn cần trong khung chat, bằng tiếng Việt hoặc tiếng Anh: câu chữ rõ hơn, thêm một phần còn thiếu, xem lại lập luận.",
          "Câu trả lời là những chỗ sửa được đánh dấu ngay trong bài, kèm lý do.",
        ],
      },
      {
        heading: "Chấp nhận hoặc từ chối",
        paragraphs: [
          "Đọc từng chỗ sửa cạnh bản gốc. Chưa có gì vào bài khi bạn chưa đồng ý, và sau đó vẫn hoàn tác được.",
          "Nếu chỗ sửa thêm một con số chưa từng có, Edico báo cho bạn trước.",
        ],
      },
      {
        heading: "Biên dịch và gửi đi",
        paragraphs: [
          "Biên dịch ra PDF ngay cạnh mã nguồn, chạy kiểm tra bản nộp, rồi xuất PDF, mã nguồn hoặc bản Word.",
        ],
      },
    ],
  },
  integrity: {
    title: "AI là biên tập viên. Bạn là tác giả.",
    lede: "Edico lo cách bài báo diễn đạt. Nội dung vẫn là của bạn.",
    sections: [
      {
        heading: "Việc của Edico",
        bullets: [
          "Đánh dấu mọi chỗ AI sửa và chờ bạn chấp nhận.",
          "Cảnh báo khi chỗ sửa thêm hoặc bớt con số.",
          "Tra tài liệu tham khảo, chỉ ra bài không tìm thấy hoặc đã bị rút.",
          "Giữ các phiên bản cũ để bạn so sánh và quay lại.",
          "Soạn sẵn đoạn khai báo dùng AI cho tạp chí yêu cầu.",
        ],
      },
      {
        heading: "Việc của bạn",
        bullets: [
          "Đọc từng chỗ sửa trước khi chấp nhận. AI có thể sai.",
          "Dữ liệu, kết quả và kết luận.",
          "Theo quy định về AI của tạp chí và đơn vị bạn.",
        ],
      },
    ],
  },
  "latex-guide": {
    title: "Bắt đầu với tệp LaTeX",
    lede: "Edico đọc được tệp nào, và làm gì với chúng.",
    sections: [
      {
        heading: "Tệp bạn mang vào được",
        bullets: [
          "Bài viết: .tex hoặc .latex",
          "Hình: .png, .jpg, .jpeg, .gif, .webp, .svg, .pdf, .eps",
          "Tệp hỗ trợ: .cls, .bst, .sty, .bib",
        ],
      },
      {
        heading: "Bắt đầu",
        paragraphs: [
          "Đăng nhập, mở danh sách dự án và chọn Tạo mới. Bạn có thể bắt đầu từ mẫu hoặc nhập một dự án.",
          "Bài được lưu vào tài khoản trong lúc bạn viết.",
        ],
      },
      {
        heading: "Xem PDF",
        paragraphs: [
          "Bấm Biên dịch. PDF hiện cạnh mã nguồn, nhấp đúp vào một chỗ trên PDF để tới dòng sinh ra nó.",
        ],
      },
    ],
  },
  about: {
    title: "Về Edico",
    lede: "Có những nghiên cứu tốt bị từ chối chỉ vì cách viết. Edico ra đời để đỡ bạn phần đó.",
    sections: [
      {
        paragraphs: [
          "Đây là trình soạn LaTeX có trợ lý AI tên Dico, dành cho sinh viên và nhà nghiên cứu viết bằng tiếng Anh mà không phải người bản ngữ, và cho bất kỳ ai viết bài báo đầu tiên.",
          "Edico do Tai Thanh Nguyen thiết kế và phát triển. Mã nguồn mở trên GitHub.",
        ],
        link: {
          label: "Edico trên GitHub",
          href: "https://github.com/Tai-TZ/edico-ai-paper-editor",
        },
      },
    ],
  },
  contact: {
    title: "Liên hệ",
    lede: "Câu hỏi, báo lỗi và ý tưởng đều gửi về một nơi.",
    sections: [
      {
        paragraphs: [
          "Mở một issue trên GitHub. Khi báo lỗi, hãy kể bạn đã làm gì, điều gì xảy ra và bạn dùng trình duyệt nào.",
        ],
        link: { label: "Mở issue trên GitHub", href: ISSUES },
      },
    ],
  },
  terms: {
    title: "Điều khoản sử dụng",
    lede: "Khi dùng Edico, bạn đồng ý dùng cho công việc học thuật chính đáng.",
    sections: [
      {
        paragraphs: [
          "Bài viết vẫn thuộc về bạn. Edico chỉ đưa ra gợi ý, và bạn chịu trách nhiệm về bản nộp đi.",
          "Không tải lên tài liệu mật hoặc thuộc diện kiểm soát xuất khẩu, trừ khi bạn được phép.",
        ],
      },
    ],
  },
  privacy: {
    title: "Quyền riêng tư",
    lede: "Edico giữ những gì về bạn và bài viết của bạn.",
    sections: [
      {
        paragraphs: [
          "Họ tên, email và đơn vị công tác được lưu trong cơ sở dữ liệu của Edico cùng tài khoản của bạn.",
          "Bài viết được lưu theo tài khoản. Khi đăng xuất, những gì Edico giữ trong trình duyệt này sẽ được xoá.",
        ],
      },
    ],
  },
  ethics: {
    title: "Đạo đức",
    lede: "Những nguyên tắc liêm chính học thuật mà Edico dựa vào.",
    sections: [
      {
        bullets: [
          "Tác giả kiểm tra mọi chỗ sửa có AI hỗ trợ trước khi nộp.",
          "Không dùng Edico để bịa dữ liệu, kết quả hay trích dẫn.",
          "Ai được tính là tác giả, và đơn vị bạn cho phép gì, vẫn là trách nhiệm của tác giả.",
        ],
      },
    ],
  },
  "data-use": {
    title: "Dữ liệu của bạn được dùng thế nào",
    lede: "Điều gì xảy ra với bài viết và các đoạn chat của bạn.",
    sections: [
      {
        paragraphs: [
          "Nội dung bài chỉ được gửi tới nhà cung cấp AI để trả lời điều bạn yêu cầu.",
          "Edico không dùng bài viết của bạn để huấn luyện mô hình. Nhà cung cấp AI xử lý yêu cầu có chính sách riêng của họ.",
        ],
      },
    ],
  },
};

export function marketingPageContent(
  lang: UiLanguage,
  slug: MarketingPageSlug,
): MarketingPageContent {
  return (lang === "vi" ? VI : EN)[slug];
}
