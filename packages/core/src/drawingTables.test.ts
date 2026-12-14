import { describe, expect, it } from 'vitest';
import {
  type DrawingTable,
  MAX_DRAWING_TEXT,
  MAX_TABLE_COLUMNS,
  MAX_TABLE_ROWS,
  newTable,
} from './drawings.ts';
import {
  addedTo,
  canAdd,
  canRemove,
  cellText,
  hasCell,
  nearestCell,
  nextCell,
  removedFrom,
  sameCell,
  tableColumns,
  tableRows,
  withCellText,
} from './drawingTables.ts';

/** A grid with its cells named by where they are: "r0c1" is the first row's second cell. */
function named(rows: number, columns: number): DrawingTable {
  const table = newTable(rows, columns);
  return {
    ...table,
    cells: table.cells.map((row, r) => row.map((_, c) => `r${r}c${c}`)),
    heights: table.heights.map((_, r) => r * 10),
    widths: table.widths.map((_, c) => 100 + c),
  };
}

const cell = (row: number, column: number) => ({ row, column });

describe('a Table’s grid (D5c)', () => {
  it('counts its rows and columns, and knows its cells', () => {
    const table = named(2, 3);
    expect([tableRows(table), tableColumns(table)]).toEqual([2, 3]);
    expect([
      hasCell(table, cell(1, 2)),
      hasCell(table, cell(2, 0)),
      hasCell(table, cell(0, 3)),
    ]).toEqual([true, false, false]);
    expect([hasCell(table, cell(-1, 0)), hasCell(table, cell(0.5, 0))]).toEqual([false, false]);
    expect([cellText(table, cell(1, 2)), cellText(table, cell(5, 5))]).toEqual(['r1c2', '']);
  });

  it('takes a cell’s text, leaving the grid it came from and the other rows as they were', () => {
    const table = named(2, 2);
    const typed = withCellText(table, cell(1, 0), 'Entry\n1.25');
    expect(typed.cells).toEqual([
      ['r0c0', 'r0c1'],
      ['Entry\n1.25', 'r1c1'],
    ]);
    expect(table.cells[1]?.[0]).toBe('r1c0');
    // The untouched row is the same row; the sizes the same arrays.
    expect(typed.cells[0]).toBe(table.cells[0]);
    expect([typed.widths, typed.heights]).toEqual([table.widths, table.heights]);
    // The same grid back when nothing changes, or the cell isn't in it.
    expect(withCellText(table, cell(0, 0), 'r0c0')).toBe(table);
    expect(withCellText(table, cell(4, 0), 'x')).toBe(table);
    // At most MAX_DRAWING_TEXT long.
    const long = withCellText(table, cell(0, 0), 'y'.repeat(MAX_DRAWING_TEXT + 1));
    expect(cellText(long, cell(0, 0))).toHaveLength(MAX_DRAWING_TEXT);
  });

  it('adds a row below the picked cell, as tall as its text, and at the end with none picked', () => {
    const table = named(3, 2);
    const below = addedTo(table, 'row', cell(0, 1));
    expect(below.cells.map((row) => row[0])).toEqual(['r0c0', '', 'r1c0', 'r2c0']);
    expect(below.cells[1]).toEqual(['', '']);
    expect(below.heights).toEqual([0, 0, 10, 20]);
    expect(below.widths).toBe(table.widths);
    const end = addedTo(table, 'row', null);
    expect(end.cells.map((row) => row[0])).toEqual(['r0c0', 'r1c0', 'r2c0', '']);
    expect(end.heights).toEqual([0, 10, 20, 0]);
    // A cell that isn't in the grid counts as none.
    expect(addedTo(table, 'row', cell(9, 9)).cells.at(-1)).toEqual(['', '']);
  });

  it('adds a column right of the picked cell, 120 px, and at the end with none picked', () => {
    const table = named(2, 3);
    const right = addedTo(table, 'column', cell(1, 0));
    expect(right.cells).toEqual([
      ['r0c0', '', 'r0c1', 'r0c2'],
      ['r1c0', '', 'r1c1', 'r1c2'],
    ]);
    expect(right.widths).toEqual([100, 120, 101, 102]);
    expect(right.heights).toBe(table.heights);
    const end = addedTo(table, 'column', null);
    expect(end.cells[0]).toEqual(['r0c0', 'r0c1', 'r0c2', '']);
    expect(end.widths).toEqual([100, 101, 102, 120]);
    expect(table.cells[0]).toEqual(['r0c0', 'r0c1', 'r0c2']);
  });

  it('adds no row or column past 100 of them (ours, §11)', () => {
    const tall = newTable(MAX_TABLE_ROWS, 1);
    expect([canAdd(tall, 'row'), canAdd(tall, 'column')]).toEqual([false, true]);
    expect(addedTo(tall, 'row', null)).toBe(tall);
    const wide = newTable(1, MAX_TABLE_COLUMNS);
    expect([canAdd(wide, 'row'), canAdd(wide, 'column')]).toEqual([true, false]);
    expect(addedTo(wide, 'column', cell(0, 0))).toBe(wide);
  });

  it('removes the picked cell’s row or column, never the last one', () => {
    const table = named(3, 3);
    const noRow = removedFrom(table, 'row', cell(1, 2));
    expect(noRow.cells.map((row) => row[0])).toEqual(['r0c0', 'r2c0']);
    expect(noRow.heights).toEqual([0, 20]);
    const noColumn = removedFrom(table, 'column', cell(2, 0));
    expect(noColumn.cells[2]).toEqual(['r2c1', 'r2c2']);
    expect(noColumn.widths).toEqual([101, 102]);
    const single = named(1, 1);
    expect([canRemove(single, 'row'), canRemove(single, 'column')]).toEqual([false, false]);
    expect(removedFrom(single, 'row', cell(0, 0))).toBe(single);
    expect(removedFrom(single, 'column', cell(0, 0))).toBe(single);
    // Off the grid: nothing removed.
    expect(removedFrom(table, 'row', cell(3, 0))).toBe(table);
  });

  it('keeps a picked cell in the grid after a row or column goes', () => {
    const table = named(2, 2);
    expect(nearestCell(table, cell(2, 1))).toEqual(cell(1, 1));
    expect(nearestCell(table, cell(1, 5))).toEqual(cell(1, 1));
    expect(nearestCell(table, cell(-1, -1))).toEqual(cell(0, 0));
  });

  it('goes along the row with Tab and down to the next, the last round to the first; back with Shift', () => {
    const table = named(2, 3);
    expect(nextCell(table, cell(0, 0))).toEqual(cell(0, 1));
    expect(nextCell(table, cell(0, 2))).toEqual(cell(1, 0));
    expect(nextCell(table, cell(1, 2))).toEqual(cell(0, 0));
    expect(nextCell(table, cell(0, 0), true)).toEqual(cell(1, 2));
    expect(nextCell(table, cell(1, 0), true)).toEqual(cell(0, 2));
    // A table of one cell stays on it.
    expect(nextCell(named(1, 1), cell(0, 0))).toEqual(cell(0, 0));
  });

  it('tells the same cell, or none, from another', () => {
    expect([
      sameCell(cell(1, 2), cell(1, 2)),
      sameCell(cell(1, 2), cell(2, 1)),
      sameCell(null, null),
      sameCell(cell(0, 0), null),
    ]).toEqual([true, false, true, false]);
  });
});
