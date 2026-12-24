import { createIsomorphicFn } from "@tanstack/react-start";
import { getCookie, setResponseHeader } from "@tanstack/react-start/server";

import { LOCALE_KEY, parseLocale } from "@/lib/locale-store";

/**
 * The language the server wrote this page in. The first render in the browser has to repeat it;
 * the choice stored in the browser takes over right after (see `LocaleProvider`).
 */
export const renderedLocale = createIsomorphicFn()
  .server(() => {
    // Shared caches must not hand one visitor's language to another.
    setResponseHeader("Vary", "Cookie");
    return parseLocale(getCookie(LOCALE_KEY));
  })
  .client(() => parseLocale(document.documentElement.lang));
