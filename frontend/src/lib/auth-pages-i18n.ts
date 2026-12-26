import type { UiLanguage } from "@/lib/researcher-profile";

type AuthPagesCopy = {
  shell: {
    mobileBack: string;
  };
  signin: {
    title: string;
    lede: string;
    emailLabel: string;
    passwordLabel: string;
    remember: string;
    forgot: string;
    submit: string;
    dividerGoogle: string;
    newHere: string;
    createAccount: string;
  };
  forgotPassword: {
    title: string;
    lede: string;
    checkInbox: string;
    devMode: string;
    openResetLink: string;
    useDifferentEmail: string;
    accountEmail: string;
    sendReset: string;
    backToSignIn: string;
    createAccount: string;
  };
  resetPassword: {
    title: string;
    lede: string;
    newPassword: string;
    newPasswordPlaceholder: string;
    confirmPassword: string;
    confirmPlaceholder: string;
    mismatch: string;
    updatePassword: string;
    backToSignIn: string;
  };
  signup: {
    titleForm: string;
    ledeForm: string;
    titleVerify: string;
    ledeVerifyDev: (email: string) => string;
    ledeVerify: (email: string) => string;
    verificationCode: string;
    devNoEmailSent: string;
    yourCodeIs: string;
    verifyAndCreate: string;
    backToForm: string;
    resendCode: string;
    resendCooldown: (seconds: number) => string;
    dividerGoogle: string;
    alreadyHave: string;
    signIn: string;
    fullNameLabel: string;
    fullNamePlaceholder: string;
    affiliationLabel: string;
    affiliationPlaceholder: string;
    emailLabel: string;
    emailPlaceholder: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    integrityPolicy: string;
    continue: string;
    acceptPolicyError: string;
    passwordTooShort: string;
    passwordTooLong: string;
    passwordNeedsLetter: string;
    passwordNeedsNumber: string;
    strengthWeak: string;
    strengthFair: string;
    strengthGood: string;
    strengthStrong: string;
  };
  sso: {
    continueWithGoogle: string;
  };
  googleCallback: {
    pageTitle: string;
    title: string;
    lede: string;
    completing: string;
    noSession: string;
    backToSignIn: string;
    signInFailed: string;
    signInSuccess: string;
    welcomeBack: (name: string) => string;
    couldNotComplete: string;
    cancelled: string;
    expired: string;
    unverifiedEmail: string;
    mismatch: string;
  };
};

