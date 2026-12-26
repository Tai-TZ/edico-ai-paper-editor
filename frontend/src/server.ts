import "./lib/error-capture";

import { AsyncLocalStorage } from "node:async_hooks";

import { compressHtml } from "./lib/compress-html";
import { consumeLastCapturedError } from "./lib/error-capture";
import { registerCspNonceSource } from "./lib/csp-nonce";
import { renderErrorPage } from "./lib/error-page";

// One nonce per request, readable by the router while it renders that request.
const nonceStore = new AsyncLocalStorage<string>();
registerCspNonceSource(() => nonceStore.getStore() || undefined);

function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!body.includes('"unhandled":true') || !body.includes('"message":"HTTPError"')) {
    return response;
  }

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

/**
 * Headers for every page this server renders. They stop other sites from framing Edico
 * (clickjacking the invite "Accept" button or admin toggles), keep full URLs out of the Referer
 * sent elsewhere, and stop MIME sniffing. With a nonce (production), scripts are limited to the
 * app's own files and the inline scripts this render wrote: an injected <script> does not run.
 */
const BASE_CSP = "frame-ancestors 'none'; object-src 'none'; base-uri 'self'";

const SECURITY_HEADERS: Record<string, string> = {
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

export function withSecurityHeaders(response: Response, scriptNonce?: string): Response {
  const headers = new Headers(response.headers);
  if (!headers.has("Content-Security-Policy")) {
    headers.set(
      "Content-Security-Policy",
      scriptNonce ? `${BASE_CSP}; script-src 'self' 'nonce-${scriptNonce}'` : BASE_CSP,
    );
  }
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(name)) headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    // The dev server injects its own inline scripts (HMR, React refresh) without the nonce, so
    // the script policy applies to production builds only.
    const nonce = import.meta.env.PROD ? newNonce() : undefined;
    try {
      const handler = await getServerEntry();
      const response = await nonceStore.run(nonce ?? "", () => handler.fetch(request, env, ctx));
      const page = compressHtml(
        await normalizeCatastrophicSsrResponse(response),
        request.headers.get("accept-encoding"),
      );
      return withSecurityHeaders(page, nonce);
    } catch (error) {
      console.error(error);
      return withSecurityHeaders(
        new Response(renderErrorPage(), {
          status: 500,
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
        nonce,
      );
    }
  },
};
