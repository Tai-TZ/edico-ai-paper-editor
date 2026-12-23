import { createFileRoute } from "@tanstack/react-router";

import { FirstPaperPage } from "@/components/first-paper/first-paper-page";

// Literals on purpose: `head` ships in the bundle every page loads, so importing the guide's copy
// here would send all of it to visitors who never open the guide.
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
