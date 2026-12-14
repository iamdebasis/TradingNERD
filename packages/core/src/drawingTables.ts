import {
  type DrawingTable,
  MAX_DRAWING_TEXT,
  MAX_TABLE_COLUMNS,
  MAX_TABLE_ROWS,
  TABLE_COLUMN_WIDTH,
} from './drawings.ts';

/**
 * A Table's grid as it's changed (docs/SPEC.md §5.27, D5c): a cell's text typed, a row or a
 * column added or removed, the next cell for Tab. Each makes a new grid, the one given left as
 * it was, so the store's undo keeps the grid before.
 *
 * TradingView's rules (its Help Center, Table drawing tool): "By default, new rows and columns
 * are added to the end. If a cell is selected, a new column will appear to its right, and a new
 * row will appear below it"; "Select the cell in it to delete a row or column and use the
 * context menu". A new column is 120 px (its image of a table with a column added, September
 * 2025), a new row as tall as its text (the third-party capture of TradingView's own). The last
 * row and the last column stay (the capture's: TradingView's isRemoveCellsAvailable).
 */

/** A Table's cell: its row and column, from 0 at its top left. */
export interface TableCell {
  row: number;
  column: number;
}

/** A row or a column, as the menu and the floating toolbar add and remove them. */
export type TableLine = 'row' | 'column';

export function tableRows(table: DrawingTable): number {
  return table.cells.length;
}

export function tableColumns(table: DrawingTable): number {
  return table.widths.length;
}

/** Whether a cell is in the grid. */
export function hasCell(table: DrawingTable, cell: TableCell): boolean {
  return (
    Number.isInteger(cell.row) &&
    Number.isInteger(cell.column) &&
    cell.row >= 0 &&
    cell.column >= 0 &&
    cell.row < tableRows(table) &&
    cell.column < tableColumns(table)
  );
}

/** A cell's text, empty off the grid. */
export function cellText(table: DrawingTable, cell: TableCell): string {
  return table.cells[cell.row]?.[cell.column] ?? '';
}

/** The grid with a cell's text, at most MAX_DRAWING_TEXT long; the same grid when it's that. */
export function withCellText(table: DrawingTable, cell: TableCell, value: string): DrawingTable {
  const text = value.slice(0, MAX_DRAWING_TEXT);
  if (!hasCell(table, cell) || cellText(table, cell) === text) return table;
  return {
    ...table,
    cells: table.cells.map((row, r) =>
      r === cell.row ? row.map((old, c) => (c === cell.column ? text : old)) : row,
    ),
  };
}

/** Whether a row, or a column, can be added (MAX_TABLE_ROWS, MAX_TABLE_COLUMNS). */
export function canAdd(table: DrawingTable, line: TableLine): boolean {
  return line === 'row'
    ? tableRows(table) < MAX_TABLE_ROWS
    : tableColumns(table) < MAX_TABLE_COLUMNS;
}

/** Whether a row, or a column, can be removed: never the last one. */
export function canRemove(table: DrawingTable, line: TableLine): boolean {
  return line === 'row' ? tableRows(table) > 1 : tableColumns(table) > 1;
}

/**
 * The grid with a row added below the cell, or a column added right of it; at the end when
 * there's no cell. The same grid when it's full.
 */
export function addedTo(
  table: DrawingTable,
  line: TableLine,
  cell: TableCell | null,
): DrawingTable {
  if (!canAdd(table, line)) return table;
  const at = cell && hasCell(table, cell) ? cell : null;
  if (line === 'row') {
    const i = at ? at.row + 1 : tableRows(table);
    const empty = table.widths.map(() => '');
    return {
      ...table,
      cells: [...table.cells.slice(0, i), empty, ...table.cells.slice(i)],
      heights: [...table.heights.slice(0, i), 0, ...table.heights.slice(i)],
    };
  }
  const i = at ? at.column + 1 : tableColumns(table);
  return {
    ...table,
    cells: table.cells.map((row) => [...row.slice(0, i), '', ...row.slice(i)]),
    widths: [...table.widths.slice(0, i), TABLE_COLUMN_WIDTH, ...table.widths.slice(i)],
  };
}

/**
 * The grid without the cell's row, or column; the same grid when it's the last one or the cell
 * isn't in it.
 */
export function removedFrom(table: DrawingTable, line: TableLine, cell: TableCell): DrawingTable {
  if (!canRemove(table, line) || !hasCell(table, cell)) return table;
  if (line === 'row') {
    return {
      ...table,
      cells: table.cells.filter((_, r) => r !== cell.row),
      heights: table.heights.filter((_, r) => r !== cell.row),
    };
  }
  return {
    ...table,
    cells: table.cells.map((row) => row.filter((_, c) => c !== cell.column)),
    widths: table.widths.filter((_, c) => c !== cell.column),
  };
}

/** The cell nearest to one in a grid, its row and column kept within it. */
export function nearestCell(table: DrawingTable, cell: TableCell): TableCell {
  return {
    row: Math.min(Math.max(0, cell.row), tableRows(table) - 1),
    column: Math.min(Math.max(0, cell.column), tableColumns(table) - 1),
  };
}

/**
 * The cell Tab goes to, along the row then down to the next one's first, the last back round to
 * the first; Shift+Tab's the other way (the third-party capture of TradingView's own,
 * switchActiveCell; provisional §11).
 */
export function nextCell(table: DrawingTable, cell: TableCell, back = false): TableCell {
  const columns = tableColumns(table);
  const count = tableRows(table) * columns;
  const at = nearestCell(table, cell);
  const index = (at.row * columns + at.column + (back ? count - 1 : 1)) % count;
  return { row: Math.floor(index / columns), column: index % columns };
}

/** Two cells the same (or both none). */
export function sameCell(a: TableCell | null, b: TableCell | null): boolean {
  return a === b || (a !== null && b !== null && a.row === b.row && a.column === b.column);
}
