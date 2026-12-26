import { parseTargetVenue } from "@/lib/api/research-api";
import { parseCoverLetter } from "@/lib/cover-letter";
import { parseResearchSnapshot } from "@/lib/research";
import { getAccessToken, logoutUser } from "@/lib/auth-store";
import { normalizePreflightProfile } from "@/lib/preflight-panel";
import { resolveApiBase } from "@/lib/api/base-url";
import { mapApiHttpError, networkErrorMsg, signInAgainMessage } from "@/lib/api/api-errors";
import { fetchDedupe, invalidateFetchPrefix } from "@/lib/api/fetch-dedupe";
import type {
  LatexCompiler,
  PaperRole,
  ProjectAsset,
  ProjectFile,
  StoredProject,
} from "@/lib/project-store";
import { parseDefenseSession } from "@/lib/defense-session-storage";
import { followAssets, type FileChange } from "@/lib/project-file-changes";
import type { LatexImportResult } from "@/lib/latex-import";
import { checkImagesFit, uploadBatches } from "@/lib/paper-images";
import type { LogicAuditReport } from "@/lib/api/academic";

const API_BASE = resolveApiBase();

type PaperSummaryResponse = {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  role?: PaperRole;
  owner_name?: string;
};

type PaperResponse = PaperSummaryResponse & {
  latex: string;
  metadata: Record<string, unknown>;
  version?: number;
  shared?: boolean;
};

/** The short answer to a save. An older server sends the whole paper, which has these fields too. */
type PaperSavedResponse = Pick<PaperResponse, "id" | "version" | "shared" | "updated_at">;

/** What a save tells its caller; the rest of the paper is what the caller just sent. */
export type SavedPaper = Pick<StoredProject, "updatedAt">;

// Server version of each paper this tab knows, so a shared paper's save can say what it is based on.
const paperVersions = new Map<string, { version: number; shared: boolean }>();

function rememberVersion(paper: PaperSavedResponse) {
  paperVersions.set(paper.id, { version: paper.version ?? 0, shared: Boolean(paper.shared) });
}

/** Called with the paper id when a save is refused because a collaborator saved first (HTTP 409). */
const conflictListeners = new Set<(paperId: string) => void>();

/** A save refused because a collaborator saved first; the conflict listeners already told the user. */
export function isPaperSaveConflict(err: unknown): boolean {
  return err instanceof PapersRequestError && err.status === 409;
}

export function onPaperSaveConflict(listener: (paperId: string) => void): () => void {
  conflictListeners.add(listener);
  return () => conflictListeners.delete(listener);
}

function parseApiDate(value: string): number {
  if (!value) return NaN;
  const normalized = /[zZ]|[+-]\d{2}:\d{2}$/.test(value) ? value : `${value}Z`;
  return new Date(normalized).getTime();
}

function parseLogicAuditReport(value: unknown): LogicAuditReport | undefined {
  if (!value || typeof value !== "object") return undefined;
  const sections = (value as LogicAuditReport).sections;
  if (!Array.isArray(sections)) return undefined;
  return value as LogicAuditReport;
}

