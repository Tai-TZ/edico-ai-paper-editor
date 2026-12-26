import { useNavigate } from "@tanstack/react-router";
import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";

import { useLocale } from "@/components/locale-context";
import { useTheme } from "@/components/theme-context";
import { paletteListCopy } from "@/lib/palette-tools-i18n";
import { cn } from "@/lib/utils";
import { availableNow, runRow, selectionIn } from "./actions";
import { indexPaper, mapBlocks, resultBlocks, type PaletteBlock, type PaletteRow } from "./blocks";
import type { PaletteEditor } from "./editor";
import { readRecentTools, rememberTool } from "./recent";
import { rowText, type RowText } from "./row-text";
import { isMac } from "./shortcut";
import { nextSteps, paperStage } from "./suggestions";
import { TOOL_GROUPS, paletteTool } from "./tools";

export type PaletteListHandle = {
  press: (key: "ArrowDown" | "ArrowUp" | "Enter") => void;
};

/** Everything below the input. Its code, with all the texts, arrives when the palette first opens. */
export function PaletteList({
  ref,
  id,
  query,
  editor,
  onActive,
  onClose,
}: {
  ref: Ref<PaletteListHandle>;
  id: string;
  query: string;
  editor: PaletteEditor;
  /** The id of the row the arrow keys are on. */
  onActive: (optionId: string) => void;
  /** `then` runs once the palette is gone and the focus is back where it was. */
  onClose: (then?: () => void) => void;
}) {
  const { locale, setLocale } = useLocale();
  const { toggleTheme } = useTheme();
  const navigate = useNavigate();
  const t = paletteListCopy(locale);

  // The paper as it was when the palette opened, so that rows do not move under the pointer.
  const [opened] = useState(() => {
    const selection = selectionIn(editor.textarea());
    const { files, images } = editor.source();
    const available = availableNow(editor, selection);
    const latex = files.filter((file) => /\.(tex|latex)$/i.test(file.path));
    const stage = paperStage(
      latex.map((file) => file.content),
      available,
    );
    const next = nextSteps(stage, available);
    return { selection, files, images, stage, next, recent: readRecentTools() };
  });
  const available = availableNow(editor, opened.selection);
  const describe = (row: PaletteRow) => rowText(row, { locale, available, mac: isMac() });

  const typed = query.trim() !== "";
  const paper = useMemo(
    () => (typed ? indexPaper(opened.files, opened.images) : null),
    [typed, opened],
  );
  const [all, setAll] = useState(false);
  const { blocks, exact } = useMemo(
    () =>
      paper
        ? resultBlocks(query, paper)
        : { blocks: mapBlocks({ recent: opened.recent, next: opened.next, all }), exact: true },
    [paper, query, opened, all],
  );
  const options = blocks.flatMap((block) =>
    block.rows.map((row, i) => ({ key: `${block.id}-${i}`, row })),
  );
  const found = options.filter(({ row }) => row.kind !== "search" && row.kind !== "ask").length;

  // Back to the first row whenever the rows change.
  const [cursor, setCursor] = useState({ blocks, key: "", refused: false });
  const { key: activeKey, refused } =
    cursor.blocks === blocks && cursor.key ? cursor : { key: options[0].key, refused: false };
  const optionId = (key: string) => `${id}-${key}`;
  useEffect(() => {
    onActive(`${id}-${activeKey}`);
  }, [onActive, id, activeKey]);

  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Not as an expression: scrollTo() returns a promise in newer browsers, and React would call it.
    scroller.current?.scrollTo(0, 0);
  }, [blocks]);

  const choose = (key: string, row: PaletteRow) => {
    if (row.kind === "all") {
      setAll(true);
      return;
    }
    if (describe(row).need) {
      setCursor({ blocks, key, refused: true });
      return;
    }
    if (row.kind === "tool") {
      rememberTool(row.id);
      const { target } = paletteTool(row.id);
      if ("page" in target && target.newTab) {
        // In the key press or the click itself, or the browser blocks the tab.
        window.open(`${target.page}${target.hash ? `#${target.hash}` : ""}`, "_blank", "noopener");
        onClose();
        return;
      }
    }
    onClose(() =>
      runRow(row, {
        editor,
        selection: opened.selection,
        files: opened.files,
        locale,
        openPage: ({ page, hash }) => void navigate({ to: page, hash }),
        toggleTheme,
        switchLanguage: () => setLocale(locale === "vi" ? "en" : "vi"),
      }),
    );
  };

  useImperativeHandle(ref, () => ({
    press: (key) => {
      const at = options.findIndex((option) => option.key === activeKey);
      if (key === "Enter") {
        choose(activeKey, options[at].row);
        return;
      }
      const step = key === "ArrowDown" ? 1 : options.length - 1;
      const next = options[(at + step) % options.length].key;
      setCursor({ blocks, key: next, refused: false });
      document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" });
    },
  }));

  const active = options.find((option) => option.key === activeKey);
  const news = refused && active ? describe(active.row).need : typed ? t.results(found) : "";
  let lead: string | null = null;
  if (typed && !found) lead = t.nothing;
  else if (!exact) lead = t.closest;

  return (
    <>
      <p role="status" className="sr-only">
        {news}
      </p>
      <div
        ref={scroller}
        tabIndex={-1}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-4 outline-none max-md:group-has-[input:focus]/palette:pb-[45dvh] md:px-4"
      >
        {lead ? <p className="px-3 pb-3 font-body text-sm text-muted-foreground">{lead}</p> : null}
        <div
          role="listbox"
          id={id}
          aria-label={t.listLabel}
          className="grid items-start gap-x-6 gap-y-6 md:grid-cols-2"
        >
          {blocks.map((block) => (
            <Block
              key={block.id}
              id={`${id}-${block.id}`}
              block={block}
              title={block.id === "more" ? undefined : t.blocks[block.id]}
              reason={block.id === "next" ? t.stages[opened.stage] : undefined}
            >
              {block.rows.map((row, i) => {
                const key = `${block.id}-${i}`;
                return (
                  <Row
                    key={key}
                    id={optionId(key)}
                    text={describe(row)}
                    phonePlace={row.kind === "section"}
                    active={key === activeKey}
                    refused={refused && key === activeKey}
                    onPoint={() => {
                      if (key !== activeKey) setCursor({ blocks, key, refused: false });
                    }}
                    onChoose={() => choose(key, row)}
                  />
                );
              })}
            </Block>
          ))}
        </div>
      </div>
    </>
  );
}

