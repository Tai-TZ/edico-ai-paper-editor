import type { UiLanguage } from "@/lib/locale-store";

type Notice = { title: string; body: string };

/** Short notices after signing in, signing up, resetting a password or signing out. */
export type AuthToastCopy = {
  signedIn: { title: string; body: (name?: string) => string };
  signInFailed: string;
  accountCreated: Notice;
  signUpFailed: string;
  codeSent: Notice;
  verifyFailed: string;
  resetLinkSent: Notice;
  requestFailed: string;
  passwordUpdated: Notice;
  resetFailed: string;
  signedOut: Notice;
};

const EN: AuthToastCopy = {
  signedIn: {
    title: "Signed in",
    body: (name) => (name ? `Welcome back, ${name}.` : "You are now signed in."),
  },
  signInFailed: "Sign in failed",
  accountCreated: {
    title: "Account created",
    body: "Welcome to Edico. Your workspace is ready.",
  },
  signUpFailed: "Sign up failed",
  codeSent: {
    title: "Verification code sent",
    body: "Check your inbox and enter the 6-digit code below.",
  },
  verifyFailed: "Verification failed",
  resetLinkSent: {
    title: "Reset link sent",
    body: "If that email is on file, check your inbox for the next step.",
  },
  requestFailed: "Request failed",
  passwordUpdated: { title: "Password updated", body: "Redirecting you to sign in…" },
  resetFailed: "Reset failed",
  signedOut: { title: "Signed out", body: "You have been signed out successfully." },
};

const VI: AuthToastCopy = {
  signedIn: {
    title: "Đã đăng nhập",
    body: (name) => (name ? `Chào mừng ${name} quay lại.` : "Bạn đã đăng nhập."),
  },
  signInFailed: "Đăng nhập thất bại",
  accountCreated: {
    title: "Đã tạo tài khoản",
    body: "Chào mừng bạn đến với Edico. Không gian làm việc đã sẵn sàng.",
  },
  signUpFailed: "Đăng ký thất bại",
  codeSent: {
    title: "Đã gửi mã xác minh",
    body: "Kiểm tra hộp thư rồi nhập mã 6 chữ số bên dưới.",
  },
  verifyFailed: "Xác minh thất bại",
  resetLinkSent: {
    title: "Đã gửi liên kết đặt lại",
    body: "Nếu email này đã đăng ký, hãy kiểm tra hộp thư để làm bước tiếp theo.",
  },
  requestFailed: "Yêu cầu thất bại",
  passwordUpdated: {
    title: "Đã đổi mật khẩu",
    body: "Đang chuyển bạn tới trang đăng nhập…",
  },
  resetFailed: "Đặt lại mật khẩu thất bại",
  signedOut: { title: "Đã đăng xuất", body: "Bạn đã đăng xuất khỏi Edico." },
};

export function authToastCopy(locale: UiLanguage): AuthToastCopy {
  return locale === "vi" ? VI : EN;
}
