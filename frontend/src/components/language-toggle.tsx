import { useLocale } from "@/components/locale-context";
import type { UiLanguage } from "@/lib/locale-store";
import { controlsCopy } from "@/lib/controls-i18n";

const OPTIONS: { id: UiLanguage; label: string; name: string }[] = [
  { id: "en", label: "ENG", name: "English" },
  { id: "vi", label: "VIE", name: "Tiếng Việt" },
];

export function LanguageToggle({ className = "" }: { className?: string }) {
  const { locale, setLocale } = useLocale();

  return (
    <div
      className={`inline-flex shrink-0 gap-0.5 rounded-md bg-secondary p-0.5 ${className}`}
      role="group"
      aria-label={controlsCopy(locale).interfaceLanguage}
    >
      {OPTIONS.map(({ id, label, name }) => (
        <button
          key={id}
          type="button"
          aria-pressed={locale === id}
          onClick={() => setLocale(id)}
          className="h-9 rounded-sm px-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs"
          title={name}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
