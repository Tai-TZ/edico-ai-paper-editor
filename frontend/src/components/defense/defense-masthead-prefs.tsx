import { Moon, Sun } from "lucide-react";
import { useLocale } from "@/components/locale-context";
import { useTheme } from "@/components/theme-context";
import { controlsCopy } from "@/lib/controls-i18n";

const LANG_OPTIONS = [
  { id: "en" as const, label: "ENG" },
  { id: "vi" as const, label: "VIE" },
];

export function DefenseMastheadPrefs() {
  const { locale, setLocale } = useLocale();
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  const t = controlsCopy(locale);

  return (
    <div className="defense-masthead-prefs" role="group" aria-label={t.preferences}>
      <div className="defense-masthead-lang" role="group" aria-label={t.interfaceLanguage}>
        {LANG_OPTIONS.map(({ id, label }) => {
          const active = locale === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onClick={() => setLocale(id)}
              className={`defense-masthead-lang-btn${active ? " is-active" : ""}`}
              title={id === "en" ? "English" : "Tiếng Việt"}
            >
              {label}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={toggleTheme}
        className="defense-masthead-theme-btn"
        aria-label={isDark ? t.switchToLight : t.switchToDark}
        title={isDark ? t.lightMode : t.darkMode}
      >
        {isDark ? (
          <Sun className="h-3.5 w-3.5" strokeWidth={1.5} />
        ) : (
          <Moon className="h-3.5 w-3.5" strokeWidth={1.5} />
        )}
      </button>
    </div>
  );
}
