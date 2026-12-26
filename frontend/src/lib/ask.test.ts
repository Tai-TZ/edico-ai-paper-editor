import { describe, expect, it } from "vitest";

import { isAskInput } from "@/lib/ask";

describe("isAskInput", () => {
  it("matches the /ask command only", () => {
    expect(isAskInput("/ask")).toBe(true);
    expect(isAskInput(" /ASK what is RAG?")).toBe(true);
    expect(isAskInput("/research RAG")).toBe(true);
    expect(isAskInput("/asking")).toBe(false);
    expect(isAskInput("please /ask")).toBe(false);
  });
});
