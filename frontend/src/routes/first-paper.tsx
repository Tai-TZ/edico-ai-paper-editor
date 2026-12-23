import { createFileRoute } from "@tanstack/react-router";

import { FirstPaperPage } from "@/components/first-paper/first-paper-page";
import { firstPaperCopy } from "@/lib/first-paper-i18n";

const copy = firstPaperCopy("en");

export const Route = createFileRoute("/first-paper")({
  head: () => ({
    meta: [{ title: `${copy.pageTitle} | Edico` }, { name: "description", content: copy.lede }],
  }),
  component: FirstPaperPage,
});
