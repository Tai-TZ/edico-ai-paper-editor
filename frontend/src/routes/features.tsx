import { createFileRoute } from "@tanstack/react-router";
import { MarketingPage } from "@/components/marketing/marketing-page";

// `head` ships in the script every page loads: literals, not the page's whole copy.
export const Route = createFileRoute("/features")({
  head: () => ({
    meta: [
      { title: "Features - Edico" },
      {
        name: "description",
        content:
          "Writing, sources, checks before submission and working together: what Edico does for a research paper.",
      },
    ],
  }),
  component: () => <MarketingPage slug="features" />,
});
