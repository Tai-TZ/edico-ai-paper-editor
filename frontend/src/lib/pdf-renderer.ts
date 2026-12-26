import {
  AnnotationLayer,
  getDocument,
  GlobalWorkerOptions,
  TextLayer,
  type PDFDocumentProxy,
  type PDFPageProxy,
  type PageViewport,
} from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { PageSize } from "@/lib/pdf-layout";
import type { PdfLinkService } from "@/lib/pdf-link-service";
import { parseInternalPdfLink } from "@/lib/pdf-link-service";

GlobalWorkerOptions.workerSrc = pdfWorker;

export async function loadPdfDocument(data: Uint8Array): Promise<PDFDocumentProxy> {
  // pdf.js 6 never compiles PDF-supplied code (fonts/functions) with eval/new Function, so the
  // old `isEvalSupported: false` switch is gone with it.
  const loadingTask = getDocument({ data: data.slice() });
  return loadingTask.promise;
}

/** A document with the size of each of its pages, so that all can be laid out before any is drawn. */
export type LoadedPdf = { pdf: PDFDocumentProxy; sizes: PageSize[] };

const LETTER: PageSize = { width: 612, height: 792 };

export async function loadPdfWithSizes(data: Uint8Array): Promise<LoadedPdf> {
  const pdf = await loadPdfDocument(data);
  const sizes = await Promise.all(
    Array.from({ length: pdf.numPages }, (_, index) =>
      pdf.getPage(index + 1).then(
        (page) => {
          const { width, height } = page.getViewport({ scale: 1 });
          return { width, height };
        },
        () => LETTER, // a damaged page: the others can still be read
      ),
    ),
  );
  return { pdf, sizes };
}

/** Paint a page on `canvas`, `pixelRatio` dots to a px. Aborting `signal` stops it. */
async function paintPage(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  scale: number,
  pixelRatio: number,
  signal?: AbortSignal,
): Promise<void> {
  const viewport = page.getViewport({ scale });
  canvas.width = Math.floor(viewport.width * pixelRatio);
  canvas.height = Math.floor(viewport.height * pixelRatio);

  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Canvas 2D context unavailable.");
  }

  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  // pdf.js >= 5: `canvas` defaults to canvasContext.canvas; pass it explicitly (same element).
  const task = page.render({ canvas, canvasContext: context, viewport });
  // Aborting cancels the task (it rejects with RenderingCancelledException).
  const cancel = () => task.cancel();
  signal?.addEventListener("abort", cancel, { once: true });
  if (signal?.aborted) cancel();
  try {
    await task.promise;
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}

export async function renderPageToCanvas(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  scale: number,
): Promise<void> {
  const { width, height } = page.getViewport({ scale });
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  await paintPage(page, canvas, scale, window.devicePixelRatio || 1);
}

/**
 * Draw a page in `host`. The drawing that was there stays, stretched to the new size, until the new
 * one is done: a zoom or a compile does not blink.
 */
export async function drawPage(
  page: PDFPageProxy,
  host: HTMLElement,
  scale: number,
  pixelRatio: number,
  signal: AbortSignal,
): Promise<void> {
  const canvas = document.createElement("canvas");
  canvas.className = "pdf-preview-canvas";
  try {
    await paintPage(page, canvas, scale, pixelRatio, signal);
    signal.throwIfAborted();
  } catch (error) {
    freeCanvas(canvas);
    throw error;
  }
  clearDrawing(host);
  host.append(canvas);
}

/** Take the drawing away and give its memory back now: Safari keeps it until there is none left. */
export function clearDrawing(host: HTMLElement) {
  host.querySelectorAll("canvas").forEach(freeCanvas);
  host.replaceChildren();
}

function freeCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * Lay the text to select and the links over a page. Both are placed in shares of the page and sized
 * by the `--scale-factor` around them, so a zoom does not need them laid out again.
 */
export async function layOverPage(
  page: PDFPageProxy,
  text: HTMLElement,
  links: HTMLDivElement,
  linkService: PdfLinkService,
  signal: AbortSignal,
): Promise<void> {
  const viewport = page.getViewport({ scale: 1 });
  await Promise.all([
    renderPageTextLayer(page, text, viewport, signal),
    renderPageAnnotationLayer(page, links, viewport, linkService, signal),
  ]);
}

async function renderPageTextLayer(
  page: PDFPageProxy,
  container: HTMLElement,
  viewport: PageViewport,
  signal: AbortSignal,
): Promise<void> {
  // All of the text first: a TextLayer that is cancelled while it still reads throws in pdf.js 6.
  const textContentSource = await page.getTextContent();
  if (signal.aborted) return;
  container.replaceChildren();
  container.style.setProperty("--user-unit", String(viewport.userUnit || 1));
  await new TextLayer({ textContentSource, container, viewport }).render();
}

async function renderPageAnnotationLayer(
  page: PDFPageProxy,
  container: HTMLDivElement,
  viewport: PageViewport,
  linkService: PdfLinkService,
  signal: AbortSignal,
): Promise<void> {
  container.replaceChildren();
  const layer = new AnnotationLayer({
    div: container,
    accessibilityManager: null,
    annotationCanvasMap: null,
    annotationEditorUIManager: null,
    page,
    viewport,
    structTreeLayer: null,
    // pdf.js reads the link service from the constructor (render() ignores it). Without it every
    // link annotation throws and the whole layer fails, so citation links were not clickable.
    linkService,
    commentManager: null,
    annotationStorage: null,
  });

  const annotations = await page.getAnnotations({ intent: "display" });
  if (signal.aborted) return;
  await layer.render({
    viewport,
    div: container,
    annotations,
    page,
    // Typed as pdf.js's full viewer PDFLinkService; ours implements the methods the layer calls.
    linkService: linkService as unknown as Parameters<AnnotationLayer["render"]>[0]["linkService"],
    renderForms: false,
  });

  bindInternalPdfLinkClicks(container, linkService);
}

const linkClickBoundContainers = new WeakSet<HTMLElement>();

function bindInternalPdfLinkClicks(container: HTMLElement, linkService: PdfLinkService) {
  // The container is reused across re-renders (zoom, recompile): bind the delegate only once.
  if (linkClickBoundContainers.has(container)) return;
  linkClickBoundContainers.add(container);
  container.addEventListener(
    "click",
    (event) => {
      const anchor = (event.target as HTMLElement | null)?.closest("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href") ?? "";
      const dest =
        href.startsWith("#") && href.length > 1
          ? decodeURIComponent(href.slice(1))
          : parseInternalPdfLink(href);
      if (!dest) return;
      event.preventDefault();
      event.stopPropagation();
      void linkService.goToDestination(dest);
    },
    true,
  );
}

export function computeFitScale(containerWidth: number, pageWidth: number, padding = 48): number {
  const available = Math.max(120, containerWidth - padding);
  return Math.min(2, Math.max(0.35, available / pageWidth));
}
