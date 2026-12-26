import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { WebsocketProvider } from "y-websocket";
import * as Y from "yjs";

import { resolveWsBase } from "@/lib/api/ws-base";
import { getAccessToken } from "@/lib/auth-store";
import { minimalEdit, transformPosition, type TextDelta } from "@/lib/collab/text-diff";
import { contentFingerprint } from "@/lib/pending-edit-utils";
import { matchMoves, type FileChange } from "@/lib/project-file-changes";
import type { ProjectFile } from "@/lib/project-store";
import { useLatestRef } from "@/lib/use-latest-ref";

/**
 * Live editing of a shared paper (collaboration Phases B and C, design §6–§8).
 *
 * One Y.Doc per paper with a `files` map of Y.Text, synced through `WS /ws/collab/{paperId}`
 * (y-websocket protocol; the server keeps the document, drops writes from read-only roles, and
 * writes the text back into the paper). This hook keeps the editor's state and the document
 * equal in both directions:
 *
 * - typing in the active file goes to the document synchronously, inside the change handler
 *   (`applyLocalActive`), as the smallest replace between the old and new text;
 * - files made, renamed or deleted in the file tree go there through `changeFiles`;
 * - other local changes (Accept of an AI edit, an imported project) are pushed by an effect;
 *   it skips values it already handled, so a render that started before a remote change can
 *   never push stale text over it;
 * - remote changes update the editor, keeping your caret where it was relative to the text;
 * - while an input method composes a word (Telex, VNI, CJK), nothing is pushed and remote changes
 *   wait: the composed word is merged into the document when the composition ends;
 * - everyone's caret and selection travel in awareness as Yjs relative positions;
 * - every change to a file is reported to `subscribeText` listeners (pending AI edits follow it).
 */

const LOCAL = { origin: "edico-local" };
const DENIED_CODES = new Set([4401, 4403, 4404]);
const COLORS = ["#2563eb", "#db2777", "#059669", "#d97706", "#7c3aed", "#0891b2", "#dc2626"];
const HANDLED_MAX = 64;
/** The server's "comments changed" message (see `collab_room.COMMENTS_CHANGED`). */
const MESSAGE_COMMENTS = 100;

export type CollabStatus = "off" | "connecting" | "live" | "offline" | "denied";

export type CollabPeer = { userId: string; name: string; color: string; file: string };

/** Another person's caret (`head`) and selection in the active file, as text indexes. */
export type CollabCursor = {
  clientId: number;
  userId: string;
  name: string;
  color: string;
  anchor: number;
  head: number;
};

/** A passage pinned with Yjs relative positions (serialised), e.g. a comment's anchor. */
export type CollabAnchor = { start: string; end: string };

export type TextChangeListener = (
  path: string,
  before: string,
  after: string,
  delta: TextDelta,
) => void;

type Options = {
  paperId: string | undefined;
  /** The paper has collaborators (a solo paper keeps the plain save path). */
  enabled: boolean;
  canWrite: boolean;
  user: { id: string; name: string } | null;
  activeFile: string;
  latex: string;
  projectFiles: ProjectFile[];
  /** Replace the project's files after a remote change (functional update). */
  onRemoteFiles: (update: (files: ProjectFile[]) => ProjectFile[]) => void;
  /** Show remote text in the active file. */
  onRemoteActive: (text: string) => void;
  /** Someone else renamed or deleted files (called after `onRemoteFiles`). */
  onRemoteMoves: (changes: FileChange[]) => void;
  /** Someone else changed something of the paper that is not text. */
  onRemotePaper: (change: PaperChange) => void;
};

/** What the document does not hold: images are too big for it, and the server owns both. */
export type PaperChange = {
  /** Another file is compiled now. */
  mainFile?: string;
  /** Images were added, renamed or deleted: fetch them again. */
  images?: boolean;
};

type AwarenessState = {
  user?: { id?: string; name?: string };
  file?: string;
  cursor?: { file?: string; anchor?: unknown; head?: unknown } | null;
};

