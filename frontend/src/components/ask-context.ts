import { createContext, useContext } from "react";

import type { AskOptions, AskSource } from "@/lib/ask";
import type { PaperPassage } from "@/lib/paper-passages";

export type AskOutcome = { ok: boolean; message: string };

/** Progress of the Related Work draft; `report` tells which reply it belongs to. */
export type DraftState = {
  report: string;
  status: "loading" | "done" | "error" | "stopped";
  message: string;
};

export type AskContextValue = {
  options: AskOptions;
  setOptions: (options: AskOptions) => void;
  /** Sends a follow-up question; undefined while a reply is being written. */
  ask?: (question: string) => void;
  /** Shows a passage of the paper in the editor. */
  openPassage: (passage: PaperPassage) => void;
  /** Proposes the source as a diff; undefined when this role may not edit the paper. */
  cite?: (source: AskSource) => Promise<AskOutcome>;
  addToBib?: (source: AskSource) => Promise<AskOutcome>;
  /** Drafts Related Work from a finished report as pending edits; undefined like `cite`. */
  draftRelatedWork?: (reply: { topic: string; report: string; sources: AskSource[] }) => void;
  stopDraft: () => void;
  draft: DraftState | null;
};

/** What a chat reply with sources can do in the open project. The chat works without it. */
export const AskContext = createContext<AskContextValue | null>(null);

export function useAsk(): AskContextValue | null {
  return useContext(AskContext);
}
