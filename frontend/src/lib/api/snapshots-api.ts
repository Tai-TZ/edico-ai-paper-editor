import { collabFetch } from "./collaboration-api";

/** A saved version of the paper's text files (document history). */
export type SnapshotSummary = {
  id: string;
  label: string | null;
  /** "manual": saved and named by someone; "auto": kept before an editing spell. */
  kind: "manual" | "auto";
  author: { id: string; name: string | null } | null;
  main_file: string;
  file_count: number;
  size_bytes: number;
  created_at: string | null;
};

export type SnapshotDetail = SnapshotSummary & { files: { path: string; content: string }[] };

export type SnapshotsResponse = {
  snapshots: SnapshotSummary[];
  can_save: boolean;
  can_delete: boolean;
};

const base = (paperId: string) => `/papers/${encodeURIComponent(paperId)}/snapshots`;

export function fetchSnapshots(paperId: string): Promise<SnapshotsResponse> {
  return collabFetch(base(paperId));
}

export function fetchSnapshot(paperId: string, snapshotId: string): Promise<SnapshotDetail> {
  return collabFetch(`${base(paperId)}/${encodeURIComponent(snapshotId)}`);
}

export function saveSnapshot(paperId: string, label: string | null): Promise<SnapshotSummary> {
  return collabFetch(base(paperId), { method: "POST", body: JSON.stringify({ label }) });
}

export function renameSnapshot(
  paperId: string,
  snapshotId: string,
  label: string | null,
): Promise<SnapshotSummary> {
  return collabFetch(`${base(paperId)}/${encodeURIComponent(snapshotId)}`, {
    method: "PATCH",
    body: JSON.stringify({ label }),
  });
}

export function deleteSnapshot(paperId: string, snapshotId: string): Promise<void> {
  return collabFetch(`${base(paperId)}/${encodeURIComponent(snapshotId)}`, { method: "DELETE" });
}
