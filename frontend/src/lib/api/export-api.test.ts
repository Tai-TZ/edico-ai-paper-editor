import { afterEach, describe, expect, it, vi } from "vitest";

import { downloadWordExport } from "./export-api";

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
