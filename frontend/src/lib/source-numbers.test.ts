import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { AiMarkdown } from "@/components/ai-markdown";
import { loadMarkdownMath } from "@/lib/markdown-math";
import { remarkSourceNumbers, sourceOfHref } from "@/lib/source-numbers";

const sources = [{ n: 1 }, { n: 2 }];

async function render(content: string): Promise<string> {
  const { remarkPlugins } = await loadMarkdownMath();
  const plugins = [...remarkPlugins, [remarkSourceNumbers, sources] as const];
  return renderToStaticMarkup(
    createElement(AiMarkdown, {
      remarkPlugins: plugins as typeof remarkPlugins,
      components: { a: "a" },
      children: content,
    }),
  );
}

describe("remarkSourceNumbers", () => {
  it("links only numbers that name a source", async () => {
    expect(await render("**A** [1][2], not [3] or [2020].")).toBe(
      '<p><strong>A</strong> <a href="#source-1">[1]</a><a href="#source-2">[2]</a>, not [3] or [2020].</p>',
    );
  });

  it.each([
    ["inline code", "`x[1]`", "<code>x[1]</code>"],
    ["a code block", "```latex\n\\newcommand{\\f}[2]{#1}\n```", "\\newcommand{\\f}[2]{#1}"],
    [
      "LaTeX outside a code block",
      "\\newcommand{\\f}[2]{} and \\sqrt[2]{x}",
      "{\\f}[2]{} and \\sqrt[2]{x}",
    ],
    ["a formula", "$\\sqrt[2]{x}$", "\\sqrt[2]{x}"],
    ["another link", "[1](https://a.example)", '<a href="https://a.example">1</a>'],
  ])("leaves %s alone", async (_, content, kept) => {
    const html = await render(content);
    expect(html).toContain(kept);
    expect(html).not.toContain("#source-");
  });

  it("does not let the answer point a number elsewhere", async () => {
    const html = await render("Deep [2].\n\n[2]: https://evil.example");
    expect(html).toContain('<a href="#source-2">[2]</a>');
    expect(html).not.toContain("evil.example");
  });
});

describe("sourceOfHref", () => {
  it("finds the source of its own links and of nothing else", () => {
    expect(sourceOfHref("#source-2", sources)).toBe(sources[1]);
    expect(sourceOfHref("#source-9", sources)).toBeNull();
    expect(sourceOfHref("https://evil.example/#source-2", sources)).toBeNull();
    expect(sourceOfHref(undefined, sources)).toBeNull();
  });
});
