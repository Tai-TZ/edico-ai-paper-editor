import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { useLocale } from "@/components/locale-context";
import { CollabError } from "@/lib/api/collaboration-api";
import { ChangesExportError, downloadChangesCopy, type ChangesFormat } from "@/lib/api/export-api";
import {
  deleteSnapshot,
  fetchSnapshot,
  fetchSnapshots,
  renameSnapshot,
  saveSnapshot,
  type SnapshotDetail,
  type SnapshotSummary,
} from "@/lib/api/snapshots-api";
import { collabCopy } from "@/lib/collab-i18n";
import { historyCopy, type HistoryCopy } from "@/lib/history-i18n";
import { HighlightedLatexLine } from "@/lib/latex-syntax";
import { diffFile } from "@/lib/line-diff";
import { withChangedWords, type WordDiffLine } from "@/lib/word-diff";

type ProjectText = { path: string; content: string };

type Props = {
  paperId: string;
  /** The project's text files as they are now (read when comparing or restoring). */
  currentFiles: () => ProjectText[];
  /** Turn a version into pending edits; resolves once they are queued. */
  onRestore: (version: SnapshotDetail, label: string) => Promise<void>;
};

const quietButton =
  "rounded px-2 py-1 text-xs text-muted-foreground transition hover:bg-secondary hover:text-foreground disabled:opacity-50";
const primaryButton =
  "rounded bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50";

