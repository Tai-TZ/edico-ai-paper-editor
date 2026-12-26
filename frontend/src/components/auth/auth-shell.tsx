import { Link } from "@tanstack/react-router";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useMemo, useState } from "react";
import { LanguageToggle } from "@/components/language-toggle";
import { useLocale } from "@/components/locale-context";
import { ThemeToggle } from "@/components/theme-toggle";
import { authPagesCopy } from "@/lib/auth-pages-i18n";
import { EdicoWordmark } from "@/components/edico-wordmark";
import { commonCopy } from "@/lib/common-i18n";
import { controlsCopy } from "@/lib/controls-i18n";

export function AuthShell({
  title,
  lede,
  children,
}: {
  title: string;
  lede: string;
  children: React.ReactNode;
}) {
  const { locale } = useLocale();

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background text-foreground">
      <header className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link
          to="/"
          className="flex min-h-11 items-center text-2xl"
          title={authPagesCopy(locale).shell.mobileBack}
        >
          <EdicoWordmark />
        </Link>
        <div className="flex items-center gap-2">
          <LanguageToggle />
          <ThemeToggle />
        </div>
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pt-4 pb-12 sm:items-center sm:pt-0 sm:pb-20">
        <div className="w-full max-w-md rounded-2xl bg-card p-6 shadow-sm sm:p-9">
          <h1 className="text-2xl leading-tight font-semibold tracking-tight sm:text-3xl">
            {title}
          </h1>
          <p className="mt-2 text-base leading-relaxed text-muted-foreground">{lede}</p>
          <div className="mt-7">{children}</div>
        </div>
      </main>
    </div>
  );
}

export function AuthField({
  id,
  label,
  icon,
  type = "text",
  required,
  autoComplete,
  value,
  onChange,
  placeholder,
  helper,
  error,
  showToggle,
}: {
  id: string;
  label: string;
  icon?: React.ReactNode;
  type?: string;
  required?: boolean;
  autoComplete?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  helper?: string;
  error?: string;
  showToggle?: boolean;
}) {
  const controls = controlsCopy(useLocale().locale);
  const [visible, setVisible] = useState(false);
  const inputType = showToggle ? (visible ? "text" : "password") : type;

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      <div
        className={`flex items-center rounded-md border bg-card transition-colors focus-within:outline-2 focus-within:-outline-offset-1 ${
          error
            ? "border-[color:var(--destructive)] focus-within:outline-[color:var(--destructive)]"
            : "border-input focus-within:outline-ring"
        }`}
      >
        {icon && <span className="pl-3 text-muted-foreground">{icon}</span>}
        <input
          id={id}
          type={inputType}
          required={required}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="h-11 w-full bg-transparent px-3 text-base placeholder:text-muted-foreground focus:outline-none"
        />
        {showToggle && (
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            className="flex h-11 w-11 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
            aria-label={visible ? controls.hidePassword : controls.showPassword}
          >
            {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        )}
      </div>
      {error ? (
        <p className="mt-1.5 text-sm text-destructive">{error}</p>
      ) : helper ? (
        <p className="mt-1.5 text-sm text-muted-foreground">{helper}</p>
      ) : null}
    </div>
  );
}

export function AuthDivider({ children }: { children: React.ReactNode }) {
  return (
    <div className="my-6 flex items-center gap-4 text-sm text-muted-foreground">
      <div className="h-px flex-1 bg-border" />
      <span>{children}</span>
      <div className="h-px flex-1 bg-border" />
    </div>
  );
}

export function AuthDisabledAccount({
  email,
  onUseAnotherAccount,
}: {
  email?: string;
  onUseAnotherAccount: () => void;
}) {
  const { locale } = useLocale();
  const t = useMemo(() => commonCopy(locale).auth.disabledAccount, [locale]);

  return (
    <div className="rounded-xl bg-secondary p-5">
      <h2 className="text-lg leading-snug font-semibold">{t.title}</h2>
      <p className="mt-3 text-sm text-foreground/75 leading-relaxed">{t.body}</p>
      {email ? (
        <p className="mt-4 tabular-nums text-xs text-foreground/60 break-all">{email}</p>
      ) : null}
      <button
        type="button"
        onClick={onUseAnotherAccount}
        className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-md border border-border bg-card px-4 text-base font-medium transition-colors hover:bg-background"
      >
        {t.useAnother}
      </button>
    </div>
  );
}

export function AuthAlert({ message }: { message: string }) {
  return (
    <div className="mb-5 border border-[color:var(--destructive)]/40 bg-[color:var(--destructive)]/5 px-4 py-3 rounded-md">
      <p className="text-sm text-[color:var(--destructive)]">{message}</p>
    </div>
  );
}

export function AuthSubmitButton({
  children,
  loading,
  disabled,
}: {
  children: React.ReactNode;
  loading?: boolean;
  disabled?: boolean;
}) {
  const { locale } = useLocale();
  const pleaseWait = useMemo(() => commonCopy(locale).auth.pleaseWait, [locale]);

  return (
    <button
      type="submit"
      disabled={disabled || loading}
      className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-base font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {loading ? (
        <>
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
          {pleaseWait}
        </>
      ) : (
        children
      )}
    </button>
  );
}
