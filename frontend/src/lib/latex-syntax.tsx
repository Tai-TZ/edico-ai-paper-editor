import { memo } from "react";

import { cutAtSpans, tokenizeLatexLine } from "@/lib/latex-tokenize";
import type { TextSpan } from "@/lib/word-diff";

export type { LatexToken } from "@/lib/latex-tokenize";

export const HighlightedLatexLine = memo(function HighlightedLatexLine({
  text,
  marks = [],
  markClass,
}: {
  text: string;
  /** Stretches of the line to mark, in order. */
  marks?: readonly TextSpan[];
  markClass?: string;
}) {
  const tokens = tokenizeLatexLine(text);

  if (tokens.length === 0) {
    return <span className="latex-tok-text">&nbsp;</span>;
  }

  return (
    <span className="latex-code-line">
      {cutAtSpans(tokens, marks).map((part, index) => {
        const code = part.tokens.map((token, i) => (
          <span key={i} className={`latex-tok-${token.type}`}>
            {token.text}
          </span>
        ));
        return part.inSpan ? (
          <mark key={index} className={markClass}>
            {code}
          </mark>
        ) : (
          code
        );
      })}
    </span>
  );
});
