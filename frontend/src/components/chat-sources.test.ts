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
    expect(render({})).toContain("evil.example");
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
