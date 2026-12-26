import { useCollabSync } from "./useCollabSync";
import { getSession } from "@/lib/auth-store";
import { useContentSaves } from "./useContentSaves";
import { onPaperSaveConflict } from "@/lib/api/papers-api";
import { apiErrorsCopy } from "@/lib/api-errors-i18n";
import { canEditPaper, type PaperRole } from "@/lib/project-store";
import type { TargetVenue } from "@/lib/api/research-api";
import type { ResearchSnapshot } from "@/lib/research";
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import type { PreflightProfileInput } from "@/lib/api/preflight-api";
import type { NavigateOptions } from "@tanstack/react-router";
import { toast } from "sonner";

import { addPaperAssets, fetchPaper, updatePaper } from "@/lib/api/papers-api";
import { fetchDedupe, invalidateFetchKey } from "@/lib/api/fetch-dedupe";
import { syncSession, invalidateSessionSync, markSessionSynced } from "@/lib/api/academic";
import { editorCopy } from "@/lib/editor-i18n";
import { importErrorsCopy } from "@/lib/import-errors-i18n";
import { importOverleafZip } from "@/lib/overleaf-import";
import {
  latexImportOf,
  mergeProjectAssets,
  mergeProjectFiles,
  readUploadedFiles,
  type LatexImportResult,
  type UploadedFiles,
} from "@/lib/latex-import";
import { fetchResearcherProfile } from "@/lib/api/profile-api";
import { getCachedProfile, type ResearcherProfile } from "@/lib/researcher-profile";
import type { PaperShareStatus } from "@/lib/api/share-api";
import { useYjsShareSync } from "@/lib/use-yjs-share-sync";
import { useLatestRef } from "@/lib/use-latest-ref";
import { useLatexHistory } from "@/lib/use-latex-history";
import type { UiLanguage } from "@/lib/researcher-profile";
import {
  findProjectAsset,
  isBibFile,
  isImageAssetFile,
  isTexFile,
  normalizeAssetName,
  type ChatThread,
  type LatexCompiler,
  type ProjectAsset,
  type ProjectFile,
} from "@/lib/project-store";
import type { LogicAuditReport } from "@/lib/api/academic";
import { logicAuditFingerprint } from "@/lib/paper-score-audit";
import { editorShellCopy } from "@/lib/editor-shell-i18n";
import { contentPatch, withOpenFile } from "../lib/open-file";
import { getStoredLocale } from "@/lib/locale-store";

export type EditorProjectBootPayload = {
  chatThreads: ChatThread[];
  logicAuditReport: LogicAuditReport | null;
  gateAuditReport: LogicAuditReport | null;
  mainLatexFingerprint: string | null;
  gateAuditFingerprint: string | null;
  /** Declared Submission Preflight profile saved on the paper, if any. */
  preflightProfile: PreflightProfileInput | null;
  /** Target journal / conference saved on the paper, if any. */
  targetVenue: TargetVenue | null;
  /** Last related-work search and new-paper check saved on the paper, if any. */
  researchSnapshot: ResearchSnapshot | null;
};

export type UseEditorProjectOptions = {
  projectId: string | undefined;
  navigate: (opts: NavigateOptions) => void;
  locale: UiLanguage;
  onBootReady?: (payload: EditorProjectBootPayload) => void;
  onImportComplete?: () => void;
};

