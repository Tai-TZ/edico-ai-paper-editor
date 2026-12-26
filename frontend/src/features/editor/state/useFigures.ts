import { useRef, type RefObject } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";

import type { FileTarget } from "@/components/editor/use-file-drop";
import type { EditorPlace, LatexCodeEditorHandle } from "@/components/latex-code-editor";
import { droppedFiles, isFigureFile, isReadByLatex, readFigure, scaleOf } from "@/lib/figure-files";
import { figurePlace, insertFigures, newFigurePaths, type Figure } from "@/lib/figure-insert";
import { figuresCopy } from "@/lib/figures-i18n";
import { loadsPackage, planPackageImport } from "@/lib/latex-packages";
import { offsetAfter } from "@/lib/line-diff";
import { contentFingerprint } from "@/lib/pending-edit-utils";
import { projectPaths } from "@/lib/project-file-changes";
import {
  isTexFile,
  readFileAsDataUrl,
  type ProjectAsset,
  type ProjectFile,
} from "@/lib/project-store";
import type { UiLanguage } from "@/lib/researcher-profile";
import { useStableCallback } from "@/lib/use-stable-callback";
import { visibleLatexTextarea } from "../lib/visible-textarea";
import type { PendingEdit } from "../types";

type Options = {
  locale: UiLanguage;
  canEdit: boolean;
  /** The text file that is open, also while an image is shown in its place. */
  activeFile: string;
  latex: string;
  mainFile: string;
  assets: ProjectAsset[];
  /** The text files as they are now. */
  currentFiles: () => ProjectFile[];
  uploadAssets: (assets: ProjectAsset[]) => Promise<void>;
  /** For what is not an image. */
  uploadFiles: (files: File[]) => Promise<void>;
  /** Changes the open file, in one step to undo. */
  writeText: (latex: string) => void;
  proposeLocalEdits: (edits: PendingEdit[]) => void;
  /** Brings the open text file into view. */
  showText: () => void;
  editorRef: RefObject<LatexCodeEditorHandle | null>;
  placeRef: RefObject<EditorPlace | null>;
};

type Asked = { file: string; latex: string; offset: number; caret: number | undefined };

/**
 * Images put into the text, by paste, drop or button. They go in at once, without Accept: the person
 * did it, nothing was made up, and one undo takes it back.
 */
