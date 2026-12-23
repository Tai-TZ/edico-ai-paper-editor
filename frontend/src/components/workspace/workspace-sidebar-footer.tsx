import { LogOut, Moon, Sun } from "lucide-react";
import { useLocale } from "@/components/locale-context";
import { useTheme } from "@/components/theme-context";
import type { UiLanguage } from "@/lib/locale-store";
import { controlsCopy } from "@/lib/controls-i18n";

const LANG_OPTIONS: { id: UiLanguage; label: string }[] = [
  { id: "en", label: "ENG" },
  { id: "vi", label: "VIE" },
];

type WorkspaceSidebarFooterProps = {
  signOutLabel: string;
  onSignOut: () => void;
};

export function WorkspaceSidebarFooter({ signOutLabel, onSignOut }: WorkspaceSidebarFooterProps) {
  const { locale, setLocale } = useLocale();
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  const t = controlsCopy(locale);

  return (
    <div className="workspace-sidebar-footer">
      <div className="workspace-pref-dock" role="group" aria-label={t.preferences}>
        <div className="workspace-lang-segment" role="group" aria-label={t.interfaceLanguage}>
          {LANG_OPTIONS.map(({ id, label }) => {
            const active = locale === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => setLocale(id)}
                className={`workspace-lang-btn${active ? " is-active" : ""}`}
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
          className="workspace-theme-btn"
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

      <button type="button" onClick={onSignOut} className="workspace-signout-row">
        <LogOut className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
        <span>{signOutLabel}</span>
      </button>
    </div>
  );
}
