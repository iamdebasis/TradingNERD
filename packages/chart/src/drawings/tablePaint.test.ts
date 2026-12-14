import {
  type DrawingTable,
  defaultDrawingStyle,
  newTable,
  type TableCell,
} from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import type { Rect } from './geometry';
import { layoutTable, TABLE_EDGE_BAND, TABLE_PICKED, type TableLayout } from './table';
import {
  cellInside,
  drawTable,
  pickedFrame,
  type TableColors,
  type TableState,
  tableBox,
  tableLines,
} from './tablePaint';
import { type Measure, sizeOfFont } from './textBox';

/**
 * A canvas context that writes down what's drawn on it: each call with its arguments, and the
 * color set at each fill. Its transform scales by `scale` (device px a CSS px).
 */
class Recorder {
  calls: string[] = [];
  fillStyle = '';
  font = '';
  textAlign = 'start';
  textBaseline = 'alphabetic';
  private readonly scale: number;
  constructor(scale = 2) {
    this.scale = scale;
  }
  getTransform() {
    return { a: this.scale, d: this.scale };
  }
  save() {
    this.calls.push('save');
  }
  restore() {
    this.calls.push('restore');
  }
  beginPath() {
    this.calls.push('beginPath');
  }
  clip() {
    this.calls.push('clip');
  }
  translate(x: number, y: number) {
    this.calls.push(`translate ${round(x)} ${round(y)}`);
  }
  rect(x: number, y: number, width: number, height: number) {
    this.calls.push(`rect ${round(x)} ${round(y)} ${round(width)} ${round(height)}`);
  }
  fillRect(x: number, y: number, width: number, height: number) {
    const box = `${round(x)} ${round(y)} ${round(width)} ${round(height)}`;
    this.calls.push(`fillRect ${box} ${this.fillStyle}`);
  }
  fill(rule?: string) {
    this.calls.push(`fill ${rule ?? 'nonzero'} ${this.fillStyle}`);
  }
  measureText() {
    return { fontBoundingBoxAscent: 13, fontBoundingBoxDescent: 3 };
  }
  fillText(text: string, x: number, y: number) {
    this.calls.push(`fillText ${text} ${round(x)} ${round(y)} ${this.fillStyle} ${this.textAlign}`);
  }
}

const round = (value: number) => Math.round(value * 1000) / 1000;
const asContext = (recorder: Recorder) => recorder as unknown as CanvasRenderingContext2D;

/** 0.6 of the font's size a character, as the chart's tests measure text with no canvas. */
const measure: Measure = (text, font) => text.length * sizeOfFont(font) * 0.6;

/** A table laid out at a point, as a new one is unless its grid is given. */
function layoutOf(
  table: DrawingTable = newTable(),
  at = { x: 100, y: 50 },
  typing: TableCell | null = null,
): TableLayout {
  const text = defaultDrawingStyle('table').text;
  return layoutTable({ at, table, text, family: 'sans-serif', measure, typing });
}

const COLORS: TableColors = { fill: '#0F0F0F', border: '#575757' };
const NONE: TableState = { typed: null, picked: null, edge: null };
const VIEW: Rect = { left: 0, top: 0, right: 800, bottom: 500 };

/** A box's edges in device px at a scale. */
const device = (rect: Rect, scale: number) =>
  [rect.left, rect.top, rect.right, rect.bottom].map((value) => round(value * scale));

