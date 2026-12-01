import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppLoadingScreen } from "@/components/app-loading-screen";
import { AuthDisabledAccount, AuthShell } from "@/components/auth/auth-shell";
import { useLocale } from "@/components/locale-context";
import { authPagesCopy } from "@/lib/auth-pages-i18n";
import { toast } from "sonner";
import { completeOAuthSession, consumeOAuthNonce } from "@/lib/auth-store";

type GoogleCallbackSearch = { error_code?: string };

type Copy = ReturnType<typeof authPagesCopy>["googleCallback"];

/** The page's own wording for an error code; text from the URL is never shown. */
function errorMessage(code: string, t: Copy): string {
  switch (code) {
    case "cancelled":
      return t.cancelled;
    case "expired":
      return t.expired;
    case "unverified_email":
      return t.unverifiedEmail;
    case "mismatch":
      return t.mismatch;
    default:
      return t.couldNotComplete;
  }
}

export const Route = createFileRoute("/auth/google/callback")({
  validateSearch: (search: Record<string, unknown>): GoogleCallbackSearch => ({
    error_code: typeof search.error_code === "string" ? search.error_code : undefined,
  }),
  head: () => ({
    meta: [{ title: "Signing in — Edico" }],
  }),
  component: GoogleCallbackPage,
});

function safeReturnTo(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return "/projects";
  }
  return value;
}

type Outcome =
  | { kind: "pending" }
  | { kind: "error"; code: string }
  | { kind: "token"; token: string; remember: boolean; returnTo: string };

/**
 * Read what the sign-in left in the URL, then drop it from the address bar and history at once.
 * A token arrives in the fragment with the nonce this tab stored when it started the sign-in.
 */
function readOutcome(errorCode: string | undefined): Outcome {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  window.history.replaceState(null, "", window.location.pathname);
  if (errorCode) return { kind: "error", code: errorCode };
  const token = fragment.get("access_token");
  if (!token) return { kind: "error", code: "no_session" };
  if (!consumeOAuthNonce(fragment.get("nonce"))) return { kind: "error", code: "mismatch" };
  return {
    kind: "token",
    token,
    remember: fragment.get("remember") === "1",
    returnTo: safeReturnTo(fragment.get("return_to")),
  };
}

function GoogleCallbackPage() {
  const navigate = useNavigate();
  const { locale } = useLocale();
  const t = useMemo(() => authPagesCopy(locale).googleCallback, [locale]);
  const { error_code } = Route.useSearch();
  const [outcome, setOutcome] = useState<Outcome>({ kind: "pending" });
  const [message, setMessage] = useState(t.completing);
  // Read once, after mount: the server render has no fragment, and reading consumes the nonce.
  const read = useRef(false);
  useEffect(() => {
    if (read.current) return;
    read.current = true;
    setOutcome(readOutcome(error_code));
  }, [error_code]);
  const failed = outcome.kind === "error";
  const disabled = failed && outcome.code === "account_disabled";

  useEffect(() => {
    if (outcome.kind === "pending" || disabled) return;
    if (outcome.kind === "error") {
      const text = outcome.code === "no_session" ? t.noSession : errorMessage(outcome.code, t);
      setMessage(text);
      toast.error(t.signInFailed, { description: text });
      return;
    }
    let cancelled = false;
    void completeOAuthSession(outcome.token, outcome.remember).then((result) => {
      if (cancelled) return;
      if (!result.ok) {
        setMessage(t.couldNotComplete);
        toast.error(t.signInFailed, { description: t.couldNotComplete });
        return;
      }
      toast.success(t.signInSuccess, {
        description: result.user.name ? t.welcomeBack(result.user.name) : undefined,
      });
      navigate({ to: outcome.returnTo, replace: true });
    });
    return () => {
      cancelled = true;
    };
  }, [outcome, disabled, navigate, t]);

  if (disabled) {
    return (
      <AuthShell eyebrow={t.eyebrow} title={t.title} lede={t.lede}>
        <AuthDisabledAccount
          onUseAnotherAccount={() => navigate({ to: "/signin", replace: true })}
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell eyebrow={t.eyebrow} title={t.title} lede={t.lede}>
      <div className="flex flex-col items-center gap-4 py-8 text-center">
        {!failed ? <AppLoadingScreen variant="inline" className="min-h-0 py-0" /> : null}
        <p className="font-serif-body text-sm text-foreground/80 max-w-sm">{message}</p>
        {failed ? (
          <Link
            to="/signin"
            className="font-sans-ui uppercase text-xs tracking-widest underline underline-offset-4 hover:text-[color:var(--editorial-accent)]"
          >
            {t.backToSignIn}
          </Link>
        ) : null}
      </div>
    </AuthShell>
  );
}
