import {
  type DrawingTable,
  type DrawingText,
  defaultDrawingStyle,
  newTable,
  type TableCell,
} from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import {
  cellAt,
  cellLines,
  cellRect,
  cornerLimit,
  edgeAt,
  edgeBands,
  edgeHandle,
  edgeOf,
  fitSizes,
  layoutTable,
  minRowHeight,
  onTable,
  resizeEdge,
  resizeTable,
  TABLE,
  TABLE_EDGE_BAND,
  TABLE_EDGE_BASE,
  type TableLayout,
  tableHandles,
  textHeight,
} from './table';
import { type Measure, sizeOfFont } from './textBox';

/** 0.6 of the font's size a character, as the chart's tests measure text with no canvas. */
const measure: Measure = (text, font) => text.length * sizeOfFont(font) * 0.6;

/** The Table's text as a new one has it, with some of it changed. */
function textOf(change: Partial<DrawingText> = {}): DrawingText {
  return { ...defaultDrawingStyle('table').text, ...change };
}

/** A table's grid with these cells' text, its columns and rows as a new one's. */
function tableOf(cells: string[][], change: Partial<DrawingTable> = {}): DrawingTable {
  return {
    cells,
    widths: cells[0]?.map(() => 120) ?? [],
    heights: cells.map(() => 0),
    ...change,
  };
}

function layoutOf(
  table: DrawingTable = newTable(),
  text: Partial<DrawingText> = {},
  at = { x: 100, y: 50 },
  typing: TableCell | null = null,
): TableLayout {
  return layoutTable({ at, table, text: textOf(text), family: 'sans-serif', measure, typing });
}

