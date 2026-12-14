import type { DrawingTable, DrawingText, HAlign, TableCell } from '@tradingnerd/core';
import type { Pt, Rect } from './geometry';
import { fontOf } from './paint';
import type { PartHandle } from './parts';
import { type Measure, type TextField, wrapLines } from './textBox';

/**
 * TradingView's Table (docs/SPEC.md §5.27, D5c): a grid of cells hanging from its point, its top
 * left, worked out in CSS px from the pane's top left. Its columns' widths and its rows' heights
 * are the screen's px, so it moves with its point but keeps its size as the chart zooms. Pure, so
 * each rule is tested on its own; `DrawingEngine` places it and `DrawingLayer` paints what comes
 * out.
 *
 * Sources: TradingView's Help Center, "Table drawing tool", its blog, "Organize your analysis with
 * the Table drawing tool" (2025), and its images of a table (September 2025, at 2.5 device px a
 * CSS px: columns 120 px, a row 31 px with no text and 32 px with a line of 14 px text, its lines 1
 * px, a cell's text from 10 px right of its left line, the picked cell's blue 2 px inside its
 * lines). Where those don't show a rule, the third-party capture of TradingView's own
 * (lightweight-charts-drawing 0.11.2, MIT: its line-tool-table), read for comparison only, whose
 * numbers those images bear out. Provisional where marked (§11).
 */

/**
 * The grid's measures, CSS px: a cell's text `pad` in from its lines, which are `border` wide; the
 * picked cell's blue `picked` wide inside its lines; a cell's lines of text `lineHeight` times
 * their size apart; a row's or a column's border taking the pointer `reach` either side of its
 * line (the capture's CellPadding 8, CellBorderWidth 1, CellActiveLineWidth 2, LineHeight 1.3,
 * and the line's interaction tolerance, 3).
 */
export const TABLE = { pad: 8, border: 1, picked: 2, lineHeight: 1.3, reach: 3 } as const;

/** The picked cell's edge: TradingView's blue (its image of a table, September 2025: #2962FF). */
export const TABLE_PICKED = '#2962FF';

/**
 * A border under the pointer while the table is selected: TradingView's blue at 20%, a band 7 px
 * wide on the line ("hover over the border you want to change: it will be highlighted in blue",
 * its Help Center; the band's width and color are the capture's).
 */
export const TABLE_EDGE_BAND = { color: 'rgba(41, 98, 255, 0.2)', width: 7 } as const;

/**
 * The table's handles: its corners, top left, bottom left, top right and bottom right (the
 * capture's order of TradingView's), then its borders, each a number of its own past them
 * (`edgeHandle`).
 */
export const TABLE_CORNERS = 4;

/**
 * A border's handle: a row's bottom border, a column's right one, or both where they cross, as
 * one number, 1024 + (row + 1) × 1024 + column + 1, a 0 for none (the capture's numbering of
 * TradingView's: ResizeVirtualAnchorBase 1024).
 */
export const TABLE_EDGE_BASE = 1024;

/** A border dragged: a row's bottom one, a column's right one, or both. */
export interface TableEdge {
  row: number | null;
  column: number | null;
}

export function edgeHandle(edge: TableEdge): number {
  const row = edge.row === null ? 0 : edge.row + 1;
  const column = edge.column === null ? 0 : edge.column + 1;
  return TABLE_EDGE_BASE + row * TABLE_EDGE_BASE + column;
}

/** The border a handle stands for, or null for a corner. */
export function edgeOf(handle: number): TableEdge | null {
  if (handle < TABLE_EDGE_BASE) return null;
  const rest = handle - TABLE_EDGE_BASE;
  const row = Math.floor(rest / TABLE_EDGE_BASE);
  const column = rest % TABLE_EDGE_BASE;
  if (row === 0 && column === 0) return null;
  return { row: row === 0 ? null : row - 1, column: column === 0 ? null : column - 1 };
}

/** The cells' text as the table writes it: its font, size, color, line height and alignment. */
export interface TableLook {
  font: string;
  size: number;
  color: string;
  lineHeight: number;
  align: HAlign;
}

/**
 * The table's text look: its Text's color and size, and its Text alignment across each cell
 * ("Text: Allows you to change the font color and size"; "Text alignment", its Help Center).
 */
export function tableLook(text: DrawingText, family: string): TableLook {
  return {
    font: fontOf(text.size, family, text.bold, text.italic),
    size: text.size,
    color: text.color,
    lineHeight: TABLE.lineHeight * text.size,
    align: text.alignH,
  };
}

