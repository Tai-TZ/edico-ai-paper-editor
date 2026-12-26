import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { isOtherEditableTarget } from "@/lib/editable-target";
import { editorCopy } from "@/lib/editor-i18n";
import type { UiLanguage } from "@/lib/locale-store";
import { placeOfLine, sourceOfClick, type CompiledPaper, type PdfClick } from "@/lib/pdf-jump";
import type { PdfPlace } from "@/lib/pdf-layout";
import type { ProjectFile } from "@/lib/project-store";
import type { SynctexWordHighlight } from "@/lib/synctex-highlight";
import { useStableCallback } from "@/lib/use-stable-callback";
import { isShowInPdfShortcut } from "../palette/shortcut";

type PdfJumpOptions = {
  locale: UiLanguage;
  /** Null until a compile has made a PDF that can be looked up. */
  compiled: CompiledPaper | null;
  activeFile: string;
  /** The project's text files as they are now, the open one included. */
  currentFiles: () => ProjectFile[];
  /** The line the caret is on, or was on when the editor went off the screen. */
  caretLine: () => number | null;
  openSource: (file: string, line: number, word: SynctexWordHighlight | null) => void;
  /** Bring the PDF on screen: the tools cover it, and a phone has it on a tab of its own. */
  showPdf: () => void;
};

/** From the line being written to its place in the PDF, and from the PDF back to the source. */
export function usePdfJumps({
  locale,
  compiled,
  activeFile,
  currentFiles,
  caretLine,
  openSource,
  showPdf,
}: PdfJumpOptions) {
  const t = editorCopy(locale).pdf;
  /** Where the PDF is to go; the panel may have to be mounted first. */
  const [placeAsked, setPlaceAsked] = useState<PdfPlace | null>(null);
  const forgetPlaceAsked = useCallback(() => setPlaceAsked(null), []);

  const showCaretInPdf = useStableCallback(async () => {
    const line = caretLine();
    if (!compiled) toast.info(t.jumpNoPdf);
    else if (!line) toast.info(t.jumpNoCaret);
    else {
      const place = await placeOfLine(compiled, currentFiles(), activeFile, line);
      if (!place) {
        toast.info(t.jumpNotPrinted);
        return;
      }
      showPdf();
      setPlaceAsked(place);
    }
  });

  /** Opens the source of what was double-clicked in the PDF, and tells what came of it. */
  const openClicked = useStableCallback(async (click: PdfClick): Promise<string> => {
    const jump = compiled && (await sourceOfClick(compiled, currentFiles(), click));
    if (!jump) return t.synctexNoLine;
    if ("outside" in jump) return t.synctexOutside(jump.outside);
    openSource(jump.file, jump.line, jump.word);
    return t.synctexJumped(`${jump.file}:${jump.line}`);
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isShowInPdfShortcut(event) || isOtherEditableTarget(event.target)) return;
      event.preventDefault();
      if (!event.repeat) void showCaretInPdf();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showCaretInPdf]);

  return { placeAsked, forgetPlaceAsked, showCaretInPdf, openClicked };
}
