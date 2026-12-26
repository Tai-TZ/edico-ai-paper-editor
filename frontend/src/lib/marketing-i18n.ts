import type { UiLanguage } from "@/lib/researcher-profile";

/** One proposed change on the sample paper: what stands there, what would, and why. */
export type SampleEditCopy = {
  id: "grammar" | "claim" | "wording";
  label: string;
  reason: string;
};

export type MarketingFeatureId =
  "wording" | "logic" | "citations" | "literature" | "defense" | "submission";

/** The sample paper itself: papers are in English whatever language the page is in. */
export const SAMPLE_PAPER = {
  title: "Shade Trees and the Heat People Feel on City Streets",
  author: "A. Author",
  abstract: "Abstract",
  introduction: "Introduction",
  /** The abstract, cut where a change is proposed. */
  parts: [
    "This paper",
    "how street trees change the heat that people feel while walking. We compared shaded and open pavements in one city over a single summer.",
    "planting trees along busy routes makes walking more comfortable. Older streets gained the most",
    "their trees had already grown tall.",
  ],
  opening:
    "Cities are warmer than the land around them, and people on foot notice it first. Earlier work measured the air above the street; we follow the person who walks along it.",
  edits: {
    grammar: { before: "study", after: "studies" },
    claim: { before: "This proves that", after: "This suggests that" },
    wording: { before: "due to the fact that", after: "because" },
  } satisfies Record<SampleEditCopy["id"], { before: string; after: string }>,
} as const;

type MarketingCopy = {
  plans: {
    sectionTitle: string;
    footnote: string;
    currentPlanCta: string;
    upgrading: string;
    quotaLabel: string;
    quotaPeriodDaily: string;
    quotaFull: string;
    checkoutUnavailable: string;
    free: {
      tier: string;
      price: string;
      priceSub: string;
      tagline: string;
      cta: string;
      features: string[];
    };
    pro: {
      tier: string;
      price: string;
      priceSub: string;
      tagline: string;
      cta: string;
      features: string[];
    };
  };
  hero: {
    title: string;
    lede: string;
    start: string;
    seeWorkflow: string;
  };
  samplePaper: {
    label: string;
    note: string;
    accept: string;
    refuse: string;
    done: string;
    again: string;
    progress: (current: number, total: number) => string;
    edits: SampleEditCopy[];
  };
  features: {
    title: string;
    link: string;
    items: { id: MarketingFeatureId; title: string; body: string }[];
  };
  workflow: {
    title: string;
    link: string;
    steps: { title: string; body: string }[];
  };
  integrity: {
    title: string;
    body: string;
    link: string;
    items: { title: string; body: string }[];
  };
  closing: { title: string; body: string };
};