export function useEditorProject({
  projectId,
  navigate,
  locale,
  onBootReady,
  onImportComplete,
}: UseEditorProjectOptions) {
  const t = useMemo(() => editorCopy(locale), [locale]);

  const [bootState, setBootState] = useState<"loading" | "ready" | "error">("loading");
  const [bootError, setBootError] = useState<string | null>(null);
  const [splashPhase, setSplashPhase] = useState<"visible" | "exiting" | "hidden">("visible");
  const [projectName, setProjectName] = useState("");
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [assets, setAssets] = useState<ProjectAsset[]>([]);
  const [projectFiles, setProjectFiles] = useState<ProjectFile[]>([]);
  /** The text file being edited: `latex` is its text, also while an image covers the editor. */
  const [activeFile, setActiveFile] = useState("main.tex");
  const activeFileRef = useLatestRef(activeFile);
  /** The image shown in place of the editor, if any. */
  const [viewedAsset, setViewedAsset] = useState<string | null>(null);
  const [mainFile, setMainFile] = useState("main.tex");
  const [compiler, setCompiler] = useState<LatexCompiler>("auto");
  const [savedLatex, setSavedLatex] = useState("");
  /** Files other than the open one that were changed here while autosave was off. */
  const [unsentPaths, setUnsentPaths] = useState<string[]>([]);
  const [shareStatus, setShareStatus] = useState<PaperShareStatus | null>(null);
  const [autoCompile, setAutoCompile] = useState(false);
  const [autoSave, setAutoSave] = useState(true);
  // Your role on this paper; a viewer or commenter never saves content (the server refuses it too).
  const [paperRole, setPaperRole] = useState<PaperRole>("owner");
  const [paperShared, setPaperShared] = useState(false);
  const canEdit = canEditPaper(paperRole);
  const [synctexHighlightMs, setSynctexHighlightMs] = useState(5000);
  const [integrityStrictness, setIntegrityStrictness] =
    useState<ResearcherProfile["integrity_strictness"]>("standard");

  const { latex, setLatex, resetHistory, recordNow, undo, redo, canUndo, canRedo } =
    useLatexHistory("");

  const isDirty = latex !== savedLatex;
  const { send, saveState, clearFailure } = useContentSaves({
    projectId,
    isDirty: isDirty || unsentPaths.length > 0,
    autoSave,
    save: () => persistProjectFiles({ immediate: true }),
    failedMessage: t.errors.saveFailed,
  });
  const mainLatexSource = useMemo(
    () => projectFiles.find((f) => f.path === mainFile)?.content ?? latex,
    [projectFiles, mainFile, latex],
  );

  const bootChatThreadsRef = useRef<ChatThread[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);

  const showSplash = splashPhase !== "hidden";
  const showEditor = bootState === "ready";

  useEffect(() => {
    let cancelled = false;
    fetchResearcherProfile()
      .then((profile) => {
        if (cancelled) return;
        setAutoCompile(profile.auto_compile);
        setAutoSave(profile.auto_save);
        setSynctexHighlightMs(profile.synctex_highlight_ms);
        setIntegrityStrictness(profile.integrity_strictness);
      })
      .catch(() => {
        const cached = getCachedProfile();
        if (!cached || cancelled) return;
        setAutoCompile(cached.auto_compile);
        setAutoSave(cached.auto_save);
        setSynctexHighlightMs(cached.synctex_highlight_ms);
        setIntegrityStrictness(cached.integrity_strictness);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const applyBootProject = useCallback(
    (project: Awaited<ReturnType<typeof fetchPaper>>) => {
      setProjectName(project.name);
      setPaperRole(project.role ?? "owner");
      setPaperShared(Boolean(project.shared));
      const normalizedMain = project.mainFile ?? "main.tex";
      setMainFile(normalizedMain);
      setActiveFile(normalizedMain);
      setViewedAsset(null);
      setProjectFiles(withOpenFile(project.files ?? [], normalizedMain, project.latex));
      setCompiler(project.compiler ?? "auto");
      resetHistory(project.latex);
      setSavedLatex(project.latex);
      setUnsentPaths([]);
      setAssets(project.assets ?? []);
      bootChatThreadsRef.current = project.chatThreads ?? [];

      const panelFp = project.logicAuditReport?.sections?.length
        ? logicAuditFingerprint(project.latex)
        : null;
      const storedGateFp = project.gateAuditFingerprint ?? null;
      const currentFp = logicAuditFingerprint(project.latex);
      const gateFp = storedGateFp && storedGateFp === currentFp ? storedGateFp : null;
      const gateReportUsable =
        project.gateAuditReport?.sections?.length && gateFp ? project.gateAuditReport : null;

      onBootReady?.({
        chatThreads: bootChatThreadsRef.current,
        logicAuditReport: project.logicAuditReport?.sections?.length
          ? project.logicAuditReport
          : null,
        gateAuditReport: gateReportUsable,
        mainLatexFingerprint: panelFp,
        gateAuditFingerprint: gateFp,
        preflightProfile: project.preflightProfile ?? null,
        targetVenue: project.targetVenue ?? null,
        researchSnapshot: project.researchSnapshot ?? null,
      });

      // Server already has this latex from GET /papers — skip redundant sync on boot.
      markSessionSynced(project.id, project.name, project.latex);

      setBootState("ready");
    },
    [onBootReady, resetHistory],
  );

  useEffect(() => {
    if (!projectId) {
      navigate({ to: "/projects", replace: true });
      return;
    }
    let cancelled = false;
    setBootState("loading");
    setBootError(null);
    setSplashPhase("visible");
    setShareStatus(null);

    fetchPaper(projectId)
      .then((project) => {
        if (cancelled) return;
        applyBootProject(project);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        invalidateFetchKey(`papers:${projectId}`);
        const message =
          error instanceof Error
            ? error.message
            : editorShellCopy(getStoredLocale()).bootError.title;
        setBootError(message);
        setBootState("error");
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, navigate, applyBootProject]);

  useEffect(() => {
    if (projectId) invalidateSessionSync(projectId);
  }, [projectId]);

  useEffect(() => {
    if (bootState !== "ready") return;
    const exitTimer = window.setTimeout(() => setSplashPhase("exiting"), 160);
    const hideTimer = window.setTimeout(() => setSplashPhase("hidden"), 560);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(hideTimer);
    };
  }, [bootState]);

  // Live editing of a shared paper (collaboration Phase B). A solo paper keeps the save path below.
  const sessionUser = useMemo(() => {
    const session = getSession();
    return session ? { id: session.id, name: session.name || session.email } : null;
  }, []);
  const collab = useCollabSync({
    paperId: projectId,
    enabled: paperShared,
    canWrite: canEdit,
    user: sessionUser,
    activeFile,
    latex,
    projectFiles,
    onRemoteFiles: setProjectFiles,
    onRemoteActive: setLatex,
  });
  // The public share link (read-only viewers). While the paper is edited live, the owner's other tabs
  // already follow through the collab room, so the share room is only pushed to, never read back.
  useYjsShareSync({
    token: shareStatus?.token ?? null,
    enabled: Boolean(shareStatus?.enabled && shareStatus.token),
    latex,
    onRemoteLatex: paperShared ? undefined : setLatex,
  });
  /** The editor's change handler: typing goes into the shared document first, then the state. */
  const { applyLocalActive } = collab;
  const setLatexLive = useCallback(
    (value: string) => {
      applyLocalActive(value);
      setLatex(value);
    },
    [applyLocalActive, setLatex],
  );
  // Live text is saved by the server; there is nothing unsaved in this tab.
  useEffect(() => {
    if (!collab.live) return;
    setSavedLatex(latex);
    clearFailure();
  }, [collab.live, latex, clearFailure]);

  const switchActiveFile = useCallback(
    (nextPath: string) => {
      if (isImageAssetFile(nextPath)) {
        setViewedAsset(nextPath);
        return;
      }
      setViewedAsset(null);
      if (nextPath === activeFile) return;

      const files = withOpenFile(projectFiles, activeFile, latex);
      setProjectFiles(files);
      // Autosave only follows the open file: what was typed here since the last save goes now.
      if (projectId && canEdit && !collab.live && latex !== savedLatex) {
        void send(contentPatch(files, mainFile, activeFile), { immediate: true });
      }

      setActiveFile(nextPath);

      const nextFile = files.find((f) => f.path === nextPath);
      let content = nextFile?.content;

      if (content === undefined && isBibFile(nextPath)) {
        const bibAsset = assets.find((a) => normalizeAssetName(a.name) === nextPath);
        if (bibAsset?.dataUrl?.startsWith("data:")) {
          try {
            const base64 = bibAsset.dataUrl.split(",")[1] ?? "";
            const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
            content = new TextDecoder().decode(bytes);
            const migrated = [...files, { path: nextPath, content }];
            setProjectFiles(migrated);
          } catch {
            content = "";
          }
        }
      }

      resetHistory(content ?? "");
      setSavedLatex(content ?? "");
    },
    [
      activeFile,
      assets,
      latex,
      savedLatex,
      projectFiles,
      resetHistory,
      projectId,
      canEdit,
      collab.live,
      mainFile,
      send,
    ],
  );

  const activeAsset = useMemo(
    () => (viewedAsset ? findProjectAsset(viewedAsset, assets) : null),
    [viewedAsset, assets],
  );

  const persistProjectFiles = useCallback(
    (options?: {
      immediate?: boolean;
      /** State just produced by an accepted edit (this render's state is older), and the files it touched. */
      accepted?: { files: ProjectFile[]; latex: string; changedPaths: string[] };
    }) => {
      if (!projectId || !canEdit) return;
      if (collab.live) {
        // The live room writes the text back into the paper; a REST save would be refused (409).
        setSavedLatex(options?.accepted?.latex ?? latex);
        return;
      }
      const currentLatex = options?.accepted?.latex ?? latex;
      const files = withOpenFile(
        options?.accepted?.files ?? projectFiles,
        activeFile,
        currentLatex,
      );
      setProjectFiles(files);
      const alsoChanged = [...unsentPaths, ...(options?.accepted?.changedPaths ?? [])];
      void send(contentPatch(files, mainFile, activeFile, alsoChanged), {
        immediate: options?.immediate ?? false,
      }).then((arrived) => {
        if (!arrived) return;
        if (activeFileRef.current === activeFile) setSavedLatex(currentLatex);
        setUnsentPaths((paths) => (paths === unsentPaths ? [] : paths));
      });
    },
    [
      projectId,
      latex,
      projectFiles,
      activeFile,
      activeFileRef,
      mainFile,
      unsentPaths,
      send,
      canEdit,
      collab.live,
    ],
  );

  // A collaborator saved first: this tab's save was refused (409). Say so and offer a reload.
  useEffect(() => {
    if (!projectId) return;
    return onPaperSaveConflict((paperId) => {
      if (paperId !== projectId) return;
      toast.error(apiErrorsCopy(locale).conflict, {
        id: `paper-conflict-${paperId}`,
        duration: 15_000,
        action: { label: t.errors.reload, onClick: () => window.location.reload() },
      });
    });
  }, [projectId, locale, t.errors.reload]);

  const saveProjectAfterEdit = useCallback(
    (accepted?: { files: ProjectFile[]; latex: string; changedPaths: string[] }) => {
      if (!projectId) return;
      if (autoSave) {
        persistProjectFiles({ accepted });
      } else if (accepted) {
        // Without auto-save the edit must still survive in memory: this render's state is stale.
        setProjectFiles(withOpenFile(accepted.files, activeFile, accepted.latex));
        // The next save sends the open file; these have to go with it.
        const others = accepted.changedPaths.filter((path) => path !== activeFile);
        if (others.length && !collab.live) {
          setUnsentPaths((paths) => [...new Set([...paths, ...others])]);
        }
      }
    },
    [projectId, autoSave, persistProjectFiles, activeFile, collab.live],
  );

  const retryBootLoad = useCallback(() => {
    if (!projectId) return;
    setBootState("loading");
    setBootError(null);
    invalidateFetchKey(`papers:${projectId}`);
    fetchPaper(projectId)
      .then(applyBootProject)
      .catch((error: unknown) => {
        setBootError(
          error instanceof Error
            ? error.message
            : editorShellCopy(getStoredLocale()).bootError.title,
        );
        setBootState("error");
      });
  }, [projectId, applyBootProject]);

  const handleRenameProject = useCallback(
    async (name: string) => {
      if (!projectId) return;
      setProjectName(name);
      await updatePaper(projectId, { name });
    },
    [projectId],
  );

  /** Uploads replace what has the same name, on the server as here, and remove nothing. */
  const uploadAssets = useCallback(
    async (uploaded: ProjectAsset[]) => {
      if (!projectId) return;
      const batchSize = 8;
      for (let i = 0; i < uploaded.length; i += batchSize) {
        await addPaperAssets(projectId, uploaded.slice(i, i + batchSize));
      }
      if (uploaded.length) setAssets((current) => mergeProjectAssets(current, uploaded));
    },
    [projectId],
  );

  const applyImportedFiles = useCallback(
    async (imported: LatexImportResult, replaceProject = false) => {
      if (!projectId) return;

      const filesWithActive = withOpenFile(projectFiles, activeFile, latex);
      const isLikelyBlank =
        projectFiles.length <= 1 &&
        (mainFile === "main.tex" || mainFile === activeFile) &&
        (latex.trim().length < 400 ||
          /\\title\{(?:Untitled(?: Manuscript)?|Bài báo chưa đặt tên)\}/.test(latex));

      const mergedFiles = replaceProject
        ? imported.files
        : mergeProjectFiles(filesWithActive, imported.files);
      const nextMain = replaceProject || isLikelyBlank ? imported.mainFile : mainFile;
      const openPath = imported.mainFile;
      const openContent =
        mergedFiles.find((f) => f.path === openPath)?.content ??
        mergedFiles.find((f) => f.path === nextMain)?.content ??
        "";
      const mainContent = mergedFiles.find((f) => f.path === nextMain)?.content ?? openContent;
      const nextName = replaceProject ? imported.name : projectName;
      const nextCompiler =
        replaceProject || imported.compiler !== "auto" ? imported.compiler : compiler;

      setProjectFiles(mergedFiles);
      setMainFile(nextMain);
      setActiveFile(openPath);
      setViewedAsset(null);
      setCompiler(nextCompiler);
      resetHistory(openContent);
      setSavedLatex(openContent);
      setUnsentPaths([]);
      if (replaceProject) setProjectName(imported.name);

      await updatePaper(projectId, {
        name: nextName,
        latex: mainContent,
        files: mergedFiles,
        mainFile: nextMain,
        compiler: nextCompiler,
      });
      await uploadAssets(imported.assets);

      void syncSession(projectId, nextName, mainContent);
      onImportComplete?.();
    },
    [
      projectId,
      latex,
      projectFiles,
      activeFile,
      mainFile,
      projectName,
      compiler,
      resetHistory,
      uploadAssets,
      onImportComplete,
    ],
  );

  /** Bibliographies and images join the paper; the file being edited stays open. */
  const addToProject = useCallback(
    async (uploaded: UploadedFiles) => {
      if (uploaded.files.length) {
        const files = mergeProjectFiles(
          withOpenFile(projectFiles, activeFile, latex),
          uploaded.files,
        );
        const openText = files.find((file) => file.path === activeFile)?.content ?? latex;
        setProjectFiles(files);
        if (openText !== latex) setLatexLive(openText);
        const changedPaths = uploaded.files.map((file) => file.path);
        persistProjectFiles({
          immediate: true,
          accepted: { files, latex: openText, changedPaths },
        });
      }
      await uploadAssets(uploaded.assets);
    },
    [projectFiles, activeFile, latex, setLatexLive, persistProjectFiles, uploadAssets],
  );

  const handleUpload = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const chosen = Array.from(e.target.files ?? []);
      e.target.value = "";
      if (!chosen.length || !projectId) return;

      setUploadStatus(t.uploads.uploading);
      try {
        const uploaded = await readUploadedFiles(chosen);
        const names = [...uploaded.files.map((f) => f.path), ...uploaded.assets.map((a) => a.name)];
        if (!names.length) throw new Error(importErrorsCopy(locale).nothingUsable);
        if (uploaded.files.some((file) => isTexFile(file.path))) {
          await applyImportedFiles(latexImportOf(uploaded));
        } else {
          await addToProject(uploaded);
        }
        toast.success(t.uploads.added(names));
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t.uploads.failed);
      } finally {
        setUploadStatus(null);
      }
    },
    [projectId, locale, t, applyImportedFiles, addToProject],
  );

  const handleZipImport = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file || !projectId) return;

      setUploadStatus(t.uploads.uploading);
      try {
        const imported = await importOverleafZip(file);
        await applyImportedFiles(imported, true);
        toast.success(t.uploads.imported(imported.name));
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t.uploads.zipFailed);
      } finally {
        setUploadStatus(null);
      }
    },
    [projectId, t, applyImportedFiles],
  );

  return {
    paperRole,
    canEdit,
    bootState,
    bootError,
    splashPhase,
    showSplash,
    showEditor,
    projectName,
    uploadStatus,
    assets,
    setAssets,
    projectFiles,
    setProjectFiles,
    activeFile,
    /** What the file tree marks as open: the image being looked at, else the file being edited. */
    shownFile: viewedAsset ?? activeFile,
    mainFile,
    compiler,
    setCompiler,
    savedLatex,
    isDirty,
    saveState,
    shareStatus,
    setShareStatus,
    autoCompile,
    setAutoCompile,
    autoSave,
    synctexHighlightMs,
    integrityStrictness,
    latex,
    setLatex: setLatexLive,
    recordNow,
    // Live: undo only your own changes (Y.UndoManager); a snapshot undo would revert others' too.
    undo: collab.live ? collab.undo : undo,
    redo: collab.live ? collab.redo : redo,
    canUndo: collab.live ? true : canUndo,
    canRedo: collab.live ? true : canRedo,
    collabStatus: collab.status,
    collabPeers: collab.peers,
    collabCursors: collab.cursors,
    collabLive: collab.live,
    subscribeCollabText: collab.subscribeText,
    subscribeCollabComments: collab.subscribeComments,
    anchorCollabRange: collab.anchorRange,
    resolveCollabAnchor: collab.resolveAnchor,
    paperShared,
    mainLatexSource,
    bootChatThreadsRef,
    fileInputRef,
    folderInputRef,
    zipInputRef,
    switchActiveFile,
    activeAsset,
    viewingAsset: viewedAsset !== null,
    persistProjectFiles,
    saveProjectAfterEdit,
    retryBootLoad,
    handleRenameProject,
    handleUpload,
    handleZipImport,
  };
}
