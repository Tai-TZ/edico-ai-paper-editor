import { parseLatexOutline } from "@/lib/latex-outline";
import type { PaletteToolId } from "@/lib/palette-tools-i18n";
import { buildSearchIndex, searchEntries, type SearchEntry, type SearchIndex } from "./search";
import {
  PALETTE_TOOLS,
  TOOL_GROUPS,
  chatTools,
  toolIndex,
  type PaletteTool,
  type ToolGroup,
} from "./tools";

export type PaletteRow =
  | { kind: "tool"; id: PaletteToolId }
  | { kind: "section"; label: string; file: string; line: number }
  | { kind: "file"; path: string }
  /** Show every tool. */
  | { kind: "all" }
  /** Look for the typed text in the paper, or put it to Dico. */
  | { kind: "search" | "ask"; query: string };

export type BlockId =
  "recent" | "next" | ToolGroup | "commands" | "tools" | "sections" | "files" | "more";
export type PaletteBlock = { id: BlockId; rows: PaletteRow[] };

const MAX_ROWS_OF_A_KIND = 12;

const toolRows = (ids: readonly PaletteToolId[]) =>
  ids.map((id): PaletteRow => ({ kind: "tool", id }));

/** Before anything is typed: a small map of the editor. */
export function mapBlocks({
  recent,
  next,
  all,
}: {
  recent: readonly PaletteToolId[];
  next: readonly PaletteToolId[];
  all: boolean;
}): PaletteBlock[] {
  const tools: readonly PaletteTool[] = PALETTE_TOOLS;
  const groups = TOOL_GROUPS.map((group) => ({
    id: group,
    rows: toolRows(
      tools.filter((tool) => tool.group === group && (all || tool.map)).map((tool) => tool.id),
    ),
  }));
  const blocks: PaletteBlock[] = all
    ? groups
    : [
        { id: "recent", rows: toolRows(recent) },
        { id: "next", rows: toolRows(next) },
        ...groups,
        { id: "more", rows: [{ kind: "all" }] },
      ];
  return blocks.filter((block) => block.rows.length);
}

/** The sections and files of the open project, ready to search. */
export type PaperIndex = { index: SearchIndex; rows: ReadonlyMap<string, PaletteRow> };

export function indexPaper(
  files: readonly { path: string; content: string }[],
  images: readonly string[],
): PaperIndex {
  const entries: SearchEntry[] = [];
  const rows = new Map<string, PaletteRow>();
  const add = (row: PaletteRow, titles: string[]) => {
    const id = `paper-${entries.length}`;
    entries.push({ id, titles });
    rows.set(id, row);
  };
  for (const { path, content } of files) {
    if (!/\.(tex|latex)$/i.test(path)) continue;
    for (const { label, line, kind } of parseLatexOutline(content)) {
      const titles = kind === "abstract" ? [label, "Tóm tắt"] : [label];
      add({ kind: "section", label, file: path, line }, titles);
    }
  }
  for (const path of [...files.map((file) => file.path), ...images]) {
    add({ kind: "file", path }, [path]);
  }
  return { index: buildSearchIndex(entries), rows };
}

const TOOL_INDEX = toolIndex();

/** `exact` is false when these are only the closest matches. */
export function resultBlocks(
  typed: string,
  paper: PaperIndex,
): { blocks: PaletteBlock[]; exact: boolean } {
  const query = typed.trim();
  const commands = chatTools(query);
  if (commands.length) {
    return { blocks: [{ id: "commands", rows: toolRows(commands) }], exact: true };
  }

  const { ids, exact } = searchEntries([...TOOL_INDEX, ...paper.index], query);
  // A block for each kind, in the order of their best match.
  const blocks = new Map<BlockId, PaletteRow[]>();
  for (const id of ids) {
    const row = paper.rows.get(id) ?? ({ kind: "tool", id: id as PaletteToolId } as const);
    const block = `${row.kind}s` as BlockId;
    const rows = blocks.get(block) ?? [];
    if (rows.length < MAX_ROWS_OF_A_KIND) rows.push(row);
    blocks.set(block, rows);
  }
  const more: PaletteRow[] = [{ kind: "search", query }];
  if (!exact) more.push({ kind: "ask", query });
  return {
    blocks: [...[...blocks].map(([id, rows]) => ({ id, rows })), { id: "more", rows: more }],
    exact,
  };
}