describe('the Table’s grid (D5c)', () => {
  it('lays a new table out as TradingView’s: three columns of 120 px, three rows of 31 px', () => {
    const layout = layoutOf(newTable(), {}, { x: 100.4, y: 50.6 });
    expect(layout.xs).toEqual([100, 220, 340, 460]);
    expect(layout.ys).toEqual([51, 82, 113, 144]);
    expect(layout.widths).toEqual([120, 120, 120]);
    expect(layout.heights).toEqual([31, 31, 31]);
    // Its outer lines 1 px right of and under its last edges.
    expect(layout.box).toEqual({ left: 100, top: 51, right: 461, bottom: 145 });
  });

  it('puts each edge on a whole px from the point, each rounded on its own', () => {
    const table = tableOf([['', '', '']], { widths: [100.3, 100.3, 100.3] });
    const layout = layoutOf(table, {}, { x: 10.4, y: 0 });
    // 10.4 + 100.3 = 110.7, + 200.6 = 211, + 300.9 = 311.3.
    expect(layout.xs).toEqual([10, 111, 211, 311]);
  });

  it('makes a row 32 px for a line of 14 px text, 31 px with none (TradingView’s image)', () => {
    expect(minRowHeight(14)).toBe(31);
    expect(textHeight(1, 14)).toBe(32);
    expect(textHeight(0, 14)).toBe(0);
    const layout = layoutOf(
      tableOf([
        ['A', ''],
        ['', ''],
      ]),
    );
    expect(layout.heights).toEqual([32, 31]);
    expect(layout.rowMins).toEqual([32, 31]);
  });

  it('makes a row as tall as its tallest cell’s lines, 1.3 times their size apart', () => {
    // Two lines: 14 + 14 + 0.3 × 14 between them, and 2 × (8 + 1) round them.
    expect(textHeight(2, 14)).toBeCloseTo(50.2, 10);
    const layout = layoutOf(
      tableOf([
        ['A', 'B\nC'],
        ['', ''],
      ]),
    );
    expect(layout.heights[0]).toBeCloseTo(50.2, 10);
    expect(layout.ys[1]).toBe(100);
  });

  it('keeps a row taller than its text as it was made, and its text’s need over that', () => {
    const tall = layoutOf(tableOf([['A'], ['']], { heights: [60, 0] }));
    expect(tall.heights).toEqual([60, 31]);
    const short = layoutOf(tableOf([['A\nB\nC'], ['']], { heights: [40, 0] }));
    expect(short.heights[0]).toBeCloseTo(textHeight(3, 14), 10);
  });

  it('breaks a cell’s text to fit inside its column, its line breaks kept, a long word broken', () => {
    // 102 px inside a 120 px column: 12 characters of 8.4 px.
    expect(cellLines('aaaa bbbb cccc', 102, '14px X', measure)).toEqual(['aaaa bbbb', 'cccc']);
    expect(cellLines('one\n\ntwo', 102, '14px X', measure)).toEqual(['one', '', 'two']);
    expect(cellLines('x'.repeat(30), 102, '14px X', measure)).toEqual([
      'x'.repeat(12),
      'x'.repeat(12),
      'x'.repeat(6),
    ]);
    expect(cellLines('', 102, '14px X', measure)).toEqual([]);
    // Only spaces is a line of them, as TradingView's: only no text has none.
    expect(cellLines('  ', 102, '14px X', measure)).toEqual(['  ']);
    const layout = layoutOf(tableOf([['aaaa bbbb cccc']]));
    expect(layout.fields[0]?.[0]?.lines).toEqual(['aaaa bbbb', 'cccc']);
  });

  it('keeps a column at least a “0” and its padding wide, at any size', () => {
    // A "0" at 14 px is 8.4 px with this measure: 8.4 + 2 × 8 + 2 × 1.
    const layout = layoutOf(tableOf([['', '']], { widths: [5, 120] }));
    expect(layout.minWidth).toBeCloseTo(26.4, 10);
    expect(layout.widths[0]).toBeCloseTo(26.4, 10);
    expect(layout.widths[1]).toBe(120);
    const big = layoutOf(tableOf([['', '']], { widths: [30, 120] }), { size: 40 });
    expect(big.widths[0]).toBeCloseTo(24 + 18, 10);
  });

  it('puts a cell’s text 9 px in from its left edge, its lines’ middles where TradingView has them', () => {
    const layout = layoutOf(tableOf([['A\nB', 'C']]), {}, { x: 100, y: 50 });
    const field = layout.fields[0]?.[1];
    if (!field) throw new Error('no field');
    expect(field.left).toBe(220 + 1 + 8);
    // The first line's middle 1 + 8 + 0.55 × 14 under the row's edge.
    expect(field.top + field.lineHeight / 2).toBeCloseTo(50 + 9 + 7.7, 10);
    expect(field.lineHeight).toBeCloseTo(18.2, 10);
    expect(field.width).toBe(102);
    expect(field.wrapWidth).toBe(102);
    expect(field.breakWords).toBe(true);
    expect(field.align).toBe('left');
    expect(field.color).toBe('#DBDBDB');
    expect(field.font).toBe('14px sans-serif');
    // Its box the cell's inside, between its lines.
    expect(field.box).toEqual({ left: 221, top: 51, right: 340, bottom: layout.ys[1] });
    expect(layout.fields[0]?.[0]?.lines).toEqual(['A', 'B']);
  });

  it('lines a cell’s text up by the table’s Text alignment', () => {
    for (const alignH of ['left', 'center', 'right'] as const) {
      const field = layoutOf(tableOf([['A']]), { alignH }).fields[0]?.[0];
      expect(field?.align).toBe(alignH);
    }
  });

  it('gives an empty cell no lines, but one to type on while it’s typed in', () => {
    const table = tableOf([
      ['', 'B'],
      ['', ''],
    ]);
    expect(layoutOf(table).fields[1]?.[0]?.lines).toEqual([]);
    const typed = layoutOf(table, {}, undefined, { row: 1, column: 0 });
    expect(typed.fields[1]?.[0]?.lines).toEqual(['']);
    expect(typed.fields[1]?.[0]?.height).toBeCloseTo(18.2, 10);
    // Its row stays as tall as before: the line to type on fits it.
    expect(typed.heights).toEqual(layoutOf(table).heights);
  });

  it('has a handle at each corner, on its outer lines, in TradingView’s order', () => {
    const handles = tableHandles(layoutOf());
    expect(handles.map((handle) => [handle.x, handle.y, handle.point, handle.square])).toEqual([
      [100.5, 50.5, 0, false],
      [100.5, 143.5, 1, false],
      [460.5, 50.5, 2, false],
      [460.5, 143.5, 3, false],
    ]);
  });

  it('finds the cell at a place, the last row’s and column’s outer lines theirs', () => {
    const layout = layoutOf();
    // Its columns' edges at 100, 220, 340 and 460 across, its rows' at 50, 81, 112 and 143 down.
    expect(cellAt(layout, { x: 101, y: 51 })).toEqual({ row: 0, column: 0 });
    expect(cellAt(layout, { x: 219.9, y: 80.9 })).toEqual({ row: 0, column: 0 });
    // A line between two cells is the next one's.
    expect(cellAt(layout, { x: 220, y: 81 })).toEqual({ row: 1, column: 1 });
    expect(cellAt(layout, { x: 461, y: 144 })).toEqual({ row: 2, column: 2 });
    expect(cellAt(layout, { x: 99.9, y: 60 })).toBeNull();
    expect(cellAt(layout, { x: 300, y: 144.1 })).toBeNull();
  });

  it('finds a row’s bottom border, a column’s right one, or both, within 3 px of the line', () => {
    const layout = layoutOf();
    // The first row's line from 81 to 82 down: 3 px either side of it, from 78 to 85.
    expect(edgeAt(layout, { x: 150, y: 81.5 })).toEqual({ row: 0, column: null });
    expect(edgeAt(layout, { x: 150, y: 78 })).toEqual({ row: 0, column: null });
    expect(edgeAt(layout, { x: 150, y: 85 })).toEqual({ row: 0, column: null });
    expect(edgeAt(layout, { x: 150, y: 77.9 })).toBeNull();
    expect(edgeAt(layout, { x: 150, y: 85.1 })).toBeNull();
    expect(edgeAt(layout, { x: 341, y: 100 })).toEqual({ row: null, column: 1 });
    // The outer right and bottom lines are the last column’s and row’s.
    expect(edgeAt(layout, { x: 460.5, y: 100 })).toEqual({ row: null, column: 2 });
    expect(edgeAt(layout, { x: 150, y: 143.5 })).toEqual({ row: 2, column: null });
    // Where two cross, both.
    expect(edgeAt(layout, { x: 220.5, y: 81.5 })).toEqual({ row: 0, column: 0 });
    // The top and left lines aren't borders to drag, nor is anywhere off the table's length.
    expect(edgeAt(layout, { x: 150, y: 50.5 })).toBeNull();
    expect(edgeAt(layout, { x: 100.5, y: 60 })).toBeNull();
    expect(edgeAt(layout, { x: 90, y: 81.5 })).toBeNull();
  });

  it('takes the pointer on its box and within 3 px round it', () => {
    const layout = layoutOf();
    expect(onTable(layout, { x: 300, y: 100 })).toBe(true);
    // Its box from 100, 50 to 461, 144, its outer lines in it.
    expect(onTable(layout, { x: 97, y: 47 })).toBe(true);
    expect(onTable(layout, { x: 464, y: 147 })).toBe(true);
    expect(onTable(layout, { x: 96.9, y: 100 })).toBe(false);
    expect(onTable(layout, { x: 300, y: 147.1 })).toBe(false);
  });

  it('gives a cell’s inside for its blue, and a hovered border’s 7 px bands', () => {
    const layout = layoutOf();
    expect(cellRect(layout, { row: 1, column: 2 })).toEqual({
      left: 341,
      top: 82,
      right: 460,
      bottom: 112,
    });
    expect(cellRect(layout, { row: 3, column: 0 })).toBeNull();
    expect(TABLE_EDGE_BAND.width).toBe(7);
    expect(edgeBands(layout, { row: 0, column: 1 })).toEqual([
      { left: 100, top: 78, right: 461, bottom: 85 },
      { left: 337, top: 50, right: 344, bottom: 144 },
    ]);
  });

  it('numbers a border’s handle past the corners and reads it back', () => {
    expect(TABLE_EDGE_BASE).toBe(1024);
    for (const edge of [
      { row: 0, column: null },
      { row: null, column: 0 },
      { row: 4, column: 7 },
      { row: 99, column: 99 },
    ]) {
      const handle = edgeHandle(edge);
      expect(handle).toBeGreaterThanOrEqual(TABLE_EDGE_BASE);
      expect(edgeOf(handle)).toEqual(edge);
    }
    expect(edgeOf(0)).toBeNull();
    expect(edgeOf(3)).toBeNull();
    expect(edgeOf(TABLE_EDGE_BASE)).toBeNull();
  });
});