describe('the Table on whole device px (D5c)', () => {
  it('puts its box round its outer lines', () => {
    expect(tableBox(layoutOf(), 2, 2)).toEqual({ left: 100, top: 50, right: 461, bottom: 144 });
  });

  it('puts each line on whole device px, a CSS px wide, at any scale', () => {
    const layout = layoutOf(newTable(), { x: 101, y: 50 });
    for (const scale of [1, 1.25, 1.5, 2, 3]) {
      const width = Math.max(1, Math.round(scale));
      for (const line of tableLines(layout, scale, scale)) {
        const [left, top, right, bottom] = device(line, scale);
        for (const edge of [left, top, right, bottom]) expect(Number.isInteger(edge)).toBe(true);
        // A column's line across, a row's down: each as wide as every other.
        const across = (right as number) - (left as number);
        const down = (bottom as number) - (top as number);
        expect(Math.min(across, down)).toBe(width);
      }
    }
  });

  it('draws 4 column lines and 4 row lines for a table of 3 by 3, its outer ones round it', () => {
    const lines = tableLines(layoutOf(), 2, 2);
    expect(lines).toHaveLength(8);
    expect(lines[0]).toEqual({ left: 100, top: 50, right: 101, bottom: 144 });
    expect(lines[3]).toEqual({ left: 460, top: 50, right: 461, bottom: 144 });
    expect(lines[4]).toEqual({ left: 100, top: 50, right: 461, bottom: 51 });
    expect(lines[7]).toEqual({ left: 100, top: 143, right: 461, bottom: 144 });
  });

  it('gives a cell’s inside between its lines, and none off the grid', () => {
    expect(cellInside(layoutOf(), { row: 1, column: 2 }, 2, 2)).toEqual({
      left: 341,
      top: 82,
      right: 460,
      bottom: 112,
    });
    expect(cellInside(layoutOf(), { row: 3, column: 0 }, 2, 2)).toBeNull();
  });

  it('edges the picked cell 2 px inside its lines, a device px at least', () => {
    const frame = pickedFrame(layoutOf(), { row: 0, column: 0 }, 2, 2);
    expect(frame).toEqual({
      outer: { left: 101, top: 51, right: 220, bottom: 81 },
      inner: { left: 103, top: 53, right: 218, bottom: 79 },
    });
    // 2 CSS px at 0.25 device px a CSS px is half a device px: one, then.
    const small = pickedFrame(layoutOf(), { row: 0, column: 0 }, 0.25, 0.25);
    expect(small && (small.inner.left - small.outer.left) * 0.25).toBe(1);
  });
});

