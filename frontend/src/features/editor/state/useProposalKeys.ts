import { useEffect } from "react";

import { isOtherEditableTarget } from "@/lib/editable-target";
import { useStableCallback } from "@/lib/use-stable-callback";

/** The proposed change that Ctrl/Cmd+Enter accepts and Esc rejects. */
export type KeyboardProposal = {
  /** Drawn in the editor right now, not waiting in another file. */
  onScreen: boolean;
  /** The integrity check does not let it through: its Accept button is off too. */
  blocked: boolean;
  show: () => void;
  accept: () => void;
  reject: () => void;
};

/** A change nobody has seen yet is brought on screen first; the next press decides about it. */
export function decideOnProposal(decision: "accept" | "reject", proposal: KeyboardProposal): void {
  if (!proposal.onScreen) proposal.show();
  else if (decision === "reject") proposal.reject();
  else if (!proposal.blocked) proposal.accept();
}

export function useProposalKeys(proposal: KeyboardProposal | null): void {
  const waiting = proposal !== null;
  const onKeyDown = useStableCallback((event: KeyboardEvent) => {
    // Keys typed in the chat box, a comment or a dialog belong there: Cmd+Enter that sends a
    // message must not also accept the diff (that would apply AI text the user never reviewed).
    if (!proposal || event.defaultPrevented || isOtherEditableTarget(event.target)) return;
    const accepts = event.key === "Enter" && (event.ctrlKey || event.metaKey);
    if (!accepts && event.key !== "Escape") return;
    event.preventDefault();
    decideOnProposal(accepts ? "accept" : "reject", proposal);
  });

  useEffect(() => {
    if (!waiting) return;
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [waiting, onKeyDown]);
}
