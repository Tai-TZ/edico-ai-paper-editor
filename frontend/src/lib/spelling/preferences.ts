import { useSyncExternalStore } from "react";

const ON_KEY = "edico-spelling";
const WORDS_KEY = "edico-spelling-words";
const MOST_WORDS = 5000;

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab with another paper.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** The spelling is checked until someone turns that off. */
const isOn = () => localStorage.getItem(ON_KEY) !== "off";

/** Returns whether it is checked now. */
export function toggleSpelling(): boolean {
  const on = !isOn();
  localStorage.setItem(ON_KEY, on ? "on" : "off");
  changed();
  return on;
}

/** Kept on this device, like the theme. */
export const useSpellingOn = () => useSyncExternalStore(subscribe, isOn, () => false);

const NO_WORDS: readonly string[] = [];
let read: { raw: string | null; words: readonly string[] } = { raw: null, words: NO_WORDS };

function addedWords(): readonly string[] {
  const raw = localStorage.getItem(WORDS_KEY);
  if (raw === read.raw) return read.words;
  let words = NO_WORDS;
  try {
    const kept: unknown = JSON.parse(raw ?? "[]");
    if (Array.isArray(kept)) words = kept.filter((word) => typeof word === "string");
  } catch {
    // Not ours, or cut short: start anew.
  }
  read = { raw, words };
  return words;
}

function keep(words: readonly string[]) {
  localStorage.setItem(WORDS_KEY, JSON.stringify(words.slice(-MOST_WORDS)));
  changed();
}

const plain = (word: string) => word.normalize("NFC").toLowerCase();

export const addSpellingWord = (word: string) =>
  keep([...addedWords().filter((one) => one !== plain(word)), plain(word)]);
export const removeSpellingWord = (word: string) =>
  keep(addedWords().filter((one) => one !== plain(word)));

/** The words this person says are right, in the order they were added. */
export const useSpellingWords = () => useSyncExternalStore(subscribe, addedWords, () => NO_WORDS);
