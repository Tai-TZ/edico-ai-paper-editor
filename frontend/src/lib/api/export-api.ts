import { mapApiHttpErrorFromResponse } from "./api-errors";
import { resolveApiBase } from "./base-url";
import { getAccessToken, logoutUser } from "@/lib/auth-store";
import type { UiLanguage } from "@/lib/locale-store";

const API_BASE = resolveApiBase();

export type WordExportStyle = "ieee" | "apa" | "vancouver";

export type WordExport = { blob: Blob; filename: string; warnings: string[] };

function filenameFrom(disposition: string | null, fallback = "paper-review.docx"): string {
  const star = /filename\*=UTF-8''([^;]{1,300})/i.exec(disposition ?? "");
  if (star) {
    try {
      return decodeURIComponent(star[1]!);
    } catch {
      // fall through to the plain name
    }
  }
  return fallback;
}

function warningsFrom(header: string | null): string[] {
  if (!header) return [];
  try {
    const parsed: unknown = JSON.parse(decodeURIComponent(header));
    return Array.isArray(parsed) ? parsed.filter((w): w is string => typeof w === "string") : [];
  } catch {
    return [];
  }
}

/** The saved paper as a Word review copy (references in `style`), with what could not be carried over. */
export async function downloadWordExport(
  paperId: string,
  style: WordExportStyle,
  locale?: UiLanguage,
): Promise<WordExport> {
  const token = getAccessToken();
  let res: Response;
  try {
    res = await fetch(
      `${API_BASE}/papers/${encodeURIComponent(paperId)}/export/docx?style=${style}`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {} },
    );
  } catch (error) {
    throw new Error("NETWORK_ERROR", { cause: error });
  }
  if (res.status === 401) logoutUser();
  if (!res.ok) throw new Error(await mapApiHttpErrorFromResponse(res, locale));
  return {
    blob: await res.blob(),
    filename: filenameFrom(res.headers.get("Content-Disposition")),
    warnings: warningsFrom(res.headers.get("X-Export-Warnings")),
  };
}

export type ChangesFormat = "pdf" | "tex";

/** Why a marked-up copy could not be made: a code from the server, or "network" / "unknown". */
export class ChangesExportError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "ChangesExportError";
  }
}

/**
 * The saved paper marked up against a version (latexdiff): deletions struck out, additions
 * underlined. The "changes highlighted" copy journals ask for with a revision.
 */
export async function downloadChangesCopy(
  paperId: string,
  snapshotId: string,
  format: ChangesFormat,
): Promise<{ blob: Blob; filename: string }> {
  const token = getAccessToken();
  let res: Response;
  try {
    res = await fetch(
      `${API_BASE}/papers/${encodeURIComponent(paperId)}/snapshots/${encodeURIComponent(snapshotId)}/changes?format=${format}`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {} },
    );
  } catch {
    throw new ChangesExportError("network");
  }
  if (res.status === 401) logoutUser();
  if (!res.ok) {
    let code = "unknown";
    try {
      const detail: unknown = ((await res.json()) as { detail?: unknown }).detail;
      if (typeof detail === "string" && /^[a-z_]{1,40}$/.test(detail)) code = detail;
    } catch {
      /* not JSON */
    }
    throw new ChangesExportError(code);
  }
  return {
    blob: await res.blob(),
    filename: filenameFrom(res.headers.get("Content-Disposition"), `paper-changes.${format}`),
  };
}
