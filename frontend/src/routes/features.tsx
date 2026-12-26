import { createFileRoute } from "@tanstack/react-router";
import { FeaturesPage } from "@/components/marketing/features-page";

// `head` ships in the script every page loads: literals, not the page's whole copy.
export const Route = createFileRoute("/features")({
  head: () => ({
    meta: [
      { title: "Features - Edico" },
      {
        name: "description",
        content:
          "Tools that help researchers present strong science clearly, without inventing data or results.",
      },
    ],
  }),
  component: FeaturesPage,
});
