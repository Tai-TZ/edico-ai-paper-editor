import { memo } from "react";
import type React from "react";
import {
  LatexCodeEditor,
  type EditorPlace,
  type LatexCodeEditorHandle,
} from "@/components/latex-code-editor";
import type { EditorSelectionContext, SelectionAnchor } from "@/lib/editor-selection-anchor";
import type { SynctexWordHighlight } from "@/lib/synctex-highlight";
import type { InlineSuggestionInput } from "@/lib/inline-suggestion";
import type { EditorMark } from "@/lib/editor-marks";
import type { Spelling } from "@/lib/spelling/lines";
import type { CompletionSource } from "@/lib/latex-completion";
import type { FileTarget } from "@/components/editor/use-file-drop";

export const LatexEditor = memo(function LatexEditor({
  latex,
  file,
  onLatexChange,
  onSelectionChange,
  onSelectionContextChange,
  onQuickEditRequest,
  fullHeight = false,
  highlightLine = null,
  synctexHighlight = null,
  inlineSuggestion = null,
  editorRef,
  readOnly = false,
  marks,
  spelling,
  getCompletionSource,
  fileTarget,
  placeRef,
}: {
  latex: string;
  file: string;
  onLatexChange: (v: string) => void;
  onSelectionChange?: (v: string) => void;
  onSelectionContextChange?: (
    payload: { context: EditorSelectionContext; anchor: SelectionAnchor } | null,
  ) => void;
  onQuickEditRequest?: (payload: {
    context: EditorSelectionContext;
    anchor: SelectionAnchor;
  }) => void;
  fullHeight?: boolean;
  highlightLine?: number | null;
  synctexHighlight?: SynctexWordHighlight | null;
  inlineSuggestion?: InlineSuggestionInput | null;
  editorRef?: React.Ref<LatexCodeEditorHandle>;
  /** A viewer or commenter on a shared paper. */
  readOnly?: boolean;
  /** Other people's carets and selections, commented passages. */
  marks?: EditorMark[];
  spelling?: Spelling | null;
  getCompletionSource?: () => CompletionSource;
  fileTarget?: FileTarget;
  placeRef?: React.RefObject<EditorPlace | null>;
}) {
  return (
    <LatexCodeEditor
      ref={editorRef}
      latex={latex}
      file={file}
      onLatexChange={onLatexChange}
      onSelectionChange={onSelectionChange}
      onSelectionContextChange={onSelectionContextChange}
      onQuickEditRequest={onQuickEditRequest}
      fullHeight={fullHeight}
      readOnly={readOnly}
      marks={marks}
      spelling={spelling}
      getCompletionSource={getCompletionSource}
      fileTarget={fileTarget}
      placeRef={placeRef}
      highlightLine={highlightLine}
      synctexHighlight={synctexHighlight}
      inlineSuggestion={inlineSuggestion}
    />
  );
});
