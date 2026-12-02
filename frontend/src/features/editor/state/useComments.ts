import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { CollabError, fetchCollaborators } from "@/lib/api/collaboration-api";
import { getSession } from "@/lib/auth-store";
import type { Member } from "@/lib/mentions";
import {
  createComment,
  deleteComment,
  fetchComments,
  updateComment,
  type CommentThread,
} from "@/lib/api/comments-api";
import type { CollabCopy } from "@/lib/collab-i18n";
import type { EditorMark } from "@/lib/editor-marks";

import type { CollabAnchor } from "./useCollabSync";

/** The passage a new comment is about. */
export type CommentDraft = { file: string; start: number; end: number; quote: string };

export type CommentRange = { start: number; end: number } | null;

const COMMENT_COLOR = "#d97706";
const ACTIVE_COLOR = "#dc2626";

type Options = {
  paperId: string | undefined;
  /** The paper is shared (comments exist only on shared papers). */
  enabled: boolean;
  live: boolean;
  activeFile: string;
  /** The active file's text. */
  latex: string;
  copy: CollabCopy;
  subscribeComments: (listener: () => void) => () => void;
  anchorRange: (path: string, start: number, end: number) => CollabAnchor | null;
  resolveAnchor: (path: string, anchor: CollabAnchor) => { start: number; end: number } | null;
};

/**
 * Comments on passages of a shared paper (collaboration Phase C, design §8): the list (refreshed
 * when the room says comments changed), where each thread's passage is now in the active file,
 * and the editor marks for them.
 */
export function useComments({
  paperId,
  enabled,
  live,
  activeFile,
  latex,
  copy,
  subscribeComments,
  anchorRange,
  resolveAnchor,
}: Options) {
  const [threads, setThreads] = useState<CommentThread[]>([]);
  const [canComment, setCanComment] = useState(false);
  const [error, setError] = useState(false);
  const [draft, setDraft] = useState<CommentDraft | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const loadSeq = useRef(0);
  const [people, setPeople] = useState<Member[]>([]);

  // The people on the paper, for "@" mentions and highlighting them (refreshed with comments).
  const loadPeople = useCallback(async () => {
    if (!paperId || !enabled) return;
    try {
      const data = await fetchCollaborators(paperId);
      setPeople([
        { id: data.owner.user_id, name: data.owner.name },
        ...data.collaborators.map((c) => ({ id: c.user_id, name: c.name })),
      ]);
    } catch {
      // Mentions are a convenience: without the list the composer works as plain text.
    }
  }, [paperId, enabled]);

  const load = useCallback(async () => {
    if (!paperId || !enabled) return;
    const seq = ++loadSeq.current;
    try {
      const data = await fetchComments(paperId);
      if (seq !== loadSeq.current) return;
      setThreads(data.comments);
      setCanComment(data.can_comment);
      setError(false);
    } catch {
      if (seq === loadSeq.current) setError(true);
    }
  }, [paperId, enabled]);

  // Load on open, and again whenever the room connects: changes made while disconnected were not
  // announced.
  useEffect(() => {
    if (!enabled) {
      setThreads([]);
      setCanComment(false);
      setDraft(null);
      return;
    }
    void load();
    void loadPeople();
  }, [enabled, live, load, loadPeople]);

  // Someone changed a comment: fetch again (coalesced, several may change at once).
  useEffect(() => {
    if (!enabled) return;
    let timer = 0;
    const unsubscribe = subscribeComments(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void load(), 150);
    });
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [enabled, subscribeComments, load]);

  const fail = useCallback(
    (e: unknown) => {
      toast.error(e instanceof CollabError ? copy.errors[e.code] : copy.comments.failed);
    },
    [copy],
  );

  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      if (!paperId) return false;
      try {
        await action();
        await load();
        return true;
      } catch (e) {
        fail(e);
        return false;
      }
    },
    [paperId, load, fail],
  );

  /** Post the draft; with `suggestion` it proposes that text for the quoted passage. */
  const post = useCallback(
    async (body: string, suggestion?: string, mentions: string[] = []) => {
      if (!draft || !paperId) return false;
      const anchor = anchorRange(draft.file, draft.start, draft.end);
      const ok = await run(() =>
        createComment(paperId, {
          body,
          file: draft.file,
          anchor_start: anchor?.start ?? null,
          anchor_end: anchor?.end ?? null,
          quote: draft.quote.slice(0, 2000),
          ...(suggestion !== undefined ? { suggestion } : {}),
          ...(mentions.length ? { mentions } : {}),
        }),
      );
      if (ok) setDraft(null);
      return ok;
    },
    [draft, paperId, anchorRange, run],
  );

  const reply = useCallback(
    (threadId: string, body: string, mentions: string[] = []) =>
      run(() =>
        createComment(paperId!, {
          body,
          parent_id: threadId,
          ...(mentions.length ? { mentions } : {}),
        }),
      ),
    [paperId, run],
  );
  const edit = useCallback(
    (id: string, body: string) => run(() => updateComment(paperId!, id, { body })),
    [paperId, run],
  );
  const setResolved = useCallback(
    (id: string, resolved: boolean) => run(() => updateComment(paperId!, id, { resolved })),
    [paperId, run],
  );
  const remove = useCallback(
    (id: string) => run(() => deleteComment(paperId!, id)),
    [paperId, run],
  );

  /** Where each thread of the active file is now: its anchors when live, else its quote. */
  const ranges = useMemo(() => {
    const out = new Map<string, CommentRange>();
    for (const thread of threads) {
      if (thread.file !== activeFile) continue;
      let range: CommentRange = null;
      if (live && thread.anchor_start && thread.anchor_end) {
        range = resolveAnchor(thread.file, { start: thread.anchor_start, end: thread.anchor_end });
        if (range && range.end === range.start) range = null; // the passage was deleted
      }
      if (!range && thread.quote && !(live && thread.anchor_start)) {
        const at = latex.indexOf(thread.quote);
        if (at >= 0) range = { start: at, end: at + thread.quote.length };
      }
      out.set(thread.id, range);
    }
    return out;
    // `latex` stands in for the document: anchors resolve to new places after every change.
  }, [threads, activeFile, live, latex, resolveAnchor]);

  const marks = useMemo<EditorMark[]>(() => {
    const out: EditorMark[] = [];
    for (const thread of threads) {
      const range = ranges.get(thread.id);
      if (!range || (thread.resolved && thread.id !== focusedId)) continue;
      out.push({
        key: `comment:${thread.id}`,
        kind: "comment",
        start: range.start,
        end: range.end,
        color: thread.id === focusedId ? ACTIVE_COLOR : COMMENT_COLOR,
      });
    }
    return out;
  }, [threads, ranges, focusedId]);

  const openCount = useMemo(() => threads.filter((t) => !t.resolved).length, [threads]);
  const selfId = getSession()?.id;
  const members = useMemo(
    () => people.filter((p) => p.id !== selfId && p.name.trim()),
    [people, selfId],
  );
  const memberNames = useMemo(() => people.map((p) => p.name).filter(Boolean), [people]);

  return {
    threads,
    members,
    memberNames,
    canComment,
    error,
    draft,
    setDraft,
    focusedId,
    setFocusedId,
    ranges,
    marks,
    openCount,
    post,
    reply,
    edit,
    setResolved,
    remove,
    reload: load,
  };
}