function colorFor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  return COLORS[Math.abs(hash) % COLORS.length];
}

function applyEdit(text: Y.Text, prev: string, next: string): void {
  const edit = minimalEdit(prev, next);
  if (!edit) return;
  if (edit.deleteCount) text.delete(edit.index, edit.deleteCount);
  if (edit.insert) text.insert(edit.index, edit.insert);
}

function editorTextarea(): HTMLTextAreaElement | null {
  return typeof document === "undefined"
    ? null
    : document.querySelector<HTMLTextAreaElement>("textarea.latex-input");
}

function isEditorTextarea(target: EventTarget | null): target is HTMLTextAreaElement {
  return target instanceof HTMLTextAreaElement && target.classList.contains("latex-input");
}

function relativeJson(text: Y.Text, index: number, assoc: number): unknown {
  const clamped = Math.max(0, Math.min(index, text.length));
  return Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(text, clamped, assoc));
}

function absoluteIndex(doc: Y.Doc, text: Y.Text, json: unknown): number | null {
  if (!json || typeof json !== "object") return null;
  try {
    const abs = Y.createAbsolutePositionFromRelativePosition(
      Y.createRelativePositionFromJSON(json),
      doc,
    );
    return abs && abs.type === text ? abs.index : null;
  } catch {
    return null;
  }
}

