import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  createRootRouteWithContext,
  HeadContent,
  Scripts,
  useRouter,
} from "@tanstack/react-router";
import { type ReactNode } from "react";

import dicoAvatar from "../../assets/avatar/dico-mark.svg?url";
import appCss from "../styles.css?url";
import { AppNotFound } from "../components/app-not-found";
import { Toaster } from "../components/ui/sonner";
import { LocaleProvider } from "../components/locale-provider";
import { ThemeProvider } from "../components/theme-provider";
import { AppErrorFallback } from "../components/app-error-fallback";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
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
      {
        rel: "preconnect",
        href: "https://fonts.googleapis.com",
      },
      {
        rel: "preconnect",
        href: "https://fonts.gstatic.com",
        crossOrigin: "anonymous",
      },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,600;0,9..144,700;0,9..144,900;1,9..144,400&family=Lora:ital,wght@0,400;0,600;1,400&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;1,8..60,400&display=swap",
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
  // The request's CSP nonce on the server; browsers hide it after parsing, hence no hydration check.
  const nonce = useRouter().options.ssr?.nonce;
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('edico-theme');if(t==='dark')document.documentElement.classList.add('dark');var l=localStorage.getItem('edico-locale');if(l==='vi'){document.documentElement.lang='vi';document.documentElement.setAttribute('data-locale','vi')}else{document.documentElement.lang='en';document.documentElement.setAttribute('data-locale','en')}}catch(e){}})();`,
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
  const { queryClient } = Route.useRouteContext();

  return (
    <ThemeProvider>
      <LocaleProvider>
        <QueryClientProvider client={queryClient}>
          {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
          <Outlet />
          <Toaster position="top-right" />
        </QueryClientProvider>
      </LocaleProvider>
    </ThemeProvider>
  );
}
