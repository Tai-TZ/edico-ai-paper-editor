import { createFileRoute } from "@tanstack/react-router";
import { WorkflowPage } from "@/components/marketing/workflow-page";

// `head` ships in the script every page loads: literals, not the page's whole copy.
export const Route = createFileRoute("/workflow")({
  head: () => ({
    meta: [
      { title: "Workflow - Edico" },
      {
        name: "description",
        content:
          "Upload your LaTeX source, collaborate with Dico in the editor, and keep every change under your control.",
      },
    ],
  }),
  component: WorkflowPage,
});
