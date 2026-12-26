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

function pdfPointFromClick(
  viewport: PageViewport,
  canvasRect: DOMRect,
  clientX: number,
  clientY: number,
): [number, number] {
  const vx = (clientX - canvasRect.left) * (viewport.width / canvasRect.width);
  const vy = (clientY - canvasRect.top) * (viewport.height / canvasRect.height);
  const [pdfX, pdfY] = viewport.convertToPdfPoint(vx, vy);
  return [pdfX, pdfY];
}

function hitSpanAtPoint(
  clientX: number,
  clientY: number,
  textLayer: HTMLElement,
): HTMLSpanElement | null {
  const elements = document.elementsFromPoint(clientX, clientY);
  for (const el of elements) {
    if (!textLayer.contains(el)) continue;
    const span = el.closest("span");
    if (!span || !textLayer.contains(span)) continue;
    const rect = span.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    return span as HTMLSpanElement;
  }
  return null;
}

/** Map a PDF.js text-layer span (% or calc positions) to PDF user-space coordinates. */
function pdfPointFromTextLayerSpan(
  span: HTMLElement,
  viewport: PageViewport,
  canvasRect: DOMRect,
): [number, number] | null {
  const leftRaw = span.style.left;
  const topRaw = span.style.top;
  if (leftRaw.endsWith("%") && topRaw.endsWith("%")) {
    const leftPct = Number.parseFloat(leftRaw) / 100;
    const topPct = Number.parseFloat(topRaw) / 100;
    const vx = leftPct * viewport.width;
    const vy = topPct * viewport.height;
    return viewport.convertToPdfPoint(vx, vy) as [number, number];
  }

  const rect = span.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const vx = (cx - canvasRect.left) * (viewport.width / canvasRect.width);
  const vy = (cy - canvasRect.top) * (viewport.height / canvasRect.height);
  return viewport.convertToPdfPoint(vx, vy) as [number, number];
}

/** Best-effort PDF point for SyncTeX: span style → text content → raw click. */
export async function resolveSynctexPdfPoint(
  page: PDFPageProxy,
  viewport: PageViewport,
  canvasRect: DOMRect,
  clientX: number,
  clientY: number,
  textLayer: HTMLElement | null,
  wordHint?: string,
): Promise<[number, number]> {
  if (textLayer) {
    const span = hitSpanAtPoint(clientX, clientY, textLayer);
    if (span) {
      const fromSpan = pdfPointFromTextLayerSpan(span, viewport, canvasRect);
      if (fromSpan) return fromSpan;
    }
  }

  let [pdfX, pdfY] = pdfPointFromClick(viewport, canvasRect, clientX, clientY);
  [pdfX, pdfY] = await refineSynctexPoint(page, pdfX, pdfY, wordHint);
  return [pdfX, pdfY];
}

type TextBBox = { xMin: number; xMax: number; yMin: number; yMax: number; str: string };

function textItemBBox(item: { str: string; transform: number[]; width: number }): TextBBox {
  const [, , , , ex, ey] = item.transform;
  const width = item.width || 0;
  const height = Math.hypot(item.transform[2], item.transform[3]) || 12;
  return {
    xMin: ex,
    xMax: ex + width,
    yMin: ey - height * 0.15,
    yMax: ey + height * 0.85,
    str: item.str,
  };
}

function bboxDistance(b: TextBBox, pdfX: number, pdfY: number): number {
  const cx = (b.xMin + b.xMax) / 2;
  const cy = (b.yMin + b.yMax) / 2;
  return (pdfX - cx) ** 2 + (pdfY - cy) ** 2;
}

function bboxContains(b: TextBBox, pdfX: number, pdfY: number, pad = 3): boolean {
  return (
    pdfX >= b.xMin - pad && pdfX <= b.xMax + pad && pdfY >= b.yMin - pad && pdfY <= b.yMax + pad
  );
}

