import type { UiLanguage } from "@/lib/researcher-profile";

type CommonCopy = {
  masthead: {
    signIn: string;
    openEditor: string;
    back: string;
  };
  nav: {
    features: string;
    workflow: string;
    guide: string;
    templates: string;
    firstPaper: string;
    /** The same page, as an invitation for people who have never written a paper. */
    firstPaperInvite: string;
    pricing: string;
  };
  footer: {
    tagline: string;
    credit: string;
    sections: {
      product: string;
      writing: string;
      about: string;
      legal: string;
    };
    links: {
      features: string;
      workflow: string;
      guide: string;
      integrity: string;
      templates: string;
      openEditor: string;
      latexGuide: string;
      about: string;
      contact: string;
      terms: string;
      privacy: string;
      ethics: string;
      dataUse: string;
    };
  };
  workspace: {
    projects: string;
    templates: string;
    profile: string;
    plan: string;
    planFree: string;
    planPro: string;
    admin: string;
    userGuide: string;
    signOut: string;
    loadingAccount: string;
  };
  auth: {
    pleaseWait: string;
    disabledAccount: {
      title: string;
      body: string;
      useAnother: string;
    };
  };
  shell: {
    loading: string;
    loadingRoute: string;
    loadingProject: string;
    openingEditor: string;
    loadingShared: string;
    notFound: {
      title: string;
      body: string;
      home: string;
      projects: string;
    };
  };
};

const EN: CommonCopy = {
  masthead: {
    signIn: "Sign in",
    openEditor: "Open the editor",
    back: "Back",
  },
  nav: {
    features: "Features",
    workflow: "Workflow",
    guide: "User Guide",
    templates: "Templates",
    firstPaper: "First paper",
    firstPaperInvite: "Never written a paper? See the eight steps",
    pricing: "Pricing",
  },
  footer: {
    tagline: "A LaTeX editor for research papers, with an AI assistant.",
    credit: "Designed and built by",
    sections: { product: "Product", writing: "Writing", about: "Edico", legal: "Legal" },
    links: {
      features: "Features",
      workflow: "Workflow",
      guide: "User Guide",
      integrity: "Integrity",
      templates: "Templates",
      openEditor: "Open the editor",
      latexGuide: "LaTeX Guide",
      about: "About",
      contact: "Contact",
      terms: "Terms",
      privacy: "Privacy",
      ethics: "Ethics",
      dataUse: "Data Use",
    },
  },
  workspace: {
    projects: "Projects",
    templates: "Templates",
    profile: "Profile",
    plan: "Plan",
    planFree: "Free",
    planPro: "Pro",
    admin: "Admin",
    userGuide: "User Guide",
    signOut: "Sign out",
    loadingAccount: "Loading account…",
  },
  auth: {
    pleaseWait: "Please wait…",
    disabledAccount: {
      title: "Sign-in blocked",
      body: "This account has been temporarily locked by an administrator. If you believe this is a mistake, contact the platform admin.",
      useAnother: "Sign in with another account",
    },
  },
  shell: {
    loading: "Loading…",
    loadingRoute: "Opening page…",
    loadingProject: "Loading manuscript…",
    openingEditor: "Opening desk session…",
    loadingShared: "Loading shared manuscript…",
    notFound: {
      title: "This page does not exist",
      body: "The address may be mistyped, or the page may have moved.",
      home: "Back to home",
      projects: "Open projects",
    },
  },
};

const VI: CommonCopy = {
  masthead: {
    signIn: "Đăng nhập",
    openEditor: "Mở trình soạn thảo",
    back: "Quay lại",
  },
  nav: {
    features: "Tính năng",
    workflow: "Quy trình",
    guide: "Hướng dẫn",
    templates: "Mẫu bài",
    firstPaper: "Bài đầu tiên",
    firstPaperInvite: "Chưa viết bài báo bao giờ? Xem tám bước",
    pricing: "Bảng giá",
  },
  footer: {
    tagline: "Trình soạn LaTeX cho bài báo khoa học, có trợ lý AI.",
    credit: "Thiết kế và phát triển bởi",
    sections: { product: "Sản phẩm", writing: "Viết bài", about: "Edico", legal: "Pháp lý" },
    links: {
      features: "Tính năng",
      workflow: "Quy trình",
      guide: "Hướng dẫn sử dụng",
      integrity: "Toàn vẹn",
      templates: "Mẫu bài",
      openEditor: "Mở trình soạn thảo",
      latexGuide: "Hướng dẫn LaTeX",
      about: "Giới thiệu",
      contact: "Liên hệ",
      terms: "Điều khoản",
      privacy: "Quyền riêng tư",
      ethics: "Đạo đức",
      dataUse: "Sử dụng dữ liệu",
    },
  },
  workspace: {
    projects: "Dự án",
    templates: "Mẫu bài",
    profile: "Hồ sơ",
    plan: "Gói",
    planFree: "Miễn phí",
    planPro: "Pro",
    admin: "Quản trị",
    userGuide: "Hướng dẫn",
    signOut: "Đăng xuất",
    loadingAccount: "Đang tải tài khoản…",
  },
  auth: {
    pleaseWait: "Vui lòng đợi…",
    disabledAccount: {
      title: "Không thể đăng nhập",
      body: "Tài khoản này đã bị quản trị viên tạm khóa. Nếu bạn cho rằng đây là nhầm lẫn, hãy liên hệ admin của nền tảng.",
      useAnother: "Đăng nhập tài khoản khác",
    },
  },
  shell: {
    loading: "Đang tải…",
    loadingRoute: "Đang mở trang…",
    loadingProject: "Đang tải bản thảo…",
    openingEditor: "Đang mở phiên biên tập…",
    loadingShared: "Đang tải bản thảo được chia sẻ…",
    notFound: {
      title: "Không có trang này",
      body: "Có thể địa chỉ bị gõ sai, hoặc trang đã được chuyển đi.",
      home: "Về trang chủ",
      projects: "Mở dự án",
    },
  },
};

export function commonCopy(lang: UiLanguage): CommonCopy {
  return lang === "vi" ? VI : EN;
}
