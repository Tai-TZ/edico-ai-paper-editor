import { describe, expect, it } from "vitest";

import { offersRedo } from "./edit-redo";

const model = { local: undefined };
const local = { local: true };

describe("offersRedo", () => {
  it("asks the model for another try at what it wrote", () => {
    expect(offersRedo([model], "", "")).toBe(true);
    expect(offersRedo([local, model], "", "")).toBe(true);
  });

  it("does not ask it about a change it did not write", () => {
    expect(offersRedo([local], "", "")).toBe(false);
    expect(offersRedo([local, local], "", "")).toBe(false);
    expect(offersRedo([], "", "")).toBe(false);
  });

  it("leaves what the writer is typing in the chat", () => {
    expect(offersRedo([model], "What about the second", "")).toBe(false);
    expect(offersRedo([model], "/edit Try again, but shorter", "/edit Try again")).toBe(false);
  });

  it("replaces an offer nobody has touched", () => {
    expect(offersRedo([model], "/edit Try again", "/edit Try again")).toBe(true);
    expect(offersRedo([model], "  ", "/edit Try again")).toBe(true);
  });
});
