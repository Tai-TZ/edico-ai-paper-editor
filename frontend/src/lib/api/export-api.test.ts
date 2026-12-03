import { afterEach, describe, expect, it, vi } from "vitest";

import { ChangesExportError, downloadChangesCopy, downloadWordExport } from "./export-api";

describe("downloadWordExport", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns the file, its Unicode name and the export warnings", async () => {
    const warnings = encodeURIComponent(JSON.stringify(["Image could not be read: a.png"]));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        expect(url).toContain("/papers/p1/export/docx?style=apa");
        return new Response(new Blob(["PK"]), {
          status: 200,
          headers: {
            "Content-Disposition": `attachment; filename="paper-review.docx"; filename*=UTF-8''${encodeURIComponent("Kết-quả-review.docx")}`,
            "X-Export-Warnings": warnings,
          },
        });
      }),
    );
    const result = await downloadWordExport("p1", "apa");
    expect(result.filename).toBe("Kết-quả-review.docx");
    expect(result.warnings).toEqual(["Image could not be read: a.png"]);
    expect(await result.blob.text()).toBe("PK");
  });

  it("falls back to a plain name and no warnings when the headers are missing or broken", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("PK", { headers: { "X-Export-Warnings": "%E0%A4%A" } })),
    );
    const result = await downloadWordExport("p1", "ieee");
    expect(result.filename).toBe("paper-review.docx");
    expect(result.warnings).toEqual([]);
  });
});

describe("downloadChangesCopy", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks for the version's marked-up copy in the chosen format", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        expect(url).toContain("/papers/p1/snapshots/s%2F1/changes?format=tex");
        return new Response("\\DIFadd{x}", { status: 200 });
      }),
    );
    const result = await downloadChangesCopy("p1", "s/1", "tex");
    expect(result.filename).toBe("paper-changes.tex");
    expect(await result.blob.text()).toBe("\\DIFadd{x}");
  });

  it("turns the server's reason into an error code and ignores anything else", async () => {
    const reply = (detail: unknown, status = 422) =>
      vi.fn(async () => new Response(JSON.stringify({ detail }), { status }));
    vi.stubGlobal("fetch", reply("changes_compile_failed"));
    await expect(downloadChangesCopy("p", "s", "pdf")).rejects.toMatchObject({
      code: "changes_compile_failed",
    });
    vi.stubGlobal("fetch", reply("<b>Some HTML</b>", 500));
    await expect(downloadChangesCopy("p", "s", "pdf")).rejects.toMatchObject({ code: "unknown" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("offline");
      }),
    );
    await expect(downloadChangesCopy("p", "s", "pdf")).rejects.toBeInstanceOf(ChangesExportError);
  });
});
