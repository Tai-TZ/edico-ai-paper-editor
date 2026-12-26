import type { PendingEdit } from "@/features/editor/types";

/**
 * Whether rejecting `rejected` puts a request for another try in the chat box. Only the model can
 * try again, and what the writer is typing there (`draft`) stays, unless it is still the request
 * the last rejection put there (`offered`).
 */
export function offersRedo(
  rejected: Pick<PendingEdit, "local">[],
  draft: string,
  offered: string,
): boolean {
  return rejected.some((edit) => !edit.local) && (!draft.trim() || draft === offered);
}