const EN: AuthPagesCopy = {
  shell: {
    mobileBack: "Back",
  },
  signin: {
    title: "Sign in",
    lede: "Your papers are where you left them.",
    emailLabel: "Email address",
    passwordLabel: "Password",
    remember: "Remember me",
    forgot: "Forgot?",
    submit: "Sign in",
    dividerGoogle: "or continue with Google",
    newHere: "New to Edico?",
    createAccount: "Create an account",
  },
  forgotPassword: {
    title: "Forgot your password?",
    lede: "Enter your account email. We will send a link that works once, to set a new password.",
    checkInbox: "Check your inbox.",
    devMode: "Dev mode:",
    openResetLink: "Open reset link",
    useDifferentEmail: "Use a different email",
    accountEmail: "Account email",
    sendReset: "Send reset link",
    backToSignIn: "Back to sign in",
    createAccount: "Create account",
  },
  resetPassword: {
    title: "Set a new password",
    lede: "Choose a strong password you have not used on Edico before. This link works once and expires in 30 minutes.",
    newPassword: "New password",
    newPasswordPlaceholder: "At least 8 characters, 1 letter and 1 number",
    confirmPassword: "Confirm password",
    confirmPlaceholder: "Repeat password",
    mismatch: "Passwords do not match.",
    updatePassword: "Update password",
    backToSignIn: "Back to sign in",
  },
  signup: {
    titleForm: "Create an account",
    ledeForm: "Your papers are saved to it, and you can open them on any computer.",
    titleVerify: "Check your email",
    ledeVerifyDev: (email) =>
      `Development mode: no email is sent to ${email}. Enter the code shown below.`,
    ledeVerify: (email) =>
      `We sent a 6-digit code to ${email}. Enter it below to finish creating your account.`,
    verificationCode: "Verification code",
    devNoEmailSent: "Development: no email sent",
    yourCodeIs: "Your verification code is",
    verifyAndCreate: "Verify and create account",
    backToForm: "Back to form",
    resendCode: "Resend code",
    resendCooldown: (seconds) => `Resend in ${seconds}s`,
    dividerGoogle: "or continue with Google",
    alreadyHave: "Already have an account?",
    signIn: "Sign in",
    fullNameLabel: "Full name",
    fullNamePlaceholder: "Dr. Jane Doe",
    affiliationLabel: "Affiliation",
    affiliationPlaceholder: "VNU, MIT, …",
    emailLabel: "Academic email",
    emailPlaceholder: "name@university.edu",
    passwordLabel: "Password",
    passwordPlaceholder: "At least 8 characters, 1 letter and 1 number",
    integrityPolicy:
      "I agree to Edico's editorial integrity policy: AI assists with language and structure; the author remains responsible for the science.",
    continue: "Continue",
    acceptPolicyError: "Please accept the editorial integrity policy to continue.",
    passwordTooShort: "Password must be at least 8 characters.",
    passwordTooLong: "Password must be at most 72 characters.",
    passwordNeedsLetter: "Password must include at least one letter.",
    passwordNeedsNumber: "Password must include at least one number.",
    strengthWeak: "Weak",
    strengthFair: "Fair",
    strengthGood: "Good",
    strengthStrong: "Strong",
  },
  sso: {
    continueWithGoogle: "Continue with Google",
  },
  googleCallback: {
    pageTitle: "Signing in - Edico",
    title: "One moment",
    lede: "We are verifying your Google account and opening your papers.",
    completing: "Completing Google sign-in…",
    noSession: "Google sign-in did not return a session. Please try again.",
    backToSignIn: "Back to sign in",
    signInFailed: "Sign in failed",
    signInSuccess: "Signed in",
    welcomeBack: (name) => `Welcome back, ${name}.`,
    couldNotComplete: "Could not complete Google sign-in.",
    cancelled: "Google sign-in was cancelled.",
    expired: "Sign-in session expired. Please try again.",
    unverifiedEmail:
      "Your Google account's e-mail address is not verified. Verify it with Google, then try again.",
    mismatch:
      "This sign-in was not started in this browser tab. Start it again from the sign-in page.",
  },
};

