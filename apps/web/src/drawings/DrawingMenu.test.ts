import {
  type Drawing,
  MAX_TABLE_COLUMNS,
  newDrawing,
  TABLE_COLUMN_WIDTH,
  type TableCell,
} from '@tradingnerd/core';
import { afterEach, describe, expect, it } from 'vitest';
import type { PopupMenuEntry, PopupMenuItem } from '../watchlist/PopupMenu';
import { drawingEntries } from './DrawingMenu';
import type { TemplatesState } from './templateStore';

const templates: TemplatesState = { status: 'ready', tools: {}, loadError: null, saveError: null };
const text = newDrawing('t', 'text', [{ time: 600, price: 10 }]);
const line = newDrawing('a', 'trend-line', [
  { time: 600, price: 10 },
  { time: 660, price: 11 },
]);
const table = newDrawing('g', 'table', [{ time: 600, price: 10 }]);
/** The Table's cell picked on the chart (D5c). */
let picked: TableCell | null = null;
const chart = {
  drawingAnchored: (drawing: Drawing, on: boolean): Drawing | null => ({
    ...drawing,
    anchored: on ? { x: 0.5, y: 0.5 } : null,
  }),
  drawingPickedCell: (): TableCell | null => picked,
};

/** The labels of a menu's rows, "—" for each dividing line. */
const labels = (entries: readonly PopupMenuEntry[]) =>
  entries.map((entry) =>
    entry === 'separator' ? '—' : 'label' in entry ? (entry as PopupMenuItem).label : 'custom',
  );

const entriesOf = (chosen: Drawing[], withChart = true) =>
  drawingEntries({
    chosen,
    prefs: { lockAll: false },
    templates,
    resolution: null,
    chart: withChart ? chart : undefined,
    onSelect: () => {},
    onSettings: () => {},
  });

describe('the drawings’ menu for a Text (D5a)', () => {
  it('has Anchor in its own section before Lock, as TradingView’s table menu has it', () => {
    const rows = labels(entriesOf([text]));
    const at = rows.indexOf('Anchor');
    expect(rows.slice(at - 1, at + 3)).toEqual(['—', 'Anchor', '—', 'Lock']);
  });

  it('checks Anchor while the Text is anchored', () => {
    const anchor = (drawing: Drawing) =>
      entriesOf([drawing]).find(
        (entry): entry is PopupMenuItem =>
          entry !== 'separator' && 'label' in entry && entry.label === 'Anchor',
      );
    expect(anchor(text)?.icon).toBeUndefined();
    expect(anchor({ ...text, anchored: { x: 0.2, y: 0.4 } })?.icon).toBeDefined();
  });

  it('has no Anchor for a tool that can’t be anchored, or without the chart', () => {
    expect(labels(entriesOf([line]))).not.toContain('Anchor');
    expect(labels(entriesOf([text], false))).not.toContain('Anchor');
    expect(labels(entriesOf([text, line]))).not.toContain('Anchor');
  });
});

describe('the drawings’ menu for a Table (D5c)', () => {
  afterEach(() => {
    picked = null;
  });

  const item = (entries: readonly PopupMenuEntry[], label: string) =>
    entries.find(
      (entry): entry is PopupMenuItem =>
        entry !== 'separator' && 'label' in entry && entry.label === label,
    );

  it('opens with Add column to right and Add row below, as TradingView’s image shows it', () => {
    expect(labels(entriesOf([table])).slice(0, 4)).toEqual([
      'Add column to right',
      'Add row below',
      '—',
      'Template',
    ]);
  });

  it('has Remove row and Remove column in a section of their own while a cell is picked', () => {
    picked = { row: 1, column: 2 };
    expect(labels(entriesOf([table])).slice(0, 7)).toEqual([
      'Add column to right',
      'Add row below',
      '—',
      'Remove row',
      'Remove column',
      '—',
      'Template',
    ]);
  });

  it('has Anchor, as its image shows it', () => {
    expect(labels(entriesOf([table]))).toContain('Anchor');
  });

  it('greys out the last row’s and the last column’s Remove, and Add when the table is full', () => {
    picked = { row: 0, column: 0 };
    const one = { ...table, table: { cells: [['']], widths: [TABLE_COLUMN_WIDTH], heights: [0] } };
    const entries = entriesOf([one]);
    expect(item(entries, 'Remove row')?.disabled).toBe(true);
    expect(item(entries, 'Remove column')?.disabled).toBe(true);
    expect(item(entries, 'Add row below')?.disabled).toBe(false);
    const wide = {
      ...table,
      table: {
        cells: [Array.from({ length: MAX_TABLE_COLUMNS }, () => '')],
        widths: Array.from({ length: MAX_TABLE_COLUMNS }, () => TABLE_COLUMN_WIDTH),
        heights: [0],
      },
    };
    const full = entriesOf([wide]);
    expect(item(full, 'Add column to right')?.disabled).toBe(true);
    expect(item(full, 'Add row below')?.disabled).toBe(false);
    expect(item(full, 'Remove column')?.disabled).toBe(false);
  });

  it('greys them all out while the table is locked', () => {
    picked = { row: 1, column: 1 };
    const entries = entriesOf([{ ...table, locked: true }]);
    for (const label of ['Add column to right', 'Add row below', 'Remove row', 'Remove column']) {
      expect(item(entries, label)?.disabled).toBe(true);
    }
    expect(item(entriesOf([table]), 'Remove row')?.disabled).toBe(false);
  });

  it('has none of them for several drawings, or without the chart (the Object tree’s menu)', () => {
    picked = { row: 0, column: 0 };
    for (const rows of [labels(entriesOf([table, text])), labels(entriesOf([table], false))]) {
      expect(rows).not.toContain('Add column to right');
      expect(rows).not.toContain('Remove row');
    }
  });
});
