import { describe, expect, it } from "vitest";

import { applySingleEdit } from "@/features/editor/lib/editor-edit-apply";
import type { PendingEdit } from "@/features/editor/types";
import { canApplyPendingEdit, contentFingerprint } from "@/lib/pending-edit-utils";

import { rebaseEdit, rebaseEdits } from "./rebase-edits";
import { deltaBetween } from "./text-diff";

function selectionEdit(text: string, target: string, replacement: string): PendingEdit {
  const start = text.indexOf(target);
  return {
    id: "e1",
    file: "main.tex",
    applyMode: "selection",
    originalText: target,
    replacementText: replacement,
    flags: [],
    selectionStart: start,
    selectionEnd: start + target.length,
    sourceFingerprint: contentFingerprint(text),
  };
}

function step(edit: PendingEdit, before: string, after: string): PendingEdit {
  return rebaseEdit(edit, "main.tex", before, after, deltaBetween(before, after));
}

describe("rebaseEdit", () => {
  const base = "Intro. The results are good. Conclusion.";

  it("follows its passage when someone types before it", () => {
    const edit = selectionEdit(base, "are good", "are strong");
    const after = "NEW " + base;
    const moved = step(edit, base, after);
    expect(moved.selectionStart).toBe(edit.selectionStart! + 4);
    expect(canApplyPendingEdit(moved, after)).toBe(true);
    expect(applySingleEdit(after, moved)).toBe("NEW Intro. The results are strong. Conclusion.");
  });

  it("stays put when someone types after it", () => {
    const edit = selectionEdit(base, "are good", "are strong");
    const after = base + " Appendix.";
    const moved = step(edit, base, after);
    expect(moved.selectionStart).toBe(edit.selectionStart);
    expect(applySingleEdit(after, moved)).toBe(
      "Intro. The results are strong. Conclusion. Appendix.",
    );
  });

  it("keeps text typed right at either edge outside the passage", () => {
    const edit = selectionEdit(base, "are good", "are strong");
    const atStart = base.replace("are good", "XXare good");
    expect(applySingleEdit(atStart, step(edit, base, atStart))).toContain("XXare strong");
    const atEnd = base.replace("are good", "are goodYY");
    expect(applySingleEdit(atEnd, step(edit, base, atEnd))).toContain("are strongYY");
  });

  it("goes stale when someone changes the passage itself", () => {
    const edit = selectionEdit(base, "are good", "are strong");
    const after = base.replace("are good", "are fine");
    const moved = step(edit, base, after);
    expect(canApplyPendingEdit(moved, after)).toBe(false);
    // ...and a later change elsewhere does not revive it.
    const later = "X" + after;
    expect(canApplyPendingEdit(step(moved, after, later), later)).toBe(false);
  });

  it("narrows a whole-document edit so typing elsewhere keeps it valid", () => {
    const edit: PendingEdit = {
      id: "doc",
      file: "main.tex",
      applyMode: "document",
      originalText: base,
      replacementText: base.replace("Conclusion.", "Conclusion and outlook."),
      flags: [],
      sourceFingerprint: contentFingerprint(base),
    };
    const after = "Abstract. " + base;
    const moved = step(edit, base, after);
    expect(moved.applyMode).toBe("selection");
    expect(moved.exact).toBe(true);
    expect(canApplyPendingEdit(moved, after)).toBe(true);
    expect(applySingleEdit(after, moved)).toBe(
      "Abstract. Intro. The results are good. Conclusion and outlook.",
    );
  });

  it("pins an edit without a range to the first occurrence", () => {
    const edit: PendingEdit = {
      id: "find",
      file: "main.tex",
      applyMode: "selection",
      originalText: "good",
      replacementText: "strong",
      flags: [],
      sourceFingerprint: contentFingerprint(base),
    };
    const after = "good news. " + base;
    const moved = step(edit, base, after);
    expect(applySingleEdit(after, moved)).toBe(
      "good news. Intro. The results are strong. Conclusion.",
    );
  });

  it("keeps the whole replacement of an edit it pins", () => {
    const replacementText = "strong.\nMore.\nAnd more";
    const edit: PendingEdit = {
      id: "find",
      file: "main.tex",
      applyMode: "selection",
      originalText: "good",
      replacementText,
      flags: [],
      sourceFingerprint: contentFingerprint(base),
    };
    const after = "X " + base;
    expect(applySingleEdit(after, step(edit, base, after))).toBe(
      after.replace("good", replacementText),
    );
  });

  it("moves an insertion along, unless its position was lost before", () => {
    const at = base.indexOf(" Conclusion");
    const insertion = (from: string): PendingEdit => ({
      id: "ins",
      file: "main.tex",
      applyMode: "selection",
      exact: true,
      originalText: "",
      replacementText: " New.",
      flags: [],
      selectionStart: at,
      selectionEnd: at,
      sourceFingerprint: contentFingerprint(from),
    });
    const after = "NEW " + base;
    expect(applySingleEdit(after, step(insertion(base), base, after))).toBe(
      "NEW Intro. The results are good. New. Conclusion.",
    );
    expect(canApplyPendingEdit(step(insertion("older"), base, after), after)).toBe(false);
  });

  it("ignores other files and returns the same list when nothing moved", () => {
    const edits = [selectionEdit(base, "are good", "are strong")];
    expect(rebaseEdits(edits, "other.tex", base, "x" + base, [{ insert: "x" }])).toBe(edits);
    expect(rebaseEdits(edits, "main.tex", base, base, [])).toBe(edits);
  });
});
