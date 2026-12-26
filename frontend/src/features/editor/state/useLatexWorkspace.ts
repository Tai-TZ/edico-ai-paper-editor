import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { compileLatex, type CompileMode } from "@/lib/api/academic";
import { buildCompileAssetHashes } from "@/lib/compile-asset-hash";
import { locateProblems, parseCompileProblems, type CompileProblem } from "@/lib/compile-problems";
import {
  getCompilePayload,
  type LatexCompiler,
  type ProjectAsset,
  type ProjectFile,
} from "@/lib/project-store";
import type { LatexCodeEditorHandle } from "@/components/latex-code-editor";
import type { CompiledPaper } from "@/lib/pdf-jump";
import type { SynctexWordHighlight } from "@/lib/synctex-highlight";
import { editorCopy } from "@/lib/editor-i18n";
import { getStoredLocale } from "@/lib/locale-store";
import { useLatestRef } from "@/lib/use-latest-ref";
import { createCompileQueue } from "../lib/compile-queue";
import {
  COMPILE_DEBOUNCE_MS,
  computeCompileFingerprint,
  isAgentFixableCompileError,
} from "../lib/editor-compile";
import { parseCompileErrorLine } from "../lib/editor-project-stats";
import { withOpenFile } from "../lib/open-file";

export type UseLatexWorkspaceOptions = {
  projectId: string | undefined;
  projectName: string;
  latex: string;
  projectFiles: ProjectFile[];
  activeFile: string;
  mainFile: string;
  compiler: LatexCompiler;
  assets: ProjectAsset[];
  /** Stable, like the callbacks this hook returns. */
  switchActiveFile: (path: string) => void;
  latexEditorRef: React.RefObject<LatexCodeEditorHandle | null>;
  synctexHighlightMs: number;
  setMobileTab: React.Dispatch<React.SetStateAction<"editor" | "files" | "preview">>;
  compileAfterEditOk: string;
  compileAfterEditFail: string;
};

/** Columns [start, end) on one line. */
type LineRange = { start: number; end: number };

type Reveal = { line: number; range: LineRange | null; moveCaret?: boolean };

const offsetOf = (text: string, line: number, column: number) =>
  text
    .split("\n")
    .slice(0, line - 1)
    .reduce((offset, before) => offset + before.length + 1, column);

