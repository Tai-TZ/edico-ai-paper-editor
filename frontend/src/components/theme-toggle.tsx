import { Moon, Sun } from "lucide-react";

import { useTheme } from "@/components/theme-context";
import { useLocale } from "@/components/locale-context";
import { controlsCopy } from "@/lib/controls-i18n";

export function ThemeToggle({ className = "" }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  const t = controlsCopy(useLocale().locale);

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground ${className}`}
      aria-label={isDark ? t.switchToLight : t.switchToDark}
      title={isDark ? t.lightMode : t.darkMode}
    >
      {/* Picked by CSS: the page is painted before React knows the stored theme. */}
      <Sun className="hidden h-4 w-4 dark:block" strokeWidth={1.75} />
      <Moon className="h-4 w-4 dark:hidden" strokeWidth={1.75} />
    </button>
  );
}
