import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@/components/chat-overlay";
import { makeInitialMessages } from "@/features/editor/lib/editor-thread-storage";
import { buildConversationHistory } from "@/lib/chat-history";

const message = (role: ChatMessage["role"], content: string): ChatMessage => ({
  id: content,
  role,
  content,
});

describe("buildConversationHistory", () => {
  it.each(["en", "vi"] as const)("leaves out Dico's greeting (%s)", (locale) => {
    const messages = [...makeInitialMessages(locale), message("user", "Shorten the abstract.")];

    expect(buildConversationHistory(messages)).toEqual([
      { role: "user", content: "Shorten the abstract." },
    ]);
  });

  it("leaves out the greeting of chats saved with the older wording", () => {
    const messages = [
      message("assistant", "Hi \u2014 I'm Dico, your research assistant."),
      message("user", "Shorten the abstract."),
    ];

    expect(buildConversationHistory(messages)).toHaveLength(1);
  });

  it("keeps the same words when they answer the user", () => {
    const messages = [
      message("user", "Who are you?"),
      message("assistant", "Hi, I'm Dico. I edit papers."),
    ];

    expect(buildConversationHistory(messages)).toHaveLength(2);
  });
});
