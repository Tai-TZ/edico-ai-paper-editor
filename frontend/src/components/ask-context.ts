import { createContext, useContext } from "react";

import type { AskOptions, AskSource } from "@/lib/ask";

export type AskOutcome = { ok: boolean; message: string };

export type AskContextValue = {
  options: AskOptions;
  setOptions: (options: AskOptions) => void;
  /** Sends a follow-up question; undefined while a reply is being written. */
  ask?: (question: string) => void;
  /** Proposes the source as a diff; undefined when this role may not edit the paper. */
  cite?: (source: AskSource) => Promise<AskOutcome>;
  addToBib?: (source: AskSource) => Promise<AskOutcome>;
};

/** What a chat reply with sources can do in the open project. The chat works without it. */
export const AskContext = createContext<AskContextValue | null>(null);

export function useAsk(): AskContextValue | null {
  return useContext(AskContext);
}
