import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { minimalEdit } from "@/lib/collab/text-diff";
import { isTexFile, type ProjectFile } from "@/lib/project-store";
import { marksOf, type Spelling, type SpellingMarks } from "@/lib/spelling/lines";
import type { SpellingAnswer, SpellingRequest, SpellingStatus } from "@/lib/spelling/messages";
import { useSpellingOn, useSpellingWords } from "@/lib/spelling/preferences";

/** A pause in typing. */
const CHECK_AFTER_MS = 500;

const bibliographyOf = (files: readonly ProjectFile[]) =>
  files
    .filter((file) => /\.bib$/i.test(file.path))
    .map((file) => file.content)
    .join("\n");

/** Checks the spelling of the open file in a worker, whenever typing pauses. */
export function useSpelling({
  file,
  latex,
  files,
  canEdit,
}: {
  file: string;
  latex: string;
  files: readonly ProjectFile[];
  canEdit: boolean;
}): {
  /** Null while there is nothing to show. */
  spelling: Spelling | null;
  /** Null where spelling is not checked: a reader can do nothing about it, and code has none. */
  status: SpellingStatus | null;
} {
  const wanted = useSpellingOn();
  const here = canEdit && isTexFile(file);
  const on = wanted && here;
  const words = useSpellingWords();
  const bibliography = useMemo(() => bibliographyOf(files), [files]);
  const [checked, setChecked] = useState<
    { file: string; marks: SpellingMarks; count: number } | "failed" | null
  >(null);

  const workerRef = useRef<Worker | null>(null);
  const lastIdRef = useRef(0);
  const askedRef = useRef<{ id: number; file: string; text: string } | null>(null);
  const waitingRef = useRef(new Map<number, (words: string[]) => void>());

  const send = useCallback((request: SpellingRequest) => {
    workerRef.current?.postMessage(request);
  }, []);

  useEffect(() => {
    if (!on) return;
    const waiting = waitingRef.current;
    const answerAll = () => {
      for (const answer of waiting.values()) answer([]);
      waiting.clear();
    };
    const worker = new Worker(
      new URL("../../../lib/spelling/spelling.worker.ts", import.meta.url),
      { type: "module" },
    );
    worker.onmessage = ({ data }: MessageEvent<SpellingAnswer>) => {
      const asked = askedRef.current;
      if (data.kind === "suggested") {
        waiting.get(data.id)?.(data.words);
        waiting.delete(data.id);
      } else if (data.kind === "failed") {
        answerAll();
        setChecked("failed");
      } else if (asked?.id === data.id) {
        const { file, text } = asked;
        setChecked({ file, marks: marksOf(text, data.found), count: data.found.length });
      }
    };
    workerRef.current = worker;
    return () => {
      worker.terminate();
      workerRef.current = null;
      askedRef.current = null;
      answerAll();
      setChecked(null);
    };
  }, [on]);

  // Before the text is checked against them: effects run in this order.
  useEffect(() => {
    if (on) send({ kind: "known", bibliography, words });
  }, [on, bibliography, words, send]);

  useEffect(() => {
    if (!on) return;
    const last = askedRef.current?.file === file ? askedRef.current : null;
    const check = () => {
      const edit = last && minimalEdit(last.text, latex);
      const id = (lastIdRef.current += 1);
      askedRef.current = { id, file, text: latex };
      const writingAt = edit?.insert ? edit.index + edit.insert.length : null;
      send({ kind: "check", id, text: latex, writingAt });
    };
    // The same text again: the known words have changed.
    if (last?.text === latex) {
      check();
      return;
    }
    const timer = window.setTimeout(check, CHECK_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [on, file, latex, bibliography, words, send]);

  const suggest = useCallback(
    (word: string, vietnamese: boolean) =>
      new Promise<string[]>((resolve) => {
        if (!workerRef.current) {
          resolve([]);
          return;
        }
        const id = (lastIdRef.current += 1);
        waitingRef.current.set(id, resolve);
        send({ kind: "suggest", id, word, vietnamese });
      }),
    [send],
  );

  const result = on && checked !== "failed" && checked?.file === file ? checked : null;
  const spelling = useMemo(() => (result ? { ...result.marks, suggest } : null), [result, suggest]);
  let status: SpellingStatus | null = null;
  if (here) {
    if (!wanted) status = "off";
    else status = checked === "failed" ? "failed" : (result?.count ?? "checking");
  }
  return { spelling, status };
}
