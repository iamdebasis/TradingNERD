import type { LayoutDrawing, LayoutSymbol } from '@tradingnerd/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LAYOUT_SORT,
  drawingCount,
  formatModified,
  keepLayoutSort,
  LAYOUT_SORT_KEY,
  LAYOUT_SORT_NAMES,
  LAYOUT_SORTS,
  orderSymbols,
  readLayoutSort,
  removeQuestion,
  sortDrawings,
} from './layoutDrawings';

const drawing = (id: string, name: string, modified: number | null): LayoutDrawing => ({
  id,
  tool: 'trend-line',
  name,
  modified,
});

const symbol = (name: string, count: number): LayoutSymbol => ({
  symbol: name,
  drawings: Array.from({ length: count }, (_, i) => drawing(`${name}-${i}`, '', null)),
});

describe('the symbols in “Manage layout drawings” (D3c3)', () => {
  it('come most drawings first, as TradingView’s November 2026 image lists them', () => {
    const ordered = orderSymbols([
      symbol('NASDAQ:AAPL', 1),
      symbol('NASDAQ:NFLX', 5),
      symbol('NASDAQ:NVDA', 20),
      symbol('NASDAQ:TSLA', 10),
    ]);
    expect(ordered.map((s) => s.symbol)).toEqual([
      'NASDAQ:NVDA',
      'NASDAQ:TSLA',
      'NASDAQ:NFLX',
      'NASDAQ:AAPL',
    ]);
  });

  it('come by name when their counts are the same, as its May 2025 image lists two of one', () => {
    const ordered = orderSymbols([symbol('NASDAQ:TSLA', 1), symbol('NASDAQ:AAPL', 1)]);
    expect(ordered.map((s) => s.symbol)).toEqual(['NASDAQ:AAPL', 'NASDAQ:TSLA']);
  });

  it('are counted as TradingView writes them', () => {
    expect([drawingCount(1), drawingCount(20), drawingCount(0)]).toEqual([
      '1 drawing',
      '20 drawings',
      '0 drawings',
    ]);
  });
});

describe('a symbol’s drawings, sorted (D3c3)', () => {
  const older = Date.UTC(2026, 10, 1);
  const newer = Date.UTC(2026, 10, 20);
  const list = [
    drawing('a', 'Trend B', newer),
    drawing('b', '', older),
    drawing('c', 'trend a', null),
    drawing('d', 'Trend 10', newer),
    drawing('e', 'Trend 9', older),
  ];
  const ids = (sort: (typeof LAYOUT_SORTS)[number]) => sortDrawings(list, sort).map((d) => d.id);

  it('offers TradingView’s four choices, newest first at first', () => {
    expect(LAYOUT_SORTS.map((sort) => LAYOUT_SORT_NAMES[sort])).toEqual([
      'Name (A to Z)',
      'Name (Z to A)',
      'Date modified (oldest first)',
      'Date modified (newest first)',
    ]);
    expect(DEFAULT_LAYOUT_SORT).toBe('modified-desc');
  });

  it('sorts by the name shown, a tool’s when it has none, case aside and numbers as numbers', () => {
    // "Trendline" is b's tool's name.
    expect(ids('name-asc')).toEqual(['e', 'd', 'c', 'a', 'b']);
    expect(ids('name-desc')).toEqual(['b', 'a', 'c', 'd', 'e']);
  });

  it('sorts by the last change, one with none as the oldest, ties in drawing order', () => {
    expect(ids('modified-asc')).toEqual(['c', 'b', 'e', 'a', 'd']);
    expect(ids('modified-desc')).toEqual(['a', 'd', 'b', 'e', 'c']);
  });
});

describe('the sort chosen, kept in this browser (D3c3)', () => {
  let stored: Map<string, string>;
  beforeEach(() => {
    stored = new Map();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => stored.set(key, value),
        removeItem: (key: string) => stored.delete(key),
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('comes back as chosen, and as newest first when what was kept isn’t one', () => {
    expect(readLayoutSort()).toBe('modified-desc');
    keepLayoutSort('name-asc');
    expect(readLayoutSort()).toBe('name-asc');
    stored.set(LAYOUT_SORT_KEY, '"by-color"');
    expect(readLayoutSort()).toBe('modified-desc');
  });
});

describe('a drawing’s last change, as the list writes it (D3c3)', () => {
  const at = Date.UTC(2026, 10, 18, 10, 19);

  it('writes TradingView’s “Nov 18, 2026 11:19 GMT+1”: the date, 24 hours, the offset', () => {
    expect(formatModified(at, 'Europe/Paris')).toBe('Nov 18, 2026 11:19 GMT+1');
  });

  it('writes half-hour offsets and UTC as they are', () => {
    expect(formatModified(at, 'Asia/Kolkata')).toBe('Nov 18, 2026 15:49 GMT+5:30');
    expect(formatModified(at, 'UTC')).toBe('Nov 18, 2026 10:19 GMT');
    expect(formatModified(Date.UTC(2026, 0, 5, 0, 7), 'America/New_York')).toBe(
      'Jan 4, 2026 19:07 GMT-5',
    );
  });
});

describe('the question before a symbol’s drawings go (D3c3)', () => {
  it('is TradingView’s, with the count and the symbol', () => {
    expect(removeQuestion('NASDAQ:AAPL', 1)).toBe(
      "Doing this will remove 1 drawing on NASDAQ:AAPL. This can't be undone and your drawings will be gone forever.",
    );
    expect(removeQuestion('BINANCE:XRPUSDT', 12)).toContain(
      'remove 12 drawings on BINANCE:XRPUSDT.',
    );
  });
});
