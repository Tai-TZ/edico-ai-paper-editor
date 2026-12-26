import { useId, useRef, useState, type FormEvent } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLocale } from "@/components/locale-context";
import { visibleLatexTextarea } from "@/features/editor/lib/visible-textarea";
import type { ProjectFileActions } from "@/features/editor/state/useFileActions";
import { changesUnder, checkMove, checkNewFile } from "@/lib/project-file-changes";
import { projectFilesCopy } from "@/lib/project-files-i18n";
import { isBibFile, isTexFile } from "@/lib/project-store";

/** What the writer asked for in the file tree. */
export type FileRequest =
  | { kind: "create"; folder: string }
  | { kind: "rename" | "delete"; path: string; isFolder: boolean };

type ProjectFileDialogsProps = {
  request: FileRequest;
  onClose: () => void;
  actions: ProjectFileActions;
  mainFile: string;
  /** Every file and image of the project. */
  paths: string[];
};

/** Mounted for one request at a time, so that every dialog starts afresh. */
export function ProjectFileDialogs(props: ProjectFileDialogsProps) {
  const { request, onClose, actions, paths } = props;
  const { locale } = useLocale();
  const t = projectFilesCopy(locale);
  if (request.kind !== "delete") return <FileNameDialog {...props} request={request} />;

  const { path, isFolder } = request;
  const deleted = changesUnder(paths, path, null).map((change) => change.from);
  const isText = (name: string) => isTexFile(name) || isBibFile(name);
  const usedIn = actions.usedIn(path);
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={isFolder ? t.deleteFolder(path, deleted.length) : t.deleteFile(path)}
      description={[
        usedIn.length ? t.stillUsed(usedIn) : "",
        deleted.some(isText) ? t.deletedText : "",
        deleted.every(isText) ? "" : t.deletedImages,
      ]
        .filter(Boolean)
        .join(" ")}
      confirmLabel={t.delete}
      cancelLabel={t.dialog.cancel}
      destructive
      onConfirm={() => actions.remove(path)}
    />
  );
}

function FileNameDialog({
  request,
  onClose,
  actions,
  mainFile,
  paths,
}: ProjectFileDialogsProps & { request: Exclude<FileRequest, { kind: "delete" }> }) {
  const { locale } = useLocale();
  const t = projectFilesCopy(locale).dialog;
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const isNew = request.kind === "create";
  const [name, setName] = useState(
    isNew ? (request.folder ? `${request.folder}/` : "") : request.path,
  );
  const [error, setError] = useState("");
  const created = useRef(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const checked = isNew
      ? checkNewFile(name, paths)
      : checkMove(name, request.path, { isFolder: request.isFolder, mainFile, paths });
    if (checked.problem) {
      setError(t.problems[checked.problem]);
      inputRef.current?.focus();
      return;
    }
    created.current = isNew;
    onClose();
    if (isNew) actions.create(checked.path);
    else if (checked.path !== request.path) actions.move(request.path, checked.path);
  };

  /** Ready to type: over the name, without its folder and its ending. */
  const selectName = (event: Event) => {
    event.preventDefault();
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    const start = name.lastIndexOf("/") + 1;
    const dot = isNew || request.isFolder ? -1 : name.lastIndexOf(".");
    input.setSelectionRange(start, dot > start ? dot : name.length);
  };

  /** A new file is there to write in. */
  const focusEditor = (event: Event) => {
    if (!created.current) return;
    event.preventDefault();
    visibleLatexTextarea()?.focus();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-w-md"
        onOpenAutoFocus={selectName}
        onCloseAutoFocus={focusEditor}
      >
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle className="font-serif-display">
              {isNew ? t.newTitle : t.renameTitle(request.path)}
            </DialogTitle>
            <DialogDescription id={`${id}-hint`}>
              {isNew ? t.newHint : t.renameHint}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <label htmlFor={id} className="text-sm font-medium">
              {t.name}
            </label>
            <input
              id={id}
              ref={inputRef}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError("");
              }}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `${id}-error` : `${id}-hint`}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive sm:text-sm"
            />
            <p id={`${id}-error`} role="alert" className="min-h-5 text-sm text-destructive">
              {error}
            </p>
          </div>
          <DialogFooter className="gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-md border border-input px-4 text-sm font-medium transition hover:bg-secondary"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"
            >
              {isNew ? t.create : t.save}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