/** Snap raw click to the center of the PDF text glyph box (fixes duplicate labels on one page). */
async function refineSynctexPoint(
  page: PDFPageProxy,
  pdfX: number,
  pdfY: number,
  wordHint?: string,
): Promise<[number, number]> {
  const content = await page.getTextContent();
  const boxes: TextBBox[] = [];

  for (const raw of content.items) {
    if (!("str" in raw) || !raw.str.trim()) continue;
    boxes.push(textItemBBox(raw as { str: string; transform: number[]; width: number }));
  }

  const needle = wordHint?.trim().toLowerCase();
  let best: { dist: number; x: number; y: number } | null = null;

  for (const box of boxes) {
    if (needle) {
      const hay = box.str.toLowerCase();
      if (!hay.includes(needle) && !needle.includes(hay.trim())) continue;
    }

    const cx = (box.xMin + box.xMax) / 2;
    const cy = (box.yMin + box.yMax) / 2;
    const dist = bboxDistance(box, pdfX, pdfY);
    const inside = bboxContains(box, pdfX, pdfY);

    if (!inside && needle && dist > 900) continue;

    if (!best || (inside && dist < best.dist) || dist < best.dist) {
      best = { dist, x: cx, y: cy };
    }
  }

  if (best) return [best.x, best.y];
  return [pdfX, pdfY];
}

export type PdfWordContext = {
  word: string;
  context: string;
};

const ROW_Y_TOL = 6;

function normalizePdfText(raw: string): string {
  return raw
    .replace(/[\u00AD\u200B\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Read the clicked word plus nearby PDF text to disambiguate repeated words in source. */
export async function extractPdfWordContext(
  page: PDFPageProxy,
  pdfX: number,
  pdfY: number,
  wordHint?: string,
): Promise<PdfWordContext | null> {
  const content = await page.getTextContent();
  const boxes: TextBBox[] = [];

  for (const raw of content.items) {
    if (!("str" in raw) || !raw.str.trim()) continue;
    boxes.push(textItemBBox(raw as { str: string; transform: number[]; width: number }));
  }
  if (!boxes.length) return null;

  const needle = wordHint?.trim().toLowerCase();
  let anchor: { box: TextBBox; dist: number } | null = null;

  for (const box of boxes) {
    const dist = bboxDistance(box, pdfX, pdfY);
    const inside = bboxContains(box, pdfX, pdfY);
    if (needle) {
      const hay = box.str.toLowerCase();
      if (!inside && !hay.includes(needle) && !needle.includes(hay.trim()) && dist > 900) {
        continue;
      }
    }
    if (!anchor || (inside && dist < anchor.dist) || dist < anchor.dist) {
      anchor = { box, dist };
    }
  }
  if (!anchor) return null;

  const clickY = (anchor.box.yMin + anchor.box.yMax) / 2;
  const rowItems = boxes
    .filter((box) => Math.abs((box.yMin + box.yMax) / 2 - clickY) <= ROW_Y_TOL)
    .sort((a, b) => a.xMin - b.xMin);

  const rowText = normalizePdfText(rowItems.map((box) => box.str).join(" "));
  if (!rowText) return null;

  let word = wordHint ? normalizePdfText(wordHint) : "";
  let wordIndex = word ? rowText.toLowerCase().indexOf(word.toLowerCase()) : -1;

  if (wordIndex < 0 && needle) {
    for (const box of rowItems) {
      if (box.str.toLowerCase().includes(needle)) {
        word = normalizePdfText(box.str);
        wordIndex = rowText.toLowerCase().indexOf(word.toLowerCase());
        if (wordIndex >= 0) break;
      }
    }
  }

  if (!word) return null;

  const contextStart = Math.max(0, wordIndex >= 0 ? wordIndex - 40 : 0);
  const contextEnd =
    wordIndex >= 0
      ? Math.min(rowText.length, wordIndex + word.length + 40)
      : Math.min(rowText.length, 80);
  const context = rowText.slice(contextStart, contextEnd).trim() || rowText.slice(0, 80);

  return { word, context };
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
