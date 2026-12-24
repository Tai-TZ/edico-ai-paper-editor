import { useMemo, useSyncExternalStore, type ReactNode } from "react";

import { ThemeContext, type ThemeContextValue } from "@/components/theme-context";
import { applyTheme, getStoredTheme, subscribeTheme, type Theme } from "@/lib/theme-store";

// The server cannot see the stored theme. The colours are right from the first paint anyway: a
// script in the page head sets the `dark` class (see `__root.tsx`).
const renderedTheme = (): Theme => "light";

export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(subscribeTheme, getStoredTheme, renderedTheme);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      setTheme: applyTheme,
      toggleTheme: () => applyTheme(theme === "dark" ? "light" : "dark"),
    }),
    [theme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
