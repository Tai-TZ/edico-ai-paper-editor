import { createElement, createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";

import { ChatMessages, type ChatMessage } from "@/components/chat-overlay";
import { LocaleContext } from "@/components/locale-context";
import { ChatMarkdown } from "@/features/editor/lazy-parts";
import { stripMessagesForStorage } from "@/features/editor/lib/editor-thread-storage";

const PLANTED = "Answer. ![x](https://evil.example/p.png) [here](https://evil.example)";

beforeAll(() => ChatMarkdown.preload());

function render(message: Partial<ChatMessage>): string {
  const messages: ChatMessage[] = [
    { role: "user", content: "/ask · q" },
    { role: "assistant", content: PLANTED, ...message },
  ];
  return renderToStaticMarkup(
    createElement(
      LocaleContext.Provider,
      { value: { locale: "en", setLocale: () => undefined } },
      createElement(ChatMessages, { messages, chatEndRef: createRef<HTMLDivElement>() }),
    ),
  );
}

describe("a reply written from papers", () => {
  it("renders no planted link or image, even before its sources are known", () => {
    expect(render({})).toContain('href="https://evil.example"');
    expect(render({ sources: [], isStreaming: true })).not.toContain("evil.example");
    expect(render({ sources: [] })).not.toContain("evil.example");
  });

  it("stays marked as one in the saved chat when it was stopped early", () => {
    const saved = stripMessagesForStorage([
      { role: "user", content: "/ask · q" },
      { role: "assistant", content: PLANTED, sources: [] },
    ]);
    expect(saved[1]?.sources).toEqual([]);
  });

  it("keeps a finished report ready for a draft after a reload", () => {
    const report: ChatMessage = { role: "assistant", content: "R [1]", researchTopic: "RAG" };
    expect(
      stripMessagesForStorage([{ role: "user", content: "/research · RAG" }, report])[1]
        ?.researchTopic,
    ).toBe("RAG");
  });
});

describe("a reply about the user's paper", () => {
  const passages = [
    {
      n: 2,
      file: "chapters/pond.tex",
      line: 7,
      section: "Pond / Depth",
      start: "The pond is two",
      quote: "The pond is two metres deep.",
    },
  ];

  it("turns its numbers into buttons and says where each passage stands", () => {
    const html = render({ content: "Two metres [2], not [3].", passages });
    expect(html).toContain('aria-label="Open passage 2: chapters/pond.tex, line 7"');
    expect(html).toContain("not [3].");
    expect(html).toContain("In your paper");
    expect(html).toContain("Pond / Depth");
    expect(html).toContain("The pond is two metres deep.");
  });

  it("never loads an image", () => {
    expect(render({ passages })).not.toContain("evil.example/p.png");
    expect(render({})).not.toContain("evil.example/p.png");
  });

  it("keeps the places in the saved chat", () => {
    const reply: ChatMessage = { role: "assistant", content: "Two metres [2].", passages };
    expect(stripMessagesForStorage([{ role: "user", content: "q" }, reply])[1]?.passages).toEqual(
      passages,
    );
  });
});
