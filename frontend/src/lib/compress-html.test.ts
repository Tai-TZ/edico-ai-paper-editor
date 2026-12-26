import { brotliDecompressSync, constants, gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";

import { compressHtml } from "./compress-html";

const PAGE = `<!doctype html><title>Edico</title><p>${"Bài báo đầu tay ".repeat(200)}</p>`;

function page(body: BodyInit | null = PAGE, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    headers: { "content-type": "text/html; charset=utf-8", ...headers },
  });
}

async function bytes(response: Response): Promise<Buffer> {
  return Buffer.from(await response.arrayBuffer());
}

describe("compressHtml", () => {
  it("sends brotli to a client that takes it", async () => {
    const out = compressHtml(page(), "gzip, deflate, br, zstd");
    expect(out.headers.get("content-encoding")).toBe("br");
    const body = await bytes(out);
    expect(body.length).toBeLessThan(PAGE.length / 4);
    expect(brotliDecompressSync(body).toString()).toBe(PAGE);
  });

  it("sends gzip to a client without brotli", async () => {
    const out = compressHtml(page(), "gzip, deflate");
    expect(out.headers.get("content-encoding")).toBe("gzip");
    expect(gunzipSync(await bytes(out)).toString()).toBe(PAGE);
  });

  it.each([null, "identity", "br;q=0, gzip; q=0.0"])(
    "leaves the page as it is for Accept-Encoding %s",
    async (accepted) => {
      const out = compressHtml(page(), accepted);
      expect(out.headers.has("content-encoding")).toBe(false);
      expect(await out.text()).toBe(PAGE);
    },
  );

  it("tells caches that the page depends on Accept-Encoding, compressed or not", () => {
    expect(compressHtml(page(), "br").headers.get("vary")).toBe("Accept-Encoding");
    expect(compressHtml(page(), null).headers.get("vary")).toBe("Accept-Encoding");
    expect(compressHtml(page(PAGE, { vary: "Cookie" }), "br").headers.get("vary")).toBe(
      "Cookie, Accept-Encoding",
    );
  });

  it("keeps the status and drops the length of the plain page", () => {
    const out = compressHtml(
      new Response(PAGE, {
        status: 404,
        headers: { "content-type": "text/html", "content-length": "9" },
      }),
      "br",
    );
    expect(out.status).toBe(404);
    expect(out.headers.has("content-length")).toBe(false);
  });

  it("does not touch a redirect or another content type", async () => {
    const redirect = new Response(null, { status: 307, headers: { location: "/signin" } });
    expect(compressHtml(redirect, "br")).toBe(redirect);
    const json = Response.json({ ok: true });
    expect(compressHtml(json, "br")).toBe(json);
  });

  it.each([
    [
      "br",
      (body: Buffer) =>
        brotliDecompressSync(body, { finishFlush: constants.BROTLI_OPERATION_FLUSH }),
    ],
    ["gzip", (body: Buffer) => gunzipSync(body, { finishFlush: constants.Z_SYNC_FLUSH })],
  ])("sends the first part of a streamed page before the rest exists (%s)", async (name, open) => {
    const source = new TransformStream<Uint8Array, Uint8Array>();
    const writer = source.writable.getWriter();
    const reader = compressHtml(page(source.readable), name).body!.getReader();

    void writer.write(new TextEncoder().encode("<title>Edico</title>"));
    const { value } = await reader.read();
    expect(open(Buffer.from(value!)).toString()).toBe("<title>Edico</title>");

    void writer.close();
    while (!(await reader.read()).done);
  });
});