const EN: MarketingCopy = {
  plans: {
    sectionTitle: "Free to write, Pro to rehearse more",
    footnote: "The free plan does not ask for a card.",
    currentPlanCta: "Your current plan",
    upgrading: "Processing…",
    quotaLabel: "Defense turns used",
    quotaPeriodDaily: "today",
    quotaFull: "You've used all your turns. Upgrade to Pro for 50 turns per day.",
    checkoutUnavailable:
      "Online payment isn't available yet. Please contact an administrator to upgrade to Pro.",
    free: {
      tier: "Free",
      price: "Free",
      priceSub: "forever",
      tagline: "Everything you need to write and submit a paper",
      cta: "Start writing",
      features: [
        "LaTeX editor, PDF preview and export",
        "AI suggestions, reference checks and templates",
        "5 defense rehearsal turns a day",
        "2 people invited to each paper",
      ],
    },
    pro: {
      tier: "Pro",
      price: "$2",
      priceSub: "a month",
      tagline: "For the weeks before a defense, and for larger teams",
      cta: "Upgrade to Pro",
      features: [
        "Everything in Free",
        "50 defense rehearsal turns a day",
        "10 people invited to each paper",
      ],
    },
  },
  hero: {
    title: "Write your paper, from first draft to submission",
    lede: "Edico is a LaTeX editor with an AI assistant that improves the wording, questions the argument and checks the references. Every change is shown to you first, and you accept it or refuse it.",
    start: "Start writing",
    seeWorkflow: "See how it works",
  },
  samplePaper: {
    label: "A sample paper with three suggested changes",
    note: "Try it: this is a sample, no AI is called.",
    accept: "Accept",
    refuse: "Refuse",
    done: "All three are decided. The paper says what you chose.",
    again: "Start over",
    progress: (current, total) => `${current} of ${total}`,
    edits: [
      {
        id: "grammar",
        label: "Grammar",
        reason: "The subject is singular, so the verb takes an s.",
      },
      {
        id: "claim",
        label: "Strength of the claim",
        reason: "One summer in one city supports a suggestion, not a proof.",
      },
      {
        id: "wording",
        label: "Wording",
        reason: "Shorter, and more usual in a paper. The meaning stays.",
      },
    ],
  },
  features: {
    title: "Help at every step of the paper",
    link: "All features",
    items: [
      {
        id: "wording",
        title: "Clearer English, same meaning",
        body: "Select a passage and ask for a better version. You see the old and the new side by side.",
      },
      {
        id: "logic",
        title: "An argument that holds",
        body: "Find contradictions between sections, claims without support and figures nobody mentions.",
      },
      {
        id: "citations",
        title: "References that exist",
        body: "Each reference is looked up on Crossref, DataCite and arXiv. Missing and retracted papers are pointed out.",
      },
      {
        id: "literature",
        title: "Answers from published papers",
        body: "Ask a research question in the chat and get an answer with its sources, ready to cite.",
      },
      {
        id: "defense",
        title: "A rehearsal before the committee",
        body: "Dico reads the paper and asks the questions a committee would ask.",
      },
      {
        id: "submission",
        title: "A last check before you submit",
        body: "Look for what journals send papers back for, then draft the cover letter.",
      },
    ],
  },
  workflow: {
    title: "From your file to the finished PDF",
    link: "Read the full workflow",
    steps: [
      {
        title: "Bring your paper",
        body: "Upload a .tex file or a .zip, import Word or PDF, or start from a template.",
      },
      {
        title: "Ask Dico",
        body: "Say what you need in the chat. Suggestions appear in the text with a reason.",
      },
      { title: "Accept or refuse", body: "Nothing reaches your paper until you say yes." },
      { title: "Compile", body: "See the PDF beside the source, then export it." },
    ],
  },
  integrity: {
    title: "AI is the editor. You are the author.",
    body: "Edico helps you say what you found. It does not decide what you found.",
    link: "Read the integrity policy",
    items: [
      {
        title: "No change without you",
        body: "Every AI edit waits as a marked change until you accept it.",
      },
      {
        title: "Numbers and sources get a second look",
        body: "Edico warns when an edit adds a number, and looks up your references before you export.",
      },
      {
        title: "A disclosure you can use",
        body: "Many journals ask how AI was used. Edico drafts that statement from what you did.",
      },
    ],
  },
  closing: {
    title: "Your next draft can start here",
    body: "The free plan is enough to write, compile and export a paper.",
  },
};

