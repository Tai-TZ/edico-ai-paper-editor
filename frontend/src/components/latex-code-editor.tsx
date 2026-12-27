import {
  memo,
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  forwardRef,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";

import { useLatestRef } from "@/lib/use-latest-ref";
import { useStableCallback } from "@/lib/use-stable-callback";
import { offsetAfter, type DiffLine } from "@/lib/line-diff";
import type { WordDiffLine } from "@/lib/word-diff";
import { HighlightedLatexLine } from "@/lib/latex-syntax";
import { buildInlineSuggestionView, type InlineSuggestionInput } from "@/lib/inline-suggestion";
import { firstRowOf, rowsOf, toLines, toRows, type LineRows } from "@/lib/line-rows";
import { linesToDraw, type LineWindow } from "@/lib/line-window";
import { nextLineKeys, type LineKeyState } from "@/lib/stable-line-keys";
import {
  getSelectionAnchor,
  readEditorSelection,
  type EditorSelectionContext,
  type SelectionAnchor,
} from "@/lib/editor-selection-anchor";
import type { SynctexWordHighlight } from "@/lib/synctex-highlight";
import { markSegments, type EditorMark } from "@/lib/editor-marks";
import { topOfRow } from "@/lib/text-geometry";
import { useLineWrap } from "@/lib/line-wrap";
import type { CompletionSource } from "@/lib/latex-completion";
import { LatexCompletionList } from "@/components/editor/latex-completion-list";
import { LatexDropLine } from "@/components/editor/latex-drop-line";
import { useFileDrop, type FileTarget } from "@/components/editor/use-file-drop";
import { useLatexCompletion } from "@/components/editor/use-latex-completion";
import { useTextGeometry } from "@/components/editor/use-text-geometry";
import { useTypingKeys } from "@/components/editor/use-typing-keys";
import { LatexSpellingList } from "@/components/editor/latex-spelling-list";
import { useSpellingFixes } from "@/components/editor/use-spelling-fixes";
import type { Misspelling } from "@/lib/spelling/check";
import { followText, type Spelling, type SpellingMarks } from "@/lib/spelling/lines";
import { editField } from "@/lib/edit-field";
import type { TextState } from "@/lib/latex-typing";
import type { EditingAction } from "@/lib/shortcut-keys";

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

/** Before the editor is measured: enough lines for a first screen. */
const FIRST_VIEW: LineWindow = { start: 0, end: 60 };

export type LatexCodeEditorHandle = {
  scrollToLine: (line: number, start?: number, end?: number) => void;
  /** Put the caret at `offset`, scrolling only when that is out of view. */
  moveCaret: (offset: number, options?: { focus?: boolean }) => void;
  /** Bold, italic or a comment, for the selected text or at the caret. */
  format: (action: EditingAction) => void;
  /** Shows the corrections of the next misspelled word; false when there is none. */
  nextMisspelling: (options?: { focus?: boolean }) => boolean;
};

/** What to find again when the editor is mounted anew: in the other layout, or back on its tab. */
export type EditorPlace = {
  /** A place in one file means nothing in another. */
  file: string | undefined;
  selection: [start: number, end: number, direction: HTMLTextAreaElement["selectionDirection"]];
  focused: boolean;
  /** In lines, not pixels: they are less tall on a phone, and wrap at another place. */
  topLine: number;
  scrollLeft: number;
  /** The line the editor had last been asked to show. */
  askedLine: number | null;
};

const NOT_PLACED: EditorPlace["selection"] = [0, 0, "none"];

/**
 * Select in the field and leave the focus where it is: Safari moves it to the field, which would
 * open the keyboard of a phone.
 */
function selectOnly(ta: HTMLTextAreaElement, ...selection: EditorPlace["selection"]) {
  const focused = document.activeElement;
  ta.setSelectionRange(...selection);
  if (document.activeElement === focused) return;
  ta.blur();
  if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
}

type LatexCodeEditorProps = {
  latex: string;
  /** Path of the file `latex` is the text of. */
  file?: string;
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
  /** The misspelled words, to be underlined and corrected. */
  spelling?: Spelling | null;
  /** The project's names to complete from (citation keys, labels, files); omit to turn it off. */
  getCompletionSource?: () => CompletionSource;
  /** Takes files dropped on the text and images pasted into it. */
  fileTarget?: FileTarget;
  /** Filled when the editor unmounts, read when it mounts. */
  placeRef?: RefObject<EditorPlace | null>;
};

/** In the preview of a change, the lines keep the number they have in the file. */
const COMPARED_NUMBER: Record<DiffLine["kind"], (line: DiffLine) => number | string | undefined> = {
  same: (line) => line.oldNo,
  del: () => "\u2212",
  ins: () => "+",
};

/** Numbers of the drawn lines; only re-renders when those or a highlighted range change. */
const LatexGutterLines = memo(function LatexGutterLines({
  start,
  end,
  highlightLine,
  comparison,
  rows: lineRows,
  rowHeight,
}: LineWindow & {
  highlightLine: number | null;
  /** When a change is shown: its lines, old and new. */
  comparison: readonly WordDiffLine[] | undefined;
  rows: LineRows;
  rowHeight: number;
}) {
  const rows = [];
  for (let lineNo = start + 1; lineNo <= end; lineNo += 1) {
    const line = comparison?.[lineNo - 1];
    const state =
      highlightLine === lineNo
        ? "bg-primary/15 text-primary font-semibold"
        : line && line.kind !== "same"
          ? `diff-${line.kind}`
          : "";
    rows.push(
      <div
        key={lineNo}
        className={`latex-line-num ${state}`}
        style={lineRows ? { height: rowsOf(lineRows, lineNo - 1) * rowHeight } : undefined}
      >
        {line ? COMPARED_NUMBER[line.kind](line) : lineNo}
      </div>,
    );
  }
  return rows;
});

const NOTHING_MISSPELLED: SpellingMarks["byLine"] = new Map();

/** One highlighted source row; memoized so typing re-renders only the rows whose text changed. */
const LatexCodeRow = memo(function LatexCodeRow({
  text,
  kind = "same",
  words,
  highlightStart,
  highlightEnd,
  misspelled = [],
}: {
  text: string;
  /** In the preview of a change: whether the line is old or new, and which of its words. */
  kind: DiffLine["kind"] | undefined;
  words: WordDiffLine["words"];
  highlightStart: number | null;
  highlightEnd: number | null;
  misspelled: readonly Misspelling[] | undefined;
}) {
  if (kind !== "same") {
    return (
      <div className={`latex-code-row diff-${kind}`}>
        <HighlightedLatexLine
          text={text}
          marks={words ?? [{ start: 0, end: text.length }]}
          markClass="diff-word"
        />
      </div>
    );
  }
  const marks =
    highlightStart !== null && highlightEnd !== null
      ? [
          ...misspelled.filter(({ end }) => end <= highlightStart),
          { start: highlightStart, end: highlightEnd, className: "latex-synctex-word-hit" },
          ...misspelled.filter(({ start }) => start >= highlightEnd),
        ]
      : misspelled;
  return (
    <div className="latex-code-row">
      <HighlightedLatexLine text={text} marks={marks} markClass="latex-misspelled" />
    </div>
  );
});

export const LatexCodeEditor = forwardRef<LatexCodeEditorHandle, LatexCodeEditorProps>(
  function LatexCodeEditor(
    {
      latex,
      file,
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
      spelling = null,
      getCompletionSource,
      fileTarget,
      placeRef,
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
    const highlightRef = useRef<HTMLDivElement>(null);
    /** The drawn lines and their numbers, moved along with the textarea's scroll position. */
    const codeRef = useRef<HTMLDivElement>(null);
    const numbersRef = useRef<HTMLDivElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const scrolledRef = useRef({ topLine: 0, scrollLeft: 0 });
    /** The last selection in the text itself, not in a preview of a change. */
    const selectionRef = useRef<{ file?: string; selection: EditorPlace["selection"] } | null>(
      null,
    );
    const underPreviewRef = useRef<{
      file: string | undefined;
      latex: string;
      selection: EditorPlace["selection"];
    } | null>(null);

    const [view, setView] = useState(FIRST_VIEW);
    // The text can get shorter than the view before the scroll position has followed.
    const drawnStart = Math.min(view.start, lines.length - 1);
    const drawnEnd = Math.min(view.end, lines.length);

    const wrap = useLineWrap();
    const { mirrorRef, geometry, getGeometry, measure, forgetMeasured } = useTextGeometry({
      textareaRef,
      lines,
      wrap,
    });
    const { rowHeight, rows } = geometry;

    const completion = useLatexCompletion({
      textareaRef,
      text: latex,
      getGeometry,
      onChange: onLatexChange,
      getSource: readOnly ? undefined : getCompletionSource,
    });

    const typing = useTypingKeys({
      textareaRef,
      file,
      readOnly,
      write({ text, start, end }: TextState) {
        const ta = textareaRef.current;
        if (!ta) return;
        const { scrollTop, scrollLeft } = ta;
        // The selection can only be set once React knows the text.
        flushSync(() => editField(ta, text, onLatexChange));
        ta.setSelectionRange(start, end);
        ta.scrollTop = scrollTop;
        ta.scrollLeft = scrollLeft;
        if (start === end) {
          // Scroll no more than it takes to see the caret.
          const { top, bottom, left } = getSelectionAnchor(ta, end, getGeometry());
          if (top < 0) ta.scrollTop += top;
          else if (bottom > ta.clientHeight) ta.scrollTop += bottom - ta.clientHeight;
          if (left < 0 || left > ta.clientWidth) ta.scrollLeft += left - ta.clientWidth / 2;
        }
        completion.refresh();
      },
    });

    const misspelled = useMemo(
      () => (spelling && !readOnly ? followText(spelling, lines) : NOTHING_MISSPELLED),
      [spelling, readOnly, lines],
    );
    const spellingFixes = useSpellingFixes({
      textareaRef,
      latex: displayLatex,
      getGeometry,
      spelling,
      marks: misspelled,
      write: typing.write,
    });

    const fileDrop = useFileDrop({
      textareaRef,
      getGeometry,
      target: readOnly ? undefined : fileTarget,
    });

    const showingSuggestion = Boolean(suggestionView);
    const publishSelection = useCallback(() => {
      const ta = textareaRef.current;
      // A read-only role may still select a passage (to comment on it); a suggestion preview may not.
      if (!ta || showingSuggestion) {
        onSelectionContextChange?.(null);
        return;
      }
      const picked = readEditorSelection(ta, getGeometry());
      if (picked) {
        onSelectionChange?.(picked.context.text);
        onSelectionContextChange?.(picked);
        return;
      }
      onSelectionChange?.("");
      onSelectionContextChange?.(null);
    }, [showingSuggestion, onSelectionChange, onSelectionContextChange, getGeometry]);

    /** Move the drawn lines to where the textarea is scrolled, and draw those coming into view. */
    const syncView = useCallback(() => {
      const ta = textareaRef.current;
      if (!ta?.clientWidth) return; // not on screen
      const { scrollTop, scrollLeft } = ta;
      const laidOut = getGeometry();
      scrolledRef.current = {
        topLine: toLines(laidOut.rows, scrollTop / laidOut.rowHeight),
        scrollLeft,
      };
      // A transform, not a scroll offset: without scrollbars of their own these layers cannot scroll
      // as far as the textarea, and the widest line, which sets how far right, may not be drawn.
      codeRef.current?.style.setProperty(
        "transform",
        `translate(${-scrollLeft}px, ${-scrollTop}px)`,
      );
      numbersRef.current?.style.setProperty("transform", `translateY(${-scrollTop}px)`);
      const { start, end } = linesToDraw(scrollTop, ta.clientHeight, laidOut);
      setView((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    }, [getGeometry]);

    const scrollToTopLine = (ta: HTMLTextAreaElement, topLine: number) => {
      const laidOut = getGeometry();
      ta.scrollTop = toRows(laidOut.rows, topLine) * laidOut.rowHeight;
    };

    const layOut = useStableCallback(() => {
      const ta = textareaRef.current;
      const rewrapped = measure();
      // Lines that wrap at another place keep the text that was at the top there.
      if (rewrapped && ta) scrollToTopLine(ta, scrolledRef.current.topLine);
      // Shorter text can leave the textarea scrolled less far than it was.
      syncView();
      if (rewrapped && document.activeElement === ta) {
        publishSelection();
        completion.reposition();
        spellingFixes.reposition();
      }
    });
    useLayoutEffect(layOut, [lines, wrap, layOut]);

    useLayoutEffect(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      const observer = new ResizeObserver(() => flushSync(layOut));
      observer.observe(ta);
      const onFonts = () => {
        forgetMeasured();
        layOut();
      };
      document.fonts.addEventListener("loadingdone", onFonts);
      return () => {
        observer.disconnect();
        document.fonts.removeEventListener("loadingdone", onFonts);
      };
    }, [layOut, forgetMeasured]);

    /** Columns can lie past the end of a line that has been edited since they were found. */
    const partsOfLine = (line: number, from: number, to: number) => {
      const text = lines[line - 1] ?? "";
      return getGeometry().partsOf(text, Math.min(from, text.length), Math.min(to, text.length));
    };

    const scrollHorizontally = (line: number, start?: number, end?: number) => {
      const ta = textareaRef.current;
      const layer = highlightRef.current;
      if (!ta || wrap) return; // wrapped lines have nothing beside them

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
        syncView();
        return;
      }

      if (start == null || start < 0) return;

      const [word] = partsOfLine(line, start, end != null && end > start ? end : start + 1);

      let scrollLeft = word.left + word.width + margin - viewport;
      scrollLeft = Math.max(scrollLeft, word.left - margin);
      scrollLeft = Math.max(0, Math.min(scrollLeft, maxScroll));
      ta.scrollLeft = scrollLeft;
      syncView();
    };

    const scrollToLineInternal = (line: number, start?: number, end?: number) => {
      const ta = textareaRef.current;
      if (!ta || line < 1) return;
      const laidOut = getGeometry();
      // In a long paragraph the word can be many rows below the start of its line.
      const [place] = start != null && start >= 0 ? partsOfLine(line, start, start) : [{ row: 0 }];
      const row = firstRowOf(laidOut.rows, line - 1) + place.row;
      ta.scrollTop = Math.max(0, (row - 2) * laidOut.rowHeight);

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

    const moveCaret = (offset: number, focus: boolean) => {
      const ta = textareaRef.current;
      if (!ta) return;
      selectOnly(ta, offset, offset, "none");
      if (focus) ta.focus({ preventScroll: true });
      const { top, bottom, left } = getSelectionAnchor(ta, offset, getGeometry());
      if (top < 0 || bottom > ta.clientHeight) ta.scrollTop += top - ta.clientHeight / 2;
      if (left < 0 || left > ta.clientWidth) ta.scrollLeft += left - ta.clientWidth / 2;
    };

    useImperativeHandle(ref, () => ({
      scrollToLine(line: number, start?: number, end?: number) {
        scrollToLineInternal(line, start, end);
      },
      moveCaret: (offset: number, { focus = false } = {}) => moveCaret(offset, focus),
      format(action: EditingAction) {
        textareaRef.current?.focus({ preventScroll: true });
        typing.run(action);
      },
      nextMisspelling: ({ focus = false } = {}) =>
        spellingFixes.showNext((offset) => moveCaret(offset, focus)),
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

    // A preview puts another text in the field, which sends the caret to the end. Once the change is
    // rejected the selection is back; once it is accepted, the caret is where the selection ended.
    // In a file opened to show the change, nobody has placed the caret yet: it stays at the start.
    useLayoutEffect(() => {
      const kept = underPreviewRef.current?.file === file ? underPreviewRef.current : null;
      const placed = selectionRef.current?.file === file ? selectionRef.current : null;
      let selection = (kept ?? placed)?.selection ?? NOT_PLACED;
      if (kept && kept.latex !== latex) {
        const caret = offsetAfter(kept.latex, latex, selection[1]);
        selection = [caret, caret, "none"];
      }
      underPreviewRef.current = showingSuggestion ? { file, latex, selection } : null;
      if (kept && !showingSuggestion && textareaRef.current) {
        selectOnly(textareaRef.current, ...selection);
      }
    }, [showingSuggestion, latex, file]);

    const askedLine = suggestionStartLine ?? highlightLine;
    const readPlace = useStableCallback((ta: HTMLTextAreaElement): EditorPlace => ({
      ...scrolledRef.current,
      file,
      selection: [ta.selectionStart, ta.selectionEnd, ta.selectionDirection],
      focused: document.activeElement === ta,
      askedLine,
    }));
    const restorePlace = useStableCallback((ta: HTMLTextAreaElement, place: EditorPlace) => {
      if (place.file !== file) return;
      selectOnly(ta, ...place.selection);
      if (place.focused) ta.focus({ preventScroll: true });
      // Asked to show another line since: the effects above have scrolled there.
      if (place.askedLine !== askedLine) return;
      scrollToTopLine(ta, place.topLine);
      ta.scrollLeft = place.scrollLeft;
      syncView();
    });
    useLayoutEffect(() => {
      const ta = textareaRef.current;
      if (!ta || !placeRef) return;
      if (placeRef.current) restorePlace(ta, placeRef.current);
      return () => {
        placeRef.current = readPlace(ta);
      };
    }, [placeRef, readPlace, restorePlace]);

    const segments = useMemo(
      () => (marks?.length && !suggestionView ? markSegments(displayLatex, marks, view) : []),
      [marks, displayLatex, suggestionView, view],
    );
    const [markRects, setMarkRects] = useState<MarkRect[]>([]);
    useLayoutEffect(() => {
      const ta = textareaRef.current;
      if (!ta || !segments.length) {
        setMarkRects((prev) => (prev.length ? [] : prev));
        return;
      }
      const [{ width: lineBreak }] = geometry.partsOf(" ", 0, 1);
      const next = segments.flatMap((seg): MarkRect[] => {
        const parts = geometry.partsOf(lines[seg.line] ?? "", seg.colStart, seg.colEnd);
        const firstRow = firstRowOf(geometry.rows, seg.line);
        return parts.map((part, index) => {
          const throughEol = seg.throughEol && index === parts.length - 1;
          return {
            key: `${seg.key}:${index}`,
            kind: seg.kind,
            top: topOfRow(geometry, firstRow + part.row),
            left: geometry.paddingLeft + part.left,
            width: Math.max(2, part.width + (throughEol ? lineBreak : 0)),
            height: geometry.rowHeight,
            color: seg.color,
            label: seg.label,
          };
        });
      });
      setMarkRects(next);
    }, [segments, lines, geometry]);

    return (
      <div
        className={`latex-editor-shell flex min-h-0 w-full min-w-0 overflow-hidden ${
          wrap ? "latex-wraps" : ""
        } ${
          fullHeight
            ? "h-full flex-1 rounded-none border-0 shadow-none"
            : "flex-1 rounded-xl border border-border/50 shadow-[0_4px_24px_-8px_rgba(15,23,42,0.12)]"
        }`}
      >
        <div className="latex-gutter shrink-0 overflow-hidden select-none py-4 pr-2 pl-3 md:pr-3 md:pl-4 text-right font-mono text-xs leading-[1.65]">
          <div ref={numbersRef}>
            {/* Keeps the column as wide as the last number, which is rarely one of those drawn. */}
            <div className="latex-line-num" style={{ height: 0, visibility: "hidden" }}>
              {lines.length}
            </div>
            <div style={{ height: firstRowOf(rows, drawnStart) * rowHeight }} />
            <LatexGutterLines
              start={drawnStart}
              end={drawnEnd}
              highlightLine={highlightLine}
              comparison={suggestionView?.lines}
              rows={rows}
              rowHeight={rowHeight}
            />
          </div>
        </div>

        <div className="latex-code-area relative min-h-0 min-w-0 flex-1">
          <div
            ref={highlightRef}
            aria-hidden
            className="latex-highlight-layer pointer-events-none absolute inset-0 overflow-hidden"
          >
            <div
              ref={codeRef}
              className="latex-editor-canvas absolute inset-x-0 top-0"
              style={{ width: geometry.wrapWidth ?? undefined }}
            >
              <div style={{ height: firstRowOf(rows, drawnStart) * rowHeight }} />
              {lines.slice(drawnStart, drawnEnd).map((line, offset) => {
                const i = drawnStart + offset;
                const highlighted = synctexHighlight?.line === i + 1;
                return (
                  <LatexCodeRow
                    key={lineKeys[i]}
                    text={line}
                    kind={suggestionView?.lines[i]?.kind}
                    words={suggestionView?.lines[i]?.words}
                    highlightStart={highlighted ? synctexHighlight.start : null}
                    highlightEnd={highlighted ? synctexHighlight.end : null}
                    misspelled={misspelled.get(i)}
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
          </div>

          <textarea
            ref={textareaRef}
            value={displayLatex}
            readOnly={readOnly}
            wrap={wrap ? "soft" : "off"}
            onChange={(e) => {
              if (readOnly) return;
              onLatexChange(e.target.value);
              if ((e.nativeEvent as InputEvent).isComposing) completion.close();
              else completion.refresh();
            }}
            onMouseUp={publishSelection}
            onClick={spellingFixes.onClick}
            onKeyUp={publishSelection}
            aria-label={typing.copy.field}
            aria-describedby={readOnly ? undefined : typing.hintId}
            aria-autocomplete={getCompletionSource && !readOnly ? "list" : undefined}
            aria-controls={
              completion.open
                ? completion.listId
                : spellingFixes.open
                  ? spellingFixes.listId
                  : undefined
            }
            aria-activedescendant={
              completion.open
                ? `${completion.listId}-${completion.open.active}`
                : spellingFixes.open && spellingFixes.open.active !== null
                  ? `${spellingFixes.listId}-${spellingFixes.open.active}`
                  : undefined
            }
            onKeyDown={(e) => {
              if (completion.onKeyDown(e) || spellingFixes.onKeyDown(e) || typing.onKeyDown(e)) {
                return;
              }
              if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "k" || readOnly) return;
              const ta = textareaRef.current;
              if (!ta || !onQuickEditRequest) return;
              const picked = readEditorSelection(ta, getGeometry());
              if (!picked?.context.text.trim()) return;
              e.preventDefault();
              onQuickEditRequest(picked);
            }}
            onSelect={(e) => {
              const { selectionStart, selectionEnd, selectionDirection } = e.currentTarget;
              if (!showingSuggestion) {
                selectionRef.current = {
                  file,
                  selection: [selectionStart, selectionEnd, selectionDirection],
                };
              }
              publishSelection();
              completion.onCaretMove();
              spellingFixes.onCaretMove();
            }}
            onBlur={() => {
              completion.close();
              spellingFixes.close();
              window.setTimeout(() => onSelectionContextChange?.(null), 180);
            }}
            onScroll={() => {
              // Drawn at once, or a fast scroll would show the frame without the new lines. The
              // browser also scrolls when the width changes, and may tell of that first.
              flushSync(layOut);
              publishSelection();
              completion.reposition();
              spellingFixes.reposition();
            }}
            {...fileDrop.handlers}
            spellCheck={false}
            className={`latex-input latex-input-overlay latex-editor-canvas absolute inset-0 min-h-0 w-full resize-none overflow-auto bg-transparent outline-none ${
              readOnly ? "latex-input-readonly cursor-default" : ""
            }`}
          />
          <p id={typing.hintId} className="sr-only">
            {typing.copy.leaveField}
          </p>
          <div ref={mirrorRef} aria-hidden className="latex-editor-canvas latex-mirror" />
          {fileDrop.lineTop !== null ? <LatexDropLine top={fileDrop.lineTop} /> : null}
          {completion.open ? (
            <LatexCompletionList completion={completion} textarea={textareaRef} />
          ) : spellingFixes.open ? (
            <LatexSpellingList fixes={spellingFixes} textarea={textareaRef} />
          ) : null}
        </div>
      </div>
    );
  },
);
