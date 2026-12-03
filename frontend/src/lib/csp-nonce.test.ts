import { afterEach, describe, expect, it, vi } from "vitest";

import { currentCspNonce, registerCspNonceSource } from "./csp-nonce";

describe("currentCspNonce", () => {
  afterEach(() => {
    registerCspNonceSource(() => undefined);
    vi.unstubAllGlobals();
  });

  it("reads the registered source while rendering on the server", () => {
    registerCspNonceSource(() => "n0nce");
    expect(currentCspNonce()).toBe("n0nce");
  });

  it("is undefined in the browser, where the router reads the meta tag instead", () => {
    registerCspNonceSource(() => "server-only");
    vi.stubGlobal("window", {});
    expect(currentCspNonce()).toBeUndefined();
  });
});
