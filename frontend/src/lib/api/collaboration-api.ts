import { resolveApiBase } from "./base-url";
import { mapApiHttpError, signInAgainMessage } from "./api-errors";
import { getAccessToken, logoutUser } from "@/lib/auth-store";
import type { PaperRole } from "@/lib/project-store";

const API_BASE = resolveApiBase();

export type CollaboratorRole = Exclude<PaperRole, "owner">;

export type CollaboratorsResponse = {
  owner: { user_id: string; name: string; email: string };
  collaborators: {
    user_id: string;
    name: string;
    email: string;
    role: CollaboratorRole;
    since: string;
  }[];
  invites: { id: string; email: string; role: CollaboratorRole; expires_at: string }[];
  limit: number;
  your_role: PaperRole;
};

export type InviteDetails = {
  paper_title: string;
  inviter: string;
  role: CollaboratorRole;
  email_matches: boolean;
  expires_at: string;
};

/** Error codes the collaboration endpoints answer with, shown with their own copy. */
export const COLLAB_ERROR_CODES = [
  "cannot_invite_owner",
  "already_collaborator",
  "collaborator_limit",
  "invite_rate_limited",
  "invite_not_found",
  "invite_used",
  "invite_expired",
  "invite_email_mismatch",
  "only_owner_can_remove",
  "collaborator_not_found",
  // Comments (Phase C)
  "empty_comment",
  "comment_too_long",
  "too_many_comments",
  "reply_to_reply",
  "comment_not_found",
  "not_your_comment",
  "cannot_resolve",
  "invalid_file",
  "anchor_too_long",
  // Suggested edits
  "suggestion_on_reply",
  "suggestion_needs_passage",
  "suggestion_too_long",
  "suggestion_unchanged",
  "not_a_suggestion",
  // Document history
  "snapshot_not_found",
  "snapshot_too_large",
  "too_many_snapshots",
  "label_too_long",
] as const;

export type CollabErrorCode = (typeof COLLAB_ERROR_CODES)[number];

export class CollabError extends Error {
  constructor(
    readonly code: CollabErrorCode,
    readonly status: number,
  ) {
    super(code);
    this.name = "CollabError";
  }
}

export async function collabFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAccessToken();
  if (!token) throw new Error(signInAgainMessage());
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
  } catch (error) {
    throw new Error("NETWORK_ERROR", { cause: error });
  }
  if (res.status === 401) logoutUser();
  if (res.status === 204) return undefined as T;
  if (!res.ok) {
    let detail: unknown = res.statusText;
    try {
      detail = ((await res.json()) as { detail?: unknown }).detail ?? detail;
    } catch {
      /* ignore */
    }
    if (typeof detail === "string" && (COLLAB_ERROR_CODES as readonly string[]).includes(detail)) {
      throw new CollabError(detail as CollabErrorCode, res.status);
    }
    throw new Error(mapApiHttpError(res.status, detail));
  }
  return (await res.json()) as T;
}

const base = (paperId: string) => `/papers/${encodeURIComponent(paperId)}/collaborators`;

export function fetchCollaborators(paperId: string): Promise<CollaboratorsResponse> {
  return collabFetch(base(paperId));
}

export function inviteCollaborator(
  paperId: string,
  email: string,
  role: CollaboratorRole,
): Promise<{ id: string; delivered: boolean; dev_invite_url: string | null }> {
  return collabFetch(`${base(paperId)}/invites`, {
    method: "POST",
    body: JSON.stringify({ email, role }),
  });
}

export function revokeInvite(paperId: string, inviteId: string): Promise<void> {
  return collabFetch(`${base(paperId)}/invites/${encodeURIComponent(inviteId)}`, {
    method: "DELETE",
  });
}

export function changeCollaboratorRole(
  paperId: string,
  userId: string,
  role: CollaboratorRole,
): Promise<void> {
  return collabFetch(`${base(paperId)}/${encodeURIComponent(userId)}`, {
    method: "PATCH",
    body: JSON.stringify({ role }),
  });
}

export function removeCollaborator(paperId: string, userId: string): Promise<void> {
  return collabFetch(`${base(paperId)}/${encodeURIComponent(userId)}`, { method: "DELETE" });
}

export function fetchInvite(token: string): Promise<InviteDetails> {
  return collabFetch(`/invites/${encodeURIComponent(token)}`);
}

export function acceptInvite(token: string): Promise<{ paper_id: string }> {
  return collabFetch(`/invites/${encodeURIComponent(token)}/accept`, { method: "POST" });
}
