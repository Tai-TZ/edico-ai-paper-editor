import { useMemo, useRef } from "react";
import { toast } from "sonner";

import { moveComments } from "@/lib/api/comments-api";
import { droppedFiles } from "@/lib/figure-files";
import { figuresCopy } from "@/lib/figures-i18n";
import {
  canBeMainFile,
  changesUnder,
  followFiles,
  followPath,
  updateMentions,
  updateMentionsInTurn,
  type FileChange,
  type Rename,
} from "@/lib/project-file-changes";
import { projectFilesCopy } from "@/lib/project-files-i18n";
import { isBibFile, type ProjectAsset, type ProjectFile } from "@/lib/project-store";
import type { UiLanguage } from "@/lib/researcher-profile";
import { useLatestRef } from "@/lib/use-latest-ref";
import { contentFingerprint } from "@/lib/pending-edit-utils";
import type { PendingEdit } from "../types";
import type { ProjectChange } from "./useEditorProject";

/** What the file tree can do to the project. Paths may be folders, except in `create` and `setMain`. */
export type ProjectFileActions = {
  create: (path: string) => void;
  move: (from: string, to: string) => void;
  remove: (path: string) => void;
  setMain: (path: string) => void;
  /** Files outside `path` whose text names it, or something in it. */
  usedIn: (path: string) => string[];
  /** Files dropped on a folder; "" is the project itself. */
  drop: (data: DataTransfer, folder: string) => void;
  /** Puts an image of the project in the text. */
  insertImage: (path: string) => void;
};

/** Marks the edits that write a new file name into the text. */
const RENAME_EDIT = "rename-";

type Options = {
  paperId: string | undefined;
  locale: UiLanguage;
  canEdit: boolean;
  /** The paper has collaborators, so it may have comments. */
  shared: boolean;
  mainFile: string;
  activeFile: string;
  assets: ProjectAsset[];
  /** The text files as they are now. */
  currentFiles: () => ProjectFile[];
  changeFiles: (change: ProjectChange) => void;
  pendingEdits: PendingEdit[] | null;
  /** Lets the edits that wait for review follow their files. */
  followFileChanges: (changes: FileChange[], outdated?: string[]) => void;
  proposeLocalEdits: (edits: PendingEdit[]) => void;
  /** Brings the editor into view, on a phone. */
  showEditor: () => void;
  uploadFiles: (files: File[], folder: string) => void;
  insertImages: (names: string[]) => void;
};

/** Undefined for people who may only read or comment. */
export function useFileActions(options: Options): ProjectFileActions | undefined {
  const { canEdit } = options;
  const latest = useLatestRef(options);
  /** Renames whose edits are not all reviewed yet, oldest first. */
  const openRenames = useRef<Rename[]>([]);

  return useMemo(() => {
    if (!canEdit) return undefined;
    const pathsNow = () => [
      ...latest.current.currentFiles().map((file) => file.path),
      ...latest.current.assets.map((asset) => asset.name),
    ];

    const create = (path: string) => {
      const { changeFiles, showEditor, mainFile, locale } = latest.current;
      const copy = projectFilesCopy(locale);
      changeFiles({ added: [{ path, content: "" }], open: path });
      showEditor();
      if (isBibFile(path)) {
        toast.success(copy.created(path));
        return;
      }
      const command = `\\input{${path.replace(/\.tex$/i, "")}}`;
      toast.success(copy.created(path), {
        description: copy.includeHint(command, mainFile),
        duration: 8_000,
        action: { label: copy.copy, onClick: () => void navigator.clipboard.writeText(command) },
      });
    };

    const move = (from: string, to: string) => {
      const { paperId, shared, activeFile, locale, ...now } = latest.current;
      const copy = projectFilesCopy(locale);
      const files = now.currentFiles();
      const paths = pathsNow();
      const changes = changesUnder(paths, from, to);
      const waiting = new Map(
        (now.pendingEdits ?? [])
          .filter((edit) => edit.id.startsWith(RENAME_EDIT))
          .map((edit) => [followPath(edit.file, changes) ?? edit.file, edit.id]),
      );
      openRenames.current = [...(waiting.size ? openRenames.current : []), { paths, changes }];
      const mentions = updateMentionsInTurn(
        followFiles(files, changes),
        openRenames.current,
        new Set(waiting.keys()),
      );
      const review = mentions.map((mention) => mention.path);
      const stillOpen = review.find((path) => path === followPath(activeFile, changes));
      now.changeFiles({ changes, open: stillOpen ?? review[0] });
      now.followFileChanges(changes, [...waiting.values()]);
      now.proposeLocalEdits(
        mentions.map(({ path, before, after, count }) => ({
          id: waiting.get(path) ?? `${RENAME_EDIT}${Date.now()}-${path}`,
          file: path,
          applyMode: "document",
          originalText: before,
          replacementText: after,
          description: copy.mentionsDescription(count),
          flags: [],
          accepted: false,
          sourceFingerprint: contentFingerprint(before),
        })),
      );
      const count = mentions.reduce((sum, mention) => sum + mention.count, 0);
      if (count) now.showEditor();
      toast.success(copy.renamed(to), {
        description: count ? copy.updateMentions(count) : undefined,
      });
      const moved = files.flatMap(({ path }) => {
        const next = followPath(path, changes);
        return next && next !== path ? [{ old: path, new: next }] : [];
      });
      // Without this the comments only keep the old name: no reason to stop the rename.
      if (paperId && shared && moved.length) moveComments(paperId, moved).catch(() => {});
    };

    const remove = (path: string) => {
      const { changeFiles, followFileChanges, locale } = latest.current;
      const changes = changesUnder(pathsNow(), path, null);
      changeFiles({ changes });
      followFileChanges(changes);
      toast.success(projectFilesCopy(locale).deleted(path));
    };

    const setMain = (path: string) => {
      const { changeFiles, locale } = latest.current;
      const copy = projectFilesCopy(locale);
      if (!canBeMainFile(path)) {
        toast.error(copy.mainName);
        return;
      }
      changeFiles({ mainFile: path });
      toast.success(copy.mainIsNow(path));
    };

    const usedIn = (path: string) => {
      const paths = pathsNow();
      const changes = changesUnder(paths, path, null);
      const others = followFiles(latest.current.currentFiles(), changes);
      return updateMentions(others, paths, changes).map((mention) => mention.path);
    };

    const drop = (data: DataTransfer, folder: string) => {
      const { files, hasFolder } = droppedFiles(data);
      if (hasFolder) toast.error(figuresCopy(latest.current.locale).folder);
      latest.current.uploadFiles(files, folder);
    };

    const insertImage = (path: string) => latest.current.insertImages([path]);

    return { create, move, remove, setMain, usedIn, drop, insertImage };
  }, [canEdit, latest]);
}
