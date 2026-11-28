import type { PreflightPdfMetadata } from "@/lib/api/preflight-api";

export type PdfInfo = { pageCount: number; metadata: PreflightPdfMetadata };

function infoString(info: Record<string, unknown>, key: string): string {
  const value = info[key];
  return typeof value === "string" ? value.trim().slice(0, 2000) : "";
}

/**
 * pdf.js `getMetadata().info` → the document-information fields Preflight inspects. The info
 * dictionary is whatever the PDF producer wrote, so every field is optional and anything that is
 * not a string is ignored.
 */
export function pdfInfoToMetadata(info: unknown): PreflightPdfMetadata {
  const record = info && typeof info === "object" ? (info as Record<string, unknown>) : {};
  return {
    author: infoString(record, "Author"),
    title: infoString(record, "Title"),
    subject: infoString(record, "Subject"),
    keywords: infoString(record, "Keywords"),
    creator: infoString(record, "Creator"),
  };
}

/** Page count and document-information metadata of a compiled PDF; `null` if pdf.js cannot read it. */
export async function readPdfInfo(data: Uint8Array): Promise<PdfInfo | null> {
  // Imported lazily: pdf-renderer pulls in pdf.js and its worker, which only the browser needs.
  const { loadPdfDocument } = await import("@/lib/pdf-renderer");
  let doc: Awaited<ReturnType<typeof loadPdfDocument>> | null = null;
  try {
    doc = await loadPdfDocument(data);
    const meta = await doc.getMetadata().catch(() => null);
    return { pageCount: doc.numPages, metadata: pdfInfoToMetadata(meta?.info) };
  } catch {
    return null;
  } finally {
    void doc?.loadingTask.destroy();
  }
}
