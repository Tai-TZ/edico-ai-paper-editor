import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { currentCspNonce } from "./lib/csp-nonce";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Fetch a route's code chunk when a <Link> is hovered/focused. No route has a loader (data
    // goes through react-query / the API clients), so a preload only adds beforeLoad: the auth
    // guards read localStorage (the /admin guard also checks /auth/me), and a guard redirect
    // during a preload only preloads its target — it never navigates. Stale time 0 leaves
    // caching to react-query.
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    // Server render: the request's CSP nonce goes on every script the router writes (and into a
    // csp-nonce meta tag the client reads back). Undefined in the browser and in development.
    ssr: { nonce: currentCspNonce() },
  });

  return router;
};
