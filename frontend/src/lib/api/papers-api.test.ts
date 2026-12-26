import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPaperFromImport, onPaperSaveConflict, updatePaper } from "@/lib/api/papers-api";

// Hoisted above the imports by vitest.
vi.mock("@/lib/auth-store", () => ({
  getAccessToken: () => "test-token",
  logoutUser: vi.fn(),
}));

/** Debounce (400 ms) plus the three retry back-offs (400 + 800 + 1600 ms) of a failing save. */
const FAILED_SAVE_MS = 400 + 400 + 800 + 1600 + 100;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const SAVED = { version: 1, shared: false, updated_at: "2026-01-01T00:00:00Z" };

/** The short answer our saves ask for. */
const savedResponse = (id: string, changes: Partial<typeof SAVED> = {}) =>
  jsonResponse({ id, ...SAVED, ...changes });

/** The whole paper: the answer to a new paper, and to a save on a server that knows no short one. */
const paperResponse = (id: string, changes: Partial<typeof SAVED> = {}) =>
  jsonResponse({
    id,
    name: "Paper",
    latex: "",
    metadata: { assets: [] },
    created_at: "2026-01-01T00:00:00Z",
    ...SAVED,
    ...changes,
  });

const errorResponse = (status: number) => jsonResponse({ detail: "boom" }, status);

function sentBodies(fetchMock: ReturnType<typeof vi.fn>): Record<string, unknown>[] {
  return fetchMock.mock.calls.map(([, init]) => JSON.parse(String((init as RequestInit).body)));
}

/** Track a promise's outcome without leaving a rejection unhandled. */
function settle<T>(promise: Promise<T>) {
  const state: { status: "pending" | "fulfilled" | "rejected"; value?: T; reason?: unknown } = {
    status: "pending",
  };
  promise.then(
    (value) => {
      state.status = "fulfilled";
      state.value = value;
    },
    (reason: unknown) => {
      state.status = "rejected";
      state.reason = reason;
    },
  );
  return state;
}

let seq = 0;
/** Each test uses its own paper id so the module-level queues never leak between tests. */
function nextId() {
  seq += 1;
  return `paper-${seq}`;
}

