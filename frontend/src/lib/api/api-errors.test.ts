import { afterEach, describe, expect, it, vi } from "vitest";
import {
  llmUserErrorMsg,
  mapApiHttpError,
  networkErrorMsg,
  streamErrorMessage,
  unreachableServerMessage,
} from "@/lib/api/api-errors";

describe("unreachableServerMessage", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("shows only the localized network message in production builds", () => {
    vi.stubEnv("DEV", false);
    vi.stubEnv("PROD", true);
    expect(unreachableServerMessage("run uvicorn on port 8000", "vi")).toBe(networkErrorMsg("vi"));
    expect(unreachableServerMessage("run uvicorn on port 8000", "en")).toBe(networkErrorMsg("en"));
  });

  it("appends the developer hint in development builds", () => {
    vi.stubEnv("DEV", true);
    vi.stubEnv("PROD", false);
    const message = unreachableServerMessage("run uvicorn on port 8000", "en");
    expect(message.startsWith(networkErrorMsg("en"))).toBe(true);
    expect(message).toContain("run uvicorn on port 8000");
  });
});

describe("mapApiHttpError", () => {
  it("says how much room the images of a paper have", () => {
    const detail = { code: "images_too_large", limit_mb: 40 };
    expect(mapApiHttpError(413, detail, "en")).toContain("40 MB");
    expect(mapApiHttpError(413, detail, "vi")).toContain("40 MB");
    expect(mapApiHttpError(413, "Request body too large", "en")).not.toContain("40 MB");
  });

  it("shows what the server says about a failed AI call, whatever the status", () => {
    const message = "No API key is set up for this provider.";
    expect(mapApiHttpError(502, { code: "llm_error", message }, "en")).toBe(message);
    expect(mapApiHttpError(429, { code: "quota_exceeded", message: "Limit reached." }, "en")).toBe(
      "Limit reached.",
    );
    expect(mapApiHttpError(429, "You have used all of today's AI limit.", "en")).toBe(
      "You have used all of today's AI limit.",
    );
  });

  it("keeps the text of other coded errors to itself", () => {
    const detail = { code: "compile_rate_limited", message: "for the log" };
    expect(mapApiHttpError(429, detail, "en")).toContain("Too many requests");
    expect(mapApiHttpError(429, detail, "vi")).toContain("Quá nhiều yêu cầu");
  });
});

describe("streamErrorMessage", () => {
  it("shows the server's sentence as it is, in either language", () => {
    for (const text of [
      "You are sending requests too fast (at most 5 a minute). Wait a moment, then try again.",
      "The AI provider is limiting how fast it answers. Wait a few seconds, or choose another model.",
      "Bạn đã dùng hết hạn mức token hôm nay (12.000 token).",
      "FREE_QUOTA_EXCEEDED:You have used all 5 free defense turns for today.",
      `Editing timed out (120s). ${"Try again with a shorter passage. ".repeat(6)}`.trim(),
    ])
      expect(streamErrorMessage(text, "en")).toBe(text);
  });

  it("never shows a provider's own answer, or nothing at all", () => {
    for (const raw of [
      "Error code: 429 - {'error': {'code': '1113', 'message': 'Insufficient balance'}}",
      "Traceback (most recent call last)",
      "",
      undefined,
    ])
      expect(streamErrorMessage(raw, "en")).toBe(llmUserErrorMsg("en"));
  });
});
