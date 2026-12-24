import { memo, useMemo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import { useLocale } from "@/components/locale-context";
import { linkSourceNumbers, sourceOfHref, type AskSource } from "@/lib/ask";
import { askCopy } from "@/lib/ask-i18n";
import type { UiLanguage } from "@/lib/locale-store";
import { useMarkdownMath } from "@/lib/markdown-math";

const REMARK_PLUGINS = [remarkGfm];

/**
 * In an answer written from papers, the only links are its source numbers: a URL or an image in the
 * text was made up by the model or planted in an abstract.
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
          className="text-[0.85em] font-medium text-primary no-underline hover:underline"
        >
          {children}
        </a>
      );
    },
    img: () => null,
  };
}

/**
 * Markdown is the costly part of a message; re-parse only when its text changes (or when the reply
 * finishes streaming). Math (`$…$`, KaTeX) renders only on finished replies — see useMarkdownMath.
 */
export const ChatMarkdown = memo(function ChatMarkdown({
  content,
  isStreaming,
  sources,
}: {
  content: string;
  isStreaming: boolean;
  sources?: AskSource[];
}) {
  const { locale } = useLocale();
  const math = useMarkdownMath(content, !isStreaming);
  const components = useMemo(
    () => (sources ? sourceComponents(sources, locale) : undefined),
    [sources, locale],
  );
  return (
    <ReactMarkdown
      remarkPlugins={math?.remarkPlugins ?? REMARK_PLUGINS}
      rehypePlugins={math?.rehypePlugins}
      components={components}
    >
      {sources ? linkSourceNumbers(content, sources) : content}
    </ReactMarkdown>
  );
});
