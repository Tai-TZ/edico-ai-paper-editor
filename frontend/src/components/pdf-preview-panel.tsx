import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  ChevronLeft,
  ChevronRight,
  LocateFixed,
  RefreshCw,
  Search,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { fetchCompileStatus, type LatexCompiler } from "@/lib/api/academic";
import { CompileLogPanel } from "@/components/compile-log-panel";
import { CompileProblemList } from "@/components/compile-problem-list";
import type { CompileProblem } from "@/lib/compile-problems";
import { compileProblemsCopy } from "@/lib/compile-problems-i18n";
import type { PdfClick } from "@/lib/pdf-jump";
import {
  NO_PAGES,
  PAGE_GAP,
  pageBoxes,
  pageInView,
  pagesToDraw,
  pointAt,
  scrollToShow,
  topOf,
  type PagePoint,
  type PageRange,
  type PageView,
  type PdfPlace,
} from "@/lib/pdf-layout";
import { PdfLinkService } from "@/lib/pdf-link-service";
import { computeFitScale, loadPdfWithSizes, type LoadedPdf } from "@/lib/pdf-renderer";
import { matchPlace, searchPdf, type PdfMatch } from "@/lib/pdf-text";
import { useStableCallback } from "@/lib/use-stable-callback";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useLocale } from "@/components/locale-context";
import { PdfPageView } from "@/components/pdf-page-view";
import { SHOW_IN_PDF_KEYS, formatKeys, isMac } from "@/features/editor/palette/shortcut";
import { editorCopy } from "@/lib/editor-i18n";
import type { DefensePdfCitationFocus } from "@/lib/defense-pdf-links";
import { isValidPdfCitationSearch } from "@/lib/defense-pdf-stopwords";
import { controlsCopy } from "@/lib/controls-i18n";
import { getStoredLocale } from "@/lib/locale-store";

const ZOOM_PRESETS = [50, 75, 100, 125, 150] as const;
type ZoomPreset = (typeof ZOOM_PRESETS)[number] | "fit";

const NO_PROBLEMS: CompileProblem[] = [];
const NO_MATCHES: PdfMatch[] = [];

/** What to find again when the panel is mounted anew: after the tools, or in the other layout. */
export type PdfPreviewView = { point: PagePoint; zoom: ZoomPreset };

type PdfPreviewPanelProps = {
  pdfData: Uint8Array | null;
  isCompiling: boolean;
  compileError: string | null;
  compileWarning?: string | null;
  compileLog?: string | null;
  /** What the last compile's log reports, placed in the project's files. */
  compileProblems?: CompileProblem[];
  onOpenProblem?: (problem: CompileProblem) => void;
  canOpenProblem?: (problem: CompileProblem) => boolean;
  compiler?: LatexCompiler;
  compilersAvailable?: Partial<Record<LatexCompiler, boolean>>;
  onCompilerChange?: (compiler: LatexCompiler) => void;
  /** Open the source of what was double-clicked; resolves to what to tell the reader. */
  onSourceClick?: (click: PdfClick) => Promise<string>;
  /** Go to the line being written. */
  onShowCaret?: () => void;
  onCompile: () => void;
  onAskDicoFix?: () => void;
  mobile?: boolean;
  /** Hide compile/tools; show PDF with search/zoom/navigation only (shared view). */
  readOnly?: boolean;
  /** A place to go to, once: asked for before the panel or its PDF was here, maybe. */
  placeAsked?: PdfPlace | null;
  onPlaceShown?: () => void;
  /** Scroll to and highlight a citation from defense chat links. */
  citationFocus?: DefensePdfCitationFocus | null;
  /** Called when a citation link could not be located in the PDF. */
  onCitationMiss?: () => void;
  /** Where the reader is; kept by the parent when the panel comes and goes. */
  viewRef?: RefObject<PdfPreviewView | null>;
};

function IconBtn({
  children,
  onClick,
  disabled,
  title,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      disabled={disabled}
      className="pdf-preview-icon-btn inline-flex h-7 w-7 items-center justify-center rounded transition disabled:opacity-40"
    >
      {children}
    </button>
  );
}

/** Fit-to-width zoom snaps to 5% steps so small panel resizes do not re-render every page. */
const FIT_SCALE_STEPS_PER_UNIT = 20;
const FIT_SCALE_DEBOUNCE_MS = 150;

