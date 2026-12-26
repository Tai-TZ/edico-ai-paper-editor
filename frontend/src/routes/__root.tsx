import {
  Outlet,
  createRootRouteWithContext,
  HeadContent,
  Scripts,
  useRouter,
} from "@tanstack/react-router";
import { type ReactNode } from "react";

import dicoAvatar from "../../assets/avatar/dico-mark.svg?url";
import headlineFont from "../../assets/fonts/fraunces-normal-latin.woff2?url";
import appCss from "../styles.css?url";
import { AppNotFound } from "../components/app-not-found";
import { LocaleProvider } from "../components/locale-provider";
import { ShellBootstrap } from "../components/shell-bootstrap";
import { ThemeProvider } from "../components/theme-provider";
import { AppErrorFallback } from "../components/app-error-fallback";
import { lazyPart } from "../lib/lazy-part";
import type { UiLanguage } from "../lib/locale-store";

// Nothing on a page waits for it: toasts raised before it is there are shown once it is.
const Toaster = lazyPart(
  () => import("../components/ui/sonner").then((m) => m.Toaster),
  (retry) => setTimeout(retry, 5000),
);

type RouterContext = {
  /** The language the server rendered this page in. */
  locale: UiLanguage;
};

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Edico — From draft to proof" },
      {
        name: "description",
        content:
          "AI editorial assistant for scientific manuscripts. Improve language, structure, citations, and reviewer responses — without inventing data.",
      },
      { name: "author", content: "Tai Thanh Nguyen" },
      { property: "og:title", content: "Edico — From draft to proof" },
      { property: "og:description", content: "AI editorial assistant for scientific manuscripts." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:site", content: "@Lovable" },
    ],
    links: [
      // The headline face. Without this the browser finds it only after the stylesheet.
      {
        rel: "preload",
        as: "font",
        type: "font/woff2",
        href: headlineFont,
        crossOrigin: "anonymous",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
      {
        rel: "icon",
        type: "image/svg+xml",
        href: dicoAvatar,
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: AppNotFound,
  errorComponent: AppErrorFallback,
});

function RootShell({ children }: { children: ReactNode }) {
  const { ssr, context } = useRouter().options;
  // The request's CSP nonce on the server; browsers hide it after parsing, hence no hydration check.
  const nonce = ssr?.nonce;
  return (
    <html lang={context.locale} suppressHydrationWarning>
      <head>
        <HeadContent />
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem('edico-theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}`,
          }}
        />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { locale } = Route.useRouteContext();

  return (
    <ThemeProvider>
      <LocaleProvider rendered={locale}>
        {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
        <Outlet />
        <Toaster position="top-right" />
        <ShellBootstrap />
      </LocaleProvider>
    </ThemeProvider>
  );
}
