import { memo, useMemo } from "react";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import { AiMarkdown, ReplyLink } from "@/components/ai-markdown";
import { useAsk } from "@/components/ask-context";
import { useLocale } from "@/components/locale-context";
import type { AskSource } from "@/lib/ask";
import { askCopy } from "@/lib/ask-i18n";
import type { UiLanguage } from "@/lib/locale-store";
import { useMarkdownMath } from "@/lib/markdown-math";
import type { PaperPassage } from "@/lib/paper-passages";
import { remarkSourceNumbers, sourceOfHref } from "@/lib/source-numbers";

const REMARK_PLUGINS = [remarkGfm];
const NUMBER_LINK = "text-[0.85em] font-medium text-primary no-underline hover:underline";

/**
 * In an answer written from papers, the only links are its source numbers: any other address was made
 * up by the model or planted in an abstract.
 */
function sourceComponents(sources: AskSource[], locale: UiLanguage): Components {
  return {
    a: ({ href, children }) => {
      const source = sourceOfHref(href, sources);
      if (!source) return <>{children}</>;
      return (
        <a
          href={source.url}
          target="_blank"
          rel="noopener noreferrer"
          title={source.title}
          aria-label={askCopy(locale).openSource(source.n, source.title)}
          className={NUMBER_LINK}
        >
          {children}
        </a>
      );
    },
  };
}

/** In an answer about the user's paper, a number opens the passage it names. */
function passageComponents(passages: PaperPassage[]): Components {
  return {
    a: ({ href, children }) => {
      const passage = sourceOfHref(href, passages);
      return passage ? (
        <PassageNumber passage={passage} />
      ) : (
        <ReplyLink href={href}>{children}</ReplyLink>
      );
    },
  };
}

function PassageNumber({ passage }: { passage: PaperPassage }) {
  const { locale } = useLocale();
  const open = useAsk()?.openPassage;
  const label = askCopy(locale).passages.open(passage.n, passage.file, passage.line);
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={!open}
      onClick={() => open?.(passage)}
      className={NUMBER_LINK}
    >
      [{passage.n}]
    </button>
  );
}

/**
 * Markdown is the costly part of a message; re-parse only when its text changes (or when the reply
 * finishes streaming). Math (`$…$`, KaTeX) renders only on finished replies — see useMarkdownMath.
 */
export const ChatMarkdown = memo(function ChatMarkdown({
  content,
  isStreaming,
  sources,
  passages,
}: {
  content: string;
  isStreaming: boolean;
  sources?: AskSource[];
  passages?: PaperPassage[];
}) {
  const { locale } = useLocale();
  const math = useMarkdownMath(content, !isStreaming);
  const plugins = math?.remarkPlugins ?? REMARK_PLUGINS;
  const numbered = sources ?? passages;
  const components = useMemo(() => {
    if (sources) return sourceComponents(sources, locale);
    return passages ? passageComponents(passages) : undefined;
  }, [sources, passages, locale]);
  return (
    <AiMarkdown
      remarkPlugins={numbered ? [...plugins, [remarkSourceNumbers, numbered]] : plugins}
      rehypePlugins={math?.rehypePlugins}
      components={components}
    >
      {content}
    </AiMarkdown>
  );
});
