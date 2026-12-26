import { describe, expect, it, vi } from "vitest";

import { decideOnProposal, type KeyboardProposal } from "./useProposalKeys";

const proposal = (over: Partial<KeyboardProposal> = {}): KeyboardProposal => ({
  onScreen: true,
  blocked: false,
  show: vi.fn(),
  accept: vi.fn(),
  reject: vi.fn(),
  ...over,
});

describe("decideOnProposal", () => {
  it("accepts and rejects the change on screen", () => {
    const shown = proposal();

    decideOnProposal("accept", shown);
    expect(shown.accept).toHaveBeenCalledOnce();
    expect(shown.reject).not.toHaveBeenCalled();

    decideOnProposal("reject", shown);
    expect(shown.reject).toHaveBeenCalledOnce();
  });

  it("does not accept what the integrity check holds back", () => {
    const blocked = proposal({ blocked: true });

    decideOnProposal("accept", blocked);
    expect(blocked.accept).not.toHaveBeenCalled();

    decideOnProposal("reject", blocked);
    expect(blocked.reject).toHaveBeenCalledOnce();
  });

  it.each(["accept", "reject"] as const)(
    "shows a change in another file before it can %s",
    (key) => {
      const elsewhere = proposal({ onScreen: false });

      decideOnProposal(key, elsewhere);

      expect(elsewhere.show).toHaveBeenCalledOnce();
      expect(elsewhere.accept).not.toHaveBeenCalled();
      expect(elsewhere.reject).not.toHaveBeenCalled();
    },
  );
});