/** What a table is laid out from. */
export interface TableInput {
  /** Its point on the pane, CSS px: its top left. */
  at: Pt;
  table: DrawingTable;
  text: DrawingText;
  family: string;
  measure: Measure;
  /** The cell typed in now: its field has a line to type on while it's empty. */
  typing: TableCell | null;
}

/** A table as it shows on its pane. */
export interface TableLayout {
  /**
   * Its columns' edges across, whole CSS px: column c from xs[c] to xs[c + 1], each line `border`
   * wide right of its edge, so the last one is right of the last edge.
   */
  xs: number[];
  /** Its rows' edges down, as `xs`. */
  ys: number[];
  /** Its columns' widths and rows' heights as laid out (each at least its least). */
  widths: number[];
  heights: number[];
  /** A column's least width: a "0" and its padding (the capture's). */
  minWidth: number;
  /** Each row's least height: a row's least, or what its cells' text needs. */
  rowMins: number[];
  /** Each cell's text, row by row, in from its lines; an empty cell's has no lines. */
  fields: TextField[][];
  /** Round it all, its outer lines too. */
  box: Rect;
}

/** The sum of some sizes. */
function sum(values: readonly number[]): number {
  let total = 0;
  for (const value of values) total += value;
  return total;
}

/** Edges from `from`, each a whole px, `sizes` apart (the capture's: each rounded on its own). */
function edgesOf(from: number, sizes: readonly number[]): number[] {
  const out = [Math.round(from)];
  let total = 0;
  for (const size of sizes) {
    total += size;
    out.push(Math.round(from + total));
  }
  return out;
}

/**
 * A cell's lines: its text broken at its line breaks, and at spaces to fit `width` (a word too
 * long for it broken where it overflows, as TradingView's wordWrap does); none for no text.
 */
export function cellLines(value: string, width: number, font: string, measure: Measure): string[] {
  if (value === '') return [];
  return wrapLines(value.split('\n'), width, font, measure, true);
}

/**
 * The height `lines` lines of text need in a row: their size each, 0.3 of it between them, the
 * padding and the lines over and under them (the capture's; a line of 14 px text needs 32 px, as
 * TradingView's image shows). None for no lines.
 */
export function textHeight(lines: number, size: number): number {
  if (lines === 0) return 0;
  return (
    lines * size + (lines - 1) * (TABLE.lineHeight - 1) * size + 2 * TABLE.pad + 2 * TABLE.border
  );
}

/** A row's least height: a line of text's size, the padding and a line (31 px at 14 px). */
export function minRowHeight(size: number): number {
  return size + 2 * TABLE.pad + TABLE.border;
}

/**
 * A table laid out on its pane: its columns as wide as they're kept, but never narrower than a
 * "0" and its padding (ours: the capture lets a column stay narrower when its text grows; §11),
 * its rows as tall as they're kept (0 for as tall as their text), but never shorter than their
 * cells' text needs or a row's least; its edges each a whole px from its point; each cell's text
 * broken to fit its column, at its left, middle or right, its lines' middles where TradingView
 * puts them (the capture's: the first `pad` + its size × 0.55 under the cell's line, the next 1.3
 * times its size apart).
 */
export function layoutTable(input: TableInput): TableLayout {
  const { at, table, text, family, measure, typing } = input;
  const look = tableLook(text, family);
  const zero = measure('0', look.font);
  const minWidth = zero + 2 * TABLE.pad + 2 * TABLE.border;
  const minRow = minRowHeight(look.size);
  const widths = table.widths.map((width) => Math.max(width, minWidth));
  const inner = widths.map((width) => width - 2 * TABLE.pad - 2 * TABLE.border);
  const lines = table.cells.map((row) =>
    row.map((value, c) => cellLines(value, inner[c] ?? 0, look.font, measure)),
  );
  const rowMins = lines.map((row) =>
    row.reduce((most, cell) => Math.max(most, textHeight(cell.length, look.size)), minRow),
  );
  const heights = rowMins.map((least, r) => Math.max(table.heights[r] ?? 0, least));
  const xs = edgesOf(at.x, widths);
  const ys = edgesOf(at.y, heights);
  const firstMiddle = TABLE.border + TABLE.pad + 0.55 * look.size;
  const fields = lines.map((row, r) =>
    row.map((cellLines, c): TextField => {
      const typed = typing !== null && typing.row === r && typing.column === c;
      const shown = typed && cellLines.length === 0 ? [''] : cellLines;
      const x0 = xs[c] as number;
      const y0 = ys[r] as number;
      const left = x0 + TABLE.border + TABLE.pad;
      const top = y0 + firstMiddle - look.lineHeight / 2;
      const width = inner[c] as number;
      return {
        left,
        top,
        width,
        height: shown.length * look.lineHeight,
        lines: shown,
        lineHeight: look.lineHeight,
        font: look.font,
        size: look.size,
        color: look.color,
        wrapWidth: width,
        breakWords: true,
        align: look.align,
        placeholder: false,
        box: {
          left: x0 + TABLE.border,
          top: y0 + TABLE.border,
          right: xs[c + 1] as number,
          bottom: ys[r + 1] as number,
        },
        gap: null,
        angle: 0,
        pivot: { x: left, y: top },
      };
    }),
  );
  const right = (xs[xs.length - 1] as number) + TABLE.border;
  const bottom = (ys[ys.length - 1] as number) + TABLE.border;
  return {
    xs,
    ys,
    widths,
    heights,
    minWidth,
    rowMins,
    fields,
    box: { left: xs[0] as number, top: ys[0] as number, right, bottom },
  };
}