describe('the Table resized (D5c)', () => {
  const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

  it('scales sizes to a total, each keeping its share', () => {
    const sizes = fitSizes([100, 50, 50], [10, 10, 10], 400);
    expect(sizes).toEqual([200, 100, 100]);
    expect(fitSizes([100, 50, 50], [10, 10, 10], 100)).toEqual([50, 25, 25]);
  });

  it('holds a size at its least and shares the rest among the others', () => {
    const sizes = fitSizes([100, 20, 80], [30, 20, 30], 120);
    // The 20 can't shrink; 100 and 80 share the 100 left, 100 : 80.
    expect(sizes[1]).toBe(20);
    expect(sizes[0]).toBeCloseTo(55.5556, 3);
    expect(sizes[2]).toBeCloseTo(44.4444, 3);
    expect(sum(sizes)).toBeCloseTo(120, 10);
    // One that would go under its least once the others are scaled is held there too.
    const held = fitSizes([100, 40], [30, 35], 70);
    expect(held).toEqual([35, 35]);
  });

  it('never goes under the least sizes’ total', () => {
    expect(fitSizes([100, 100], [30, 40], 10)).toEqual([30, 40]);
    expect(fitSizes([], [], 100)).toEqual([]);
  });

  it('keeps a corner dragged at least the least table from the corner across from it', () => {
    const layout = layoutOf();
    // Three columns of 26.4 px and three rows of 31 px at least.
    const least = { width: 3 * layout.minWidth, height: 93 };
    expect(cornerLimit(layout, 3, { x: 0, y: 0 })).toEqual({
      x: 100 + least.width,
      y: 50 + least.height,
    });
    expect(cornerLimit(layout, 0, { x: 900, y: 900 })).toEqual({
      x: 460 - least.width,
      y: 143 - least.height,
    });
    expect(cornerLimit(layout, 1, { x: 50, y: 300 })).toEqual({ x: 50, y: 300 });
    expect(cornerLimit(layout, 2, { x: 600, y: 10 })).toEqual({ x: 600, y: 10 });
  });

  it('grows the table from its bottom right corner, its top left staying', () => {
    const layout = layoutOf();
    const resized = resizeTable(layout, 3, { x: 820, y: 236 });
    expect(resized.left).toBe(100);
    expect(resized.top).toBe(50);
    expect(resized.widths).toEqual([240, 240, 240]);
    expect(resized.heights).toEqual([62, 62, 62]);
  });

  it('moves the top left with its corner, the bottom right staying', () => {
    const layout = layoutOf();
    const resized = resizeTable(layout, 0, { x: 280, y: 50 });
    expect(resized.left).toBe(280);
    expect(resized.top).toBe(50);
    expect(sum(resized.widths)).toBeCloseTo(180, 10);
    expect(resized.widths.every((width) => Math.abs(width - 60) < 1e-9)).toBe(true);
    // Its bottom left: the left moves, the bottom with the pointer.
    const left = resizeTable(layout, 1, { x: 40, y: 200 });
    expect(left.left).toBe(40);
    expect(sum(left.widths)).toBeCloseTo(420, 10);
    expect(sum(left.heights)).toBeCloseTo(150, 10);
  });

  it('keeps a row as tall as its text however small its corner makes the table', () => {
    const layout = layoutOf(tableOf([['A\nB\nC'], ['']]));
    const resized = resizeTable(layout, 3, { x: 0, y: 0 });
    expect(resized.heights[0]).toBeCloseTo(textHeight(3, 14), 10);
    expect(resized.heights[1]).toBe(31);
    expect(resized.widths[0]).toBeCloseTo(layout.minWidth, 10);
  });

  it('widens a column by as far as its border is dragged, the others as they were', () => {
    const table = newTable();
    const layout = layoutOf(table);
    const wider = resizeEdge(table, layout, { row: null, column: 1 }, 35, 0);
    expect(wider.widths).toEqual([120, 155, 120]);
    expect(wider.heights).toBe(table.heights);
    expect(wider.cells).toBe(table.cells);
    // Never under a "0" and its padding.
    const narrow = resizeEdge(table, layout, { row: null, column: 0 }, -500, 0);
    expect(narrow.widths[0]).toBeCloseTo(layout.minWidth, 10);
  });

  it('makes a row as much taller, the other rows still as tall as their text', () => {
    const table = tableOf([
      ['A', ''],
      ['', ''],
    ]);
    const layout = layoutOf(table);
    const taller = resizeEdge(table, layout, { row: 1, column: null }, 0, 12);
    expect(taller.heights).toEqual([0, 43]);
    // Never under what its text needs.
    const shorter = resizeEdge(table, layout, { row: 0, column: null }, 0, -20);
    expect(shorter.heights).toEqual([32, 0]);
    // Both where two borders cross.
    const both = resizeEdge(table, layout, { row: 0, column: 0 }, 10, 10);
    expect(both.widths).toEqual([130, 120]);
    expect(both.heights).toEqual([42, 0]);
  });

  it('leaves the grid as it was when nothing is dragged', () => {
    const table = newTable();
    expect(resizeEdge(table, layoutOf(table), { row: null, column: null }, 5, 5)).toBe(table);
  });

  it('keeps TradingView’s measures', () => {
    expect(TABLE).toEqual({ pad: 8, border: 1, picked: 2, lineHeight: 1.3, reach: 3 });
  });
});