export function useLatexWorkspace({
  projectId,
  projectName,
  latex,
  projectFiles,
  activeFile,
  mainFile,
  compiler,
  assets,
  switchActiveFile,
  latexEditorRef,
  synctexHighlightMs,
  setMobileTab,
  compileAfterEditOk,
  compileAfterEditFail,
}: UseLatexWorkspaceOptions) {
  const [compileLog, setCompileLog] = useState<string | null>(null);
  /** Errors and unresolved references of the last compile, placed in the text it compiled. */
  const [compileProblems, setCompileProblems] = useState<CompileProblem[]>([]);
  /** For jumping between the PDF on screen and the source; null when it cannot be looked up. */
  const [compiled, setCompiled] = useState<CompiledPaper | null>(null);
  /** The .bbl of the last successful compile (for the arXiv source zip). */
  const [compiledBbl, setCompiledBbl] = useState<string | null>(null);
  const [highlightLine, setHighlightLine] = useState<number | null>(null);
  const [synctexHighlight, setSynctexHighlight] = useState<SynctexWordHighlight | null>(null);
  const [isCompiling, setIsCompiling] = useState(false);
  const [pdfData, setPdfData] = useState<Uint8Array | null>(null);
  const [compileError, setCompileError] = useState<string | null>(null);
  const [compileWarning, setCompileWarning] = useState<string | null>(null);

  const synctexFlashRef = useRef(0);
  const pendingRevealRef = useRef<Reveal | null>(null);
  /** What the PDF on screen was made from; null once a compile has failed. */
  const lastCompiledFingerprintRef = useRef<string | null>(null);
  const knownCompileAssetHashesRef = useRef<Record<string, string>>({});
  const compileAfterEditRef = useRef(false);
  const compileDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const compile = async (force: boolean) => {
    // An edit accepted from here on is for the compile after this one.
    const afterEdit = compileAfterEditRef.current;
    compileAfterEditRef.current = false;
    const filesWithActive = withOpenFile(projectFiles, activeFile, latex);
    const payload = getCompilePayload({
      id: projectId ?? "",
      name: projectName,
      latex,
      files: filesWithActive,
      mainFile,
      compiler,
      assets,
      createdAt: 0,
      updatedAt: 0,
    });
    const assetHashes = await buildCompileAssetHashes(payload.assets);
    const compileMode: CompileMode = force || afterEdit ? "full" : "fast";
    const fingerprint = computeCompileFingerprint(payload, assetHashes);
    if (!force && fingerprint === lastCompiledFingerprintRef.current) {
      if (afterEdit) toast.success(compileAfterEditOk);
      return;
    }

    const compileFailed = editorCopy(getStoredLocale()).pdf.compileFailed;
    let log = "";
    let warning: string | null = null;
    let error: string | null = null;

    // What the compile before said stays on screen until this one is done, so that nothing blinks.
    setIsCompiling(true);
    try {
      const result = await compileLatex(payload.latex, payload.assets, {
        mainFile: payload.mainFile,
        compiler: payload.compiler,
        cacheId: projectId ?? undefined,
        mode: compileMode,
        knownAssetHashes: knownCompileAssetHashesRef.current,
      });
      log = result.log ?? "";
      if (result.success && result.pdf_base64) {
        const binary = atob(result.pdf_base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
          bytes[i] = binary.charCodeAt(i);
        }
        setPdfData(bytes);
        const synctex = result.synctex_base64?.trim();
        setCompiled(synctex ? { synctex, files: filesWithActive } : null);
        setCompiledBbl(result.bbl?.trim() ? result.bbl : null);
        warning = result.warning?.trim() || null;
        knownCompileAssetHashesRef.current = assetHashes;
      } else {
        error = [result.error, log.slice(-4000)].filter(Boolean).join("\n\n") || compileFailed;
      }
    } catch (failure) {
      error = (failure instanceof Error && failure.message) || compileFailed;
    }
    setIsCompiling(false);
    lastCompiledFingerprintRef.current = error ? null : fingerprint;
    setCompileLog(log || null);
    setCompileProblems(locateProblems(parseCompileProblems(log), filesWithActive));
    setCompileWarning(warning);
    setCompileError(error);

    if (afterEdit) {
      if (error) toast.error(compileAfterEditFail);
      else toast.success(compileAfterEditOk);
    }
  };
  const compileRef = useLatestRef(compile);
  const [compileQueue] = useState(() => createCompileQueue((force) => compileRef.current(force)));

  // Asked through state, so that the compile starts after the text changed in the same event (an
  // accepted edit, in any file) has been rendered and `compileRef` reads it.
  const [compileAsked, setCompileAsked] = useState<{ force: boolean } | null>(null);
  useEffect(() => {
    if (compileAsked) void compileQueue.ask(compileAsked.force);
  }, [compileAsked, compileQueue]);

  const cancelScheduledCompile = useCallback(() => {
    if (compileDebounceRef.current) {
      clearTimeout(compileDebounceRef.current);
      compileDebounceRef.current = null;
    }
  }, []);

  const resetCompileCache = useCallback(() => {
    lastCompiledFingerprintRef.current = null;
    knownCompileAssetHashesRef.current = {};
    compileQueue.forget();
    cancelScheduledCompile();
  }, [compileQueue, cancelScheduledCompile]);

  const markCompileAfterEdit = useCallback(() => {
    compileAfterEditRef.current = true;
  }, []);

  /** Compile once the project has been left alone for a moment. */
  const scheduleCompile = useCallback(() => {
    cancelScheduledCompile();
    compileDebounceRef.current = setTimeout(() => {
      compileDebounceRef.current = null;
      setCompileAsked({ force: false });
    }, COMPILE_DEBOUNCE_MS);
  }, [cancelScheduledCompile]);

  /** Compile now, even if nothing changed. */
  const handleCompile = useCallback(() => {
    cancelScheduledCompile();
    setCompileAsked({ force: true });
  }, [cancelScheduledCompile]);

  useEffect(() => {
    resetCompileCache();
  }, [projectId, resetCompileCache]);

  useEffect(() => cancelScheduledCompile, [cancelScheduledCompile]);

  // Read when a jump is asked for: these callbacks must not change with every key.
  const openRef = useLatestRef({ latex, activeFile });

  /** Scroll the open file to a line and highlight it (and the columns of `range`) for a while. */
  const flashLine = useCallback(
    ({ line, range, moveCaret }: Reveal) => {
      const highlight = range ? { line, start: range.start, end: range.end } : null;
      const flashToken = ++synctexFlashRef.current;

      setMobileTab("editor");
      setHighlightLine(line);
      setSynctexHighlight(highlight);

      const scroll = () => {
        const editor = latexEditorRef.current;
        if (moveCaret) {
          editor?.moveCaret(offsetOf(openRef.current.latex, line, range?.start ?? 0));
        }
        editor?.scrollToLine(line, highlight?.start, highlight?.end);
      };
      requestAnimationFrame(scroll);
      window.setTimeout(scroll, 100);

      window.setTimeout(() => {
        if (synctexFlashRef.current !== flashToken) return;
        setHighlightLine(null);
        setSynctexHighlight(null);
      }, synctexHighlightMs);
    },
    [synctexHighlightMs, setMobileTab, latexEditorRef, openRef],
  );

  const reveal = useCallback(
    (path: string, target: Reveal) => {
      if (path === openRef.current.activeFile) flashLine(target);
      else pendingRevealRef.current = target;
      switchActiveFile(path);
    },
    [openRef, flashLine, switchActiveFile],
  );

  /** Open a project file (if another one, or an image, is open) at a line. */
  const revealInFile = useCallback(
    (path: string, line: number, range: LineRange | null = null) => reveal(path, { line, range }),
    [reveal],
  );

  /** The same for a place in the PDF, with the caret there: from it one can go back to the PDF. */
  const openSource = useCallback(
    (path: string, line: number, range: LineRange | null) =>
      reveal(path, { line, range, moveCaret: true }),
    [reveal],
  );

  useEffect(() => {
    const pending = pendingRevealRef.current;
    if (!pending) return;
    pendingRevealRef.current = null;
    flashLine(pending);
  }, [activeFile, flashLine]);

  const jumpToOutlineLine = useCallback(
    (line: number) => {
      setMobileTab("editor");
      setHighlightLine(line);
      setSynctexHighlight(null);
      const scroll = () => latexEditorRef.current?.scrollToLine(line);
      requestAnimationFrame(scroll);
      window.setTimeout(scroll, 80);
    },
    [setMobileTab, latexEditorRef],
  );

  const canAskDicoFixCompile = Boolean(compileError && isAgentFixableCompileError(compileError));

  const compileErrorLine = compileError ? parseCompileErrorLine(compileError) : null;

  // One stable object per actual change, so consumers that memoize on it (PDF preview props)
  // do not re-render on unrelated editor updates such as streamed chat tokens.
  return useMemo(
    () => ({
      compileLog,
      compileProblems,
      compiledBbl,
      compiled,
      highlightLine,
      setHighlightLine,
      synctexHighlight,
      isCompiling,
      pdfData,
      compileError,
      compileWarning,
      markCompileAfterEdit,
      scheduleCompile,
      handleCompile,
      resetCompileCache,
      jumpToOutlineLine,
      revealInFile,
      openSource,
      canAskDicoFixCompile,
      compileErrorLine,
    }),
    [
      compileLog,
      compileProblems,
      compiledBbl,
      compiled,
      highlightLine,
      synctexHighlight,
      isCompiling,
      pdfData,
      compileError,
      compileWarning,
      markCompileAfterEdit,
      scheduleCompile,
      handleCompile,
      resetCompileCache,
      jumpToOutlineLine,
      revealInFile,
      openSource,
      canAskDicoFixCompile,
      compileErrorLine,
    ],
  );
}
