import { toast } from "sonner";

import { authToastCopy } from "@/lib/auth-toast-i18n";
import { getStoredLocale } from "@/lib/locale-store";

const copy = () => authToastCopy(getStoredLocale());

export const authToast = {
  signInSuccess(name?: string) {
    const t = copy().signedIn;
    toast.success(t.title, { description: t.body(name) });
  },
  signInError(message: string) {
    toast.error(copy().signInFailed, { description: message });
  },
  signUpSuccess() {
    const t = copy().accountCreated;
    toast.success(t.title, { description: t.body });
  },
  signUpError(message: string) {
    toast.error(copy().signUpFailed, { description: message });
  },
  signUpCodeSent() {
    const t = copy().codeSent;
    toast.success(t.title, { description: t.body });
  },
  signUpVerifyError(message: string) {
    toast.error(copy().verifyFailed, { description: message });
  },
  forgotPasswordSuccess() {
    const t = copy().resetLinkSent;
    toast.success(t.title, { description: t.body });
  },
  forgotPasswordError(message: string) {
    toast.error(copy().requestFailed, { description: message });
  },
  resetPasswordSuccess() {
    const t = copy().passwordUpdated;
    toast.success(t.title, { description: t.body });
  },
  resetPasswordError(message: string) {
    toast.error(copy().resetFailed, { description: message });
  },
  signOutSuccess() {
    const t = copy().signedOut;
    toast(t.title, { description: t.body });
  },
};
