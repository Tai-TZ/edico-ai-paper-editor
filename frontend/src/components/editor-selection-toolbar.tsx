import { Bold, Italic, MessageCircle, MessageSquarePlus, PencilLine, Quote, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";

import type { EditorSelectionContext, SelectionAnchor } from "@/lib/editor-selection-anchor";
import type { editorCopy } from "@/lib/editor-i18n";
import { EDITING_KEYS, formatKeys, isMac, type EditingAction } from "@/lib/shortcut-keys";

type SelectionToolbarCopy = ReturnType<typeof editorCopy>["selectionToolbar"];

function preventBlur(e: React.MouseEvent) {
  e.preventDefault();
}

const STYLE_BUTTONS = [
  { action: "bold", Icon: Bold },
  { action: "italic", Icon: Italic },
] as const;

type EditorSelectionToolbarProps = {
  context: EditorSelectionContext;
  anchor: SelectionAnchor;
  copy: SelectionToolbarCopy;
  /** Absent for a read-only role, and in files that are not LaTeX. */
  onFormat?: (action: EditingAction) => void;
  /** Absent for a role that cannot use Dico on the paper. */
  onAskSelection?: () => void;
  /** Absent for a read-only role. */
  onEditSelection?: () => void;
  /** Find papers that support the selected sentence (Tools → Research). */
  onCiteSelection?: () => void;
  /** Comment on the passage (shared papers, commenter and up). */
  onCommentSelection?: () => void;
  commentLabel?: string;
  commentTitle?: string;
  onDismiss: () => void;
};

export function EditorSelectionToolbar({
  context,
  anchor,
  copy,
  onFormat,
  onAskSelection,
  onEditSelection,
  onCiteSelection,
  onCommentSelection,
  commentLabel,
  commentTitle,
  onDismiss,
}: EditorSelectionToolbarProps) {
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const [placement, setPlacement] = useState<"below" | "above">("below");

  const lineLabel =
    context.lineStart === context.lineEnd
      ? copy.line(context.lineStart)
      : copy.lineRange(context.lineStart, context.lineEnd);

  useLayoutEffect(() => {
    const el = toolbarRef.current;
    if (!el) return;

    const parent = el.offsetParent as HTMLElement | null;
    const parentW = parent?.clientWidth ?? 0;
    const parentH = parent?.clientHeight ?? 0;
    const toolbarW = el.offsetWidth;
    const toolbarH = el.offsetHeight;
    const gap = 6;

    const fitsBelow = anchor.bottom + gap + toolbarH <= parentH - 4;
    const nextPlacement = fitsBelow ? "below" : "above";
    const top =
      nextPlacement === "below" ? anchor.bottom + gap : Math.max(4, anchor.top - gap - toolbarH);

    const minLeft = toolbarW / 2 + 8;
    const maxLeft = Math.max(minLeft, parentW - toolbarW / 2 - 8);
    const left = Math.min(maxLeft, Math.max(minLeft, anchor.left));

    setPlacement(nextPlacement);
    setCoords({ top, left });
  }, [anchor.bottom, anchor.top, anchor.left, lineLabel]);

  const mac = isMac();
  const shortcut = formatKeys("mod+K", mac);

  return (
    <div
      ref={toolbarRef}
      className="editor-selection-toolbar"
      data-placement={placement}
      style={
        coords
          ? { top: coords.top, left: coords.left, visibility: "visible" }
          : { top: anchor.bottom + 6, left: anchor.left, visibility: "hidden" }
      }
      role="toolbar"
      aria-label={copy.ariaLabel}
    >
      <span className="editor-selection-toolbar-meta" title={lineLabel}>
        {lineLabel}
      </span>
      <span className="editor-selection-toolbar-divider" aria-hidden />
      {onFormat ? (
        <>
          {STYLE_BUTTONS.map(({ action, Icon }) => (
            <button
              key={action}
              type="button"
              className="editor-selection-toolbar-icon"
              onMouseDown={preventBlur}
              onClick={() => onFormat(action)}
              aria-label={copy[action]}
              title={`${copy[action]} (${formatKeys(EDITING_KEYS[action], mac)})`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden />
            </button>
          ))}
          <span className="editor-selection-toolbar-divider" aria-hidden />
        </>
      ) : null}
      {onAskSelection ? (
        <button
          type="button"
          className="editor-selection-toolbar-btn"
          onMouseDown={preventBlur}
          onClick={onAskSelection}
          title={copy.askSelectionTitle}
        >
          <MessageCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>{copy.askSelection}</span>
        </button>
      ) : null}
      {onCommentSelection ? (
        <button
          type="button"
          className="editor-selection-toolbar-btn"
          onMouseDown={preventBlur}
          onClick={onCommentSelection}
          title={commentTitle}
        >
          <MessageSquarePlus className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>{commentLabel}</span>
        </button>
      ) : null}
      {onCiteSelection ? (
        <button
          type="button"
          className="editor-selection-toolbar-btn"
          onMouseDown={preventBlur}
          onClick={onCiteSelection}
          title={copy.citeSelectionTitle}
        >
          <Quote className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>{copy.citeSelection}</span>
        </button>
      ) : null}
      {onEditSelection ? (
        <button
          type="button"
          className="editor-selection-toolbar-btn editor-selection-toolbar-btn-primary"
          onMouseDown={preventBlur}
          onClick={onEditSelection}
          title={`${copy.editSelectionTitle} (${shortcut})`}
        >
          <PencilLine className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>{copy.editSelection}</span>
          <kbd className="editor-selection-kbd">{shortcut}</kbd>
        </button>
      ) : null}
      <button
        type="button"
        className="editor-selection-toolbar-icon"
        onMouseDown={preventBlur}
        onClick={onDismiss}
        aria-label={copy.dismiss}
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