function roundFitScale(scale: number): number {
  return Math.round(scale * FIT_SCALE_STEPS_PER_UNIT) / FIT_SCALE_STEPS_PER_UNIT;
}

const SEARCH_DEBOUNCE_MS = 320;
/** How long the outcome of a double click is shown. */
const HINT_MS = 4000;

function readView(viewport: HTMLElement | null): PageView | null {
  const firstPage = viewport?.querySelector("[data-page]");
  if (!viewport || !firstPage) return null;
  const top = viewport.getBoundingClientRect().top - firstPage.getBoundingClientRect().top;
  return { top, height: viewport.clientHeight };
}

const isIn = (range: PageRange, page: number) => page >= range.first && page <= range.last;

/** For a setter called on each scroll event: the same pages are not a change. */
const keepIfSame = (next: PageRange) => (prev: PageRange) =>
  prev.first === next.first && prev.last === next.last ? prev : next;

/** The pages that text is selected on: without them it could not be copied. */
function selectedPages(viewport: HTMLElement | null): PageRange {
  const selection = window.getSelection();
  if (!viewport || !selection || selection.isCollapsed) return NO_PAGES;
  const pages = [...viewport.querySelectorAll<HTMLElement>("[data-page]")]
    .filter((sheet) => selection.containsNode(sheet, true))
    .map((sheet) => Number(sheet.dataset.page));
  return pages.length ? { first: pages[0], last: pages[pages.length - 1] } : NO_PAGES;
}

/** The first passage of `focus` the document has: on its page if it names one, else anywhere. */
async function findCitation(
  pdf: PDFDocumentProxy,
  { search, searchCandidates = [], page }: DefensePdfCitationFocus,
): Promise<PdfPlace | null> {
  for (const query of [search, ...searchCandidates]) {
    if (!page && !isValidPdfCitationSearch(query)) continue;
    const [match] = await searchPdf(pdf, query, page);
    if (match) return matchPlace(match);
  }
  return null;
}

