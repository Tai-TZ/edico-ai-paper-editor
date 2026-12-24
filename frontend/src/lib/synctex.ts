// UNFINISHED, paused 2026-12-24. This code has never been run, type-checked, linted or scored.
// Left to do:
// - tests (`synctex.test.ts`) with hand-written records and one or two small real samples;
// - score both directions on the five samples against `synctex view` and `synctex edit`;
// - time a 20 MB file, and check that a slice of SLICE bytes does not block the page;
// - a paragraph that ends with a source line of one word: that word has no glue of its own and now
//   gets the line before. When the paragraph's end is two lines below the last line told, the line
//   between them is the likely one;
// - a word hyphenated at the end of a printed line: its glue has the line where the paragraph ends.
//   It now gets the line of the word before; the first glue of the next printed line knows better.

/**
 * SyncTeX in the browser: where a source line is printed in the PDF (`findInPdf`), and which source
 * line a point of the PDF comes from (`findInSource`).
 *
 * TeX records every box, glue, kern and end of a run of characters with the source line it was
 * reading when it made the item. It makes the boxes of a paragraph when the paragraph ends, so they
 * all have that last line; it makes the space after a word right after reading the word. So a
 * stretch of text gets the line of the glue that follows it, and the box around it only tells how
 * tall the printed line is.
 */

export type PdfBox = { page: number; x: number; y: number; width: number; height: number };

export type PdfMatch = {
  /** The source line printed there: another one than asked for when that one prints nothing. */
  line: number;
  /** One box per printed line, first place first, in PDF points from the page's top left corner. */
  boxes: PdfBox[];
};

export type SourcePlace = { file: string; line: number };

type Table<Column extends string> = Record<Column, Int32Array>;

export type SynctexIndex = {
  /** Path in the project; an absolute path for a file from outside it. */
  files: string[];
  /** From the units of the tables to PDF points. */
  scale: number;
  offsetX: number;
  offsetY: number;
  /** Printed lines. Page 0 marks a page number or running head. */
  lines: Table<"page" | "left" | "top" | "right" | "bottom">;
  /** Stretches of a printed line that come from one source line. */
  runs: Table<"printed" | "file" | "line" | "left" | "right">;
};

/** Scaled points, TeX's unit, in one PDF point. */
const SP_PER_POINT = 65781.76;
const SP_PER_UNIT: Record<string, number> = {
  in: 72.27 * 65536,
  cm: (72.27 / 2.54) * 65536,
  mm: (72.27 / 25.4) * 65536,
  pt: 65536,
  bp: SP_PER_POINT,
  pc: 12 * 65536,
  sp: 1,
  dd: (1238 / 1157) * 65536,
  cc: (14856 / 1157) * 65536,
  nd: (685 / 642) * 65536,
  nc: (1370 / 107) * 65536,
};
/** Smaller differences (0.015 pt) are rounding. */
const SLACK = 1000;
/** How far a neighbour may be, in source lines: across a long figure or frame, not half a file. */
const MAX_NEIGHBOUR_DISTANCE = 50;
/** Bytes read between two pauses. */
const SLICE = 1 << 20;

const NEWLINE = 10;
const COMMA = 44;
const MINUS = 45;
const ZERO = 48;
const NINE = 57;
const COLON = 58;
const EQUALS = 61;

type Box = {
  horizontal: boolean;
  tag: number;
  line: number;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  /** How many boxes are around it. */
  level: number;
  /** The printed line it is part of: the outermost horizontal box with no vertical one between. */
  root: Box | null;
  /** Row of `lines`, -1 until some text needs it. */
  printed: number;
  /** Where the material placed so far ends. */
  pen: number;
  /** Something visible was found in it. */
  filled: boolean;
  /** Text not followed yet by a record that tells its line. */
  text: boolean;
  from: number;
  to: number;
  /** Stretches of text followed by a record with the line of this very box. */
  own: number;
  ownFrom: number;
  ownTo: number;
  /** Last line told by another record, 0 for none. */
  seenTag: number;
  seenLine: number;
  /** Glue since the last text. Two at the end of a printed line mean the end of the paragraph. */
  trailing: number;
};

