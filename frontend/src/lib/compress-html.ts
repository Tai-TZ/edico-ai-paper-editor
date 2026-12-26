import { Duplex } from "node:stream";
import { constants, createBrotliCompress, createGzip } from "node:zlib";

// Every write is flushed, so a page rendered in parts still reaches the browser in parts.
const COMPRESSORS = {
  br: () =>
    createBrotliCompress({
      flush: constants.BROTLI_OPERATION_FLUSH,
      // The default (11) is for files compressed once at build time, not for every request.
      params: { [constants.BROTLI_PARAM_QUALITY]: 5 },
    }),
  gzip: () => createGzip({ flush: constants.Z_SYNC_FLUSH }),
};

function acceptedEncoding(header: string | null): keyof typeof COMPRESSORS | undefined {
  const accepted = new Set<string>();
  for (const entry of (header ?? "").split(",")) {
    const [name, ...params] = entry.split(";").map((part) => part.trim());
    const refused = params.some((param) => param.startsWith("q=") && Number(param.slice(2)) === 0);
    if (!refused) accepted.add(name);
  }
  return (["br", "gzip"] as const).find((name) => accepted.has(name));
}

/**
 * Compresses a rendered page on its way out. Built files are not handled here: Nitro serves the
 * compressed copies written at build time (`compressPublicAssets` in vite.config.ts).
 */
export function compressHtml(response: Response, acceptEncoding: string | null): Response {
  if (!response.body || !response.headers.get("content-type")?.startsWith("text/html")) {
    return response;
  }

  const headers = new Headers(response.headers);
  headers.append("Vary", "Accept-Encoding");
  let body = response.body;

  const encoding = acceptedEncoding(acceptEncoding);
  if (encoding) {
    headers.set("Content-Encoding", encoding);
    headers.delete("Content-Length");
    body = body.pipeThrough(
      Duplex.toWeb(COMPRESSORS[encoding]()) as ReadableWritablePair<
        Uint8Array<ArrayBuffer>,
        Uint8Array<ArrayBuffer>
      >,
    );
  }
  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}
