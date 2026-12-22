import {
  memo,
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  forwardRef,
} from "react";
import { useLatestRef } from "@/lib/use-latest-ref";

import { HighlightedLatexLine } from "@/lib/latex-syntax";
import {
  buildInlineSuggestionView,
  type DiffLineKind,
  type InlineSuggestionInput,
} from "@/lib/inline-suggestion";
import { nextLineKeys, type LineKeyState } from "@/lib/stable-line-keys";
import {
  readEditorSelection,
  type EditorSelectionContext,
  type SelectionAnchor,
} from "@/lib/editor-selection-anchor";
import type { SynctexWordHighlight } from "@/lib/synctex-highlight";
import { markSegments, type EditorMark } from "@/lib/editor-marks";
import type { CompletionSource } from "@/lib/latex-completion";
import { LatexCompletionList } from "@/components/editor/latex-completion-list";
import { useLatexCompletion } from "@/components/editor/use-latex-completion";

type MarkRect = {
  key: string;
  kind: EditorMark["kind"];
  top: number;
  left: number;
  width: number;
  height: number;
  color: string;
  label?: string;
};

/** `#rrggbb` with an alpha channel (marks are translucent over the text). */
function withAlpha(color: string, alpha: string): string {
  return /^#[0-9a-f]{6}$/i.test(color) ? `${color}${alpha}` : color;
}

export type LatexCodeEditorHandle = {
  scrollToLine: (line: number, start?: number, end?: number) => void;
};

type LatexCodeEditorProps = {
  latex: string;
  onLatexChange: (v: string) => void;
  onSelectionChange?: (v: string) => void;
  onSelectionContextChange?: (
    payload: { context: EditorSelectionContext; anchor: SelectionAnchor } | null,
  ) => void;
  onQuickEditRequest?: (payload: {
    context: EditorSelectionContext;
    anchor: SelectionAnchor;
  }) => void;
  fullHeight?: boolean;
  readOnly?: boolean;
  highlightLine?: number | null;
  synctexHighlight?: SynctexWordHighlight | null;
  inlineSuggestion?: InlineSuggestionInput | null;
  /** Other people's carets and selections, commented passages. */
  marks?: EditorMark[];
  /** The project's names to complete from (citation keys, labels, files); omit to turn it off. */
  getCompletionSource?: () => CompletionSource;
};

/** Line-number column; only re-renders when the line count or a highlighted range changes. */
const LatexGutterLines = memo(function LatexGutterLines({
  lineCount,
  highlightLine,
  changeStartLine,
  changeEndLine,
}: {
  lineCount: number;
  highlightLine: number | null;
  changeStartLine: number | null;
  changeEndLine: number | null;
}) {
  const rows = [];
  for (let i = 0; i < lineCount; i += 1) {
    const lineNo = i + 1;
    const inChange =
      changeStartLine !== null &&
      changeEndLine !== null &&
      lineNo >= changeStartLine &&
      lineNo <= changeEndLine;
    rows.push(
      <div
        key={i}
        className={`latex-line-num ${
          highlightLine === lineNo
            ? "bg-primary/15 text-primary font-semibold"
            : inChange
              ? "latex-line-num-change"
              : ""
        }`}
      >
        {lineNo}
      </div>,
    );
  }
  return rows;
});

/** One highlighted source row; memoized so typing re-renders only the rows whose text changed. */
const LatexCodeRow = memo(function LatexCodeRow({
  text,
  kind,
  inChange,
  highlightStart,
  highlightEnd,
}: {
  text: string;
  kind: DiffLineKind | undefined;
  inChange: boolean;
  highlightStart: number | null;
  highlightEnd: number | null;
}) {
  return (
    <div className={`latex-code-row ${inChange ? "latex-code-row-change" : ""}`}>
      {kind === "del" ? (
        <span className="latex-code-line diff-del">
          <HighlightedLatexLine text={text} />
        </span>
      ) : kind === "ins" ? (
        <span className="latex-code-line diff-ins">
          <HighlightedLatexLine text={text} />
        </span>
      ) : (
        <HighlightedLatexLine
          text={text}
          highlightRange={
            highlightStart !== null && highlightEnd !== null
              ? { start: highlightStart, end: highlightEnd }
              : null
          }
        />
      )}
    </div>
  );
});