/**
 * The table's handles, rings at its corners on its outer lines (TradingView's image of a table
 * selected, September 2025: at its left corners).
 */
export function tableHandles(layout: TableLayout): PartHandle[] {
  const { box } = layout;
  const half = TABLE.border / 2;
  const left = box.left + half;
  const right = box.right - half;
  const top = box.top + half;
  const bottom = box.bottom - half;
  return [
    { x: left, y: top, point: 0, square: false },
    { x: left, y: bottom, point: 1, square: false },
    { x: right, y: top, point: 2, square: false },
    { x: right, y: bottom, point: 3, square: false },
  ];
}

/**
 * Which column, or row, a place across, or down, is in: the one whose edges it's between, the
 * last one's line its own; null off the table.
 */
function indexIn(edges: readonly number[], value: number): number | null {
  const last = edges.length - 1;
  const first = edges[0];
  const end = edges[last];
  if (first === undefined || end === undefined || last < 1) return null;
  if (value < first || value > end + TABLE.border) return null;
  for (let i = 0; i < last - 1; i++) {
    if (value < (edges[i + 1] as number)) return i;
  }
  return last - 1;
}

/** The cell at a place on the pane, or null off the table. */
export function cellAt(layout: TableLayout, at: Pt): TableCell | null {
  const column = indexIn(layout.xs, at.x);
  const row = indexIn(layout.ys, at.y);
  return column === null || row === null ? null : { row, column };
}

/**
 * The border at a place on the pane: a row's bottom line, a column's right one, or both, within
 * `reach` of the line (the band its hover shows), along the table; null for none.
 */
export function edgeAt(layout: TableLayout, at: Pt): TableEdge | null {
  const { xs, ys, box } = layout;
  const half = TABLE.border / 2;
  const near = (line: number, value: number) =>
    Math.abs(value - (line + half)) <= TABLE.reach + half;
  let row: number | null = null;
  let column: number | null = null;
  if (at.x >= box.left && at.x <= box.right) {
    for (let r = 1; r < ys.length; r++) {
      if (near(ys[r] as number, at.y)) {
        row = r - 1;
        break;
      }
    }
  }
  if (at.y >= box.top && at.y <= box.bottom) {
    for (let c = 1; c < xs.length; c++) {
      if (near(xs[c] as number, at.x)) {
        column = c - 1;
        break;
      }
    }
  }
  return row === null && column === null ? null : { row, column };
}

/**
 * Whether a place on the pane is on the table: in its box, or within `reach` of it (the
 * capture's: its borders take the pointer that far round it).
 */
export function onTable(layout: TableLayout, at: Pt): boolean {
  const { box } = layout;
  return (
    at.x >= box.left - TABLE.reach &&
    at.x <= box.right + TABLE.reach &&
    at.y >= box.top - TABLE.reach &&
    at.y <= box.bottom + TABLE.reach
  );
}

/** A cell's inside, between its lines: where the picked cell's blue goes. Null off the grid. */
export function cellRect(layout: TableLayout, cell: TableCell): Rect | null {
  const { xs, ys } = layout;
  const left = xs[cell.column];
  const right = xs[cell.column + 1];
  const top = ys[cell.row];
  const bottom = ys[cell.row + 1];
  if (left === undefined || right === undefined || top === undefined || bottom === undefined) {
    return null;
  }
  return { left: left + TABLE.border, top: top + TABLE.border, right, bottom };
}

/** The bands a border shows while it's under the pointer: its row's, its column's or both. */
export function edgeBands(layout: TableLayout, edge: TableEdge): Rect[] {
  const { xs, ys, box } = layout;
  const half = TABLE_EDGE_BAND.width / 2;
  const out: Rect[] = [];
  const row = edge.row === null ? undefined : ys[edge.row + 1];
  if (row !== undefined) {
    const middle = row + TABLE.border / 2;
    out.push({ left: box.left, top: middle - half, right: box.right, bottom: middle + half });
  }
  const column = edge.column === null ? undefined : xs[edge.column + 1];
  if (column !== undefined) {
    const middle = column + TABLE.border / 2;
    out.push({ left: middle - half, top: box.top, right: middle + half, bottom: box.bottom });
  }
  return out;
}

