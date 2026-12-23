import { Moon, Sun } from "lucide-react";

import { useTheme } from "@/components/theme-context";
import { useLocale } from "@/components/locale-context";
import { controlsCopy } from "@/lib/controls-i18n";

export function ThemeToggle({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  const t = controlsCopy(useLocale().locale);

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={`theme-toggle inline-flex items-center justify-center gap-2 border border-foreground/40 bg-background text-foreground transition-colors hover:bg-foreground hover:text-background ${compact ? "h-10 w-10" : "px-3 py-2 min-h-[40px]"} ${className}`}
      aria-label={isDark ? t.switchToLight : t.switchToDark}
      title={isDark ? t.lightMode : t.darkMode}
    >
      {isDark ? (
        <Sun className="h-4 w-4 shrink-0" strokeWidth={1.5} />
      ) : (
        <Moon className="h-4 w-4 shrink-0" strokeWidth={1.5} />
      )}
      {!compact && (
        <span className="font-sans-ui text-[11px] uppercase tracking-widest">
          {isDark ? t.light : t.dark}
        </span>
      )}
    </button>
  );
}
