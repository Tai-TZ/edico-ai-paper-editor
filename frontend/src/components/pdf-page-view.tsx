import {
  memo,
  useEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type MouseEvent,
  type RefObject,
} from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";

import type { PageBox, PageSize, PdfRect } from "@/lib/pdf-layout";
import type { PdfLinkService } from "@/lib/pdf-link-service";
import {
  clearDrawing,
  drawPage,
  extractPdfWordContext,
  layOverPage,
  resolveSynctexPdfPoint,
} from "@/lib/pdf-renderer";
import { matchPlace, type PdfMatch } from "@/lib/pdf-text";
import { capturePdfClickWord } from "@/lib/synctex-highlight";

type PdfPageLayersProps = {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  pixelRatio: number;
  linkService: PdfLinkService;
};

/** What fills a sheet: the drawing, the text to select and the links. Freed when it unmounts. */
function PdfPageLayers({
  pdf,
  pageNumber,
  scale,
  pixelRatio,
  linkService,
  textRef,
}: PdfPageLayersProps & { textRef: RefObject<HTMLDivElement | null> }) {
  const drawingRef = useRef<HTMLDivElement>(null);
  const linksRef = useRef<HTMLDivElement>(null);

  // What fails or is stopped below leaves the sheet as it is: another zoom or compile took over, or
  // pdf.js cannot read this page.
  useEffect(() => {
    const drawing = drawingRef.current;
    if (!drawing) return;
    const controller = new AbortController();
    pdf
      .getPage(pageNumber)
      .then((page) => drawPage(page, drawing, scale, pixelRatio, controller.signal))
      .catch(() => {});
    return () => controller.abort();
  }, [pdf, pageNumber, scale, pixelRatio]);

  useEffect(() => {
    const drawing = drawingRef.current;
    return () => {
      if (drawing) clearDrawing(drawing);
    };
  }, []);

  useEffect(() => {
    const text = textRef.current;
    const links = linksRef.current;
    if (!text || !links) return;
    const controller = new AbortController();
    pdf
      .getPage(pageNumber)
      .then((page) => layOverPage(page, text, links, linkService, controller.signal))
      .catch(() => {});
    return () => {
      controller.abort();
      // pdf.js keeps what it decoded to draw a page, its figures above all, until told otherwise.
      pdf.getPage(pageNumber).then(
        (page) => page.cleanup(),
        () => {},
      );
    };
  }, [pdf, pageNumber, linkService, textRef]);

  return (
    <>
      <div ref={drawingRef} className="h-full" />
      <div ref={textRef} className="textLayer pdf-preview-text-layer" />
      <div ref={linksRef} className="pdf-preview-annotation-layer" />
    </>
  );
}

function PdfMark({ rect, page, active }: { rect: PdfRect; page: PageSize; active?: boolean }) {
  return (
    <div
      className={active ? "pdf-highlight pdf-highlight-active" : "pdf-highlight"}
      style={{
        left: `${(100 * rect.x) / page.width}%`,
        top: `${(100 * rect.y) / page.height}%`,
        width: `${(100 * rect.width) / page.width}%`,
        height: `${(100 * rect.height) / page.height}%`,
      }}
    />
  );
}

type PdfPageViewProps = PdfPageLayersProps & {
  size: PageSize;
  box: PageBox;
  /** Near enough to the view to be drawn; otherwise the page is an empty sheet of the same size. */
  drawn: boolean;
  /** What a search found, on any page. */
  matches: PdfMatch[];
  /** The place the reader was sent to, if it is on this page. */
  place?: PdfRect[];
  onPageClick?: (pageNumber: number, x: number, y: number, word?: string, context?: string) => void;
};

/** One page. Kept mounted across zooms, compiles and scrolling: only what fills it comes and goes. */
export const PdfPageView = memo(function PdfPageView({
  size,
  box,
  drawn,
  matches,
  place,
  onPageClick,
  ...layers
}: PdfPageViewProps) {
  const { pdf, pageNumber, scale } = layers;
  const textRef = useRef<HTMLDivElement>(null);
  const found = useMemo(
    () =>
      drawn
        ? matches
            .filter((match) => match.page === pageNumber)
            .flatMap((match) => matchPlace(match).rects)
        : [],
    [drawn, matches, pageNumber],
  );

  const findSource = async (event: MouseEvent<HTMLDivElement>) => {
    if (!onPageClick) return;
    event.preventDefault();
    event.stopPropagation();
    const { clientX, clientY } = event;
    const sheet = event.currentTarget.getBoundingClientRect();
    const text = textRef.current;
    let word = await capturePdfClickWord(clientX, clientY, text);
    window.getSelection()?.removeAllRanges();
    const page = await pdf.getPage(pageNumber);
    const [x, y] = await resolveSynctexPdfPoint(
      page,
      page.getViewport({ scale: 1 }),
      sheet,
      clientX,
      clientY,
      text,
      word,
    );
    const around = await extractPdfWordContext(page, x, y, word);
    word ||= around?.word;
    onPageClick(pageNumber, x, y, word, around?.context ?? "");
  };

  return (
    <div
      data-page={pageNumber}
      className="pdf-preview-page-sheet"
      style={{ width: box.width, height: box.height, "--scale-factor": scale } as CSSProperties}
      onDoubleClick={(event) => void findSource(event)}
    >
      {drawn ? <PdfPageLayers {...layers} textRef={textRef} /> : null}
      {found.map((rect, index) => (
        <PdfMark key={index} rect={rect} page={size} />
      ))}
      {drawn
        ? place?.map((rect, index) => <PdfMark key={index} rect={rect} page={size} active />)
        : null}
    </div>
  );
});
