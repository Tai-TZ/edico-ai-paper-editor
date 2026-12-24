import type { UiLanguage } from "@/lib/researcher-profile";

export type { UiLanguage };

/** Name of both the stored value and the cookie that tells the server the same thing. */
export const LOCALE_KEY = "edico-locale";
const ONE_YEAR_SECONDS = 31_536_000;

const listeners = new Set<() => void>();

export function parseLocale(value: string | null | undefined): UiLanguage {
  return value === "vi" ? "vi" : "en";
}

export function getStoredLocale(): UiLanguage {
  if (typeof window === "undefined") return "en";
  return parseLocale(localStorage.getItem(LOCALE_KEY));
}

export function subscribeLocale(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function applyLocale(locale: UiLanguage) {
  if (typeof document === "undefined") return;
  document.documentElement.lang = locale;
  localStorage.setItem(LOCALE_KEY, locale);
  document.cookie = `${LOCALE_KEY}=${locale}; path=/; max-age=${ONE_YEAR_SECONDS}; SameSite=Lax`;
  for (const listener of listeners) listener();
}