export function useFigures(options: Options) {
  const { locale, activeFile, latex, mainFile, assets, canEdit } = options;
  const copy = figuresCopy(locale);
  /** Names given to images, also while these are on their way to the server. */
  const taken = useRef(new Set<string>());

  /** The cursor, also when the field is not on screen. Null when nothing can be inserted there. */
  const findCaret = (): number | null => {
    if (!canEdit || !isTexFile(activeFile)) {
      toast.error(copy.noText);
      return null;
    }
    const field = visibleLatexTextarea();
    if (field?.readOnly) {
      toast.error(copy.reviewFirst);
      return null;
    }
    const kept = options.placeRef.current;
    const caret = field?.selectionEnd ?? (kept?.file === activeFile ? kept.selection[1] : 0);
    if (figurePlace(latex, caret)) return caret;
    toast.error(copy.noPlace);
    return null;
  };

  /** Where someone asked for images, and the text and cursor of that moment. */
  const placeAsked = (offset: number): Asked => ({
    file: activeFile,
    latex,
    offset,
    caret: visibleLatexTextarea()?.selectionEnd,
  });

  /** False when there is no place for them. */
  const write = (figures: Figure[], offset: number, keepCaret = false): boolean => {
    const place = figurePlace(latex, offset);
    const field = visibleLatexTextarea();
    if (!place || !canEdit || field?.readOnly) return false;
    let { latex: text, caret } = insertFigures(latex, place, figures);

    const files = options.currentFiles();
    const mainText =
      activeFile === mainFile ? text : files.find((f) => f.path === mainFile)?.content;
    const isLoaded = [mainText ?? "", ...files.map((file) => file.content)].some((content, i) => {
      // Another file counts when it is part of a preamble, not a document of its own.
      const isPreamble = i === 0 || !content.includes("\\begin{document}");
      return isPreamble && loadsPackage(content, "graphicx");
    });
    const load = isLoaded ? null : planPackageImport(mainText ?? "", "graphicx");
    if (load && activeFile === mainFile) {
      text = text.replace(load.originalText, () => load.replacementText);
      caret += load.replacementText.length - load.originalText.length;
    }

    if (keepCaret && field) caret = offsetAfter(latex, text, field.selectionEnd);

    flushSync(() => {
      options.writeText(text);
      options.showText();
    });
    options.editorRef.current?.moveCaret(caret, { focus: !keepCaret });

    // A change in a file that is not on screen waits for a yes, like every other one.
    if (load && activeFile !== mainFile) {
      options.proposeLocalEdits([
        {
          id: "figure-graphicx",
          file: mainFile,
          section: "Preamble",
          applyMode: "selection",
          ...load,
          description: copy.loadsPackage,
          flags: [],
          accepted: false,
          sourceFingerprint: contentFingerprint(mainText ?? ""),
        },
      ]);
    }
    return true;
  };

  /**
   * At the place asked for, which moved along with what was typed since. The cursor goes to the
   * caption, unless the person went on writing elsewhere.
   */
  const writeLater = useStableCallback((figures: Figure[], asked: Asked): boolean => {
    const now = placeAsked(asked.offset);
    if (asked.file !== now.file) return false;
    const hasMoved = asked.latex !== now.latex || asked.caret !== now.caret;
    return write(figures, offsetAfter(asked.latex, latex, asked.offset), hasMoved);
  });

  const pathsNow = useStableCallback(() => [
    ...projectPaths(options.currentFiles(), assets),
    ...taken.current,
  ]);

  const insertNow = useStableCallback((figures: Figure[]) => {
    const caret = findCaret();
    if (caret !== null) write(figures, caret);
  });

  /** Adds images to the project, as files LaTeX can read. Says which ones cannot be read at all. */
  const upload = async (images: File[]): Promise<Figure[]> => {
    const read = await Promise.allSettled(images.map(readFigure));
    const unreadable = images.filter((_, i) => read[i]!.status === "rejected");
    if (unreadable.length) toast.error(copy.unreadable(unreadable.map((file) => file.name)));
    const figures = read.flatMap((result) => (result.status === "fulfilled" ? result.value : []));

    const names = figures.map(({ file }) => file.name);
    const paths = newFigurePaths(names, pathsNow());
    paths.forEach((path) => taken.current.add(path));
    try {
      const contents = await Promise.all(figures.map(({ file }) => readFileAsDataUrl(file)));
      await options.uploadAssets(contents.map((asset, i) => ({ ...asset, name: paths[i]! })));
    } catch (error) {
      paths.forEach((path) => taken.current.delete(path));
      throw error;
    }
    return figures.map(({ scale }, i) => ({ path: paths[i]!, scale }));
  };

  const insertWhenReady = async (offset: number, count: number, ready: Promise<Figure[]>) => {
    const asked = placeAsked(offset);
    const id = toast.loading(copy.adding(count));
    try {
      const figures = await ready;
      if (!figures.length) return void toast.dismiss(id);
      const paths = figures.map(({ path }) => path);
      if (writeLater(figures, asked)) {
        toast.success(copy.inserted(paths), { id });
      } else {
        toast.success(copy.added(paths), {
          id,
          duration: 10_000,
          action: { label: copy.insert, onClick: () => insertNow(figures) },
        });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : copy.failed, { id });
    }
  };
  const addImages = (images: File[], offset: number) =>
    void insertWhenReady(offset, images.length, upload(images));

  const projectFigures = async (chosen: ProjectAsset[]): Promise<Figure[]> => {
    const readable = chosen.filter((asset) => isReadByLatex(asset.name));
    const others = chosen.filter((asset) => !isReadByLatex(asset.name));
    const figures = readable.map(async ({ name, dataUrl }) => ({
      path: name,
      scale: await scaleOf(name, dataUrl),
    }));
    const files = others.map(async ({ name, dataUrl, mimeType }) => {
      const content = await (await fetch(dataUrl)).blob();
      return new File([content], name.slice(name.lastIndexOf("/") + 1), { type: mimeType });
    });
    const copies = files.length ? await upload(await Promise.all(files)) : [];
    return [...(await Promise.all(figures)), ...copies];
  };

  /** Images of the project, by name. One LaTeX cannot read goes in as a copy that it can. */
  const insertFromProject = useStableCallback((names: string[]) => {
    const caret = findCaret();
    if (caret === null) return;
    const chosen = assets.filter((asset) => names.includes(asset.name));
    void insertWhenReady(caret, chosen.length, projectFigures(chosen));
  });

  const target: FileTarget = {
    paste: useStableCallback((images: File[], offset: number) => addImages(images, offset)),
    drop: useStableCallback((data: DataTransfer, offset: number) => {
      const { files, hasFolder } = droppedFiles(data);
      if (hasFolder) toast.error(copy.folder);
      const images = files.filter(isFigureFile);
      const others = files.filter((file) => !isFigureFile(file));
      if (images.length) addImages(images, offset);
      if (others.length) void options.uploadFiles(others);
    }),
  };
  const targetRef = useRef(target);

  return {
    /** For the text field; stable. A list of references holds no figures. */
    target: isTexFile(activeFile) ? targetRef.current : undefined,
    insertFromProject,
    /** Whether an image could go in at the cursor; says why when it cannot. */
    canInsertHere: useStableCallback(() => findCaret() !== null),
    /** Images just chosen from the disk, at the cursor. */
    insertChosen: useStableCallback((images: File[]) => {
      const caret = findCaret();
      if (caret !== null && images.length) addImages(images, caret);
    }),
  };
}
