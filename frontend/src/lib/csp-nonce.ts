/**
 * The Content-Security-Policy nonce of the page being rendered.
 *
 * The server entry (`server.ts`) makes one per request and registers a getter here, so the router
 * (`router.tsx`) can stamp it on every script it renders without importing server-only modules.
 * In the browser there is no getter: TanStack Router reads the nonce back from the
 * `<meta property="csp-nonce">` tag it rendered on the server.
 */

type NonceSource = () => string | undefined;

const KEY = "__edicoCspNonce";

export function registerCspNonceSource(source: NonceSource): void {
  (globalThis as Record<string, unknown>)[KEY] = source;
}

export function currentCspNonce(): string | undefined {
  if (typeof window !== "undefined") return undefined;
  const source = (globalThis as Record<string, unknown>)[KEY];
  return typeof source === "function" ? (source as NonceSource)() : undefined;
}
