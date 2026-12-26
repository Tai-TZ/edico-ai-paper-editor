import { createFileRoute } from "@tanstack/react-router";
import { MarketingPage } from "@/components/marketing/marketing-page";

// `head` ships in the script every page loads: literals, not the page's whole copy.
export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About - Edico" },
      {
        name: "description",
        content:
          "A LaTeX editor with an AI assistant, made for students and researchers writing in a second language.",
      },
    ],
  }),
  component: () => <MarketingPage slug="about" />,
});