function when(iso: string | null, locale: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString(locale === "vi" ? "vi-VN" : "en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
}

function versionLabel(version: SnapshotSummary, copy: HistoryCopy, locale: string): string {
  const name = version.label ?? (version.kind === "auto" ? copy.automatic : copy.unnamed);
  return `${name}, ${when(version.created_at, locale)}`;
}

type FileChange =
  | {
      path: string;
      status: "changed";
      added: number;
      removed: number;
      hunks: WordDiffLine[][];
    }
  | { path: string; status: "onlyThen" | "onlyNow" };

function compareFiles(then: ProjectText[], now: ProjectText[]): FileChange[] {
  const nowByPath = new Map(now.map((f) => [f.path, f.content]));
  const thenPaths = new Set(then.map((f) => f.path));
  const out: FileChange[] = [];
  for (const file of then) {
    const current = nowByPath.get(file.path);
    if (current === undefined) out.push({ path: file.path, status: "onlyThen" });
    else if (current !== file.content) {
      const { hunks, ...counts } = diffFile(file.content, current);
      out.push({
        path: file.path,
        status: "changed",
        ...counts,
        hunks: hunks.map(({ lines }) => withChangedWords(lines)),
      });
    }
  }
  for (const file of now) {
    if (!thenPaths.has(file.path)) out.push({ path: file.path, status: "onlyNow" });
  }
  return out;
}

const SIGN = { same: "", del: "\u2212", ins: "+" };

function DiffRow({ line: { kind, text, words, oldNo, newNo } }: { line: WordDiffLine }) {
  const whole = [{ start: 0, end: text.length }];
  return (
    <div
      className={`flex gap-2 px-2 ${kind === "same" ? "text-muted-foreground" : `diff-${kind}`}`}
    >
      <span className="flex w-10 shrink-0 select-none justify-between text-muted-foreground">
        <span>{SIGN[kind]}</span>
        {kind === "del" ? oldNo : newNo}
      </span>
      <span className="min-w-0 whitespace-pre-wrap break-words">
        <HighlightedLatexLine
          text={text}
          marks={kind === "same" ? undefined : (words ?? whole)}
          markClass="diff-word"
        />
      </span>
    </div>
  );
}

function DiffView({ changes, copy }: { changes: FileChange[]; copy: HistoryCopy }) {
  if (!changes.length) return <p className="text-xs text-muted-foreground">{copy.noChanges}</p>;
  return (
    <div className="space-y-2">
      {changes.map((change) => (
        <div key={change.path} className="rounded border border-border/70">
          <p className="flex items-center justify-between gap-2 border-b border-border/60 bg-secondary/40 px-2 py-1 font-mono text-xs">
            <span className="truncate">{change.path}</span>
            <span className="shrink-0 text-muted-foreground">
              {change.status === "changed"
                ? copy.lines(change.added, change.removed)
                : change.status === "onlyThen"
                  ? copy.onlyInVersion
                  : copy.onlyNow}
            </span>
          </p>
          {change.status === "changed" ? (
            <div className="max-h-72 overflow-auto font-mono text-xs leading-relaxed">
              {change.hunks.map((lines, h) => (
                <div key={h} className={h ? "border-t border-dashed border-border/60" : ""}>
                  {lines.map((line, i) => (
                    <DiffRow key={i} line={line} />
                  ))}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** Download the saved paper marked up against `versionId` (latexdiff) as a PDF or .tex. */
function MarkedCopy({
  paperId,
  versionId,
  copy,
}: {
  paperId: string;
  versionId: string;
  copy: HistoryCopy;
}) {
  const [busy, setBusy] = useState<ChangesFormat | null>(null);
  const [error, setError] = useState<string | null>(null);

  const download = async (format: ChangesFormat) => {
    if (busy) return;
    setBusy(format);
    setError(null);
    try {
      const { blob, filename } = await downloadChangesCopy(paperId, versionId, format);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      const code = e instanceof ChangesExportError ? e.code : "unknown";
      setError(copy.markedErrors[code] ?? copy.markedErrors.unknown!);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-1 rounded border border-border/60 bg-secondary/30 p-2">
      <p className="text-xs font-medium text-foreground">{copy.markedTitle}</p>
      <p className="text-xs leading-relaxed text-muted-foreground">{copy.markedHint}</p>
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          className={primaryButton}
          disabled={busy !== null}
          onClick={() => void download("pdf")}
        >
          {busy === "pdf" ? copy.markedBusy : copy.markedPdf}
        </button>
        <button
          type="button"
          className={quietButton}
          disabled={busy !== null}
          onClick={() => void download("tex")}
        >
          {busy === "tex" ? copy.markedBusy : copy.markedTex}
        </button>
      </div>
      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Document history in Tools → Versions: save a named version, compare any version with the text
 * now, restore it as pending edits (Accept/Reject), name or delete versions.
 */
export function HistoryPanel({ paperId, currentFiles, onRestore }: Props) {
  const { locale } = useLocale();
  const copy = historyCopy(locale);
  const errors = collabCopy(locale).errors;
  const [versions, setVersions] = useState<SnapshotSummary[]>([]);
  const [canSave, setCanSave] = useState(false);
  const [canDelete, setCanDelete] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [comparing, setComparing] = useState<SnapshotDetail | null>(null);

  const fail = useCallback(
    (e: unknown) => toast.error(e instanceof CollabError ? errors[e.code] : copy.failed),
    [errors, copy.failed],
  );

  const load = useCallback(async () => {
    try {
      const data = await fetchSnapshots(paperId);
      setVersions(data.snapshots);
      setCanSave(data.can_save);
      setCanDelete(data.can_delete);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }, [paperId]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await saveSnapshot(paperId, name.trim() || null);
      setName("");
      toast.success(copy.saved);
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const open = async (version: SnapshotSummary) => {
    if (comparing?.id === version.id) {
      setComparing(null);
      return;
    }
    try {
      setComparing(await fetchSnapshot(paperId, version.id));
    } catch (e) {
      fail(e);
    }
  };

  const restore = async (version: SnapshotSummary) => {
    if (busy) return;
    setBusy(true);
    try {
      const detail =
        comparing?.id === version.id ? comparing : await fetchSnapshot(paperId, version.id);
      await onRestore(detail, versionLabel(version, copy, locale));
      setComparing(null);
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const rename = async (version: SnapshotSummary) => {
    const label = window.prompt(copy.renamePrompt, version.label ?? "");
    if (label === null) return;
    try {
      await renameSnapshot(paperId, version.id, label.trim() || null);
      await load();
    } catch (e) {
      fail(e);
    }
  };

  const remove = async (version: SnapshotSummary) => {
    if (!window.confirm(copy.confirmDelete)) return;
    try {
      await deleteSnapshot(paperId, version.id);
      if (comparing?.id === version.id) setComparing(null);
      await load();
    } catch (e) {
      fail(e);
    }
  };

  // Recomputed when another version is opened; the current text is read at that moment.
  const changes = useMemo(
    () => (comparing ? compareFiles(comparing.files, currentFiles()) : []),
    [comparing, currentFiles],
  );

  return (
    <section aria-labelledby="history-title" className="space-y-3">
      <h2 id="history-title" className="tools-section-title">
        {copy.title}
      </h2>
      <p className="text-xs leading-relaxed text-muted-foreground">{copy.intro}</p>
      {canSave ? (
        <form
          className="flex gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <input
            className="min-w-0 flex-1 rounded border border-border/60 bg-card px-2 py-1 text-xs"
            value={name}
            maxLength={200}
            placeholder={copy.namePlaceholder}
            aria-label={copy.namePlaceholder}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className={primaryButton} disabled={busy}>
            {busy ? copy.saving : copy.save}
          </button>
        </form>
      ) : (
        <p className="text-xs text-muted-foreground">{copy.readOnly}</p>
      )}
      {loadFailed ? (
        <p className="text-xs text-destructive" role="alert">
          {copy.failed}
        </p>
      ) : null}
      {!versions.length && !loadFailed ? (
        <p className="text-xs text-muted-foreground">{copy.empty}</p>
      ) : null}
      <ul className="space-y-1.5">
        {versions.map((version) => {
          const open_ = comparing?.id === version.id;
          return (
            <li
              key={version.id}
              className={`space-y-1.5 rounded border bg-card p-2 ${open_ ? "border-primary/60" : "border-border/70"}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 text-xs">
                  <p
                    className="truncate font-medium text-foreground"
                    title={version.kind === "auto" ? copy.autoHint : undefined}
                  >
                    {version.label ?? (version.kind === "auto" ? copy.automatic : copy.unnamed)}
                  </p>
                  <p className="truncate text-muted-foreground">
                    {when(version.created_at, locale)}
                    {version.author?.name ? `, ${copy.by(version.author.name)}` : ""}
                    {`, ${copy.files(version.file_count)}`}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                <button type="button" className={quietButton} onClick={() => void open(version)}>
                  {open_ ? copy.hideCompare : copy.compare}
                </button>
                {canSave ? (
                  <>
                    <button
                      type="button"
                      className={quietButton}
                      disabled={busy}
                      title={copy.restoreTitle}
                      onClick={() => void restore(version)}
                    >
                      {copy.restore}
                    </button>
                    <button
                      type="button"
                      className={quietButton}
                      onClick={() => void rename(version)}
                    >
                      {copy.rename}
                    </button>
                  </>
                ) : null}
                {canDelete ? (
                  <button
                    type="button"
                    className={quietButton}
                    onClick={() => void remove(version)}
                  >
                    {copy.delete}
                  </button>
                ) : null}
              </div>
              {open_ ? (
                <div className="space-y-1.5 pt-1">
                  <p className="text-xs text-muted-foreground">
                    {copy.comparingWith(versionLabel(version, copy, locale))}
                  </p>
                  <DiffView changes={changes} copy={copy} />
                  {changes.length ? (
                    <MarkedCopy paperId={paperId} versionId={version.id} copy={copy} />
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