describe('drawTable (D5c)', () => {
  it('paints its background, then its lines in one fill in its Border’s color', () => {
    const recorder = new Recorder();
    drawTable(asContext(recorder), layoutOf(), COLORS, NONE, VIEW);
    const { calls } = recorder;
    expect(calls[1]).toBe('fillRect 100 50 361 94 rgba(15, 15, 15, 1)');
    const fill = calls.indexOf('fill nonzero rgba(87, 87, 87, 1)');
    expect(fill).toBeGreaterThan(1);
    // Every line in the one path, so a see-through color is no darker where two cross.
    const lines = calls.slice(calls.indexOf('beginPath'), fill).filter((c) => c.startsWith('rect'));
    expect(lines).toHaveLength(8);
    expect(calls.filter((c) => c.startsWith('fill ')).length).toBe(1);
  });

  it('paints no background when it’s off, and keeps a color’s own opacity', () => {
    const recorder = new Recorder();
    drawTable(asContext(recorder), layoutOf(), { fill: null, border: '#57575780' }, NONE, VIEW);
    expect(recorder.calls.some((c) => c.startsWith('fillRect'))).toBe(false);
    expect(recorder.calls).toContain('fill nonzero rgba(87, 87, 87, 0.502)');
  });

  it('writes each cell’s text inside its cell, kept to it', () => {
    const recorder = new Recorder();
    const table = {
      ...newTable(),
      cells: [
        ['Entry', '', ''],
        ['', '', ''],
        ['', '', 'Exit'],
      ],
    };
    drawTable(asContext(recorder), layoutOf(table), COLORS, NONE, VIEW);
    const { calls } = recorder;
    const texts = calls.filter((c) => c.startsWith('fillText'));
    expect(texts).toHaveLength(2);
    // Its first line's middle 8 + 0.55 × 14 px under its line, its baseline 13 px under its
    // line's top, as the field typed in puts it.
    const top = 50 + 1 + 8 + 0.55 * 14 - (1.3 * 14) / 2;
    const baseline = Math.floor((1.3 * 14 - 16) / 2) + 13;
    expect(texts[0]).toBe(`fillText Entry 109 ${round(top + baseline)} #DBDBDB left`);
    // Each clipped to its cell's inside first (its row 32 px with a line of text in it).
    const entry = calls.indexOf(texts[0] as string);
    expect(calls.slice(entry - 6, entry)).toContain('rect 101 51 119 31');
    expect(calls.slice(entry - 6, entry)).toContain('clip');
  });

  it('leaves out the cell typed in, which the app’s field shows, and the cells off the pane', () => {
    const recorder = new Recorder();
    const table = {
      ...newTable(),
      cells: [
        ['A', 'B', 'C'],
        ['', 'D', ''],
        ['', '', ''],
      ],
    };
    const view = { left: 0, top: 0, right: 300, bottom: 500 };
    const state = { ...NONE, typed: { row: 1, column: 1 }, picked: { row: 1, column: 1 } };
    drawTable(asContext(recorder), layoutOf(table), COLORS, state, view);
    const texts = recorder.calls
      .filter((c) => c.startsWith('fillText'))
      .map((c) => c.split(' ')[1]);
    // C's column starts at 340, right of the pane's 300; D is typed in.
    expect(texts).toEqual(['A', 'B']);
  });

  it('edges the picked cell in TradingView’s blue, between its inside and 2 px in', () => {
    const recorder = new Recorder();
    const state = { ...NONE, picked: { row: 0, column: 0 } };
    drawTable(asContext(recorder), layoutOf(), COLORS, state, VIEW);
    const { calls } = recorder;
    const fill = calls.indexOf(`fill evenodd ${TABLE_PICKED}`);
    expect(fill).toBeGreaterThan(0);
    expect(calls.slice(fill - 3, fill)).toEqual([
      'beginPath',
      'rect 101 51 119 30',
      'rect 103 53 115 26',
    ]);
  });

  it('bands a border under the pointer: a row’s, a column’s, or both where they cross', () => {
    const row = new Recorder();
    drawTable(
      asContext(row),
      layoutOf(),
      COLORS,
      { ...NONE, edge: { row: 0, column: null } },
      VIEW,
    );
    const band = row.calls.indexOf(`fill nonzero ${TABLE_EDGE_BAND.color}`);
    expect(row.calls.slice(band - 2, band)).toEqual(['beginPath', 'rect 100 78 361 7']);
    const both = new Recorder();
    const edge = { row: 2, column: 0 };
    drawTable(asContext(both), layoutOf(), COLORS, { ...NONE, edge }, VIEW);
    const at = both.calls.indexOf(`fill nonzero ${TABLE_EDGE_BAND.color}`);
    expect(both.calls.slice(at - 3, at)).toEqual([
      'beginPath',
      'rect 100 140 361 7',
      'rect 217 50 7 94',
    ]);
  });

  it('paints the blue and the band over the text, and restores the canvas as it was', () => {
    const recorder = new Recorder();
    const table = {
      ...newTable(),
      cells: [
        ['A', '', ''],
        ['', '', ''],
        ['', '', ''],
      ],
    };
    const state = { ...NONE, picked: { row: 0, column: 0 }, edge: { row: 0, column: null } };
    drawTable(asContext(recorder), layoutOf(table), COLORS, state, VIEW);
    const { calls } = recorder;
    const text = calls.findIndex((c) => c.startsWith('fillText'));
    expect(text).toBeLessThan(calls.indexOf(`fill evenodd ${TABLE_PICKED}`));
    expect(calls.indexOf(`fill evenodd ${TABLE_PICKED}`)).toBeLessThan(
      calls.indexOf(`fill nonzero ${TABLE_EDGE_BAND.color}`),
    );
    const saves = calls.filter((c) => c === 'save').length;
    expect(calls.filter((c) => c === 'restore').length).toBe(saves);
    expect(calls.at(-1)).toBe('restore');
  });
});