describe("updatePaper save queue", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("debounces consecutive updates into one PATCH and resolves every caller", async () => {
    const id = nextId();
    fetchMock.mockImplementation(async () => savedResponse(id));

    const first = settle(updatePaper(id, { name: "Draft" }));
    const second = settle(updatePaper(id, { latex: "\\section{A}" }));
    await vi.advanceTimersByTimeAsync(450);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sentBodies(fetchMock)[0]).toEqual({ name: "Draft", latex: "\\section{A}" });
    expect(first.value).toEqual({ updatedAt: Date.parse(SAVED.updated_at) });
    expect(second.value).toEqual(first.value);
  });

  it("does not settle callers queued while a request is in flight with that request's result", async () => {
    const id = nextId();
    const release: Array<(res: Response) => void> = [];
    fetchMock.mockImplementation(() => new Promise<Response>((resolve) => release.push(resolve)));

    const first = settle(updatePaper(id, { latex: "v1" }, { immediate: true }));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const second = settle(updatePaper(id, { latex: "v2" }, { immediate: true }));
    release[0](savedResponse(id, { updated_at: "2026-01-01T00:00:01Z" }));
    await vi.advanceTimersByTimeAsync(0);

    expect(first.value?.updatedAt).toBe(Date.parse("2026-01-01T00:00:01Z"));
    // v2 was not part of the first request, so its caller waits for the follow-up request.
    expect(second.status).toBe("pending");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sentBodies(fetchMock)[1]).toEqual({ latex: "v2" });

    release[1](savedResponse(id, { updated_at: "2026-01-01T00:00:02Z" }));
    await vi.advanceTimersByTimeAsync(0);
    expect(second.value?.updatedAt).toBe(Date.parse("2026-01-01T00:00:02Z"));
  });

  it("rejects only the callers of a failed follow-up, without unhandled rejections", async () => {
    const id = nextId();
    let releaseFirst: (res: Response) => void = () => {};
    fetchMock
      .mockImplementationOnce(() => new Promise<Response>((resolve) => (releaseFirst = resolve)))
      .mockImplementation(async () => errorResponse(503));

    const first = settle(updatePaper(id, { latex: "v1" }, { immediate: true }));
    await vi.advanceTimersByTimeAsync(0);
    const second = settle(updatePaper(id, { latex: "v2" }, { immediate: true }));

    releaseFirst(savedResponse(id));
    await vi.advanceTimersByTimeAsync(FAILED_SAVE_MS);

    expect(first.status).toBe("fulfilled");
    expect(second.status).toBe("rejected");
    expect(second.reason).toBeInstanceOf(Error);
    // One successful request, then the follow-up plus its three retries.
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("keeps a transiently failed patch and sends it with the next save", async () => {
    const id = nextId();
    fetchMock.mockImplementation(async () => {
      throw new TypeError("Failed to fetch");
    });

    const failed = settle(updatePaper(id, { name: "Renamed", latex: "v1" }));
    await vi.advanceTimersByTimeAsync(FAILED_SAVE_MS);
    expect(failed.status).toBe("rejected");
    const attempts = fetchMock.mock.calls.length;

    fetchMock.mockImplementation(async () => savedResponse(id));
    const next = settle(updatePaper(id, { latex: "v2" }));
    await vi.advanceTimersByTimeAsync(450);

    expect(fetchMock).toHaveBeenCalledTimes(attempts + 1);
    // The newer latex supersedes the failed one; the unsent rename is retried.
    expect(sentBodies(fetchMock).at(-1)).toEqual({ name: "Renamed", latex: "v2" });
    expect(next.status).toBe("fulfilled");
  });

  it("drops a patch the server rejected as invalid instead of resending it", async () => {
    const id = nextId();
    fetchMock.mockImplementation(async () => errorResponse(422));

    const failed = settle(updatePaper(id, { name: "x".repeat(500) }));
    await vi.advanceTimersByTimeAsync(FAILED_SAVE_MS);
    expect(failed.status).toBe("rejected");
    const attempts = fetchMock.mock.calls.length;

    fetchMock.mockImplementation(async () => savedResponse(id));
    const next = settle(updatePaper(id, { latex: "v2" }));
    await vi.advanceTimersByTimeAsync(450);

    expect(sentBodies(fetchMock).slice(attempts)).toEqual([{ latex: "v2" }]);
    expect(next.status).toBe("fulfilled");
  });

  it("sends raw metadata and typed metadata fields together", async () => {
    const id = nextId();
    fetchMock.mockImplementation(async () => savedResponse(id));

    const a = settle(updatePaper(id, { metadata: { defense_session: null } }));
    const b = settle(updatePaper(id, { compiler: "xelatex" }));
    await vi.advanceTimersByTimeAsync(450);

    expect(sentBodies(fetchMock)).toEqual([
      { metadata: { defense_session: null, compiler: "xelatex" } },
    ]);
    expect(a.status).toBe("fulfilled");
    expect(b.status).toBe("fulfilled");
  });

  describe("changes to the list of files that wait for one request", () => {
    const image = (name: string, dataUrl = "new") => ({ name, mimeType: "image/png", dataUrl });
    /** What one request carries when all of these were queued before it left. */
    async function sentTogether(...patches: Parameters<typeof updatePaper>[1][]) {
      const id = nextId();
      fetchMock.mockImplementation(async () => savedResponse(id));
      const saves = patches.map((patch) => updatePaper(id, patch));
      await vi.advanceTimersByTimeAsync(400);
      await Promise.all(saves);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      return sentBodies(fetchMock)[0];
    }

    it("a file edited, then renamed, is sent under its new name only", async () => {
      const body = await sentTogether(
        { files: [{ path: "a.tex", content: "1" }] },
        { files: [{ path: "b.tex", content: "2" }], removedFiles: ["a.tex"] },
        { removedFiles: ["c.tex"] },
      );
      expect(body).toEqual({
        removed_files: ["a.tex", "c.tex"],
        metadata: { files: [{ path: "b.tex", content: "2" }] },
      });
    });

    it("a file deleted and written again is replaced", async () => {
      const files = [{ path: "a.tex", content: "again" }];
      const body = await sentTogether({ removedFiles: ["a.tex"] }, { files });
      expect(body).toEqual({ removed_files: ["a.tex"], metadata: { files } });
    });

    it("an image renamed or deleted while its upload waits is not uploaded under its old name", async () => {
      const body = await sentTogether(
        { assets: [image("a.png"), image("b.png")] },
        { assetChanges: [{ from: "a.png", to: "c.png" }] },
        { assetChanges: [{ from: "b.png", to: null }], assets: [image("c.png", "newer")] },
      );
      expect(body).toEqual({
        asset_changes: [
          { name: "a.png", new_name: "c.png" },
          { name: "b.png", new_name: null },
        ],
        assets: [image("c.png", "newer")],
      });
    });
  });
});