export function useCollabSync({
  paperId,
  enabled,
  canWrite,
  user,
  activeFile,
  latex,
  projectFiles,
  onRemoteFiles,
  onRemoteActive,
  onRemoteMoves,
  onRemotePaper,
}: Options) {
  const [status, setStatus] = useState<CollabStatus>("off");
  const [peers, setPeers] = useState<CollabPeer[]>([]);
  const [cursors, setCursors] = useState<CollabCursor[]>([]);
  const docRef = useRef<Y.Doc | null>(null);
  const providerRef = useRef<WebsocketProvider | null>(null);
  const undoRef = useRef<Y.UndoManager | null>(null);
  // What the document holds for each file, as this tab last saw it.
  const mirrorRef = useRef(new Map<string, string>());
  // Fingerprints of values already reconciled, per path (see the module comment).
  const handledRef = useRef(new Map<string, string[]>());
  // Each file's text before the change being reported to text listeners.
  const snapshotRef = useRef(new Map<string, string>());
  const textListenersRef = useRef(new Set<TextChangeListener>());
  const commentListenersRef = useRef(new Set<() => void>());
  const liveRef = useRef(false);
  // Input-method composition in the editor: base text, and remote changes that arrived meanwhile.
  const composingRef = useRef<{ base: string; deltas: TextDelta[] } | null>(null);
  // Where the caret goes once React has put `text` into the textarea (setting `value` moves the
  // caret to the end, so it is restored after the commit, in a layout effect).
  const pendingCaretRef = useRef<{ text: string; start: number; end: number } | null>(null);
  const activeRef = useLatestRef(activeFile);
  const canWriteRef = useLatestRef(canWrite);
  const remoteFilesRef = useLatestRef(onRemoteFiles);
  const remoteActiveRef = useLatestRef(onRemoteActive);
  const remoteMovesRef = useLatestRef(onRemoteMoves);
  const remotePaperRef = useLatestRef(onRemotePaper);
  const projectFilesRef = useLatestRef(projectFiles);
  const latexRef = useLatestRef(latex);
  // Paths the editor had at the last reconciliation: only those can have been deleted locally.
  const localPathsRef = useRef(new Set<string>());

  const markHandled = (path: string, text: string) => {
    const list = handledRef.current.get(path) ?? [];
    list.push(contentFingerprint(text));
    if (list.length > HANDLED_MAX) list.shift();
    handledRef.current.set(path, list);
  };
  const wasHandled = (path: string, text: string) =>
    (handledRef.current.get(path) ?? []).includes(contentFingerprint(text));

  /** Other people's carets in the active file, resolved against the document as it is now. */
  const refreshCursors = useCallback(() => {
    const doc = docRef.current;
    const provider = providerRef.current;
    if (!doc || !provider || !liveRef.current) {
      setCursors([]);
      return;
    }
    const text = doc.getMap<Y.Text>("files").get(activeRef.current);
    const next: CollabCursor[] = [];
    if (text) {
      provider.awareness.getStates().forEach((raw, clientId) => {
        if (clientId === doc.clientID) return;
        const state = raw as AwarenessState;
        const cursor = state.cursor;
        if (!state.user?.id || !cursor || cursor.file !== activeRef.current) return;
        const anchor = absoluteIndex(doc, text, cursor.anchor);
        const head = absoluteIndex(doc, text, cursor.head);
        if (anchor === null || head === null) return;
        next.push({
          clientId,
          userId: state.user.id,
          name: state.user.name || "?",
          color: colorFor(state.user.id),
          anchor,
          head,
        });
      });
    }
    setCursors((prev) =>
      prev.length === next.length &&
      prev.every(
        (c, i) =>
          c.clientId === next[i].clientId && c.anchor === next[i].anchor && c.head === next[i].head,
      )
        ? prev
        : next,
    );
  }, [activeRef]);

  // Connect while the paper is shared; one document per paper.
  useEffect(() => {
    const token = getAccessToken();
    if (!enabled || !paperId || !token) {
      setStatus("off");
      return;
    }
    const doc = new Y.Doc();
    const files = doc.getMap<Y.Text>("files");
    const provider = new WebsocketProvider(`${resolveWsBase()}/collab`, paperId, doc, {
      protocols: ["edico-collab", `bearer.${token}`],
      // Tabs must not sync with each other behind the server's role checks.
      disableBc: true,
    });
    provider.messageHandlers[MESSAGE_COMMENTS] = () => {
      commentListenersRef.current.forEach((listener) => listener());
    };
    docRef.current = doc;
    providerRef.current = provider;
    mirrorRef.current = new Map();
    handledRef.current = new Map();
    snapshotRef.current = new Map();
    liveRef.current = false;
    composingRef.current = null;
    setStatus("connecting");

    provider.on("status", ({ status: next }: { status: string }) => {
      if (next === "connected") setStatus(liveRef.current ? "live" : "connecting");
      else if (next === "disconnected") setStatus((s) => (s === "denied" ? s : "offline"));
    });
    provider.on("connection-close", (event: CloseEvent | null) => {
      if (event && DENIED_CODES.has(event.code)) {
        provider.shouldConnect = false;
        provider.disconnect();
        setStatus("denied");
      }
    });

    // First sync: the document (seeded by the server from the saved paper) is the truth.
    provider.on("sync", (synced: boolean) => {
      if (!synced || liveRef.current) return;
      liveRef.current = true;
      const contents = new Map<string, string>();
      files.forEach((text, path) => contents.set(path, text.toString()));
      mirrorRef.current = new Map(contents);
      snapshotRef.current = new Map(contents);
      contents.forEach((text, path) => markHandled(path, text));
      // What this tab loaded before going live may be older than the document: never push it.
      for (const f of projectFilesRef.current) markHandled(f.path, f.content);
      markHandled(activeRef.current, latexRef.current);
      localPathsRef.current = new Set(contents.keys());
      remoteFilesRef.current((prev) => {
        const byPath = new Map(prev.map((f) => [f.path, f]));
        return [...contents].map(([path, content]) => ({
          ...(byPath.get(path) ?? { path }),
          content,
        }));
      });
      const active = contents.get(activeRef.current);
      if (active !== undefined) remoteActiveRef.current(active);
      setStatus("live");
      refreshCursors();
    });

    // Every change, whoever made it: report it to text listeners (pending edits follow it).
    files.observeDeep((events) => {
      if (!liveRef.current) return;
      for (const event of events) {
        if (event.target === files) {
          event.changes.keys.forEach((change, key) => {
            if (change.action === "delete") snapshotRef.current.delete(key);
            else snapshotRef.current.set(key, files.get(key)?.toString() ?? "");
          });
          continue;
        }
        const path = String(event.path[0] ?? "");
        if (!path) continue;
        const before = snapshotRef.current.get(path) ?? "";
        const after = files.get(path)?.toString() ?? "";
        snapshotRef.current.set(path, after);
        const delta = (event as Y.YTextEvent).delta as TextDelta;
        textListenersRef.current.forEach((listener) => listener(path, before, after, delta));
      }
      refreshCursors();
    });

    // Remote changes (and undo/redo, which are not LOCAL either).
    files.observeDeep((events, transaction) => {
      if (transaction.origin === LOCAL) return;
      const changed = new Set<string>();
      const removed = new Set<string>();
      let activeDelta: TextDelta | null = null;
      for (const event of events) {
        if (event.target === files) {
          event.changes.keys.forEach((change, key) => {
            if (change.action === "delete") removed.add(key);
            else changed.add(key);
          });
        } else {
          const path = String(event.path[0] ?? "");
          if (!path) continue;
          changed.add(path);
          if (path === activeRef.current) activeDelta = (event as Y.YTextEvent).delta as TextDelta;
        }
      }
      const gone = new Map([...removed].map((path) => [path, mirrorRef.current.get(path) ?? ""]));
      const fresh = new Map<string, string>();
      for (const path of removed) mirrorRef.current.delete(path);
      for (const path of changed) {
        const text = files.get(path)?.toString() ?? "";
        if (!mirrorRef.current.has(path)) fresh.set(path, text);
        mirrorRef.current.set(path, text);
        markHandled(path, text);
      }
      const active = activeRef.current;
      const composing = composingRef.current;
      remoteFilesRef.current((prev) => {
        const next = prev.filter((f) => !removed.has(f.path));
        for (const path of changed) {
          // The active file waits for the composition to end (its merge sets it).
          if (composing && path === active) continue;
          const content = mirrorRef.current.get(path) ?? "";
          const i = next.findIndex((f) => f.path === path);
          if (i >= 0) next[i] = { ...next[i], content };
          else next.push({ path, content });
        }
        return next;
      });
      if (gone.size) remoteMovesRef.current(matchMoves(gone, fresh));
      if (!changed.has(active)) return;
      if (composing) {
        // Changing the textarea now would break the word being composed: merge at the end.
        if (activeDelta) composing.deltas.push(activeDelta);
        return;
      }
      // Keep the caret where it was relative to the text around it.
      const ta = editorTextarea();
      const focused = ta !== null && document.activeElement === ta;
      const nextText = mirrorRef.current.get(active) ?? "";
      if (focused && activeDelta) {
        // Several updates can arrive before React renders: move the caret still waiting, if any.
        const waiting = pendingCaretRef.current;
        const from = waiting ?? { start: ta.selectionStart, end: ta.selectionEnd };
        pendingCaretRef.current = {
          text: nextText,
          start: transformPosition(from.start, activeDelta),
          end: transformPosition(from.end, activeDelta),
        };
      }
      remoteActiveRef.current(nextText);
    });

    const paper = doc.getMap<string>("paper");
    paper.observe((event, transaction) => {
      // What the map held before this tab came is already in the paper it loaded.
      if (transaction.origin === LOCAL || !liveRef.current) return;
      remotePaperRef.current({
        mainFile: event.keysChanged.has("mainFile") ? paper.get("mainFile") : undefined,
        images: event.keysChanged.has("images"),
      });
    });

    // Presence: who is here, in which file, and where their caret is.
    const awareness = provider.awareness;
    const refreshPeers = () => {
      const seen = new Map<string, CollabPeer>();
      awareness.getStates().forEach((raw, clientId) => {
        if (clientId === doc.clientID) return;
        const state = raw as AwarenessState;
        const u = state.user;
        if (!u?.id || seen.has(u.id)) return;
        seen.set(u.id, {
          userId: u.id,
          name: u.name || "?",
          color: colorFor(u.id),
          file: String(state.file ?? ""),
        });
      });
      setPeers([...seen.values()]);
      refreshCursors();
    };
    awareness.on("change", refreshPeers);

    return () => {
      awareness.off("change", refreshPeers);
      undoRef.current?.destroy();
      undoRef.current = null;
      provider.destroy();
      doc.destroy();
      docRef.current = null;
      providerRef.current = null;
      liveRef.current = false;
      composingRef.current = null;
      setPeers([]);
      setCursors([]);
      setStatus("off");
    };
  }, [
    enabled,
    paperId,
    activeRef,
    remoteActiveRef,
    remoteFilesRef,
    remoteMovesRef,
    remotePaperRef,
    projectFilesRef,
    latexRef,
    refreshCursors,
  ]);

  // Who I am and which file I am in.
  useEffect(() => {
    const provider = providerRef.current;
    if (!provider || !user) return;
    provider.awareness.setLocalStateField("user", {
      id: user.id,
      name: user.name,
      color: colorFor(user.id),
    });
    provider.awareness.setLocalStateField("file", activeFile);
    refreshCursors();
  }, [user, activeFile, status, refreshCursors]);

  // After React put remote text into the textarea, put the caret back where it belongs.
  useLayoutEffect(() => {
    const waiting = pendingCaretRef.current;
    if (!waiting || waiting.text !== latex) return;
    pendingCaretRef.current = null;
    const el = editorTextarea();
    if (el && document.activeElement === el && el.value === latex) {
      el.setSelectionRange(waiting.start, waiting.end);
    }
  }, [latex]);

  // My caret and selection, as relative positions (they stay right while others type).
  useEffect(() => {
    if (status !== "live") return;
    let frame = 0;
    const publish = () => {
      frame = 0;
      const doc = docRef.current;
      const provider = providerRef.current;
      const ta = editorTextarea();
      if (!doc || !provider || !ta || document.activeElement !== ta) return;
      const text = doc.getMap<Y.Text>("files").get(activeRef.current);
      if (!text || composingRef.current) return;
      const backward = ta.selectionDirection === "backward";
      const anchor = backward ? ta.selectionEnd : ta.selectionStart;
      const head = backward ? ta.selectionStart : ta.selectionEnd;
      provider.awareness.setLocalStateField("cursor", {
        file: activeRef.current,
        anchor: relativeJson(text, anchor, 0),
        head: relativeJson(text, head, 0),
      });
    };
    const schedule = (event?: Event) => {
      if (event && event.type !== "selectionchange" && !isEditorTextarea(event.target)) return;
      if (!frame) frame = requestAnimationFrame(publish);
    };
    const clear = (event: Event) => {
      if (isEditorTextarea(event.target))
        providerRef.current?.awareness.setLocalStateField("cursor", null);
    };
    document.addEventListener("selectionchange", schedule);
    for (const type of ["keyup", "mouseup", "input", "focus"]) {
      document.addEventListener(type, schedule, true);
    }
    document.addEventListener("blur", clear, true);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      document.removeEventListener("selectionchange", schedule);
      for (const type of ["keyup", "mouseup", "input", "focus"]) {
        document.removeEventListener(type, schedule, true);
      }
      document.removeEventListener("blur", clear, true);
    };
  }, [status, activeRef]);

  /** Typing in the active file: into the document right away (called from the change handler). */
  const applyLocalActive = useCallback(
    (next: string) => {
      const doc = docRef.current;
      const path = activeRef.current;
      if (!doc || !liveRef.current || !canWriteRef.current) return;
      if (composingRef.current) return; // merged when the composition ends
      const prev = mirrorRef.current.get(path) ?? "";
      if (prev === next) return;
      const files = doc.getMap<Y.Text>("files");
      doc.transact(() => {
        let text = files.get(path);
        if (!text) {
          text = new Y.Text();
          files.set(path, text);
        }
        applyEdit(text, prev, next);
      }, LOCAL);
      mirrorRef.current.set(path, next);
      markHandled(path, next);
    },
    [activeRef, canWriteRef],
  );
  const applyLocalActiveRef = useLatestRef(applyLocalActive);

  // Input-method composition (Vietnamese Telex/VNI, CJK…): push the word once it is composed.
  useEffect(() => {
    if (status !== "live") return;
    const start = (event: Event) => {
      if (!isEditorTextarea(event.target)) return;
      composingRef.current = { base: mirrorRef.current.get(activeRef.current) ?? "", deltas: [] };
    };
    const end = (event: Event) => {
      if (!isEditorTextarea(event.target)) return;
      const composing = composingRef.current;
      if (!composing) return;
      // Some browsers fire the last input after compositionend: read the textarea a tick later.
      window.setTimeout(() => {
        composingRef.current = null;
        const doc = docRef.current;
        const ta = editorTextarea();
        if (!doc || !ta || !liveRef.current) return;
        const path = activeRef.current;
        const value = ta.value;
        if (!composing.deltas.length) {
          applyLocalActiveRef.current(value);
          return;
        }
        // Others changed the file meanwhile: move the composed replace through their changes.
        const files = doc.getMap<Y.Text>("files");
        const text = files.get(path);
        const local = minimalEdit(composing.base, value);
        if (text && local && canWriteRef.current) {
          let from = local.index;
          let to = local.index + local.deleteCount;
          for (const delta of composing.deltas) {
            from = transformPosition(from, delta, "right");
            to = Math.max(from, transformPosition(to, delta, "left"));
          }
          doc.transact(() => {
            if (to > from) text.delete(from, to - from);
            if (local.insert) text.insert(from, local.insert);
          }, LOCAL);
          const caret = from + local.insert.length;
          pendingCaretRef.current = {
            text: files.get(path)?.toString() ?? "",
            start: caret,
            end: caret,
          };
        }
        const merged = files.get(path)?.toString() ?? "";
        mirrorRef.current.set(path, merged);
        markHandled(path, merged);
        remoteFilesRef.current((prev) =>
          prev.map((f) => (f.path === path ? { ...f, content: merged } : f)),
        );
        remoteActiveRef.current(merged);
      }, 0);
    };
    document.addEventListener("compositionstart", start, true);
    document.addEventListener("compositionend", end, true);
    return () => {
      document.removeEventListener("compositionstart", start, true);
      document.removeEventListener("compositionend", end, true);
    };
  }, [status, activeRef, canWriteRef, remoteActiveRef, remoteFilesRef, applyLocalActiveRef]);

  // Undo/redo of my own changes only, in the active file.
  useEffect(() => {
    const doc = docRef.current;
    undoRef.current?.destroy();
    undoRef.current = null;
    if (!doc || status !== "live") return;
    const text = doc.getMap<Y.Text>("files").get(activeFile);
    if (text) undoRef.current = new Y.UndoManager(text, { trackedOrigins: new Set([LOCAL]) });
  }, [activeFile, status]);

  // Other local changes: programmatic edits of the active file, other files, new and deleted files.
  useEffect(() => {
    const doc = docRef.current;
    if (!doc || status !== "live" || !canWrite) return;
    const files = doc.getMap<Y.Text>("files");
    const mirror = mirrorRef.current;
    const local = new Map(projectFiles.map((f) => [f.path, f.content]));
    local.set(activeFile, latex);
    doc.transact(() => {
      for (const [path, content] of local) {
        if (composingRef.current && path === activeFile) continue; // merged at compositionend
        const known = mirror.get(path);
        if (known === content || wasHandled(path, content)) continue;
        let text = files.get(path);
        if (!text) {
          text = new Y.Text();
          files.set(path, text);
        }
        applyEdit(text, known ?? text.toString(), content);
        mirror.set(path, content);
        markHandled(path, content);
      }
      // Deleted here: present at the last reconciliation, gone now. A path that only exists in the
      // document (a collaborator's new file this render has not seen yet) is left alone.
      for (const path of localPathsRef.current) {
        if (!local.has(path) && mirror.has(path)) {
          files.delete(path);
          mirror.delete(path);
        }
      }
    }, LOCAL);
    localPathsRef.current = new Set(local.keys());
  }, [latex, activeFile, projectFiles, status, canWrite]);

  /**
   * Files renamed, deleted or added here. A renamed file keeps the document's text, but as a new
   * text: what others type in it at that moment is lost, and comments find their passage by its
   * words.
   */
  const changeFiles = useCallback(
    (changes: FileChange[], added: ProjectFile[]) => {
      const doc = docRef.current;
      if (!doc || !liveRef.current || !canWriteRef.current) return;
      const files = doc.getMap<Y.Text>("files");
      const texts = new Map(added.map((file) => [file.path, file.content]));
      for (const { from, to } of changes) {
        const text = files.get(from);
        if (text && to) texts.set(to, text.toString());
      }
      doc.transact(() => {
        for (const { from } of changes) files.delete(from);
        for (const [path, content] of texts) files.set(path, new Y.Text(content));
      }, LOCAL);
      for (const { from } of changes) {
        mirrorRef.current.delete(from);
        localPathsRef.current.delete(from);
      }
      for (const [path, content] of texts) {
        mirrorRef.current.set(path, content);
        localPathsRef.current.add(path);
        markHandled(path, content);
      }
    },
    [canWriteRef],
  );

  /** Tells the others about a change that has reached the server (they fetch images from there). */
  const announce = useCallback(({ mainFile, images }: PaperChange) => {
    const doc = docRef.current;
    if (!doc || !liveRef.current) return;
    const paper = doc.getMap<string>("paper");
    doc.transact(() => {
      if (mainFile) paper.set("mainFile", mainFile);
      if (images) paper.set("images", `${doc.clientID}-${Date.now()}`); // any new value will do
    }, LOCAL);
  }, []);

  const undo = useCallback(() => undoRef.current?.undo(), []);
  const redo = useCallback(() => undoRef.current?.redo(), []);

  /** Listen to every change of every file (returns the unsubscribe). */
  const subscribeText = useCallback((listener: TextChangeListener) => {
    textListenersRef.current.add(listener);
    return () => {
      textListenersRef.current.delete(listener);
    };
  }, []);

  /** Called when someone adds, edits, resolves or deletes a comment on this paper. */
  const subscribeComments = useCallback((listener: () => void) => {
    commentListenersRef.current.add(listener);
    return () => {
      commentListenersRef.current.delete(listener);
    };
  }, []);

  /** Pin [start, end) of a file so it follows its text while people type; null when not live. */
  const anchorRange = useCallback((path: string, start: number, end: number) => {
    const text = docRef.current?.getMap<Y.Text>("files").get(path);
    if (!text || !liveRef.current) return null;
    return {
      start: JSON.stringify(relativeJson(text, start, 0)),
      // assoc -1: text typed right after the passage stays outside it.
      end: JSON.stringify(relativeJson(text, end, -1)),
    } satisfies CollabAnchor;
  }, []);

  /** Where a pinned passage is now; null when it cannot be found (not live, or deleted). */
  const resolveAnchor = useCallback((path: string, anchor: CollabAnchor) => {
    const doc = docRef.current;
    const text = doc?.getMap<Y.Text>("files").get(path);
    if (!doc || !text || !liveRef.current) return null;
    try {
      const start = absoluteIndex(doc, text, JSON.parse(anchor.start));
      const end = absoluteIndex(doc, text, JSON.parse(anchor.end));
      if (start === null || end === null) return null;
      return { start, end: Math.max(start, end) };
    } catch {
      return null;
    }
  }, []);

  return {
    status,
    live: status === "live",
    peers,
    cursors,
    applyLocalActive,
    changeFiles,
    announce,
    undo,
    redo,
    subscribeText,
    subscribeComments,
    anchorRange,
    resolveAnchor,
  };
}
