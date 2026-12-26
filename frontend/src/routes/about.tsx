import { createFileRoute } from "@tanstack/react-router";
import { AboutPage } from "@/components/marketing/about-page";

// `head` ships in the script every page loads: literals, not the page's whole copy.
export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About - Edico" },
      {
        name: "description",
        content:
          "An AI editorial assistant built for researchers who need a fair reading, not a rewrite of their science.",
      },
    ],
  }),
  component: AboutPage,
});
