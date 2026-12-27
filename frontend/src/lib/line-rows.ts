/**
 * How many rows of the editor the lines of a text take up when long lines wrap: `rows[i]` is the
 * row line `i` starts on, and the last value the number of rows. Lines and rows are 0-based.
 * `null` when lines do not wrap: then every line is one row.
 */
export type LineRows = Uint32Array | null;

export function lineRows(rowCounts: readonly number[]): LineRows {
  const rows = new Uint32Array(rowCounts.length + 1);
  rowCounts.forEach((count, line) => {
    rows[line + 1] = rows[line] + count;
  });
  return rows;
}

/** The row a line starts on. A line past the end of the text starts after its last row. */
export function firstRowOf(rows: LineRows, line: number): number {
  return rows ? rows[Math.min(line, rows.length - 1)] : line;
}

export const rowsOf = (rows: LineRows, line: number): number =>
  firstRowOf(rows, line + 1) - firstRowOf(rows, line);

/** The line a row belongs to; below the text, its last line. */
export function lineOfRow(rows: LineRows, row: number): number {
  if (!rows) return Math.max(0, row);
  let first = 0;
  let last = Math.max(0, rows.length - 2);
  while (first < last) {
    const middle = (first + last + 1) >> 1;
    if (rows[middle] <= row) first = middle;
    else last = middle - 1;
  }
  return first;
}

/**
 * A distance from the top in lines, for one in rows: 7.5 is halfway through the eighth line. It is
 * the same place in the text when the lines are wrapped anew, at another width.
 */
export function toLines(rows: LineRows, distance: number): number {
  if (!rows) return distance;
  const line = lineOfRow(rows, Math.floor(distance));
  const within = (distance - rows[line]) / Math.max(1, rowsOf(rows, line));
  return line + Math.min(within, 1);
}

/** The same distance in rows again. */
export function toRows(rows: LineRows, distance: number): number {
  const line = Math.floor(distance);
  return firstRowOf(rows, line) + (distance - line) * rowsOf(rows, line);
}

/** The lines that are the same at the start and at the end of two texts. */
export function sharedEnds(
  before: readonly string[],
  after: readonly string[],
): { prefix: number; suffix: number } {
  const shared = Math.min(before.length, after.length);
  let prefix = 0;
  while (prefix < shared && before[prefix] === after[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < shared - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  return { prefix, suffix };
}

/** The row counts of a text, for which only the lines that changed since `before` are measured. */
export function nextRowCounts(
  before: { lines: readonly string[]; counts: readonly number[] },
  lines: readonly string[],
  measure: (lines: readonly string[]) => number[],
): readonly number[] {
  const { prefix, suffix } = sharedEnds(before.lines, lines);
  const end = lines.length - suffix;
  const changed = prefix < end ? measure(lines.slice(prefix, end)) : [];
  const { counts } = before;
  if (lines.length === counts.length && changed.every((n, i) => n === counts[prefix + i])) {
    return counts;
  }
  return [...counts.slice(0, prefix), ...changed, ...counts.slice(counts.length - suffix)];
}
