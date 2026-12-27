import { useSyncExternalStore } from "react";

const STORAGE_KEY = "edico-line-wrap";

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether long lines of the source continue on the next row. They do until someone turns it off. */
const linesWrap = () => localStorage.getItem(STORAGE_KEY) !== "off";

/** Returns whether they wrap now. */
export function toggleLineWrap(): boolean {
  const wrap = !linesWrap();
  localStorage.setItem(STORAGE_KEY, wrap ? "on" : "off");
  for (const listener of listeners) listener();
  return wrap;
}

/** Kept on this device, like the theme. */
export function useLineWrap(): boolean {
  return useSyncExternalStore(subscribe, linesWrap, () => true);
}
