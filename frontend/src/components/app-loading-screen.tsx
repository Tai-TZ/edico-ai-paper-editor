import { clsx } from "clsx";

import { EdicoWordmark } from "@/components/edico-wordmark";
import { useLocale } from "@/components/locale-context";
import { commonCopy } from "@/lib/common-i18n";

type AppLoadingScreenProps = {
  label?: string;
  detail?: string;
  variant?: "fullscreen" | "inline" | "overlay";
  exiting?: boolean;
  className?: string;
};

export function AppLoadingScreen({
  label,
  detail,
  variant = "inline",
  exiting = false,
  className,
}: AppLoadingScreenProps) {
  const { locale } = useLocale();
  const text = label ?? commonCopy(locale).shell.loading;

  return (
    <div
      className={clsx(
        "app-loading-screen",
        `app-loading-screen--${variant}`,
        exiting && "app-loading-screen--exit",
        className,
      )}
      role="status"
      aria-live="polite"
      aria-busy={!exiting}
      aria-label={text}
    >
      {variant === "fullscreen" ? (
        <span className="text-3xl">
          <EdicoWordmark />
        </span>
      ) : null}
      <div className="app-loading-progress-track" role="presentation" aria-hidden>
        <div className="app-loading-progress-fill" />
      </div>
      <p className="text-sm font-medium">{text}</p>
      {detail ? <p className="text-sm text-muted-foreground">{detail}</p> : null}
    </div>
  );
}
