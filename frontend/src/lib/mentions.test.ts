import { describe, expect, it } from "vitest";

import {
  activeMentionQuery,
  completeMention,
  matchMembers,
  mentionedIds,
  mentionSegments,
} from "./mentions";

const members = [
  { id: "1", name: "Nguyễn Văn An" },
  { id: "2", name: "Ann Owner" },
  { id: "3", name: "Bob Editor" },
];

describe("mentions", () => {
  it("finds the name being typed after @, not inside an e-mail address", () => {
    expect(activeMentionQuery("hi @an", 6)).toEqual({ start: 3, query: "an" });
    expect(activeMentionQuery("@", 1)).toEqual({ start: 0, query: "" });
    expect(activeMentionQuery("mail me at a@b.com", 18)).toBeNull();
    expect(activeMentionQuery("@a\nb", 4)).toBeNull();
  });

  it("matches names by word start first, ignoring accents", () => {
    expect(matchMembers(members, "an").map((m) => m.id)).toEqual(["1", "2"]);
    expect(matchMembers(members, "van").map((m) => m.id)).toEqual(["1"]);
    expect(matchMembers(members, "dit").map((m) => m.id)).toEqual(["3"]);
    expect(matchMembers(members, "")).toHaveLength(3);
  });

  it("completes the mention and keeps only names still in the text", () => {
    const done = completeMention("ask @bo please", { start: 4, query: "bo" }, 7, "Bob Editor");
    expect(done).toEqual({ text: "ask @Bob Editor  please", caret: 16 });
    const picked = new Map([
      ["Bob Editor", "3"],
      ["Ann Owner", "2"],
    ]);
    expect(mentionedIds(done.text, picked)).toEqual(["3"]);
  });

  it("highlights mentions of people on the paper only", () => {
    expect(mentionSegments("@Ann Owner and @Ann Owner2 cc @nobody", ["Ann Owner"])).toEqual([
      { text: "@Ann Owner", mention: true },
      { text: " and ", mention: false },
      { text: "@Ann Owner", mention: true },
      { text: "2 cc @nobody", mention: false },
    ]);
    expect(mentionSegments("x@Ann Owner", ["Ann Owner"])).toEqual([
      { text: "x@Ann Owner", mention: false },
    ]);
  });
});
