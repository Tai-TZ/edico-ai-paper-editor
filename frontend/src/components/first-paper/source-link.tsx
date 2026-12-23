import { useLocale } from "@/components/locale-context";
import { SOURCES, type SourceId } from "@/lib/first-paper";
import { firstPaperCopy } from "@/lib/first-paper-i18n";

/** "Source: …" under a figure, pointing at the page the numbers come from. */
export function SourceLink({ ids }: { ids: readonly SourceId[] }) {
  const { locale } = useLocale();
  const t = firstPaperCopy(locale);
  return (
    <p className="mt-3 font-sans-ui text-xs text-muted-foreground">
      {t.source}
      {": "}
      {SOURCES.filter((s) => ids.includes(s.id)).map((source, index) => (
        <span key={source.id}>
          {index > 0 ? "; " : null}
          <a
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-4 hover:text-foreground"
          >
            {t.sources[source.id]}
          </a>
        </span>
      ))}
    </p>
  );
}
