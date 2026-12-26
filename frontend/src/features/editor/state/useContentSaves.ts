import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { isPaperSaveConflict, isTransientSaveError, updatePaper } from "@/lib/api/papers-api";
import { useLatestRef } from "@/lib/use-latest-ref";
import type { ProjectFile } from "@/lib/project-store";

/** A failed save is sent again by itself after this long, or as soon as the connection is back. */
const RETRY_AFTER_MS = 10_000;

/**
 * - `saving`: changes on their way, autosave sends them after a pause in typing.
 * - `unsaved`: autosave is off and there are changes.
 * - `retrying`: the last save did not arrive, it is sent again by itself.
 * - `failed`: the last save did not arrive and waits for the writer.
 */
export type SaveState = "saved" | "saving" | "unsaved" | "retrying" | "failed";

type Failure = { transient: boolean };

export function saveStateOf({
  failure,
  isDirty,
  autoSave,
}: {
  failure: Failure | null;
  isDirty: boolean;
  autoSave: boolean;
}): SaveState {
  // First, so that opening another file does not hide text that never arrived.
  if (failure) return failure.transient && autoSave ? "retrying" : "failed";
  if (!isDirty) return "saved";
  return autoSave ? "saving" : "unsaved";
}

type UseContentSavesOptions = {
  projectId: string | undefined;
  /** The open file has text the server does not have. */
  isDirty: boolean;
  autoSave: boolean;
  /** Sends the open file, and with it everything an earlier save could not deliver. */
  save: () => void;
  failedMessage: string;
};

/** Sends a paper's text to the server, and knows whether all of it has arrived. */
export function useContentSaves({
  projectId,
  isDirty,
  autoSave,
  save,
  failedMessage,
}: UseContentSavesOptions) {
  // A new object for every failure, so that each of them starts the wait for the next try.
  const [failure, setFailure] = useState<Failure | null>(null);
  const clearFailure = useCallback(() => setFailure(null), []);
  useEffect(() => clearFailure(), [projectId, clearFailure]);

  const send = useCallback(
    async (
      patch: { latex?: string; files?: ProjectFile[] },
      options: { immediate: boolean },
    ): Promise<boolean> => {
      if (!projectId) return false;
      const toastId = `paper-save-${projectId}`;
      try {
        await updatePaper(projectId, patch, options);
        setFailure(null);
        toast.dismiss(toastId);
        return true;
      } catch (err) {
        const transient = isTransientSaveError(err);
        setFailure({ transient });
        // A conflict has its own message, with a button to reload.
        if (!isPaperSaveConflict(err)) {
          const reason = !transient && err instanceof Error ? err.message : failedMessage;
          toast.error(reason, { id: toastId });
        }
        return false;
      }
    },
    [projectId, failedMessage],
  );

  const saveState = saveStateOf({ failure, isDirty, autoSave });
  const retries = saveState === "retrying";
  const saveRef = useLatestRef(save);
  useEffect(() => {
    if (!failure || !retries) return;
    const retry = () => saveRef.current();
    const timer = window.setTimeout(retry, RETRY_AFTER_MS);
    window.addEventListener("online", retry);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", retry);
    };
  }, [failure, retries, saveRef]);

  return { send, saveState, clearFailure };
}