function cleanPath(path: string): string {
  const parts: string[] = [];
  for (const part of path.replace(/["\r]/g, "").replace(/\\/g, "/").split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return (path.startsWith("/") ? "/" : "") + parts.join("/");
}

/** The folder TeX ran in, from the main file: "<folder>/./<path>", or a path relative to it. */
function projectRoot(mainFile: string): string {
  const mark = mainFile.indexOf("/./");
  if (mark >= 0) return cleanPath(mainFile.slice(0, mark));
  if (mainFile.startsWith(".")) return "";
  const path = cleanPath(mainFile);
  return path.slice(0, Math.max(0, path.lastIndexOf("/")));
}

function pack<Column extends string>(table: Record<Column, number[]>): Table<Column> {
  const packed = {} as Table<Column>;
  for (const column in table) packed[column] = Int32Array.from(table[column]);
  return packed;
}

function addText(box: Box, from: number, to: number): void {
  box.from = box.text ? Math.min(box.from, from) : from;
  box.to = box.text ? Math.max(box.to, to) : to;
  box.text = true;
  box.filled = true;
  box.trailing = 0;
}

/** Keep the text for later: its record has the line of the box, which may not be that of the text. */
function holdText(box: Box): void {
  box.ownFrom = box.own ? Math.min(box.ownFrom, box.from) : box.from;
  box.ownTo = box.own ? Math.max(box.ownTo, box.to) : box.to;
  box.own += 1;
  box.text = false;
}

/** A box inside a printed line was made while reading that line, unless it was saved earlier. */
function noteLine(box: Box, tag: number, line: number): void {
  if (tag === box.tag && line === box.line) return;
  if (tag === box.seenTag && line < box.seenLine) return;
  box.seenTag = tag;
  box.seenLine = line;
}

class Scanner {
  private readonly bytes: Uint8Array;
  private readonly end: number;
  private at = 0;
  private separator = 0;

  private readonly files: string[] = [];
  private readonly fileOfTag = new Map<number, number>();
  private root: string | null = null;
  private readonly settings = new Map<string, string>();
  private readonly lines = {
    page: [] as number[],
    left: [] as number[],
    top: [] as number[],
    right: [] as number[],
    bottom: [] as number[],
  };
  private readonly runs = {
    printed: [] as number[],
    file: [] as number[],
    line: [] as number[],
    left: [] as number[],
    right: [] as number[],
  };

  private readonly stack: Box[] = [];
  private forms = 0;
  // The record being read.
  private tag = 0;
  private line = 0;
  private x = 0;
  private y = 0;

  private page = 0;
  private firstOfPage = 0;
  /** The page's outermost box, whose line is the one TeX had reached when the page was full. */
  private sheet: Box | null = null;
  /** The printed line before, while its paragraph goes on. */
  private unfinished: Box | null = null;
  // Per printed line: the boxes around it, the fewest open since the line before, and whether it
  // has text of another line than the page's.
  private readonly levels: number[] = [];
  private readonly between: number[] = [];
  private readonly named: boolean[] = [];
  private fewestOpen = 0;

  // pdfTeX and LuaTeX record where characters end. XeTeX does not: words are the gaps it leaves.
  private marked = 0;
  private unmarked = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    // A last line without its newline was cut off.
    this.end = bytes.lastIndexOf(NEWLINE) + 1;
  }

  /** Read about `length` more bytes; false once everything has been read. */
  scan(length: number): boolean {
    const until = Math.min(this.end, this.at + length);
    while (this.at < until) {
      if (this.bytes[this.at] !== NEWLINE) {
        const kind = String.fromCharCode(this.bytes[this.at]);
        this.at += 1;
        this.record(kind);
        while (this.bytes[this.at] !== NEWLINE) this.at += 1;
      }
      this.at += 1;
    }
    return this.at < this.end;
  }

  finish(): SynctexIndex {
    this.endPage();
    const unit = this.setting("Unit") || 1;
    const magnification = (this.setting("Magnification") || 1000) / 1000;
    const offset = (axis: string) =>
      (this.setting(`post ${axis} Offset`) ?? (this.setting(`${axis} Offset`) ?? 0) * unit) /
      SP_PER_POINT;
    return {
      files: this.files,
      scale: (unit * magnification * (this.setting("post Magnification") || 1)) / SP_PER_POINT,
      offsetX: offset("X"),
      offsetY: offset("Y"),
      lines: pack(this.lines),
      runs: pack(this.runs),
    };
  }

  private setting(key: string): number | null {
    const text = this.settings.get(key) ?? "";
    const match = /^(-?\d{1,12}(?:\.\d{1,12})?)([a-z]{2})?/.exec(text);
    return match && Number(match[1]) * (SP_PER_UNIT[match[2]] ?? 1);
  }

  private record(kind: string): void {
    switch (kind) {
      case "{":
        this.endPage();
        this.page = this.int();
        this.firstOfPage = this.lines.page.length;
        return;
      case "}":
        this.endPage();
        return;
      case "<":
        this.forms += 1;
        return;
      case ">":
        this.forms = Math.max(0, this.forms - 1);
        return;
      case "]":
      case ")":
        if (!this.forms) this.close();
        return;
      case "f":
        this.int();
        this.point();
        return;
      case "[":
      case "(":
      case "h":
      case "v":
      case "g":
      case "k":
      case "x":
      case "$":
      case "r":
        break;
      default:
        if (kind >= "A" && kind <= "Z") this.header(kind);
        return;
    }

    this.tag = this.int();
    this.line = this.int();
    // The format has room for a column, which no TeX engine fills in.
    if (this.separator === COMMA) this.int();
    this.point();
    // Positions inside a form are relative to the form.
    if (!this.page || this.forms) return;

    if (kind === "[" || kind === "(") {
      this.open(kind === "(");
      return;
    }
    const box = this.stack.at(-1);
    if (!box?.horizontal) return;
    if (kind === "x") {
      if (this.x - box.pen > SLACK) {
        this.marked += 1;
        addText(box, box.pen, this.x);
        box.pen = this.x;
      }
    } else if (kind === "$") {
      this.reach(box, this.x);
    } else if (kind === "h" || kind === "v") {
      this.reach(box, this.x);
      box.pen = Math.max(box.pen, this.x + this.int());
      noteLine(box, this.tag, this.line);
    } else if (kind === "g") {
      if (!box.text) this.reach(box, this.x);
      this.tell(box);
    } else if (kind === "k") {
      this.stretch(box, this.int());
    }
    // Rules are left out: pdfTeX gives them the line of the page, LuaTeX an image's natural size.
  }

  /** The number at the read position, going past the separator after it. */
  private int(): number {
    const { bytes } = this;
    let { at } = this;
    const negative = bytes[at] === MINUS;
    if (negative) at += 1;
    let value = 0;
    for (; bytes[at] >= ZERO && bytes[at] <= NINE; at += 1) value = value * 10 + bytes[at] - ZERO;
    this.separator = bytes[at];
    this.at = this.separator === COMMA || this.separator === COLON ? at + 1 : at;
    return negative ? -value : value;
  }

  private point(): void {
    this.x = this.int();
    if (this.bytes[this.at] !== EQUALS) {
      this.y = this.int();
      return;
    }
    // "=" repeats the last y.
    this.at += 1;
    if (this.bytes[this.at] === COLON) this.at += 1;
  }

  /** "Input:<tag>:<path>", or a setting before the content or after "Post scriptum:". */
  private header(first: string): void {
    const stop = this.bytes.indexOf(NEWLINE, this.at);
    const text = first + new TextDecoder().decode(this.bytes.subarray(this.at, stop));
    const colon = text.indexOf(":");
    const key = text.slice(0, colon);
    const value = text.slice(colon + 1);
    if (key !== "Input") {
      this.settings.set(this.settings.has("Post scriptum") ? `post ${key}` : key, value);
      return;
    }
    const split = value.indexOf(":");
    const name = value.slice(split + 1);
    this.root ??= projectRoot(name);
    const path = cleanPath(name);
    const inside = this.root !== "" && path.startsWith(`${this.root}/`);
    const file = inside ? path.slice(this.root.length + 1) : path;
    // A file that is read twice gets two tags.
    const known = this.files.indexOf(file);
    this.fileOfTag.set(
      Number(value.slice(0, split)),
      known < 0 ? this.files.push(file) - 1 : known,
    );
  }

  private open(horizontal: boolean): void {
    const around = this.stack.at(-1);
    if (around?.horizontal) this.reach(around, this.x);
    const box: Box = {
      horizontal,
      tag: this.tag,
      line: this.line,
      x: this.x,
      y: this.y,
      width: this.int(),
      height: this.int(),
      depth: this.int(),
      level: this.stack.length,
      root: null,
      printed: -1,
      pen: this.x,
      filled: false,
      text: false,
      from: 0,
      to: 0,
      own: 0,
      ownFrom: 0,
      ownTo: 0,
      seenTag: 0,
      seenLine: 0,
      trailing: 0,
    };
    if (horizontal) {
      box.root = around?.horizontal ? around.root : box;
      const before = this.unfinished;
      if (box.root === box && before?.tag === box.tag && before.line === box.line) {
        box.seenTag = before.seenTag;
        box.seenLine = before.seenLine;
      }
    }
    this.sheet ??= box;
    this.stack.push(box);
  }

  private close(): void {
    const box = this.stack.pop();
    if (!box) return;
    this.fewestOpen = Math.min(this.fewestOpen, this.stack.length);
    const around = this.stack.at(-1);
    const inLine = around?.horizontal ? around : null;
    const sameLine = inLine?.tag === box.tag && inLine?.line === box.line;
    const right = box.x + box.width;

    if (box.horizontal && !box.text) this.reach(box, right);
    // An image leaves no record inside its boxes, and only the outermost has its printed size.
    if (inLine && !box.filled && box.width > SLACK && box.height + box.depth > SLACK) {
      const outermost = !sameLine || inLine.root === inLine;
      if (!sameLine) this.emit(box.horizontal ? box : inLine, box.x, right, box.tag, box.line);
      else if (outermost) addText(inLine, box.x, right);
      box.filled = outermost;
    }
    if (box.horizontal) this.settle(box, sameLine ? inLine : null);

    if (around) around.filled ||= box.filled;
    if (inLine) {
      inLine.pen = Math.max(inLine.pen, right);
      noteLine(inLine, box.tag, box.line);
    } else if (box.horizontal) {
      this.unfinished = box.trailing < 2 ? box : null;
    }
  }

  /** Decide the line of the text that only has the line of its box. */
  private settle(box: Box, outer: Box | null): void {
    const glued = !box.text;
    if (box.text) holdText(box);
    if (!box.own) return;
    const { ownFrom, ownTo, seenLine, seenTag } = box;
    if (outer && !seenLine) {
      // The box around it has the same line and may know better.
      addText(outer, ownFrom, ownTo);
    } else if (glued && box.own === 1 && seenLine) {
      // The last word before the end of the box: read with the words before it.
      this.emit(box, ownFrom, ownTo, seenTag, seenLine);
    } else {
      this.emit(box, ownFrom, ownTo, box.tag, box.line);
    }
  }

  private endPage(): void {
    while (this.stack.length) this.close();
    if (this.page) this.dropFurniture();
    this.page = 0;
    this.sheet = null;
    this.unfinished = null;
    this.fewestOpen = 0;
  }

  /** Go to `x` with no record telling what is in between. */
  private reach(box: Box, x: number): void {
    if (x - box.pen > SLACK && this.unmarked * 10 >= this.marked) addText(box, box.pen, x);
    box.pen = Math.max(box.pen, x);
  }

  /** Stretched or shrunk glue: its position is where it ends. */
  private stretch(box: Box, width: number): void {
    const start = this.x - width;
    // A kern between letters has the position of an earlier record, and in LuaTeX no line of its own.
    if (width < 0 || start < box.pen - SLACK) return;
    if (start - box.pen > SLACK) {
      if (!box.text) this.unmarked += 1;
      addText(box, box.pen, start);
    }
    this.tell(box);
  }

  /** Glue tells the line of the text before it. */
  private tell(box: Box): void {
    box.pen = Math.max(box.pen, this.x);
    if (this.tag === box.tag && this.line === box.line) {
      if (box.text) holdText(box);
    } else {
      if (box.own) this.emit(box, box.ownFrom, box.ownTo, this.tag, this.line);
      box.own = 0;
      if (box.text) this.emit(box, box.from, box.to, this.tag, this.line);
      box.text = false;
      box.seenTag = this.tag;
      box.seenLine = this.line;
    }
    box.trailing += 1;
  }

  private emit(box: Box, left: number, right: number, tag: number, line: number): void {
    const file = this.fileOfTag.get(tag);
    if (file === undefined || line < 1) return;
    const { lines, runs } = this;
    const printed = this.printedLine(box.root ?? box);
    lines.top[printed] = Math.min(lines.top[printed], box.y - box.height);
    lines.bottom[printed] = Math.max(lines.bottom[printed], box.y + box.depth);
    if (tag !== this.sheet?.tag || line !== this.sheet?.line) this.named[printed] = true;

    const last = runs.printed.length - 1;
    if (runs.printed[last] === printed && runs.file[last] === file && runs.line[last] === line) {
      runs.left[last] = Math.min(runs.left[last], left);
      runs.right[last] = Math.max(runs.right[last], right);
      return;
    }
    runs.printed.push(printed);
    runs.file.push(file);
    runs.line.push(line);
    runs.left.push(left);
    runs.right.push(right);
  }

  private printedLine(root: Box): number {
    if (root.printed < 0) {
      root.printed = this.lines.page.length;
      this.lines.page.push(this.page);
      this.lines.left.push(root.x);
      this.lines.top.push(root.y - root.height);
      this.lines.right.push(root.x + root.width);
      this.lines.bottom.push(root.y + root.depth);
      this.levels.push(root.level);
      this.between.push(Math.min(this.fewestOpen, root.level));
      this.named.push(false);
      this.fewestOpen = root.level;
    }
    return root.printed;
  }

  /**
   * Page numbers and running heads have the line TeX had reached when the page was full, which is
   * not where they come from. They are outside the box that holds the rest of the page.
   */
  private dropFurniture(): void {
    const { between, firstOfPage, lines } = this;
    const first = this.named.indexOf(true, firstOfPage);
    // On a slide, for one, everything has the line of the page.
    if (first < 0) return;
    const last = this.named.lastIndexOf(true);
    let body = this.levels[first];
    for (let i = first + 1; i <= last; i += 1) body = Math.min(body, between[i]);
    for (let i = first, open = body; i > firstOfPage; i -= 1) {
      open = Math.min(open, between[i]);
      if (open < body) lines.page[i - 1] = 0;
    }
    for (let i = last + 1, open = body; i < between.length; i += 1) {
      open = Math.min(open, between[i]);
      if (open < body) lines.page[i] = 0;
    }
  }
}

/** Read a SyncTeX file. A damaged one gives what could be read of it, down to an empty index. */
export function parseSynctex(bytes: Uint8Array): SynctexIndex {
  const scanner = new Scanner(bytes);
  scanner.scan(Infinity);
  return scanner.finish();
}

async function gunzip(base64: string): Promise<Uint8Array> {
  const binary = atob(base64);
  const packed = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) packed[i] = binary.charCodeAt(i);
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"));
  const reader = stream.getReader();
  const parts: BlobPart[] = [];
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      parts.push(part.value);
    }
  } catch {
    // Cut off or damaged: what came out before is still good.
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

async function readSynctex(base64: string): Promise<SynctexIndex> {
  const scanner = new Scanner(await gunzip(base64).catch(() => new Uint8Array(0)));
  // Pauses let the page answer clicks and paint while a thesis is being read.
  while (scanner.scan(SLICE)) await new Promise((resolve) => setTimeout(resolve));
  return scanner.finish();
}

let latest: { base64: string; index: Promise<SynctexIndex> } | null = null;

/** The index for the `synctex_base64` of a compile, read the first time it is asked for. */
export function loadSynctex(base64: string): Promise<SynctexIndex> {
  if (latest?.base64 !== base64) latest = { base64, index: readSynctex(base64) };
  return latest.index;
}

/** The file with this project path, else the closest one whose path ends with it. */
function fileNumber(files: string[], file: string): number {
  const wanted = cleanPath(file).replace(/^\//, "");
  const exact = files.indexOf(wanted);
  if (exact >= 0 || !wanted) return exact;
  let best = -1;
  files.forEach((path, i) => {
    if (path.endsWith(`/${wanted}`) && (best < 0 || path.length < files[best].length)) best = i;
  });
  return best;
}

function holds(outer: PdfBox, inner: PdfBox): boolean {
  return (
    outer.x <= inner.x &&
    outer.y <= inner.y &&
    outer.x + outer.width >= inner.x + inner.width &&
    outer.y + outer.height >= inner.y + inner.height
  );
}

/** Where a source line is printed. A line that prints nothing gets the next one that does. */
export function findInPdf(index: SynctexIndex, file: string, line: number): PdfMatch | null {
  const { lines, runs, scale, offsetX, offsetY } = index;
  const wanted = fileNumber(index.files, file);
  let next = Infinity;
  let previous = -Infinity;
  for (let i = 0; i < runs.file.length; i += 1) {
    if (runs.file[i] !== wanted || !lines.page[runs.printed[i]]) continue;
    if (runs.line[i] >= line) next = Math.min(next, runs.line[i]);
    else previous = Math.max(previous, runs.line[i]);
  }
  // TeX gives an equation, a table or a slide the line where it ends, so what follows comes first.
  const found = next - line <= MAX_NEIGHBOUR_DISTANCE ? next : previous;
  if (!(Math.abs(found - line) <= MAX_NEIGHBOUR_DISTANCE)) return null;

  const parts = new Map<number, { left: number; right: number }>();
  for (let i = 0; i < runs.file.length; i += 1) {
    const printed = runs.printed[i];
    if (runs.file[i] !== wanted || runs.line[i] !== found || !lines.page[printed]) continue;
    const part = parts.get(printed);
    parts.set(printed, {
      left: Math.min(part?.left ?? Infinity, runs.left[i]),
      right: Math.max(part?.right ?? -Infinity, runs.right[i]),
    });
  }
  const boxes: PdfBox[] = [];
  for (const [printed, { left, right }] of parts) {
    const box = {
      page: lines.page[printed],
      x: left * scale + offsetX,
      y: lines.top[printed] * scale + offsetY,
      width: (right - left) * scale,
      height: (lines.bottom[printed] - lines.top[printed]) * scale,
    };
    // The parts of a fraction are printed lines of their own inside that of the formula.
    let inside = false;
    for (let i = boxes.length - 1; i >= 0 && boxes[i].page === box.page; i -= 1) {
      if (holds(boxes[i], box)) inside = true;
      else if (holds(box, boxes[i])) boxes.splice(i, 1);
    }
    if (!inside) boxes.push(box);
  }
  return { line: found, boxes };
}

function distance(value: number, from: number, to: number): number {
  return Math.max(from - value, 0, value - to);
}

/**
 * The source line printed at a point, in PDF points from the page's top left corner. The viewer's
 * `convertToPdfPoint` counts y from the bottom, so its y must be turned around first.
 */
export function findInSource(
  index: SynctexIndex,
  page: number,
  x: number,
  y: number,
): SourcePlace | null {
  const { files, lines, runs } = index;
  const pointX = (x - index.offsetX) / index.scale;
  const pointY = (y - index.offsetY) / index.scale;

  let nearest = -1;
  let nearestGap = Infinity;
  let nearestArea = Infinity;
  for (let i = 0; i < lines.page.length; i += 1) {
    if (lines.page[i] !== page) continue;
    const gap = Math.hypot(
      distance(pointX, lines.left[i], lines.right[i]),
      distance(pointY, lines.top[i], lines.bottom[i]),
    );
    const area = (lines.right[i] - lines.left[i]) * (lines.bottom[i] - lines.top[i]);
    if (gap > nearestGap || (gap === nearestGap && area >= nearestArea)) continue;
    nearest = i;
    nearestGap = gap;
    nearestArea = area;
  }

  let run = -1;
  let runGap = Infinity;
  for (let i = 0; i < runs.printed.length; i += 1) {
    if (runs.printed[i] !== nearest) continue;
    const gap = distance(pointX, runs.left[i], runs.right[i]);
    if (gap >= runGap) continue;
    run = i;
    runGap = gap;
  }
  return run < 0 ? null : { file: files[runs.file[run]], line: runs.line[run] };
}
