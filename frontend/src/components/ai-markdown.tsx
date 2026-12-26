import { useMemo, type ReactNode } from "react";
import ReactMarkdown, { type Components, type Options } from "react-markdown";

/** The address is shown before the click, and the editor stays open in its own tab. */
export function ReplyLink({ href, children }: { href?: string; children?: ReactNode }) {
  if (!href) return <>{children}</>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" title={href}>
      {children}
    </a>
  );
}

/**
 * The one place an AI reply becomes HTML. A paper, a PDF or an abstract the model read can tell it
 * to write an image whose address carries the user's text to someone else, and a browser loads an
 * image without a click: replies never contain one.
 */
export function AiMarkdown({ components, ...options }: Options) {
  const safe = useMemo(
    (): Components => ({ a: ReplyLink, ...components, img: () => null }),
    [components],
  );
  return <ReactMarkdown {...options} components={safe} />;
}
