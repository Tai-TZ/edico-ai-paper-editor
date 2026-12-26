import { describe, expect, it } from "vitest";

import { saveStateOf } from "./useContentSaves";

const lostConnection = { transient: true };
const refused = { transient: false };

describe("saveStateOf", () => {
  it("follows the open file while saves arrive", () => {
    expect(saveStateOf({ failure: null, isDirty: false, autoSave: true })).toBe("saved");
    expect(saveStateOf({ failure: null, isDirty: true, autoSave: true })).toBe("saving");
    expect(saveStateOf({ failure: null, isDirty: true, autoSave: false })).toBe("unsaved");
  });

  it("does not say saved while an earlier save is missing on the server", () => {
    expect(saveStateOf({ failure: lostConnection, isDirty: false, autoSave: true })).toBe(
      "retrying",
    );
    expect(saveStateOf({ failure: refused, isDirty: false, autoSave: true })).toBe("failed");
  });

  it("leaves the next try to the writer when autosave is off", () => {
    expect(saveStateOf({ failure: lostConnection, isDirty: true, autoSave: false })).toBe("failed");
  });
});