const GROUPS: readonly string[] = TOOL_GROUPS;

function Block({
  id,
  block,
  title,
  reason,
  children,
}: {
  id: string;
  block: PaletteBlock;
  title?: string;
  reason?: string;
  children: ReactNode;
}) {
  const wide = !GROUPS.includes(block.id);
  return (
    <div
      role={title ? "group" : "presentation"}
      aria-labelledby={title ? id : undefined}
      className={cn("min-w-0", wide && "md:col-span-2")}
    >
      {title ? (
        <div
          role="presentation"
          className="mx-3 mb-1 flex flex-wrap items-baseline gap-x-3 border-b border-foreground/20 pb-1"
        >
          <span id={id} className="font-serif-display text-lg font-bold tracking-tight">
            {title}
          </span>
          {reason ? (
            <span className="font-body text-sm text-muted-foreground">{reason}</span>
          ) : null}
        </div>
      ) : null}
      {children}
    </div>
  );
}

/** A line of a contents page: the name, a dotted leader, and where it is. */
function Row({
  id,
  text: { title, text, where, need },
  phonePlace,
  active,
  refused,
  onPoint,
  onChoose,
}: {
  id: string;
  text: RowText;
  /** Say where also on a phone, where a tool's shortcut or tab only takes room. */
  phonePlace: boolean;
  active: boolean;
  refused: boolean;
  onPoint: () => void;
  onChoose: () => void;
}) {
  return (
    <div
      role="option"
      id={id}
      aria-selected={active}
      aria-disabled={need ? true : undefined}
      // Moving, not entering: rows that scroll under a resting pointer leave the arrow keys alone.
      onMouseMove={onPoint}
      // The focus stays in the input.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onChoose}
      className={cn(
        "flex min-h-11 cursor-pointer scroll-mb-3 scroll-mt-14 flex-col justify-center border-l-[3px] px-3 py-1.5 md:min-h-0",
        active
          ? "border-[color:var(--editorial-accent)] bg-foreground/[0.07]"
          : "border-transparent",
      )}
    >
      <span className="flex items-baseline gap-2">
        <span
          className={cn(
            "min-w-0 font-serif-display text-base font-semibold leading-snug [overflow-wrap:anywhere]",
            need && "text-muted-foreground",
          )}
        >
          {title}
        </span>
        {where ? (
          <span className={cn("contents text-muted-foreground", !phonePlace && "max-md:hidden")}>
            <span aria-hidden className="min-w-4 flex-1 border-b border-dotted border-current" />
            <span className="max-w-[50%] shrink-0 font-sans-ui text-xs [overflow-wrap:anywhere]">
              {where}
            </span>
          </span>
        ) : null}
      </span>
      {text ? (
        <span className="font-sans-ui text-[0.8125rem] leading-snug text-muted-foreground">
          {text}
        </span>
      ) : null}
      {need ? (
        <span
          className={cn(
            "font-sans-ui text-[0.8125rem] font-medium leading-snug",
            refused ? "text-destructive" : "text-[color:var(--editorial-accent)]",
          )}
        >
          {need}
        </span>
      ) : null}
    </div>
  );
}
