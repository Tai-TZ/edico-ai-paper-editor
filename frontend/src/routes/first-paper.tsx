import { createFileRoute } from "@tanstack/react-router";

import { FirstPaperPage } from "@/components/first-paper/first-paper-page";

// `head` ships in the script every page loads: literals, not the page's whole copy.
export const Route = createFileRoute("/first-paper")({
  head: () => ({
    meta: [
      { title: "Your first research paper | Edico" },
      {
        name: "description",
        content:
          "What a paper is, eight steps from a question to a published page, and how conferences, journals and peer review work.",
      },
    ],
  }),
  component: FirstPaperPage,
});