function toStoredProject(paper: PaperResponse): StoredProject {
  const metadata = paper.metadata ?? {};
  const assets = Array.isArray(metadata.assets) ? (metadata.assets as ProjectAsset[]) : [];
  const files = Array.isArray(metadata.files) ? (metadata.files as ProjectFile[]) : undefined;
  const mainFile = typeof metadata.mainFile === "string" ? metadata.mainFile : undefined;
  const compiler =
    typeof metadata.compiler === "string" ? (metadata.compiler as LatexCompiler) : undefined;
  const legacyReport = parseLogicAuditReport(metadata.logic_audit_report);
  const gateFromDedicated = parseLogicAuditReport(metadata.logic_gate_audit_report);
  let gateAuditReport = gateFromDedicated;
  let logicAuditReport: LogicAuditReport | undefined;
  if (legacyReport) {
    const isGate = (legacyReport as { meta?: Record<string, unknown> }).meta?.audit_mode === "gate";
    if (isGate) {
      gateAuditReport = gateAuditReport ?? legacyReport;
    } else {
      logicAuditReport = legacyReport;
    }
  }
  const chatThreads = Array.isArray(metadata.chat_threads)
    ? (metadata.chat_threads as import("@/lib/project-store").ChatThread[])
    : undefined;
  const defenseSession = parseDefenseSession(metadata.defense_session);
  const gateAuditFingerprint =
    typeof metadata.logic_gate_audit_fingerprint === "string"
      ? metadata.logic_gate_audit_fingerprint
      : undefined;
  const preflightProfile =
    metadata.preflight_profile && typeof metadata.preflight_profile === "object"
      ? normalizePreflightProfile(metadata.preflight_profile)
      : undefined;
  const targetVenue = parseTargetVenue(metadata.target_venue) ?? undefined;
  const coverLetter = parseCoverLetter(metadata.cover_letter) ?? undefined;
  const researchSnapshot = parseResearchSnapshot(metadata.research_snapshot) ?? undefined;
  rememberVersion(paper);
  return {
    id: paper.id,
    name: paper.name,
    latex: paper.latex,
    preflightProfile,
    targetVenue,
    coverLetter,
    researchSnapshot,
    role: paper.role ?? "owner",
    version: paper.version ?? 0,
    shared: Boolean(paper.shared),
    assets,
    files,
    mainFile,
    compiler,
    logicAuditReport,
    gateAuditReport,
    gateAuditFingerprint,
    chatThreads,
    defenseSession,
    createdAt: parseApiDate(paper.created_at),
    updatedAt: parseApiDate(paper.updated_at),
  };
}

function toStoredSummary(paper: PaperSummaryResponse): StoredProject {
  return {
    id: paper.id,
    name: paper.name,
    latex: "",
    role: paper.role ?? "owner",
    ownerName: paper.owner_name ?? "",
    createdAt: parseApiDate(paper.created_at),
    updatedAt: parseApiDate(paper.updated_at),
  };
}

/** Request failure; `status` is the HTTP status, absent for network errors. */
class PapersRequestError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

async function papersFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAccessToken();
  if (!token) {
    throw new Error(signInAgainMessage());
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...init?.headers,
      },
    });
  } catch {
    throw new PapersRequestError(networkErrorMsg());
  }

  if (res.status === 204) {
    return undefined as T;
  }

  if (!res.ok) {
    if (res.status === 401) {
      logoutUser();
      if (typeof window !== "undefined") {
        window.location.assign("/signin");
      }
      throw new PapersRequestError(signInAgainMessage(), res.status);
    }
    let detail: unknown = res.statusText;
    try {
      const body = await res.json();
      detail = body.detail ?? detail;
    } catch {
      /* ignore */
    }
    throw new PapersRequestError(mapApiHttpError(res.status, detail), res.status);
  }

  return res.json() as Promise<T>;
}

export async function fetchPapers(): Promise<StoredProject[]> {
  const data = await fetchDedupe(
    "papers:list",
    () => papersFetch<PaperSummaryResponse[]>("/papers"),
    30_000,
  );
  return data.map(toStoredSummary);
}

export async function fetchPaper(id: string): Promise<StoredProject> {
  const data = await fetchDedupe(`papers:${id}`, () => papersFetch<PaperResponse>(`/papers/${id}`));
  return toStoredProject(data);
}

export type CreatePaperMetadata = {
  files?: ProjectFile[];
  mainFile?: string;
  compiler?: LatexCompiler;
  assets?: ProjectAsset[];
};

export async function createPaper(
  name: string,
  latex: string,
  metadata: CreatePaperMetadata = {},
): Promise<StoredProject> {
  invalidateFetchPrefix("papers:");
  const data = await papersFetch<PaperResponse>("/papers", {
    method: "POST",
    body: JSON.stringify({ name, latex, metadata }),
  });
  return toStoredProject(data);
}

type PaperPatch = Partial<
  Pick<StoredProject, "name" | "latex" | "files" | "mainFile" | "compiler" | "chatThreads">
> & {
  assets?: ProjectAsset[];
  /** Text files taken out of the paper: `files` only adds and replaces. */
  removedFiles?: string[];
  /** Images renamed or deleted, in this order, before `assets` are added. */
  assetChanges?: FileChange[];
  metadata?: Record<string, unknown>;
};

/** The part of a patch that changes what the paper is made of. */
export type ContentPatch = Pick<
  PaperPatch,
  "latex" | "files" | "mainFile" | "removedFiles" | "assetChanges"