const VI: MarketingCopy = {
  plans: {
    sectionTitle: "Viết miễn phí, lên Pro để tập dượt nhiều hơn",
    footnote: "Gói miễn phí không cần thẻ.",
    currentPlanCta: "Gói hiện tại của bạn",
    upgrading: "Đang xử lý…",
    quotaLabel: "Lượt phản biện đã dùng",
    quotaPeriodDaily: "hôm nay",
    quotaFull: "Bạn đã hết lượt. Nâng cấp Pro để có thêm 50 lượt phản biện mỗi ngày.",
    checkoutUnavailable:
      "Thanh toán trực tuyến chưa được kích hoạt. Vui lòng liên hệ quản trị viên để nâng cấp Pro.",
    free: {
      tier: "Miễn phí",
      price: "0 ₫",
      priceSub: "mãi mãi",
      tagline: "Đủ mọi thứ để viết và nộp một bài báo",
      cta: "Bắt đầu viết",
      features: [
        "Trình soạn LaTeX, xem trước và xuất PDF",
        "Gợi ý của AI, kiểm tra tài liệu, mẫu bài",
        "5 lượt tập phản biện mỗi ngày",
        "Mời 2 người vào mỗi bài",
      ],
    },
    pro: {
      tier: "Pro",
      price: "49.000 ₫",
      priceSub: "mỗi tháng",
      tagline: "Cho những tuần trước buổi bảo vệ và nhóm đông người",
      cta: "Nâng cấp lên Pro",
      features: [
        "Mọi thứ của gói miễn phí",
        "50 lượt tập phản biện mỗi ngày",
        "Mời 10 người vào mỗi bài",
      ],
    },
  },
  hero: {
    title: "Viết bài báo khoa học, từ bản nháp đến bản nộp",
    lede: "Edico là trình soạn LaTeX có trợ lý AI: sửa câu chữ, soi lập luận, kiểm tra tài liệu tham khảo. Mọi chỗ sửa đều hiện ra trước để bạn chấp nhận hoặc từ chối.",
    start: "Bắt đầu viết",
    seeWorkflow: "Xem cách làm việc",
  },
  samplePaper: {
    label: "Một bài mẫu có ba chỗ được gợi ý sửa",
    note: "Bấm thử: đây là bài mẫu, không gọi AI.",
    accept: "Chấp nhận",
    refuse: "Từ chối",
    done: "Bạn đã quyết cả ba chỗ. Bài giờ đúng như bạn chọn.",
    again: "Làm lại",
    progress: (current, total) => `${current} trên ${total}`,
    edits: [
      {
        id: "grammar",
        label: "Ngữ pháp",
        reason: "Chủ ngữ số ít nên động từ cần thêm s.",
      },
      {
        id: "claim",
        label: "Mức độ khẳng định",
        reason: "Một mùa hè ở một thành phố chỉ đủ để gợi ý, chưa đủ để chứng minh.",
      },
      {
        id: "wording",
        label: "Cách diễn đạt",
        reason: "Ngắn hơn và quen dùng hơn trong bài báo. Ý vẫn giữ nguyên.",
      },
    ],
  },
  features: {
    title: "Hỗ trợ ở từng bước của bài báo",
    link: "Tất cả tính năng",
    items: [
      {
        id: "wording",
        title: "Tiếng Anh rõ hơn, ý giữ nguyên",
        body: "Bôi đen một đoạn và nhờ viết lại. Bạn thấy câu cũ và câu mới cạnh nhau.",
      },
      {
        id: "logic",
        title: "Lập luận chặt chẽ",
        body: "Tìm chỗ các phần mâu thuẫn nhau, khẳng định thiếu dẫn chứng, hình không được nhắc tới.",
      },
      {
        id: "citations",
        title: "Tài liệu tham khảo có thật",
        body: "Tra từng tài liệu trên Crossref, DataCite và arXiv, báo bài không tìm thấy hoặc đã bị rút.",
      },
      {
        id: "literature",
        title: "Câu trả lời từ bài báo đã đăng",
        body: "Hỏi một câu hỏi nghiên cứu trong khung chat, nhận câu trả lời kèm nguồn để trích dẫn ngay.",
      },
      {
        id: "defense",
        title: "Tập dượt trước hội đồng",
        body: "Dico đọc bài và hỏi những câu mà hội đồng có thể hỏi.",
      },
      {
        id: "submission",
        title: "Soát lần cuối trước khi nộp",
        body: "Tìm những lỗi khiến tạp chí trả bài về, rồi soạn thư gửi ban biên tập.",
      },
    ],
  },
  workflow: {
    title: "Từ tệp của bạn đến bản PDF hoàn chỉnh",
    link: "Đọc quy trình đầy đủ",
    steps: [
      {
        title: "Đưa bài vào",
        body: "Tải tệp .tex hoặc .zip, nhập từ Word hay PDF, hoặc bắt đầu từ một mẫu.",
      },
      {
        title: "Hỏi Dico",
        body: "Nói điều bạn cần trong khung chat. Gợi ý hiện ngay trong bài, kèm lý do.",
      },
      { title: "Chấp nhận hoặc từ chối", body: "Chưa có gì vào bài khi bạn chưa đồng ý." },
      { title: "Biên dịch", body: "Xem PDF ngay cạnh mã nguồn, rồi xuất bản nộp." },
    ],
  },
  integrity: {
    title: "AI là biên tập viên. Bạn là tác giả.",
    body: "Edico giúp bạn nói rõ điều bạn tìm ra. Tìm ra điều gì là việc của bạn.",
    link: "Đọc chính sách liêm chính",
    items: [
      {
        title: "Không tự ý sửa bài",
        body: "Mọi chỗ AI sửa đều nằm chờ, có đánh dấu, tới khi bạn chấp nhận.",
      },
      {
        title: "Soát số liệu và nguồn",
        body: "Edico cảnh báo khi chỗ sửa thêm con số mới, và tra lại tài liệu tham khảo trước khi bạn xuất bài.",
      },
      {
        title: "Có sẵn lời khai báo dùng AI",
        body: "Nhiều tạp chí hỏi bạn đã dùng AI thế nào. Edico soạn sẵn đoạn đó từ việc bạn đã làm.",
      },
    ],
  },
  closing: {
    title: "Bản nháp tiếp theo có thể bắt đầu ở đây",
    body: "Gói miễn phí đủ để viết, biên dịch và xuất một bài báo.",
  },
};

export function marketingCopy(lang: UiLanguage): MarketingCopy {
  return lang === "vi" ? VI : EN;
}
