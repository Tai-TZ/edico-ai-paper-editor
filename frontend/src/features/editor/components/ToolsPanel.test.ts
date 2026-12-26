import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { LocaleContext } from "@/components/locale-context";
import { ToolsPanel } from "./ToolsPanel";

/** A static render leaves the effects out: they are kept here, to be run after it. */
const effects = vi.hoisted((): (() => void)[] => []);
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useEffect: (effect: () => void) => void effects.push(effect),
}));

describe("ToolsPanel", () => {
  it("opens on the tab that was asked for, whatever results are already there", () => {
    const onToolsTabChange = vi.fn();
    const props = {
      toolsTab: "comments",
      onToolsTabChange,
      latex: "",
      revisions: [],
      logicAuditReport: { sections: [{ section: "Method", issues: [] }] },
      structureSuggestions: [{ section: "Results" }],
      commentsPanel: "The comments",
    } as unknown as ComponentProps<typeof ToolsPanel>;
    const html = renderToStaticMarkup(
      createElement(
        LocaleContext.Provider,
        { value: { locale: "en", setLocale: () => {}, ready: true } },
        createElement(ToolsPanel, props),
      ),
    );
    effects.forEach((effect) => effect());
    expect(html).toContain("The comments");
    expect(onToolsTabChange).not.toHaveBeenCalled();
  });
});