export const LatexCodeEditor = forwardRef<LatexCodeEditorHandle, LatexCodeEditorProps>(
  function LatexCodeEditor(
    {
      latex,
      onLatexChange,
      onSelectionChange,
      onSelectionContextChange,
      onQuickEditRequest,
      fullHeight = false,
      readOnly: readOnlyProp = false,
      highlightLine = null,
      synctexHighlight = null,
      inlineSuggestion = null,
      marks,
      getCompletionSource,
    },
    ref,
  ) {
    const suggestionView = useMemo(
      () => (inlineSuggestion ? buildInlineSuggestionView(latex, inlineSuggestion) : null),
      [latex, inlineSuggestion],
    );
    const displayLatex = suggestionView?.displayLatex ?? latex;
    const lines = useMemo(() => displayLatex.split(/\r?\n/), [displayLatex]);
    const lineKeyStateRef = useRef<LineKeyState | null>(null);
    const lineKeys = useMemo(() => {
      const next = nextLineKeys(lineKeyStateRef.current, lines);
      lineKeyStateRef.current = next;
      return next.keys;
    }, [lines]);
    const readOnly = Boolean(suggestionView) || readOnlyProp;
    const gutterRef = useRef<HTMLDivElement>(null);
    const highlightRef = useRef<HTMLDivElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const measureProbeRef = useRef<HTMLSpanElement | null>(null);

    const completion = useLatexCompletion({
      textareaRef,
      text: latex,
      onChange: onLatexChange,
      getSource: readOnly ? undefined : getCompletionSource,
    });

    const showingSuggestion = Boolean(suggestionView);
    const publishSelection = useCallback(() => {
      const ta = textareaRef.current;
      // A read-only role may still select a passage (to comment on it); a suggestion preview may not.
      if (!ta || showingSuggestion) {
        onSelectionContextChange?.(null);
        return;
      }
      const picked = readEditorSelection(ta);
      if (picked) {
        onSelectionChange?.(picked.context.text);
        onSelectionContextChange?.(picked);
        return;
      }
      onSelectionChange?.("");
      onSelectionContextChange?.(null);
    }, [showingSuggestion, onSelectionChange, onSelectionContextChange]);

    const syncScroll = () => {
      const ta = textareaRef.current;
      if (!ta) return;
      if (gutterRef.current) gutterRef.current.scrollTop = ta.scrollTop;
      if (highlightRef.current) {
        highlightRef.current.scrollTop = ta.scrollTop;
        highlightRef.current.scrollLeft = ta.scrollLeft;
      }
      publishSelection();
    };

    const measurePrefixWidth = (prefix: string, reference: HTMLElement): number => {
      const host = reference.parentElement;
      if (!host) return prefix.length * 7.8;

      let probe = measureProbeRef.current;
      if (!probe) {
        probe = document.createElement("span");
        probe.setAttribute("aria-hidden", "true");
        probe.className = "latex-editor-canvas latex-measure-probe";
        probe.style.cssText =
          "position:absolute;visibility:hidden;white-space:pre;pointer-events:none;top:-9999px;left:0;height:auto;width:auto;overflow:visible;padding:0;border:0;margin:0;";
        host.appendChild(probe);
        measureProbeRef.current = probe;
      }

      const style = getComputedStyle(reference);
      probe.style.font = style.font;
      probe.style.fontSize = style.fontSize;
      probe.style.fontFamily = style.fontFamily;
      probe.style.fontWeight = style.fontWeight;
      probe.style.letterSpacing = style.letterSpacing;
      probe.style.tabSize = style.tabSize;
      probe.style.fontKerning = style.fontKerning;
      probe.style.fontFeatureSettings = style.fontFeatureSettings;
      probe.textContent = prefix.replace(/\t/g, "    ");
      return probe.getBoundingClientRect().width;
    };

    const scrollHorizontally = (line: number, start?: number, end?: number) => {
      const ta = textareaRef.current;
      const layer = highlightRef.current;
      if (!ta) return;

      void ta.scrollWidth;

      const margin = 72;
      const viewport = ta.clientWidth;
      const maxScroll = Math.max(0, ta.scrollWidth - viewport);

      const mark = layer?.querySelector("mark.latex-synctex-word-hit");
      if (mark && layer) {
        const layerRect = layer.getBoundingClientRect();
        const markRect = mark.getBoundingClientRect();
        const wordLeft = markRect.left - layerRect.left + ta.scrollLeft;
        const wordRight = wordLeft + markRect.width;

        let scrollLeft = ta.scrollLeft;
        if (wordLeft < scrollLeft + margin || wordRight > scrollLeft + viewport - margin) {
          scrollLeft = wordLeft - margin;
          if (wordRight - scrollLeft > viewport - margin) {
            scrollLeft = wordRight - viewport + margin;
          }
        }

        ta.scrollLeft = Math.max(0, Math.min(scrollLeft, maxScroll));
        syncScroll();
        return;
      }

      if (start == null || start < 0) return;

      const lineText = (ta.value.split(/\r?\n/)[line - 1] ?? "").replace(/\t/g, "    ");
      const wordEnd = end != null && end > start ? end : start + 1;
      const beforeWidth = measurePrefixWidth(lineText.slice(0, start), ta);
      const wordWidth = measurePrefixWidth(lineText.slice(start, wordEnd), ta);

      let scrollLeft = beforeWidth + wordWidth + margin - viewport;
      scrollLeft = Math.max(scrollLeft, beforeWidth - margin);
      scrollLeft = Math.max(0, Math.min(scrollLeft, maxScroll));
      ta.scrollLeft = scrollLeft;
      syncScroll();
    };

    const scrollToLineInternal = (line: number, start?: number, end?: number) => {
      const ta = textareaRef.current;
      if (!ta || line < 1) return;
      const lineHeight = ta.clientHeight > 0 ? getComputedStyle(ta).lineHeight : "21.45px";
      const lh = parseFloat(lineHeight) || 21.45;
      ta.scrollTop = Math.max(0, (line - 3) * lh);

      const runHorizontal = () => scrollHorizontally(line, start, end);
      runHorizontal();
      requestAnimationFrame(() => {
        runHorizontal();
        requestAnimationFrame(runHorizontal);
      });
      window.setTimeout(runHorizontal, 60);
      window.setTimeout(runHorizontal, 160);
      window.setTimeout(runHorizontal, 320);
    };

    const scrollToLineRef = useLatestRef(scrollToLineInternal);

    useImperativeHandle(ref, () => ({
      scrollToLine(line: number, start?: number, end?: number) {
        scrollToLineInternal(line, start, end);
      },
    }));

    const suggestionStartLine = suggestionView ? suggestionView.changeStartLine : null;
    const suggestionDisplayLatex = suggestionView?.displayLatex;
    useLayoutEffect(() => {
      if (suggestionStartLine === null) return;
      scrollToLineRef.current(suggestionStartLine);
    }, [suggestionDisplayLatex, suggestionStartLine, scrollToLineRef]);

    useLayoutEffect(() => {
      if (!highlightLine || highlightLine < 1) return;
      const start = synctexHighlight?.line === highlightLine ? synctexHighlight.start : undefined;
      const end = synctexHighlight?.line === highlightLine ? synctexHighlight.end : undefined;
      scrollToLineRef.current(highlightLine, start, end);
    }, [
      highlightLine,
      synctexHighlight?.line,
      synctexHighlight?.start,
      synctexHighlight?.end,
      scrollToLineRef,
    ]);

    const segments = useMemo(
      () => (marks?.length && !suggestionView ? markSegments(displayLatex, marks) : []),
      [marks, displayLatex, suggestionView],
    );
    const [markRects, setMarkRects] = useState<MarkRect[]>([]);
    const [layoutTick, setLayoutTick] = useState(0);
    useLayoutEffect(() => {
      const onResize = () => setLayoutTick((n) => n + 1);
      window.addEventListener("resize", onResize);
      return () => window.removeEventListener("resize", onResize);
    }, []);
    useLayoutEffect(() => {
      const ta = textareaRef.current;
      if (!ta || !segments.length) {
        setMarkRects((prev) => (prev.length ? [] : prev));
        return;
      }
      const style = getComputedStyle(ta);
      const lineHeight = parseFloat(style.lineHeight) || 21.45;
      const padTop = parseFloat(style.paddingTop) || 0;
      const padLeft = parseFloat(style.paddingLeft) || 0;
      const eolWidth = measurePrefixWidth(" ", ta) || 7;
      const next: MarkRect[] = segments.map((seg) => {
        const lineText = lines[seg.line] ?? "";
        const left = padLeft + measurePrefixWidth(lineText.slice(0, seg.colStart), ta);
        const width =
          seg.kind === "caret"
            ? 2
            : Math.max(
                2,
                measurePrefixWidth(lineText.slice(seg.colStart, seg.colEnd), ta) +
                  (seg.throughEol ? eolWidth : 0),
              );
        return {
          key: seg.key,
          kind: seg.kind,
          top: padTop + seg.line * lineHeight,
          left,
          width,
          height: lineHeight,
          color: seg.color,
          label: seg.label,
        };
      });
      setMarkRects(next);
    }, [segments, lines, layoutTick]);

    return (
      <div
        className={`latex-editor-shell flex min-h-0 w-full min-w-0 overflow-hidden ${
          fullHeight
            ? "h-full flex-1 rounded-none border-0 shadow-none"
            : "flex-1 rounded-xl border border-border/50 shadow-[0_4px_24px_-8px_rgba(15,23,42,0.12)]"
        }`}
      >
        <div
          ref={gutterRef}
          className="latex-gutter shrink-0 overflow-hidden select-none py-4 pr-2 pl-3 md:pr-3 md:pl-4 text-right font-mono text-[11px] leading-[1.65]"
        >
          <LatexGutterLines
            lineCount={lines.length}
            highlightLine={highlightLine}
            changeStartLine={suggestionView ? suggestionView.changeStartLine : null}
            changeEndLine={suggestionView ? suggestionView.changeEndLine : null}
          />
        </div>

        <div className="latex-code-area relative min-h-0 min-w-0 flex-1">
          <div
            ref={highlightRef}
            aria-hidden
            className="latex-highlight-layer latex-editor-canvas pointer-events-none absolute inset-0 overflow-hidden"
          >
            {lines.map((line, i) => {
              const lineNo = i + 1;
              const highlighted = synctexHighlight?.line === lineNo;
              return (
                <LatexCodeRow
                  key={lineKeys[i]}
                  text={line}
                  kind={suggestionView?.lines[i]?.kind}
                  inChange={suggestionView !== null && suggestionView.lines[i]?.kind !== "normal"}
                  highlightStart={highlighted ? synctexHighlight.start : null}
                  highlightEnd={highlighted ? synctexHighlight.end : null}
                />
              );
            })}
            {markRects.map((rect) =>
              rect.kind === "caret" ? (
                <span
                  key={rect.key}
                  className="latex-remote-caret"
                  style={{
                    top: rect.top,
                    left: rect.left,
                    height: rect.height,
                    backgroundColor: rect.color,
                  }}
                >
                  {rect.label ? (
                    <span
                      className="latex-remote-caret-label"
                      style={{ backgroundColor: rect.color }}
                    >
                      {rect.label}
                    </span>
                  ) : null}
                </span>
              ) : (
                <span
                  key={rect.key}
                  className={
                    rect.kind === "comment" ? "latex-mark-comment" : "latex-mark-selection"
                  }
                  style={{
                    top: rect.top,
                    left: rect.left,
                    width: rect.width,
                    height: rect.height,
                    backgroundColor: withAlpha(rect.color, rect.kind === "comment" ? "2e" : "33"),
                    borderBottomColor: rect.kind === "comment" ? rect.color : undefined,
                  }}
                />
              ),
            )}
          </div>

          <textarea
            ref={textareaRef}
            value={displayLatex}
            readOnly={readOnly}
            wrap="off"
            onChange={(e) => {
              if (readOnly) return;
              onLatexChange(e.target.value);
              if ((e.nativeEvent as InputEvent).isComposing) completion.close();
              else completion.refresh();
            }}
            onMouseUp={publishSelection}
            onKeyUp={publishSelection}
            aria-autocomplete={getCompletionSource && !readOnly ? "list" : undefined}
            aria-controls={completion.open ? completion.listId : undefined}
            aria-activedescendant={
              completion.open ? `${completion.listId}-${completion.open.active}` : undefined
            }
            onKeyDown={(e) => {
              if (completion.onKeyDown(e)) return;
              if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "k" || readOnly) return;
              const ta = textareaRef.current;
              if (!ta || !onQuickEditRequest) return;
              const picked = readEditorSelection(ta);
              if (!picked?.context.text.trim()) return;
              e.preventDefault();
              onQuickEditRequest(picked);
            }}
            onSelect={() => {
              publishSelection();
              completion.onCaretMove();
            }}
            onBlur={() => {
              completion.close();
              window.setTimeout(() => onSelectionContextChange?.(null), 180);
            }}
            onScroll={() => {
              syncScroll();
              completion.reposition();
            }}
            spellCheck={false}
            className={`latex-input latex-input-overlay latex-editor-canvas absolute inset-0 min-h-0 w-full resize-none overflow-auto bg-transparent outline-none ${
              readOnly ? "latex-input-readonly cursor-default" : ""
            }`}
          />
          {completion.open ? (
            <LatexCompletionList completion={completion} textarea={textareaRef} />
          ) : null}
        </div>
      </div>
    );
  },
);
