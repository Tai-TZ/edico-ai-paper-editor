import { useCallback, useEffect, useRef, useState } from "react";
import { WebsocketProvider } from "y-websocket";
import * as Y from "yjs";

import { resolveWsBase } from "@/lib/api/ws-base";
import { getAccessToken } from "@/lib/auth-store";
import { minimalEdit, transformPosition, type TextDelta } from "@/lib/collab/text-diff";
import { contentFingerprint } from "@/lib/pending-edit-utils";
import type { ProjectFile } from "@/lib/project-store";
import { useLatestRef } from "@/lib/use-latest-ref";

/**
 * Live editing of a shared paper (collaboration Phase B, design §6).
 *
 * One Y.Doc per paper with a `files` map of Y.Text, synced through `WS /ws/collab/{paperId}`
 * (y-websocket protocol; the server keeps the document, drops writes from read-only roles, and
 * writes the text back into the paper). This hook keeps the editor's state and the document
 * equal in both directions:
 *
 * - typing in the active file goes to the document synchronously, inside the change handler
 *   (`applyLocalActive`), as the smallest replace between the old and new text;
 * - other local changes (Accept of an AI edit, a new or deleted file) are pushed by an effect;
 *   it skips values it already handled, so a render that started before a remote change can
 *   never push stale text over it;
 * - remote changes update the editor, keeping your caret where it was relative to the text.
 */

const LOCAL = { origin: "edico-local" };
const DENIED_CODES = new Set([4401, 4403, 4404]);
const COLORS = ["#2563eb", "#db2777", "#059669", "#d97706", "#7c3aed", "#0891b2", "#dc2626"];
const HANDLED_MAX = 64;

export type CollabStatus = "off" | "connecting" | "live" | "offline" | "denied";

export type CollabPeer = { userId: string; name: string; color: string; file: string };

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
}: Options) {
  const [status, setStatus] = useState<CollabStatus>("off");
  const [peers, setPeers] = useState<CollabPeer[]>([]);
  const docRef = useRef<Y.Doc | null>(null);
  const providerRef = useRef<WebsocketProvider | null>(null);
  const undoRef = useRef<Y.UndoManager | null>(null);
  // What the document holds for each file, as this tab last saw it.
  const mirrorRef = useRef(new Map<string, string>());
  // Fingerprints of values already reconciled, per path (see the module comment).
  const handledRef = useRef(new Map<string, string[]>());
  const liveRef = useRef(false);
  const activeRef = useLatestRef(activeFile);
  const canWriteRef = useLatestRef(canWrite);
  const remoteFilesRef = useLatestRef(onRemoteFiles);
  const remoteActiveRef = useLatestRef(onRemoteActive);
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
    docRef.current = doc;
    providerRef.current = provider;
    mirrorRef.current = new Map();
    handledRef.current = new Map();
    liveRef.current = false;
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
      for (const path of removed) mirrorRef.current.delete(path);
      for (const path of changed) {
        const text = files.get(path)?.toString() ?? "";
        mirrorRef.current.set(path, text);
        markHandled(path, text);
      }
      remoteFilesRef.current((prev) => {
        const next = prev.filter((f) => !removed.has(f.path));
        for (const path of changed) {
          const content = mirrorRef.current.get(path) ?? "";
          const i = next.findIndex((f) => f.path === path);
          if (i >= 0) next[i] = { ...next[i], content };
          else next.push({ path, content });
        }
        return next;
      });
      const active = activeRef.current;
      if (changed.has(active)) {
        // Keep the caret where it was relative to the text around it.
        const ta = editorTextarea();
        const focused = ta !== null && document.activeElement === ta;
        const selection = focused && activeDelta ? [ta.selectionStart, ta.selectionEnd] : null;
        remoteActiveRef.current(mirrorRef.current.get(active) ?? "");
        if (selection && activeDelta) {
          const delta = activeDelta;
          const start = transformPosition(selection[0], delta);
          const end = transformPosition(selection[1], delta);
          requestAnimationFrame(() => {
            const el = editorTextarea();
            if (el && document.activeElement === el) el.setSelectionRange(start, end);
          });
        }
      }
    });

    // Presence: who is here and in which file (cursors come in Phase C).
    const awareness = provider.awareness;
    const refreshPeers = () => {
      const seen = new Map<string, CollabPeer>();
      awareness.getStates().forEach((state, clientId) => {
        if (clientId === doc.clientID) return;
        const u = (state as { user?: { id?: string; name?: string }; file?: string }).user;
        if (!u?.id || seen.has(u.id)) return;
        seen.set(u.id, {
          userId: u.id,
          name: u.name || "?",
          color: colorFor(u.id),
          file: String((state as { file?: string }).file ?? ""),
        });
      });
      setPeers([...seen.values()]);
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
      setPeers([]);
      setStatus("off");
    };
  }, [enabled, paperId, activeRef, remoteActiveRef, remoteFilesRef, projectFilesRef, latexRef]);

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
  }, [user, activeFile, status]);

  // Undo/redo of my own changes only, in the active file.
  useEffect(() => {
    const doc = docRef.current;
    undoRef.current?.destroy();
    undoRef.current = null;
    if (!doc || status !== "live") return;
    const text = doc.getMap<Y.Text>("files").get(activeFile);
    if (text) undoRef.current = new Y.UndoManager(text, { trackedOrigins: new Set([LOCAL]) });
  }, [activeFile, status]);

  /** Typing in the active file: into the document right away (called from the change handler). */
  const applyLocalActive = useCallback(
    (next: string) => {
      const doc = docRef.current;
      const path = activeRef.current;
      if (!doc || !liveRef.current || !canWriteRef.current) return;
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

  const undo = useCallback(() => undoRef.current?.undo(), []);
  const redo = useCallback(() => undoRef.current?.redo(), []);

  return { status, live: status === "live", peers, applyLocalActive, undo, redo };
}