/**
 * Sizes scaled to add up to `total`, none under its least: those that would go under it held
 * there and the rest scaled to make up the total, so they keep their shares of it (TradingView's
 * rule as the capture has it, distributeSizes); at least the least sizes' total.
 */
export function fitSizes(
  sizes: readonly number[],
  mins: readonly number[],
  total: number,
): number[] {
  const least = (i: number) => mins[i] ?? 0;
  const out = sizes.map((size, i) => Math.max(size, least(i)));
  const target = Math.max(total, sum(mins));
  const held = new Set<number>();
  for (let round = 0; round <= out.length; round++) {
    let heldTotal = 0;
    let free = 0;
    for (let i = 0; i < out.length; i++) {
      if (held.has(i)) heldTotal += least(i);
      else free += out[i] as number;
    }
    if (free <= 0) break;
    const scale = (target - heldTotal) / free;
    let more = false;
    for (let i = 0; i < out.length; i++) {
      if (!held.has(i) && (out[i] as number) * scale < least(i)) {
        held.add(i);
        out[i] = least(i);
        more = true;
      }
    }
    if (more) continue;
    for (let i = 0; i < out.length; i++) {
      if (!held.has(i)) out[i] = (out[i] as number) * scale;
    }
    break;
  }
  return out;
}

const isLeft = (corner: number) => corner === 0 || corner === 1;
const isTop = (corner: number) => corner === 0 || corner === 2;

/**
 * Where a corner dragged to `at` can go: at least the table's least width and height from the
 * corner across from it, which stays (every column its least width, every row its least height).
 */
export function cornerLimit(layout: TableLayout, corner: number, at: Pt): Pt {
  const { xs, ys } = layout;
  const left = xs[0] as number;
  const right = xs[xs.length - 1] as number;
  const top = ys[0] as number;
  const bottom = ys[ys.length - 1] as number;
  const width = layout.minWidth * layout.widths.length;
  const height = sum(layout.rowMins);
  return {
    x: isLeft(corner) ? Math.min(at.x, right - width) : Math.max(at.x, left + width),
    y: isTop(corner) ? Math.min(at.y, bottom - height) : Math.max(at.y, top + height),
  };
}

/** A table's new top left and sizes, CSS px, as a corner dragged makes it. */
export interface TableResize {
  left: number;
  top: number;
  widths: number[];
  heights: number[];
}

/**
 * The table with a corner at `at` (kept by `cornerLimit`), the corner across from it staying where
 * it is ("You can set the size by dragging one of the corner points", its Help Center): its
 * columns and rows scaled to the new width and height, each kept at least its least (`fitSizes`).
 */
export function resizeTable(layout: TableLayout, corner: number, at: Pt): TableResize {
  const { xs, ys } = layout;
  const to = cornerLimit(layout, corner, at);
  const left = xs[0] as number;
  const right = xs[xs.length - 1] as number;
  const top = ys[0] as number;
  const bottom = ys[ys.length - 1] as number;
  const width = isLeft(corner) ? right - to.x : to.x - left;
  const height = isTop(corner) ? bottom - to.y : to.y - top;
  return {
    left: isLeft(corner) ? to.x : left,
    top: isTop(corner) ? to.y : top,
    widths: fitSizes(
      layout.widths,
      layout.widths.map(() => layout.minWidth),
      width,
    ),
    heights: fitSizes(layout.heights, layout.rowMins, height),
  };
}

/**
 * The table with a border dragged `dx` and `dy` px from where it was taken (TradingView: "hover
 * over the border you want to change … and you can drag it to the desired size"): its column as
 * much wider, its row as much taller, none under its least; the other columns and rows as they
 * were kept, a row as tall as its text staying so.
 */
export function resizeEdge(
  table: DrawingTable,
  layout: TableLayout,
  edge: TableEdge,
  dx: number,
  dy: number,
): DrawingTable {
  const { column, row } = edge;
  const widths =
    column === null
      ? table.widths
      : table.widths.map((width, c) =>
          c === column ? Math.max(layout.minWidth, (layout.widths[c] ?? width) + dx) : width,
        );
  const heights =
    row === null
      ? table.heights
      : table.heights.map((height, r) =>
          r === row ? Math.max(layout.rowMins[r] ?? 0, (layout.heights[r] ?? height) + dy) : height,
        );
  return widths === table.widths && heights === table.heights
    ? table
    : { ...table, widths, heights };
}
