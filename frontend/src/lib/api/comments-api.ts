import { collabFetch } from "./collaboration-api";

/** A comment on a passage of a shared paper (collaboration Phase C). */
export type PaperComment = {
  id: string;
  parent_id: string | null;
  file: string;
  /** Yjs relative positions (serialised) pinning the passage while people type. */
  anchor_start: string | null;
  anchor_end: string | null;
  /** The passage when the comment was made. */
  quote: string;
  body: string;
  /** Suggested replacement for `quote` ("" = delete it); null on a plain comment. */
  suggestion: string | null;
  resolved: boolean;
  author: { id: string; name: string } | null;
  created_at: string | null;
  updated_at: string | null;
  can_edit: boolean;
  can_delete: boolean;
  can_resolve: boolean;
};

export type CommentThread = PaperComment & { replies: PaperComment[] };

export type CommentsResponse = { comments: CommentThread[]; can_comment: boolean };

export type NewComment = {
  body: string;
  file?: string;
  anchor_start?: string | null;
  anchor_end?: string | null;
  quote?: string;
  parent_id?: string;
  suggestion?: string;
  /** Ids of the people the comment mentions; each gets an e-mail. */
  mentions?: string[];
};

const base = (paperId: string) => `/papers/${encodeURIComponent(paperId)}/comments`;

export function fetchComments(paperId: string): Promise<CommentsResponse> {
  return collabFetch(base(paperId));
}

export function createComment(paperId: string, comment: NewComment): Promise<PaperComment> {
  return collabFetch(base(paperId), { method: "POST", body: JSON.stringify(comment) });
}

/** After a rename: the comments of a file follow it to its new name. */
export function moveComments(paperId: string, moves: { old: string; new: string }[]) {
  return collabFetch<void>(`${base(paperId)}/move`, {
    method: "POST",
    body: JSON.stringify({ moves }),
  });
}

export function updateComment(
  paperId: string,
  commentId: string,
  change: { body?: string; suggestion?: string; resolved?: boolean },
): Promise<PaperComment> {
  return collabFetch(`${base(paperId)}/${encodeURIComponent(commentId)}`, {
    method: "PATCH",
    body: JSON.stringify(change),
  });
}

export function deleteComment(paperId: string, commentId: string): Promise<void> {
  return collabFetch(`${base(paperId)}/${encodeURIComponent(commentId)}`, { method: "DELETE" });
}
