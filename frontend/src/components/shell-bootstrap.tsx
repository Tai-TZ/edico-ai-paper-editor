import { useHydrated, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { AppLoadingScreen } from "@/components/app-loading-screen";
import { useLocale } from "@/components/locale-context";
import { commonCopy } from "@/lib/common-i18n";

/** Length of the `.app-loading-screen--exit` fade. */
const EXIT_MS = 280;

/**
 * Covers a page that only renders in the browser (`ssr: false`), which the server sends empty,
 * until it is there. Every other page arrives with its content and is never covered.
 */
export function ShellBootstrap() {
  const router = useRouter();
  const { locale } = useLocale();
  const hydrated = useHydrated();
  const [covering, setCovering] = useState(() =>
    router.state.matches.some((match) => match.ssr === false),
  );

  useEffect(() => {
    const timer = window.setTimeout(() => setCovering(false), EXIT_MS);
    return () => window.clearTimeout(timer);
  }, []);

  if (!covering) return null;
  const t = commonCopy(locale).shell;
  return (
    <AppLoadingScreen
      label={t.loadingRoute}
      eyebrow={t.loadingEyebrow}
      variant="fullscreen"
      exiting={hydrated}
    />
  );
}
