import { describe, expect, it } from "vitest";

import { withSecurityHeaders } from "./server";

describe("withSecurityHeaders", () => {
  it("forbids framing and keeps the response otherwise intact", async () => {
    const out = withSecurityHeaders(
      new Response("<p>hi</p>", { status: 201, headers: { "content-type": "text/html" } }),
    );
    expect(out.status).toBe(201);
    expect(out.headers.get("content-type")).toBe("text/html");
    expect(out.headers.get("x-frame-options")).toBe("DENY");
    expect(out.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(await out.text()).toBe("<p>hi</p>");
  });

  it("keeps a header a route already set", () => {
    const out = withSecurityHeaders(
      new Response("", { headers: { "Referrer-Policy": "no-referrer" } }),
    );
    expect(out.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("limits scripts to the app and this render's nonce when given one", () => {
    const csp = withSecurityHeaders(new Response(""), "abc123").headers.get(
      "content-security-policy",
    );
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("script-src 'self' 'nonce-abc123'");
  });

  it("sends no script policy without a nonce (development)", () => {
    const csp = withSecurityHeaders(new Response("")).headers.get("content-security-policy");
    expect(csp).not.toContain("script-src");
  });
});
