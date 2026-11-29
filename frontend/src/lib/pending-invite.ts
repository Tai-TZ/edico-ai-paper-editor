/** An invitation opened while signed out, picked up again after sign-in (one tab, one use). */
const KEY = "edico-pending-invite";
const TOKEN_RE = /^[A-Za-z0-9_-]{20,200}$/;

export function rememberPendingInvite(token: string): void {
  if (typeof window === "undefined" || !TOKEN_RE.test(token)) return;
  window.sessionStorage.setItem(KEY, token);
}

export function takePendingInvite(): string | null {
  if (typeof window === "undefined") return null;
  const token = window.sessionStorage.getItem(KEY);
  window.sessionStorage.removeItem(KEY);
  return token && TOKEN_RE.test(token) ? token : null;
}