const VI: AuthPagesCopy = {
  shell: {
    mobileBack: "Quay lại",
  },
  signin: {
    title: "Đăng nhập",
    lede: "Các bài viết của bạn vẫn ở đúng chỗ bạn dừng lại.",
    emailLabel: "Email",
    passwordLabel: "Mật khẩu",
    remember: "Ghi nhớ đăng nhập",
    forgot: "Quên mật khẩu?",
    submit: "Đăng nhập",
    dividerGoogle: "hoặc tiếp tục với Google",
    newHere: "Mới dùng Edico?",
    createAccount: "Tạo tài khoản",
  },
  forgotPassword: {
    title: "Quên mật khẩu?",
    lede: "Nhập email tài khoản. Chúng tôi sẽ gửi một liên kết dùng một lần để đặt mật khẩu mới.",
    checkInbox: "Kiểm tra hộp thư.",
    devMode: "Dev mode:",
    openResetLink: "Mở liên kết đặt lại",
    useDifferentEmail: "Dùng email khác",
    accountEmail: "Email tài khoản",
    sendReset: "Gửi link đặt lại",
    backToSignIn: "Quay lại đăng nhập",
    createAccount: "Tạo tài khoản",
  },
  resetPassword: {
    title: "Đặt mật khẩu mới",
    lede: "Chọn mật khẩu mạnh mà bạn chưa từng dùng trên Edico. Liên kết chỉ dùng một lần và hết hạn sau 30 phút.",
    newPassword: "Mật khẩu mới",
    newPasswordPlaceholder: "Tối thiểu 8 ký tự, 1 chữ cái và 1 số",
    confirmPassword: "Xác nhận mật khẩu",
    confirmPlaceholder: "Nhập lại mật khẩu",
    mismatch: "Mật khẩu không khớp.",
    updatePassword: "Cập nhật mật khẩu",
    backToSignIn: "Quay lại đăng nhập",
  },
  signup: {
    titleForm: "Tạo tài khoản",
    ledeForm: "Bài viết được lưu vào tài khoản, mở lại được trên máy nào cũng được.",
    titleVerify: "Kiểm tra email",
    ledeVerifyDev: (email) =>
      `Chế độ dev: không gửi email tới ${email}. Nhập mã hiển thị bên dưới.`,
    ledeVerify: (email) =>
      `Chúng tôi đã gửi mã 6 chữ số tới ${email}. Nhập mã để hoàn tất tạo tài khoản.`,
    verificationCode: "Mã xác minh",
    devNoEmailSent: "Development: không gửi email",
    yourCodeIs: "Mã xác minh của bạn là",
    verifyAndCreate: "Xác minh và tạo tài khoản",
    backToForm: "Quay lại form",
    resendCode: "Gửi lại mã",
    resendCooldown: (seconds) => `Gửi lại sau ${seconds}s`,
    dividerGoogle: "hoặc tiếp tục với Google",
    alreadyHave: "Đã có tài khoản?",
    signIn: "Đăng nhập",
    fullNameLabel: "Họ và tên",
    fullNamePlaceholder: "TS. Nguyễn Văn A",
    affiliationLabel: "Đơn vị công tác",
    affiliationPlaceholder: "VNU, MIT, …",
    emailLabel: "Email học thuật",
    emailPlaceholder: "name@university.edu",
    passwordLabel: "Mật khẩu",
    passwordPlaceholder: "Tối thiểu 8 ký tự, 1 chữ cái và 1 số",
    integrityPolicy:
      "Tôi đồng ý với chính sách trung thực biên tập của Edico: AI hỗ trợ ngôn ngữ và cấu trúc; tác giả vẫn chịu trách nhiệm về khoa học.",
    continue: "Tiếp tục",
    acceptPolicyError: "Vui lòng chấp nhận chính sách trung thực biên tập để tiếp tục.",
    passwordTooShort: "Mật khẩu phải có ít nhất 8 ký tự.",
    passwordTooLong: "Mật khẩu tối đa 72 ký tự.",
    passwordNeedsLetter: "Mật khẩu phải có ít nhất một chữ cái.",
    passwordNeedsNumber: "Mật khẩu phải có ít nhất một số.",
    strengthWeak: "Yếu",
    strengthFair: "Trung bình",
    strengthGood: "Khá",
    strengthStrong: "Mạnh",
  },
  sso: {
    continueWithGoogle: "Tiếp tục với Google",
  },
  googleCallback: {
    pageTitle: "Đang đăng nhập - Edico",
    title: "Chờ một chút",
    lede: "Chúng tôi đang xác minh tài khoản Google và mở các bài viết của bạn.",
    completing: "Đang hoàn tất đăng nhập Google…",
    noSession: "Đăng nhập Google không trả về phiên làm việc. Vui lòng thử lại.",
    backToSignIn: "Quay lại đăng nhập",
    signInFailed: "Đăng nhập thất bại",
    signInSuccess: "Đã đăng nhập",
    welcomeBack: (name) => `Chào mừng trở lại, ${name}.`,
    couldNotComplete: "Không thể hoàn tất đăng nhập Google. Vui lòng thử lại.",
    cancelled: "Đăng nhập Google đã bị hủy.",
    expired: "Phiên đăng nhập đã hết hạn. Vui lòng thử lại.",
    unverifiedEmail:
      "Địa chỉ email của tài khoản Google chưa được xác minh. Hãy xác minh với Google rồi thử lại.",
    mismatch:
      "Lượt đăng nhập này không bắt đầu từ tab trình duyệt này. Hãy đăng nhập lại từ trang đăng nhập.",
  },
};

export function authPagesCopy(lang: UiLanguage): AuthPagesCopy {
  return lang === "vi" ? VI : EN;
}