>;

type PaperPatchOptions = {
  /** Flush immediately (e.g. Ctrl+S) instead of debouncing. */
  immediate?: boolean;
};

type FlushWaiter = {
  resolve: (value: SavedPaper) => void;
  reject: (reason?: unknown) => void;
};

type PaperQueue = {
  /** Changes not sent yet, merged in call order. */
  pending: PaperPatch;
  /** Callers whose changes are in `pending`; settled by the request that sends them. */
  pendingWaiters: FlushWaiter[];
  timer: ReturnType<typeof setTimeout> | null;
  inflight: Promise<void> | null;
};

const PAPER_PATCH_DEBOUNCE_MS = 400;
const paperQueues = new Map<string, PaperQueue>();

function mergePaperPatch(base: PaperPatch, next: PaperPatch): PaperPatch {
  const merged: PaperPatch = { ...base, ...next };
  if (base.metadata || next.metadata) {
    merged.metadata = { ...(base.metadata ?? {}), ...(next.metadata ?? {}) };
  }
  if (base.files) {
    const removed = new Set(next.removedFiles);
    const files = [...base.files.filter((f) => !removed.has(f.path)), ...(next.files ?? [])];
    merged.files = [...new Map(files.map((f) => [f.path, f])).values()];
  }
  // A file in both lists is replaced, so one written again after its removal may stay in this one.
  if (base.removedFiles && next.removedFiles) {
    merged.removedFiles = [...new Set([...base.removedFiles, ...next.removedFiles])];
  }
  // The server appends assets by name, so two queued uploads must both survive the merge. The changes
  // go first there: an upload still waiting here takes its new name now.
  if (base.assets) {
    const assets = [...followAssets(base.assets, next.assetChanges ?? []), ...(next.assets ?? [])];
    merged.assets = [...new Map(assets.map((a) => [a.name, a])).values()];
  }
  if (base.assetChanges && next.assetChanges) {
    merged.assetChanges = [...base.assetChanges, ...next.assetChanges];
  }
  return merged;
}

function buildPaperPatchBody(patch: PaperPatch): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (patch.name !== undefined) body.name = patch.name;
  if (patch.latex !== undefined) body.latex = patch.latex;
  if (patch.assets !== undefined) body.assets = patch.assets;
  if (patch.removedFiles?.length) body.removed_files = patch.removedFiles;
  if (patch.assetChanges?.length) {
    body.asset_changes = patch.assetChanges.map(({ from, to }) => ({ name: from, new_name: to }));
  }
  if (
    patch.metadata !== undefined ||
    patch.files !== undefined ||
    patch.mainFile !== undefined ||
    patch.compiler !== undefined ||
    patch.chatThreads !== undefined
  ) {
    // A queued patch can carry raw metadata and typed fields at once; send both.
    body.metadata = {
      ...(patch.metadata ?? {}),
      ...(patch.files !== undefined ? { files: patch.files } : {}),
      ...(patch.mainFile !== undefined ? { mainFile: patch.mainFile } : {}),
      ...(patch.compiler !== undefined ? { compiler: patch.compiler } : {}),
      ...(patch.chatThreads !== undefined ? { chat_threads: patch.chatThreads } : {}),
    };
  }
  return body;
}

async function executePaperPatch(id: string, patch: PaperPatch, attempt = 0): Promise<SavedPaper> {
  try {
    const body = buildPaperPatchBody(patch);
    const known = paperVersions.get(id);
    const changesContent =
      patch.latex !== undefined ||
      patch.files !== undefined ||
      Boolean(patch.removedFiles?.length) ||
      Boolean((patch.metadata as { files?: unknown } | undefined)?.files);
    // A shared paper's content save names the version it starts from: a collaborator's newer save
    // then gets a 409 instead of being overwritten.
    if (known?.shared && changesContent) body.expected_version = known.version;
    const saved = await papersFetch<PaperSavedResponse>(`/papers/${id}`, {
      method: "PATCH",
      // Otherwise the server sends the whole paper back, images included.
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(body),
    });
    invalidateFetchPrefix("papers:");
    // Only a content save raises the version. After any other save a newer one is a collaborator's,
    // and this tab still shows the text of the version it knew.
    rememberVersion(known && !changesContent ? { ...saved, version: known.version } : saved);
    return { updatedAt: parseApiDate(saved.updated_at) };
  } catch (err) {
    if (err instanceof PapersRequestError && err.status === 409) {
      conflictListeners.forEach((listener) => listener(id));
      throw err;
    }
    if (attempt < 3 && isTransientSaveError(err)) {
      await new Promise((r) => setTimeout(r, 400 * 2 ** attempt));
      return executePaperPatch(id, patch, attempt + 1);
    }
    throw err;
  }
}