export const PdfPreviewPanel = memo(function PdfPreviewPanel({
  pdfData,
  isCompiling,
  compileError,
  compileWarning = null,
  compileLog = null,
  compileProblems = NO_PROBLEMS,
  onOpenProblem,
  canOpenProblem,
  compiler = "auto",
  compilersAvailable,
  onCompilerChange,
  onSourceClick,
  onShowCaret,
  onCompile,
  onAskDicoFix,
  mobile = false,
  readOnly = false,
  citationFocus = null,
  onCitationMiss,
  viewRef,
  placeAsked = null,
  onPlaceShown,
}: PdfPreviewPanelProps) {
  const { locale } = useLocale();
  const t = useMemo(() => editorCopy(locale), [locale]);
  const problemsCopy = compileProblemsCopy(locale);
  const controls = controlsCopy(locale);
  const errorCount = compileProblems.filter((problem) => problem.severity === "error").length;
  const hasErrors = errorCount > 0;
  const problemsTitle = problemsCopy.title(errorCount, compileProblems.length - errorCount);
  const problemList = compileProblems.length ? (
    <CompileProblemList
      problems={compileProblems}
      canOpen={(problem) => canOpenProblem?.(problem) ?? false}
      onOpen={(problem) => onOpenProblem?.(problem)}
    />
  ) : null;
  const viewportRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const ownViewRef = useRef<PdfPreviewView | null>(null);
  const keptView = viewRef ?? ownViewRef;

  const [doc, setDoc] = useState<LoadedPdf | null>(null);
  const pdf = doc?.pdf ?? null;
  const numPages = doc?.sizes.length ?? 0;
  const [currentPage, setCurrentPage] = useState(1);
  const [near, setNear] = useState(NO_PAGES);
  const [selected, setSelected] = useState(NO_PAGES);
  const [place, setPlace] = useState<PdfPlace | null>(null);
  const [zoomMode, setZoomMode] = useState<ZoomPreset>(() => keptView.current?.zoom ?? "fit");
  const [viewWidth, setViewWidth] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  /** What `searchQuery` was found at; null until the search is done. */
  const [found, setFound] = useState<{ matches: PdfMatch[]; active: number } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [engineReady, setEngineReady] = useState<boolean | null>(null);
  const [enginesInfo, setEnginesInfo] = useState<Partial<Record<string, boolean>>>({});
  const [logOpen, setLogOpen] = useState(false);
  const [synctexHint, setSynctexHint] = useState<string | null>(null);
  useEffect(() => {
    if (!synctexHint) return;
    const timer = window.setTimeout(() => setSynctexHint(null), HINT_MS);
    return () => window.clearTimeout(timer);
  }, [synctexHint]);

  // Another screen or browser zoom has another ratio, which makes the query false: render again.
  const pixelRatio = window.devicePixelRatio || 1;
  useMediaQuery(`(resolution: ${pixelRatio}dppx)`);

  const scale =
    zoomMode === "fit"
      ? roundFitScale(computeFitScale(viewWidth, doc?.sizes[0]?.width ?? 612))
      : zoomMode / 100;
  const displayZoom = Math.round(scale * 100);
  const boxes = useMemo(
    () => (doc ? pageBoxes(doc.sizes, scale, pixelRatio) : []),
    [doc, scale, pixelRatio],
  );

  useEffect(() => {
    let cancelled = false;
    fetchCompileStatus()
      .then((status) => {
        if (cancelled) return;
        setEngineReady(status.available);
        const e = status.engines;
        if (e) {
          setEnginesInfo({
            pdflatex: Boolean(e.pdflatex),
            xelatex: Boolean(e.xelatex),
            lualatex: Boolean(e.lualatex),
            latex: Boolean(e.latex),
          });
        }
      })
      .catch(() => {
        if (!cancelled) setEngineReady(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setLoadError(null);
    if (!pdfData) {
      setDoc(null);
      setCurrentPage(1);
      keptView.current = null;
      return;
    }

    let cancelled = false;
    loadPdfWithSizes(pdfData).then(
      (loaded) => {
        if (cancelled) {
          // A newer compile (or unmount) superseded this load: free the worker-side document.
          void loaded.pdf.loadingTask.destroy();
          return;
        }
        setDoc(loaded);
        setPlace(null);
      },
      (error: unknown) => {
        if (cancelled) return;
        setDoc(null);
        setLoadError(
          error instanceof Error ? error.message : editorCopy(getStoredLocale()).pdf.loadFailed,
        );
      },
    );

    return () => {
      cancelled = true;
    };
  }, [pdfData, keptView]);

  // Each compile loads a new document; destroy the previous one once it has been replaced (its
  // pages keep showing until the new render paints over them) and on unmount.
  useEffect(() => {
    if (!pdf) return;
    return () => {
      void pdf.loadingTask.destroy();
    };
  }, [pdf]);

  /** After anything that moves or resizes the pages: which to draw, which to name, where we are. */
  const updateView = useStableCallback(() => {
    const view = readView(viewportRef.current);
    if (!view) return;
    setNear(keepIfSame(pagesToDraw(boxes, view)));
    setSelected(keepIfSame(selectedPages(viewportRef.current)));
    if (!view.height) return;
    setCurrentPage((page) => pageInView(boxes, view, page));
    keptView.current = { point: pointAt(boxes, view.top), zoom: zoomMode };
  });

  /** The line that was at the top of the view goes back there. */
  const keepPlace = useStableCallback(() => {
    const viewport = viewportRef.current;
    const view = readView(viewport);
    if (viewport && view?.height && keptView.current) {
      const moved = topOf(boxes, keptView.current.point) - view.top;
      if (Math.abs(moved) >= 1) viewport.scrollTop += moved;
    }
    updateView();
  });

  // Other pages, or another size.
  useLayoutEffect(() => {
    keepPlace();
  }, [boxes, zoomMode, keepPlace]);

  // A notice above the pages came or went. At the very top it may move them: it has to be seen.
  const showStalePdf = Boolean(pdf && compileError && !readOnly);
  const showCompileWarning = Boolean(pdf && compileWarning);
  useLayoutEffect(() => {
    if (viewportRef.current?.scrollTop) keepPlace();
    else updateView();
  }, [showStalePdf, showCompileWarning, keepPlace, updateView]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    let width = 0;
    let timer: number | undefined;
    const observer = new ResizeObserver(() => {
      updateView();
      const next = viewport.clientWidth;
      if (!next || next === width) return;
      window.clearTimeout(timer);
      if (width) timer = window.setTimeout(() => setViewWidth(next), FIT_SCALE_DEBOUNCE_MS);
      else setViewWidth(next);
      width = next;
    });
    observer.observe(viewport);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [updateView]);

  const goToPage = useStableCallback((pageNumber: number) => {
    const viewport = viewportRef.current;
    const view = readView(viewport);
    if (!viewport || !view) return;
    const page = Math.max(1, Math.min(pageNumber, numPages));
    setCurrentPage(page);
    viewport.scrollTop += boxes[page - 1].top - view.top;
  });

  /** Go to a place in the document and mark it, until another place or another compile. */
  const goToPlace = useStableCallback((target: PdfPlace) => {
    setPlace(target);
    const viewport = viewportRef.current;
    const sheet = viewport?.querySelector(`[data-page="${target.page}"]`);
    if (!viewport || !sheet) return;
    if (!target.rects.length) {
      goToPage(target.page);
      return;
    }
    const [{ x, y, width, height }] = target.rects;
    const view = viewport.getBoundingClientRect();
    const page = sheet.getBoundingClientRect();
    viewport.scrollBy(
      scrollToShow(page.left - view.left + x * scale, width * scale, viewport.clientWidth),
      scrollToShow(page.top - view.top + y * scale, height * scale, viewport.clientHeight),
    );
  });

  const [linkService] = useState(() => new PdfLinkService(goToPage));
  useEffect(() => {
    linkService.setDocument(pdf);
  }, [linkService, pdf]);

  const handleZoomIn = () => {
    const next = ZOOM_PRESETS.find((z) => z > displayZoom) ?? 150;
    setZoomMode(next);
  };

  const handleZoomOut = () => {
    const prev = [...ZOOM_PRESETS].reverse().find((z) => z < displayZoom) ?? 50;
    setZoomMode(prev);
  };

  const changeSearch = (query: string) => {
    setSearchQuery(query);
    setFound(null);
    setPlace(null);
  };

  const closeSearch = () => {
    setSearchOpen(false);
    changeSearch("");
  };

  const goToMatch = (matches: PdfMatch[], active: number) => {
    setFound({ matches, active });
    goToPlace(matchPlace(matches[active]));
  };

  const handleSearchNext = () => {
    if (found?.matches.length) {
      goToMatch(found.matches, (found.active + 1) % found.matches.length);
    }
  };

  const handleSearchPrev = () => {
    if (found?.matches.length) {
      goToMatch(found.matches, (found.active || found.matches.length) - 1);
    }
  };

  useEffect(() => {
    if (!searchOpen) return;
    searchInputRef.current?.focus();
  }, [searchOpen]);

  const query = searchQuery.trim();
  const showMatches = useStableCallback((matches: PdfMatch[]) => {
    if (!found && matches.length) {
      goToMatch(matches, 0);
      return;
    }
    // Searched again after a compile: the same match, and the reader stays where they are.
    const active = Math.max(0, Math.min(found?.active ?? 0, matches.length - 1));
    setFound({ matches, active });
    setPlace(matches.length ? matchPlace(matches[active]) : null);
  });
  useEffect(() => {
    if (!pdf || !query) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      searchPdf(pdf, query).then(
        (matches) => {
          if (!cancelled) showMatches(matches);
        },
        () => {}, // the document was replaced meanwhile: this effect searches the new one
      );
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pdf, query, showMatches]);

  useEffect(() => {
    // The defence page has a second panel, hidden: only the one on screen looks and answers.
    if (!citationFocus || !pdf || !viewportRef.current?.clientHeight) return;
    let cancelled = false;
    findCitation(pdf, citationFocus)
      .catch(() => null)
      .then((target) => {
        if (cancelled) return;
        if (target) {
          goToPlace(target);
          return;
        }
        if (citationFocus.page) goToPlace({ page: citationFocus.page, rects: [] });
        onCitationMiss?.();
      });
    return () => {
      cancelled = true;
    };
  }, [citationFocus, pdf, goToPlace, onCitationMiss]);

  useEffect(() => {
    if (!placeAsked || !pdf) return;
    goToPlace(placeAsked);
    onPlaceShown?.();
  }, [placeAsked, pdf, goToPlace, onPlaceShown]);

  // The hint floats over the top of the pages, exactly where those notices are: they come first.
  const idleHint = mobile ? t.pdf.synctexIdleTouch : t.pdf.synctexIdle;
  const synctexMessage = synctexHint ?? (showStalePdf || showCompileWarning ? null : idleHint);

  const openSource = useStableCallback((click: PdfClick) => {
    setSynctexHint(t.pdf.synctexBusy);
    onSourceClick?.(click).then(setSynctexHint, () => setSynctexHint(t.pdf.synctexNoLine));
  });

  const compilerOptions: { value: LatexCompiler; label: string }[] = [
    { value: "auto", label: t.pdf.compilerAuto },
    { value: "pdflatex", label: "pdfLaTeX" },
    { value: "xelatex", label: "XeLaTeX" },
    { value: "lualatex", label: "LuaLaTeX" },
  ];

  const availableCompilerOptions = compilerOptions.filter((opt) => {
    if (opt.value === "auto") return true;
    const fromProps = compilersAvailable?.[opt.value];
    if (fromProps !== undefined) return fromProps;
    return enginesInfo[opt.value] !== false;
  });

  return (
    <section
      className={`pdf-preview-shell relative flex min-h-0 min-w-0 flex-col ${
        mobile ? "flex-1 w-full" : "h-full w-full"
      }`}
    >
      {/* Wraps where one row is too narrow, so that no control is cut off. */}
      <header className="pdf-preview-toolbar-top relative flex min-h-11 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          {readOnly ? (
            <span className="pdf-preview-toolbar-muted inline-flex items-center gap-2 whitespace-nowrap text-xs tabular-nums">
              {isCompiling ? (
                <span className="inline-flex items-center gap-1.5">
                  <RefreshCw className="h-3 w-3 animate-spin" aria-hidden />
                  {t.pdf.compiling}
                </span>
              ) : numPages > 0 ? (
                t.pdf.pagesOf(currentPage, numPages)
              ) : (
                t.pdf.noPdfYet
              )}
              {compileError && (
                <button
                  type="button"
                  onClick={onCompile}
                  disabled={isCompiling}
                  className="pdf-preview-compile-btn inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium transition disabled:opacity-60"
                >
                  <RefreshCw className={`h-3 w-3 ${isCompiling ? "animate-spin" : ""}`} />
                  {t.pdf.compile}
                </button>
              )}
            </span>
          ) : (
            <>
              <button
                type="button"
                onClick={onCompile}
                disabled={isCompiling}
                className="pdf-preview-compile-btn inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm font-medium transition disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 shrink-0 ${isCompiling ? "animate-spin" : ""}`}
                />
                {t.pdf.compile}
              </button>
              {onCompilerChange && !searchOpen && (
                <select
                  value={compiler}
                  onChange={(e) => onCompilerChange(e.target.value as LatexCompiler)}
                  className="pdf-preview-toolbar-select h-8 min-w-0 rounded-md px-2 text-xs tabular-nums outline-none"
                  title={t.pdf.compilerTitle}
                >
                  {availableCompilerOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              )}
            </>
          )}
        </div>

        <div
          className={`ml-auto flex min-w-0 items-center gap-1 ${searchOpen ? "max-w-sm grow basis-48" : ""}`}
        >
          {!readOnly && compileLog && !searchOpen && (
            <button
              type="button"
              onClick={() => setLogOpen((v) => !v)}
              aria-expanded={logOpen}
              aria-label={compileProblems.length ? `${t.pdf.log}: ${problemsTitle}` : t.pdf.log}
              title={problemsTitle}
              className="pdf-preview-toolbar-btn flex shrink-0 items-center gap-1 rounded px-1 py-1 text-xs tabular-nums whitespace-nowrap"
            >
              {t.pdf.log}
              {compileProblems.length ? (
                <span
                  className={`rounded-full px-1.5 leading-4 ${hasErrors ? "bg-destructive text-destructive-foreground" : "bg-amber-200 text-amber-950"}`}
                >
                  {hasErrors ? errorCount : compileProblems.length}
                </span>
              ) : null}
            </button>
          )}
          {onShowCaret && !searchOpen && (
            <IconBtn
              title={`${t.pdf.showCaret} (${formatKeys(SHOW_IN_PDF_KEYS, isMac())})`}
              onClick={onShowCaret}
              disabled={!pdf}
            >
              <LocateFixed className="pdf-preview-toolbar-muted h-3.5 w-3.5" />
            </IconBtn>
          )}
          {searchOpen ? (
            <div className="pdf-preview-toolbar-search flex min-w-0 grow items-center gap-0.5 rounded px-1.5 py-0.5">
              <input
                ref={searchInputRef}
                value={searchQuery}
                onChange={(e) => changeSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (e.shiftKey) handleSearchPrev();
                    else handleSearchNext();
                  }
                  if (e.key === "Escape") closeSearch();
                }}
                placeholder={t.pdf.findInPdf}
                className="min-w-0 flex-1 bg-transparent text-xs outline-none"
                aria-label={t.pdf.findInPdf}
              />
              {query && (
                <span className="pdf-preview-toolbar-muted shrink-0 text-xs tabular-nums">
                  {found
                    ? t.pdf.searchMatchOf(
                        found.matches.length ? found.active + 1 : 0,
                        found.matches.length,
                      )
                    : t.pdf.searching}
                </span>
              )}
              <button
                type="button"
                title={t.pdf.searchPrev}
                onClick={handleSearchPrev}
                disabled={!found?.matches.length}
                className="pdf-preview-toolbar-muted inline-flex h-6 w-6 shrink-0 items-center justify-center rounded disabled:opacity-40"
              >
                <ChevronLeft className="h-3 w-3" />
              </button>
              <button
                type="button"
                title={t.pdf.searchNext}
                onClick={handleSearchNext}
                disabled={!found?.matches.length}
                className="pdf-preview-toolbar-muted inline-flex h-6 w-6 shrink-0 items-center justify-center rounded disabled:opacity-40"
              >
                <ChevronRight className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={closeSearch}
                className="pdf-preview-toolbar-muted inline-flex h-6 w-6 shrink-0 items-center justify-center rounded"
                aria-label={t.tools.close}
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <IconBtn title={t.pdf.search} onClick={() => setSearchOpen(true)} disabled={!pdf}>
              <Search className="pdf-preview-toolbar-muted h-3.5 w-3.5" />
            </IconBtn>
          )}

          {readOnly ? (
            <span className="pdf-preview-toolbar-muted text-xs tabular-nums">{displayZoom}%</span>
          ) : !searchOpen ? (
            <select
              value={zoomMode}
              onChange={(e) =>
                setZoomMode(
                  e.target.value === "fit" ? "fit" : (Number(e.target.value) as ZoomPreset),
                )
              }
              className="pdf-preview-toolbar-btn pdf-preview-toolbar-select h-8 min-w-0 rounded-md px-2 text-xs tabular-nums outline-none"
            >
              <option value="fit">{t.pdf.fit}</option>
              {ZOOM_PRESETS.map((preset) => (
                <option key={preset} value={preset}>
                  {preset}%
                </option>
              ))}
            </select>
          ) : null}
        </div>

        {onSourceClick && pdf && synctexMessage && (
          <div
            role="status"
            className="pointer-events-none absolute inset-x-0 top-full z-10 mx-auto mt-1 w-fit rounded bg-[#333]/90 px-2 py-0.5 text-xs text-white"
          >
            {synctexMessage}
          </div>
        )}
      </header>

      <div
        ref={viewportRef}
        onScroll={updateView}
        className="pdf-preview-viewport soft-scrollbar min-w-0 flex-1 overflow-auto pb-12"
      >
        {!pdf && !isCompiling && (
          <div className="flex h-full min-h-[24rem] flex-col items-center justify-center px-6 text-center">
            <div aria-hidden className="pdf-preview-blank-page">
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
            </div>
            <p className="mt-6 max-w-sm text-sm text-foreground">
              {readOnly ? t.pdf.readOnlyEmptyHint : t.pdf.emptyHint}
            </p>
            {engineReady === false && !compileError && (
              <p className="mt-3 max-w-md text-xs text-amber-800 dark:text-amber-300">
                {import.meta.env.DEV ? t.pdf.engineMissingDev : t.pdf.engineUnavailable}
              </p>
            )}
            {engineReady === null && !compileError && (
              <p className="pdf-preview-toolbar-muted mt-3 max-w-md text-xs">
                {t.pdf.engineChecking}
              </p>
            )}
            {(compileError || loadError) && (
              <div className="mt-4 flex max-w-full flex-col items-center gap-3">
                {compileError && problemList ? (
                  <div className="soft-scrollbar max-h-80 w-full max-w-lg overflow-auto rounded border border-border bg-card">
                    {problemList}
                  </div>
                ) : (
                  <pre className="max-h-48 w-full max-w-lg overflow-auto rounded border border-destructive/30 bg-card p-3 text-left text-xs text-destructive whitespace-pre-wrap">
                    {compileError || loadError}
                  </pre>
                )}
                {onCompile && compileError && (
                  <button
                    type="button"
                    onClick={onCompile}
                    disabled={isCompiling}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium transition hover:bg-secondary disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isCompiling ? "animate-spin" : ""}`} />
                    {t.pdf.compile}
                  </button>
                )}
                {onAskDicoFix && compileError && (
                  <button
                    type="button"
                    onClick={onAskDicoFix}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden />
                    {t.pdf.askDicoFix}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {isCompiling && !pdf && (
          <div className="pdf-preview-toolbar-muted flex h-full min-h-[24rem] items-center justify-center text-sm">
            {t.pdf.compiling}
          </div>
        )}

        {showStalePdf && (
          <div
            role="status"
            className="sticky top-3 z-10 mx-auto my-3 flex max-w-2xl flex-wrap items-center gap-x-3 gap-y-1 rounded border border-destructive/40 bg-card px-3 py-2 text-left text-xs text-destructive shadow-sm"
          >
            <span>{problemsCopy.stalePdf}</span>
            <button
              type="button"
              className="font-medium underline underline-offset-2"
              onClick={() => setLogOpen(true)}
            >
              {problemsCopy.showProblems}
            </button>
          </div>
        )}

        {showCompileWarning && (
          <div className="mx-auto mb-3 max-w-2xl rounded border border-amber-300 bg-amber-50 px-3 py-2 text-left text-xs text-amber-900">
            {compileWarning}
          </div>
        )}

        {doc && (
          <div
            className="mx-auto flex w-max flex-col items-center pt-5 pb-10"
            style={{ gap: PAGE_GAP }}
          >
            {doc.sizes.map((size, index) => {
              const pageNumber = index + 1;
              return (
                <PdfPageView
                  key={pageNumber}
                  pdf={doc.pdf}
                  pageNumber={pageNumber}
                  size={size}
                  box={boxes[index]}
                  scale={scale}
                  pixelRatio={pixelRatio}
                  drawn={isIn(near, pageNumber) || isIn(selected, pageNumber)}
                  matches={found?.matches ?? NO_MATCHES}
                  place={place?.page === pageNumber ? place.rects : undefined}
                  linkService={linkService}
                  onSourceClick={onSourceClick ? openSource : undefined}
                />
              );
            })}
          </div>
        )}
      </div>

      <footer className="pdf-preview-toolbar-bottom @container pointer-events-none absolute bottom-3 left-0 right-0 z-10 flex justify-center">
        <div className="pointer-events-auto flex items-center gap-0.5 rounded-full border border-border bg-card px-1.5 py-1 text-muted-foreground shadow-lg">
          <IconBtn
            title={controls.previousPage}
            onClick={() => goToPage(currentPage - 1)}
            disabled={!pdf || currentPage <= 1}
          >
            <ChevronLeft className="h-4 w-4" />
          </IconBtn>
          <span className="min-w-[4rem] text-center text-xs tabular-nums">
            {numPages > 0 ? `${currentPage} / ${numPages}` : "— / —"}
          </span>
          <IconBtn
            title={controls.nextPage}
            onClick={() => goToPage(currentPage + 1)}
            disabled={!pdf || currentPage >= numPages}
          >
            <ChevronRight className="h-4 w-4" />
          </IconBtn>
          <div className="mx-1 h-3.5 w-px bg-border @max-3xs:hidden" />
          <IconBtn title={controls.zoomOut} onClick={handleZoomOut} disabled={!pdf}>
            <ZoomOut className="h-3.5 w-3.5" />
          </IconBtn>
          <span className="min-w-[2.25rem] text-center text-xs tabular-nums @max-3xs:hidden">
            {displayZoom}%
          </span>
          <IconBtn title={controls.zoomIn} onClick={handleZoomIn} disabled={!pdf}>
            <ZoomIn className="h-3.5 w-3.5" />
          </IconBtn>
        </div>
      </footer>

      <CompileLogPanel
        title={problemsTitle}
        log={compileLog ?? compileError ?? ""}
        open={logOpen}
        onClose={() => setLogOpen(false)}
        problems={problemList}
        note={pdf && !compileError && hasErrors ? problemsCopy.pdfWithErrors : undefined}
      />
    </section>
  );
});
