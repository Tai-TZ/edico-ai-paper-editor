import { createRouter } from "@tanstack/react-router";
import { currentCspNonce } from "./lib/csp-nonce";
import { renderedLocale } from "./lib/rendered-locale";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  const router = createRouter({
    routeTree,
    context: { locale: renderedLocale() },
    scrollRestoration: true,
    // Fetch a route's code chunk when a <Link> is hovered/focused. No route has a loader (pages
    // call the API clients), so a preload only adds beforeLoad: the auth guards read localStorage
    // (the /admin guard also checks /auth/me), and a guard redirect during a preload only preloads
    // its target — it never navigates.
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    // Server render: the request's CSP nonce goes on every script the router writes (and into a
    // csp-nonce meta tag the client reads back). Undefined in the browser and in development.
    ssr: { nonce: currentCspNonce() },
  });

  return router;
};
