import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { compileLatex, type CompileMode } from "@/lib/api/academic";
import { buildCompileAssetHashes } from "@/lib/compile-asset-hash";
import { locateProblems, parseCompileProblems, type CompileProblem } from "@/lib/compile-problems";
import {
  getCompilePayload,
  normalizeAssetName,
  type LatexCompiler,
  type ProjectAsset,
  type ProjectFile,
} from "@/lib/project-store";
import type { LatexCodeEditorHandle } from "@/components/latex-code-editor";
import { findWordRangeOnLine, type SynctexWordHighlight } from "@/lib/synctex-highlight";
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

export type UseLatexWorkspaceOptions = {
  projectId: string | undefined;
  projectName: string;
  latex: string;
  projectFiles: ProjectFile[];
  activeFile: string;
  mainFile: string;
  compiler: LatexCompiler;
  assets: ProjectAsset[];
  persistActiveFile: (
    content: string,
    files: ProjectFile[],
    currentActive: string,
  ) => ProjectFile[];
  persistableFile: (files: ProjectFile[], currentActive: string) => string;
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

export function useLatexWorkspace({
  projectId,
  projectName,
  latex,
  projectFiles,
  activeFile,
  mainFile,
  compiler,
  assets,
  persistActiveFile,
  persistableFile,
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
  const [synctexBase64, setSynctexBase64] = useState<string | null>(null);
  /** The .bbl of the last successful compile (for the arXiv source zip). */
  const [compiledBbl, setCompiledBbl] = useState<string | null>(null);
  const [pdfBase64, setPdfBase64] = useState<string | null>(null);
  const [highlightLine, setHighlightLine] = useState<number | null>(null);
  const [synctexHighlight, setSynctexHighlight] = useState<SynctexWordHighlight | null>(null);
  const [isCompiling, setIsCompiling] = useState(false);
  const [pdfData, setPdfData] = useState<Uint8Array | null>(null);
  const [compileError, setCompileError] = useState<string | null>(null);
  const [compileWarning, setCompileWarning] = useState<string | null>(null);

  const synctexFlashRef = useRef(0);
  const pendingSynctexRef = useRef<{
    line: number;
    word?: string;
    column?: number;
    context?: string;
    latex?: string;
  } | null>(null);
  const pendingRevealRef = useRef<{ line: number; range: LineRange | null } | null>(null);
  const lastCompiledFingerprintRef = useRef<string | null>(null);
  const knownCompileAssetHashesRef = useRef<Record<string, string>>({});
  const compileAfterEditRef = useRef(false);
  const compileDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pdfDataRef = useRef(pdfData);
  const compileErrorRef = useRef(compileError);
  pdfDataRef.current = pdfData;
  compileErrorRef.current = compileError;

  const compile = async (force: boolean) => {
    const filesWithActive = persistActiveFile(
      latex,
      projectFiles,
      persistableFile(projectFiles, activeFile),
    );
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
    const compileMode: CompileMode = force || compileAfterEditRef.current ? "full" : "fast";
    const fingerprint = computeCompileFingerprint(payload, assetHashes);
    if (
      !force &&
      fingerprint === lastCompiledFingerprintRef.current &&
      pdfDataRef.current &&
      !compileErrorRef.current
    ) {
      if (compileAfterEditRef.current) {
        compileAfterEditRef.current = false;
        toast.success(compileAfterEditOk);
      }
      return;
    }

    const feedbackAfterEdit = compileAfterEditRef.current;
    let compileOk: boolean | null = null;

    setIsCompiling(true);
    setCompileError(null);
    setCompileWarning(null);
    setCompileLog(null);
    setCompileProblems([]);
    try {
      const result = await compileLatex(payload.latex, payload.assets, {
        mainFile: payload.mainFile,
        compiler: payload.compiler,
        cacheId: projectId ?? undefined,
        mode: compileMode,
        knownAssetHashes: knownCompileAssetHashesRef.current,
      });
      setCompileLog(result.log || null);
      setCompileProblems(locateProblems(parseCompileProblems(result.log ?? ""), filesWithActive));
      if (result.success && result.pdf_base64) {
        const binary = atob(result.pdf_base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
          bytes[i] = binary.charCodeAt(i);
        }
        setPdfData(bytes);
        setPdfBase64(result.pdf_base64);
        setSynctexBase64(result.synctex_base64?.trim() || null);
        setCompiledBbl(result.bbl?.trim() ? result.bbl : null);
        setCompileWarning(result.warning?.trim() || null);
        lastCompiledFingerprintRef.current = fingerprint;
        knownCompileAssetHashesRef.current = assetHashes;
        compileOk = true;
      } else {
        const detail = [result.error, result.log?.slice(-4000)].filter(Boolean).join("\n\n");
        setCompileError(detail || editorCopy(getStoredLocale()).pdf.compileFailed);
        compileOk = false;
      }
    } catch (error) {
      setCompileError(
        error instanceof Error ? error.message : editorCopy(getStoredLocale()).pdf.compileFailed,
      );
      compileOk = false;
    } finally {
      setIsCompiling(false);
      if (feedbackAfterEdit && compileOk !== null) {
        compileAfterEditRef.current = false;
        if (compileOk) {
          toast.success(compileAfterEditOk);
        } else {
          toast.error(compileAfterEditFail);
        }
      }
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

  /** Scroll the open file to a line and highlight it (and the columns of `range`) for a while. */
  const flashLine = useCallback(
    (targetLine: number, range: LineRange | null) => {
      const highlight = range ? { line: targetLine, start: range.start, end: range.end } : null;
      const flashToken = ++synctexFlashRef.current;

      setMobileTab("editor");
      setHighlightLine(targetLine);
      setSynctexHighlight(highlight);

      const scroll = () =>
        latexEditorRef.current?.scrollToLine(targetLine, highlight?.start, highlight?.end);
      requestAnimationFrame(scroll);
      window.setTimeout(scroll, 100);

      window.setTimeout(() => {
        if (synctexFlashRef.current !== flashToken) return;
        setHighlightLine(null);
        setSynctexHighlight(null);
      }, synctexHighlightMs);
    },
    [synctexHighlightMs, setMobileTab, latexEditorRef],
  );

  // Read when a jump is asked for: these callbacks must not change with every key.
  const openRef = useLatestRef({ latex, projectFiles, activeFile });

  const jumpToSynctex = useCallback(
    (line: number, word?: string, column?: number, sourceLatex?: string) => {
      const lineText = (sourceLatex ?? openRef.current.latex).split(/\r?\n/)[line - 1] ?? "";
      flashLine(line, word ? findWordRangeOnLine(lineText, word, column) : null);
    },
    [openRef, flashLine],
  );

  /** Open a project file (if another one is open) at a line. */
  const revealInFile = useCallback(
    (path: string, line: number, range: LineRange | null = null) => {
      if (path === openRef.current.activeFile) {
        flashLine(line, range);
        return;
      }
      pendingRevealRef.current = { line, range };
      switchActiveFile(path);
    },
    [openRef, flashLine, switchActiveFile],
  );

  useEffect(() => {
    const pending = pendingRevealRef.current;
    if (!pending) return;
    pendingRevealRef.current = null;
    flashLine(pending.line, pending.range);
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

  useEffect(() => {
    const pending = pendingSynctexRef.current;
    if (!pending) return;
    pendingSynctexRef.current = null;
    const timer = window.setTimeout(
      () => jumpToSynctex(pending.line, pending.word, pending.column, pending.latex),
      200,
    );
    return () => window.clearTimeout(timer);
  }, [activeFile, jumpToSynctex]);

  const handleSynctexHit = useCallback(
    (file: string, line: number, word?: string, column?: number, context?: string) => {
      const { projectFiles, activeFile } = openRef.current;
      const normalized = normalizeAssetName(file.replace(/\\/g, "/"));
      const basename = normalized.split("/").pop() ?? normalized;
      const target =
        projectFiles.find((f) => f.path === normalized) ??
        projectFiles.find(
          (f) =>
            f.path.endsWith(`/${normalized}`) ||
            f.path.endsWith(`/${basename}`) ||
            f.path.split("/").pop() === basename,
        );

      if (target && target.path !== activeFile) {
        pendingSynctexRef.current = { line, word, column, context, latex: target.content };
        switchActiveFile(target.path);
        return;
      }

      jumpToSynctex(line, word, column);
    },
    [openRef, switchActiveFile, jumpToSynctex],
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
      synctexBase64,
      pdfBase64,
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
      handleSynctexHit,
      revealInFile,
      canAskDicoFixCompile,
      compileErrorLine,
    }),
    [
      compileLog,
      compileProblems,
      compiledBbl,
      synctexBase64,
      pdfBase64,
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
      handleSynctexHit,
      revealInFile,
      canAskDicoFixCompile,
      compileErrorLine,
    ],
  );
}
