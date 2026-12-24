import { useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";

import { LocaleContext, type LocaleContextValue } from "@/components/locale-context";
import { applyLocale, getStoredLocale, subscribeLocale, type UiLanguage } from "@/lib/locale-store";

export function LocaleProvider({
  rendered,
  children,
}: {
  /** The language of the page the server sent; hydration has to start from it. */
  rendered: UiLanguage;
  children: ReactNode;
}) {
  const locale = useSyncExternalStore(subscribeLocale, getStoredLocale, () => rendered);

  // The server knows the choice only by its cookie, which a choice made before this release lacks.
  // Not `applyLocale(locale)`: `locale` is still the rendered one here and would replace the choice.
  useEffect(() => applyLocale(getStoredLocale()), []);

  const value = useMemo<LocaleContextValue>(() => ({ locale, setLocale: applyLocale }), [locale]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}