/** Client errors (bad input, auth) fail the same way again, so their patch is not kept. */
export function isTransientSaveError(err: unknown): boolean {
  const status = err instanceof PapersRequestError ? err.status : undefined;
  return status === undefined || status >= 500 || status === 408 || status === 429;
}

function getPaperQueue(id: string): PaperQueue {
  let queue = paperQueues.get(id);
  if (!queue) {
    queue = { pending: {}, pendingWaiters: [], timer: null, inflight: null };
    paperQueues.set(id, queue);
  }
  return queue;
}

function schedulePaperFlush(id: string, immediate = false) {
  const queue = getPaperQueue(id);
  if (queue.timer) {
    clearTimeout(queue.timer);
    queue.timer = null;
  }

  const runFlush = () => {
    queue.timer = null;
    if (queue.inflight) {
      queue.timer = setTimeout(runFlush, 50);
      return;
    }
    // Nothing queued: every waiter was registered with a patch and is settled by the request that sent it.
    if (Object.keys(queue.pending).length === 0) return;

    // Snapshot the patch together with its callers: anything queued while this request is in
    // flight belongs to the next request and must not be settled by this one.
    const patch = queue.pending;
    const waiters = queue.pendingWaiters;
    queue.pending = {};
    queue.pendingWaiters = [];
    queue.inflight = executePaperPatch(id, patch).then(
      (result) => {
        queue.inflight = null;
        waiters.forEach((w) => w.resolve(result));
        if (Object.keys(queue.pending).length > 0) {
          schedulePaperFlush(id, true);
        }
      },
      (err: unknown) => {
        queue.inflight = null;
        // Keep the unsent changes so the next save retries them; newer queued fields win.
        if (isTransientSaveError(err)) {
          queue.pending = mergePaperPatch(patch, queue.pending);
        }
        waiters.forEach((w) => w.reject(err));
        // Retry right away only when newer saves are waiting; otherwise the next save carries it.
        if (queue.pendingWaiters.length > 0) {
          schedulePaperFlush(id, true);
        }
      },
    );
  };

  if (immediate) {
    runFlush();
  } else {
    queue.timer = setTimeout(runFlush, PAPER_PATCH_DEBOUNCE_MS);
  }
}

export async function updatePaper(
  id: string,
  patch: PaperPatch,
  options?: PaperPatchOptions,
): Promise<SavedPaper> {
  const queue = getPaperQueue(id);
  queue.pending = mergePaperPatch(queue.pending, patch);
  return new Promise((resolve, reject) => {
    queue.pendingWaiters.push({ resolve, reject });
    schedulePaperFlush(id, options?.immediate ?? false);
  });
}

export async function deletePaper(id: string): Promise<void> {
  await papersFetch<void>(`/papers/${id}`, { method: "DELETE" });
  invalidateFetchPrefix("papers:");
}

export async function addPaperAssets(id: string, newAssets: ProjectAsset[]): Promise<SavedPaper> {
  return updatePaper(id, { assets: newAssets }, { immediate: true });
}

export async function createPaperFromImport(imported: LatexImportResult): Promise<StoredProject> {
  const assets = imported.assets ?? [];
  checkImagesFit([], assets); // before there is a paper without its images
  const mainContent =
    imported.files.find((f) => f.path === imported.mainFile)?.content ??
    imported.files[0]?.content ??
    "";

  const project = await createPaper(imported.name, mainContent, {
    files: imported.files,
    mainFile: imported.mainFile,
    compiler: imported.compiler,
  });

  for (const batch of uploadBatches(assets)) await addPaperAssets(project.id, batch);

  invalidateFetchPrefix(`papers:${project.id}`);
  return { ...project, assets };
}