describe("shared papers", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    ["the short answer", savedResponse],
    ["the whole paper from an older server", paperResponse],
  ])("take the version from %s, name it in the next save, report a 409 once", async (_, answer) => {
    const id = nextId();
    const conflicts: string[] = [];
    const stop = onPaperSaveConflict((paperId) => conflicts.push(paperId));
    fetchMock.mockImplementationOnce(async () => answer(id, { version: 4, shared: true }));
    const first = settle(updatePaper(id, { metadata: { note: 1 } }, { immediate: true }));
    await vi.runAllTimersAsync();
    expect(first.status).toBe("fulfilled");
    expect(new Headers(fetchMock.mock.calls[0][1].headers).get("Prefer")).toBe("return=minimal");
    expect(sentBodies(fetchMock)[0].expected_version).toBeUndefined(); // metadata only

    fetchMock.mockImplementationOnce(async () => answer(id, { version: 5, shared: true }));
    settle(updatePaper(id, { latex: "x" }, { immediate: true }));
    await vi.runAllTimersAsync();
    expect(sentBodies(fetchMock)[1].expected_version).toBe(4);

    fetchMock.mockImplementation(async () => errorResponse(409));
    const stale = settle(updatePaper(id, { latex: "y" }, { immediate: true }));
    await vi.runAllTimersAsync();
    expect(stale.status).toBe("rejected");
    expect(sentBodies(fetchMock)[2].expected_version).toBe(5);
    expect(fetchMock).toHaveBeenCalledTimes(3); // no retries for a conflict
    expect(conflicts).toEqual([id]);
    stop();
  });

  it("keep naming the version their text comes from after a save without text", async () => {
    const id = nextId();
    const save = async (patch: Parameters<typeof updatePaper>[1], version: number) => {
      fetchMock.mockImplementationOnce(async () => savedResponse(id, { version, shared: true }));
      settle(updatePaper(id, patch, { immediate: true }));
      await vi.runAllTimersAsync();
    };
    await save({ latex: "x" }, 4);
    await save({ chatThreads: [] }, 5); // a co-author saved new text in between
    await save({ latex: "y" }, 6);
    expect(sentBodies(fetchMock)[2].expected_version).toBe(4);
  });

  it("does not log out on a 403 (a role, not an expired session)", async () => {
    const id = nextId();
    const { logoutUser } = await import("@/lib/auth-store");
    fetchMock.mockImplementation(async () => errorResponse(403));
    const result = settle(updatePaper(id, { latex: "z" }, { immediate: true }));
    await vi.runAllTimersAsync();
    expect(result.status).toBe("rejected");
    expect(logoutUser).not.toHaveBeenCalled();
  });
});

describe("createPaperFromImport", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("uploads the images in batches and returns the paper with all of them", async () => {
    const id = nextId();
    const assets = Array.from({ length: 9 }, (_, i) => ({
      name: `fig${i}.png`,
      mimeType: "image/png",
      dataUrl: "data:image/png;base64,AA==",
    }));
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) =>
      init.method === "POST" ? paperResponse(id) : savedResponse(id),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.useFakeTimers();

    const created = settle(
      createPaperFromImport({
        name: "Import",
        files: [{ path: "main.tex", content: "x" }],
        mainFile: "main.tex",
        compiler: "pdflatex",
        assets,
      }),
    );
    await vi.runAllTimersAsync();

    expect(sentBodies(fetchMock).slice(1)).toEqual([
      { assets: assets.slice(0, 8) },
      { assets: assets.slice(8) },
    ]);
    expect(created.value).toMatchObject({ id, assets });
  });
});
