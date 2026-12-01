import { describe, expect, it } from "vitest";

import { activityUnder, buildFileActivity } from "./file-activity";

const ann = { userId: "u1", name: "Ann", color: "#111" };
const bob = { userId: "u2", name: "Bob", color: "#222" };

describe("buildFileActivity", () => {
  it("groups people by the file they have open and counts open threads", () => {
    const map = buildFileActivity(
      [
        { ...ann, file: "main.tex" },
        { ...bob, file: "sec/intro.tex" },
        { ...bob, file: "sec/intro.tex" },
        { userId: "u3", name: "Cy", color: "#333", file: "" },
      ],
      [
        { file: "main.tex", resolved: false },
        { file: "main.tex", resolved: true },
        { file: "refs.bib", resolved: false },
      ],
    );
    expect(map.get("main.tex")).toEqual({ peers: [ann], openComments: 1 });
    expect(map.get("sec/intro.tex")).toEqual({ peers: [bob], openComments: 0 });
    expect(map.get("refs.bib")).toEqual({ peers: [], openComments: 1 });
    expect(map.has("")).toBe(false);
  });
});

describe("activityUnder", () => {
  it("adds up a folder's files, each person once, and ignores look-alike folders", () => {
    const map = buildFileActivity(
      [
        { ...ann, file: "sec/a.tex" },
        { ...bob, file: "sec/deep/b.tex" },
        { ...bob, file: "section/c.tex" },
      ],
      [
        { file: "sec/a.tex", resolved: false },
        { file: "sec/deep/b.tex", resolved: false },
        { file: "section/c.tex", resolved: false },
      ],
    );
    const sec = activityUnder(map, "sec");
    expect(sec.peers.map((p) => p.name)).toEqual(["Ann", "Bob"]);
    expect(sec.openComments).toBe(2);
    expect(activityUnder(map, "nothing")).toEqual({ peers: [], openComments: 0 });
  });
});
