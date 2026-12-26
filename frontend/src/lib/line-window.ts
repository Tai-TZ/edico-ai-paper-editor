/** Lines of a long text to draw: 0-based, [start, end). `end` may lie past the last line. */
export type LineWindow = { start: number; end: number };

const BLOCK_LINES = 20;

/**
 * The lines worth drawing in a view `viewHeight` tall, scrolled to `scrollTop`: those in view,
 * rounded out to whole blocks, and one block more on each side. Whole blocks keep the answer the
 * same for many scroll events in a row, so the view is drawn again only now and then.
 */
export function linesToDraw(scrollTop: number, viewHeight: number, lineHeight: number): LineWindow {
  const block = BLOCK_LINES * lineHeight;
  const top = Math.max(0, scrollTop);
  const first = Math.floor(top / block);
  const last = Math.floor((top + viewHeight) / block);
  return { start: Math.max(0, first - 1) * BLOCK_LINES, end: (last + 2) * BLOCK_LINES };
}
