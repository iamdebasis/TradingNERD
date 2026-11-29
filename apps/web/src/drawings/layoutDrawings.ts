import { displayName, type LayoutDrawing, type LayoutSymbol } from '@tradingnerd/core';
import { readJson, writeJson } from '../lib/storage';

/**
 * "Manage layout drawings" (docs/SPEC.md §5.27, D3c3): what it shows, worked out from every
 * symbol's drawings as the gateway lists them. The dialog itself is ManageDrawingsDialog.
 */

/**
 * The sort menu's choices, TradingView's (its blog, Smarter drawing management, May 2025, and
 * its images): by name either way, or by the last change either way.
 */
export const LAYOUT_SORTS = ['name-asc', 'name-desc', 'modified-asc', 'modified-desc'] as const;
export type LayoutSort = (typeof LAYOUT_SORTS)[number];

export const LAYOUT_SORT_NAMES: Record<LayoutSort, string> = {
  'name-asc': 'Name (A to Z)',
  'name-desc': 'Name (Z to A)',
  'modified-asc': 'Date modified (oldest first)',
  'modified-desc': 'Date modified (newest first)',
};

/**
 * Newest first at first: the choice TradingView's own image shows chosen (its blog, May 2025;
 * whether it is the first one isn't said: provisional, §11). One choice for every symbol, kept in
 * this browser (ours, provisional).
 */
export const DEFAULT_LAYOUT_SORT: LayoutSort = 'modified-desc';

/** Where the sort chosen is kept. */
export const LAYOUT_SORT_KEY = 'tn.drawings.layoutSort';

export function readLayoutSort(): LayoutSort {
  const kept = readJson(LAYOUT_SORT_KEY);
  return LAYOUT_SORTS.includes(kept as LayoutSort) ? (kept as LayoutSort) : DEFAULT_LAYOUT_SORT;
}

export function keepLayoutSort(sort: LayoutSort): void {
  writeJson(LAYOUT_SORT_KEY, sort);
}

const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/**
 * The symbols in the list: most drawings first, then by name. TradingView's two images agree with
 * it (20, 10, 5 and 1 drawings in November 2026; two of 1, AAPL before TSLA, in May 2025), its
 * text doesn't say (provisional, §11).
 */
export function orderSymbols(symbols: readonly LayoutSymbol[]): LayoutSymbol[] {
  return [...symbols].sort(
    (a, b) => b.drawings.length - a.drawings.length || byName.compare(a.symbol, b.symbol),
  );
}

/**
 * A symbol's drawings as the sort says: by the name shown (its own, else its tool's), or by its
 * last change, one with none counting as the oldest. Ties keep the drawing order.
 */
export function sortDrawings(
  drawings: readonly LayoutDrawing[],
  sort: LayoutSort,
): LayoutDrawing[] {
  const sign = sort.endsWith('-desc') ? -1 : 1;
  const time = (drawing: LayoutDrawing) => drawing.modified ?? Number.NEGATIVE_INFINITY;
  return drawings
    .map((drawing, index) => ({ drawing, index }))
    .sort((a, b) => {
      const order = sort.startsWith('name')
        ? byName.compare(displayName(a.drawing), displayName(b.drawing))
        : time(a.drawing) === time(b.drawing)
          ? 0
          : time(a.drawing) < time(b.drawing)
            ? -1
            : 1;
      return order * sign || a.index - b.index;
    })
    .map((item) => item.drawing);
}

/** "1 drawing", "20 drawings": a symbol's count, as TradingView writes it. */
export function drawingCount(count: number): string {
  return `${count} drawing${count === 1 ? '' : 's'}`;
}

/**
 * A drawing's last change as the list writes it under its name, TradingView's "Nov 18, 2026 11:19
 * GMT+1" (its Help Center image, November 2026): the date, the time on 24 hours, and the offset of
 * this computer's time zone (whose zone TradingView uses isn't said: provisional, §11).
 */
export function formatModified(ms: number, timeZone?: string): string {
  const zone = timeZone ? { timeZone } : {};
  const date = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...zone,
  }).format(ms);
  const parts = new Intl.DateTimeFormat('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'shortOffset',
    ...zone,
  }).formatToParts(ms);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? '';
  // Engines differ on UTC: "GMT" in browsers, "GMT+0" in some ICU builds.
  const offset = part('timeZoneName').replace(/^GMT[+-]0$/, 'GMT');
  return `${date} ${part('hour')}:${part('minute')} ${offset}`;
}

/**
 * The question before a symbol's drawings go, TradingView's words (its Help Center image,
 * November 2026): "Doing this will remove 1 drawing on NASDAQ:AAPL. This can't be undone and your
 * drawings will be gone forever."
 */
export function removeQuestion(symbol: string, count: number): string {
  return `Doing this will remove ${drawingCount(count)} on ${symbol}. This can't be undone and your drawings will be gone forever.`;
}
