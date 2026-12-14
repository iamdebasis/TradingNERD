import { sameCell, type TableCell } from '@tradingnerd/core';
import type { Rect } from './geometry';
import { drawField, withAlpha } from './paint';
import {
  edgeBands,
  TABLE,
  TABLE_EDGE_BAND,
  TABLE_PICKED,
  type TableEdge,
  type TableLayout,
} from './table';

/**
 * Painting TradingView's Table (docs/SPEC.md §6.24, D5c): its background, its lines on whole
 * device pixels, as sharp as the chart's own, its cells' text, the picked cell's blue edge and a
 * border's band while it's under the pointer or dragged. `DrawingLayer` paints each Table with
 * this, from what table.ts lays out.
 */

/** A Table's colors as painted: its background (null when it's off) and its lines'. */
export interface TableColors {
  fill: string | null;
  border: string;
}

/** What else a Table shows: the cell typed in (its text is the app's field's), the cell picked, a border. */
export interface TableState {
  typed: TableCell | null;
  picked: TableCell | null;
  edge: TableEdge | null;
}

/** A Table's edges in device px: each line's first device px, and how many a line is wide. */
interface DeviceGrid {
  xs: number[];
  ys: number[];
  wx: number;
  wy: number;
  sx: number;
  sy: number;
}

/**
 * The grid on the device's pixels at its scale (`sx` and `sy` device px a CSS px): each edge on
 * the device px it rounds to, each line `TABLE.border` CSS px wide, one device px at least, so
 * every line is as sharp and as wide as every other.
 */
function deviceGrid(layout: TableLayout, sx: number, sy: number): DeviceGrid {
  return {
    xs: layout.xs.map((x) => Math.round(x * sx)),
    ys: layout.ys.map((y) => Math.round(y * sy)),
    wx: Math.max(1, Math.round(TABLE.border * sx)),
    wy: Math.max(1, Math.round(TABLE.border * sy)),
    sx,
    sy,
  };
}

/** A box in device px back in CSS px. */
function cssRect(grid: DeviceGrid, left: number, top: number, right: number, bottom: number): Rect {
  return {
    left: left / grid.sx,
    top: top / grid.sy,
    right: right / grid.sx,
    bottom: bottom / grid.sy,
  };
}

/** Round all of it, its outer lines too, in CSS px on whole device px. */
export function tableBox(layout: TableLayout, sx: number, sy: number): Rect {
  const grid = deviceGrid(layout, sx, sy);
  const { xs, ys, wx, wy } = grid;
  const right = (xs[xs.length - 1] as number) + wx;
  const bottom = (ys[ys.length - 1] as number) + wy;
  return cssRect(grid, xs[0] as number, ys[0] as number, right, bottom);
}

/** Its lines, each a box in CSS px on whole device px: the columns' edges, then the rows'. */
export function tableLines(layout: TableLayout, sx: number, sy: number): Rect[] {
  const grid = deviceGrid(layout, sx, sy);
  const { xs, ys, wx, wy } = grid;
  const left = xs[0] as number;
  const top = ys[0] as number;
  const right = (xs[xs.length - 1] as number) + wx;
  const bottom = (ys[ys.length - 1] as number) + wy;
  return [
    ...xs.map((x) => cssRect(grid, x, top, x + wx, bottom)),
    ...ys.map((y) => cssRect(grid, left, y, right, y + wy)),
  ];
}

/** A cell's inside, between its lines, in CSS px on whole device px; null off the grid. */
export function cellInside(
  layout: TableLayout,
  cell: TableCell,
  sx: number,
  sy: number,
): Rect | null {
  const grid = deviceGrid(layout, sx, sy);
  const { xs, ys, wx, wy } = grid;
  const left = xs[cell.column];
  const right = xs[cell.column + 1];
  const top = ys[cell.row];
  const bottom = ys[cell.row + 1];
  if (left === undefined || right === undefined || top === undefined || bottom === undefined) {
    return null;
  }
  return cssRect(grid, left + wx, top + wy, right, bottom);
}

/**
 * The picked cell's blue edge: `TABLE.picked` CSS px wide inside its lines, a device px at least
 * (TradingView's image of a table, September 2025: 2 px inside the cell's lines). Its outer box
 * and its inner one, for an even-odd fill; null off the grid.
 */
export function pickedFrame(
  layout: TableLayout,
  cell: TableCell,
  sx: number,
  sy: number,
): { outer: Rect; inner: Rect } | null {
  const outer = cellInside(layout, cell, sx, sy);
  if (!outer) return null;
  const wx = Math.max(1, Math.round(TABLE.picked * sx)) / sx;
  const wy = Math.max(1, Math.round(TABLE.picked * sy)) / sy;
  const inner = {
    left: outer.left + wx,
    top: outer.top + wy,
    right: Math.max(outer.left + wx, outer.right - wx),
    bottom: Math.max(outer.top + wy, outer.bottom - wy),
  };
  return { outer, inner };
}

/** Two boxes that overlap. */
function overlaps(a: Rect, b: Rect): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

const rectOn = (ctx: CanvasRenderingContext2D, rect: Rect) =>
  ctx.rect(rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top);

/**
 * A Table on a pane `view` px big: its background under its lines, its lines in one fill (so a
 * see-through color is no darker where they cross), each cell's text kept to its cell (but the
 * cell typed in, which the app's field shows, and those off the pane), then the picked cell's
 * blue edge and the band of a border under the pointer or dragged ("it will be highlighted in
 * blue": TradingView's Help Center, Table drawing tool).
 */
export function drawTable(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  colors: TableColors,
  state: TableState,
  view: Rect,
): void {
  const { a: sx, d: sy } = ctx.getTransform();
  ctx.save();
  if (colors.fill !== null) {
    const box = tableBox(layout, sx, sy);
    ctx.fillStyle = withAlpha(colors.fill, 1);
    ctx.fillRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
  }
  ctx.fillStyle = withAlpha(colors.border, 1);
  ctx.beginPath();
  for (const line of tableLines(layout, sx, sy)) rectOn(ctx, line);
  ctx.fill();
  for (const [r, row] of layout.fields.entries()) {
    for (const [c, field] of row.entries()) {
      if (field.lines.length === 0 || !field.box) continue;
      const cell = { row: r, column: c };
      if (sameCell(state.typed, cell) || !overlaps(field.box, view)) continue;
      const inside = cellInside(layout, cell, sx, sy);
      if (!inside) continue;
      ctx.save();
      ctx.beginPath();
      rectOn(ctx, inside);
      ctx.clip();
      drawField(ctx, field, 1);
      ctx.restore();
    }
  }
  const frame = state.picked ? pickedFrame(layout, state.picked, sx, sy) : null;
  if (frame) {
    ctx.fillStyle = TABLE_PICKED;
    ctx.beginPath();
    rectOn(ctx, frame.outer);
    rectOn(ctx, frame.inner);
    ctx.fill('evenodd');
  }
  if (state.edge) {
    ctx.fillStyle = TABLE_EDGE_BAND.color;
    ctx.beginPath();
    for (const band of edgeBands(layout, state.edge)) rectOn(ctx, band);
    ctx.fill();
  }
  ctx.restore();
}
