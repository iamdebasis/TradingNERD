import { type Drawing, type DrawingGroup, newDrawing } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import {
  type GroupRow,
  gapDrop,
  headerDrop,
  type TreeDrag,
  type TreeIndicator,
  treeRows,
  treeSymbolLabel,
} from './objectTreeModel';

/** A drawing at a place in the paint order: behind the candles (0) unless said. */
const line = (id: string, z: number, pane: string | null = null): Drawing => ({
  ...newDrawing(id, 'trend-line', [
    { time: 1, price: 1 },
    { time: 2, price: 2 },
  ]),
  pane,
  z,
});

const indicators: TreeIndicator[] = [
  { id: 'volume-1', label: 'Vol', hidden: false, overlay: true, z: -50 },
  { id: 'rsi-1', label: 'RSI 14 close', hidden: true, overlay: false, z: -60 },
  { id: 'sma-1', label: 'SMA 9', hidden: false, overlay: true, z: -70 },
];

/** The rows as their keys, the drawings by id. */
const keys = (rows: ReturnType<typeof treeRows>) => rows.map((row) => row.key);

// The price pane, bottom first: b behind all, SMA, m, Volume, a and c, the candles, f.
const drawings = [
  line('b', -90),
  line('ru', -80, 'rsi-1'),
  line('m', -55),
  line('r', -20, 'rsi-1'),
  line('a', -10),
  line('c', -9),
  line('f', 1),
];

describe('the Object tree’s rows (D3c, §4.46)', () => {
  const rows = treeRows(drawings, indicators, 'XRPUSDT · BINANCE, 1D');

  it('list each pane’s things in one paint order, the top row in front, the price pane first', () => {
    expect(keys(rows)).toEqual([
      'd:f',
      'symbol',
      'd:c',
      'd:a',
      'i:volume-1',
      'd:m',
      'i:sma-1',
      'd:b',
      'd:r',
      'i:rsi-1',
      'd:ru',
    ]);
  });

  it('name a drawing by its name, else its tool’s, and keep an indicator’s hidden state', () => {
    const named = treeRows([{ ...line('a', -2), name: 'Neckline' }, line('b', -1)], [], 'X');
    expect(named.map((row) => row.label)).toEqual(['X', 'Trendline', 'Neckline']);
    expect(rows.find((row) => row.key === 'i:rsi-1')).toMatchObject({
      hidden: true,
      pane: 'rsi-1',
    });
  });

  it('leave out drawings on the pane of an indicator not on the chart', () => {
    expect(keys(treeRows([line('x', -1, 'macd-1')], [], 'X'))).toEqual(['symbol']);
  });
});

describe('where a drag in the Object tree drops (D3c, §4.46)', () => {
  // f | symbol | c | a | volume | m | sma | b || r | rsi | ru
  const rows = treeRows(drawings, indicators, 'X');
  const of = (pane: string | null): TreeDrag => ({ pane, items: new Set(), groups: new Set() });
  const place = (gap: number, pane: string | null, list = rows) => {
    const target = gapDrop(list, gap, 0, of(pane))?.target;
    return target && [target.behind?.kind ?? null, target.behind?.id ?? null, target.parent];
  };

  it('goes just behind the row above the gap, a drawing’s or a series’', () => {
    expect(place(1, null)).toEqual(['drawing', 'f', null]);
    expect(place(2, null)).toEqual(['series', 'bars', null]);
    expect(place(4, null)).toEqual(['drawing', 'a', null]);
    // Between two indicators, and under the last.
    expect(place(5, null)).toEqual(['series', 'volume-1', null]);
    expect(place(7, null)).toEqual(['series', 'sma-1', null]);
    expect(place(8, null)).toEqual(['drawing', 'b', null]);
  });

  it('goes to the pane’s front over its first row', () => {
    expect(place(0, null)).toEqual([null, null, null]);
    expect(place(8, 'rsi-1')).toEqual([null, null, null]);
    expect(place(9, 'rsi-1')).toEqual(['drawing', 'r', null]);
    expect(place(10, 'rsi-1')).toEqual(['series', 'rsi-1', null]);
    expect(place(11, 'rsi-1')).toEqual(['drawing', 'ru', null]);
    const bare = treeRows([], [], 'X');
    expect(place(0, null, bare)).toEqual([null, null, null]);
    expect(place(1, null, bare)).toEqual(['series', 'bars', null]);
  });

  it('can’t go among another pane’s rows', () => {
    expect(place(9, null)).toBeUndefined();
    expect(place(11, null)).toBeUndefined();
    expect(place(3, 'rsi-1')).toBeUndefined();
  });
});

describe('the Object tree’s groups (D3c2)', () => {
  const g = (id: string, name = ''): DrawingGroup => ({ id, name });
  const inGroups = (drawing: Drawing, ...groups: DrawingGroup[]) => ({ ...drawing, groups });
  // Bottom first: a | Group 1 [ b | Group 2 [ c ] | d ] | e
  const drawings = [
    line('a', -5),
    inGroups(line('b', -4), g('g1', 'Group 1')),
    inGroups(line('c', -3), g('g1', 'Group 1'), g('g2', 'Group 2')),
    inGroups(line('d', -2), g('g1', 'Group 1')),
    line('e', -1),
  ];
  // symbol | e | Group 1 | d | Group 2 | c | b | a
  const rows = treeRows(drawings, [], 'X');
  const drag = (...keys: string[]): TreeDrag => ({
    pane: null,
    items: new Set(keys),
    groups: new Set(keys.filter((key) => key.startsWith('g:')).map((key) => key.slice(2))),
  });

  it('lists a group’s row before what’s in it, each level one deeper, the front first', () => {
    expect(rows.map((row) => `${'  '.repeat(row.depth)}${row.key}`)).toEqual([
      'symbol',
      'd:e',
      'g:g1',
      '  d:d',
      '  g:g2',
      '    d:c',
      '  d:b',
      'd:a',
    ]);
    expect(rows[2]).toMatchObject({
      kind: 'group',
      id: 'g1',
      label: 'Group 1',
      path: ['g1'],
      folded: false,
    });
    expect((rows[2] as GroupRow).members.map((d) => d.id)).toEqual(['b', 'c', 'd']);
    expect(rows[4]).toMatchObject({ kind: 'group', path: ['g1', 'g2'] });
  });

  it('leaves out what’s in a folded group, its row staying', () => {
    expect(treeRows(drawings, [], 'X', new Set(['g1'])).map((row) => row.key)).toEqual([
      'symbol',
      'd:e',
      'g:g1',
      'd:a',
    ]);
    expect(treeRows(drawings, [], 'X', new Set(['g2'])).map((row) => row.key)).toContain('d:d');
  });

  it('drops into a group between its rows: at its front under its row, else behind the row above', () => {
    expect(gapDrop(rows, 3, 0, drag('d:a'))?.target).toEqual({
      pane: null,
      parent: 'g1',
      behind: null,
    });
    expect(gapDrop(rows, 4, 0, drag('d:a'))?.target).toEqual({
      pane: null,
      parent: 'g1',
      behind: { kind: 'drawing', id: 'd' },
    });
    // Over the group, not in it.
    expect(gapDrop(rows, 2, 3, drag('d:a'))?.target).toEqual({
      pane: null,
      parent: null,
      behind: { kind: 'drawing', id: 'e' },
    });
  });

  it('after a group’s last row, goes as deep as the pointer says: inside at its back, or out', () => {
    // The gap after b (the last of Group 1), before a.
    expect(gapDrop(rows, 7, 1, drag('d:e'))).toMatchObject({
      depth: 1,
      target: { parent: 'g1', behind: { kind: 'drawing', id: 'b' } },
    });
    expect(gapDrop(rows, 7, 0, drag('d:e'))).toMatchObject({
      depth: 0,
      target: { parent: null, behind: { kind: 'group', id: 'g1' } },
    });
    // After c, the last of Group 2: inside it, or at Group 1's level behind it, never out of both.
    expect(gapDrop(rows, 6, 5, drag('d:a'))?.target).toMatchObject({
      parent: 'g2',
      behind: { kind: 'drawing', id: 'c' },
    });
    for (const wanted of [1, 0]) {
      expect(gapDrop(rows, 6, wanted, drag('d:a'))?.target).toMatchObject({
        parent: 'g1',
        behind: { kind: 'group', id: 'g2' },
      });
    }
    // Under a folded group's row: behind it, never into it.
    const folded = treeRows(drawings, [], 'X', new Set(['g1']));
    expect(gapDrop(folded, 3, 5, drag('d:e'))?.target).toEqual({
      pane: null,
      parent: null,
      behind: { kind: 'group', id: 'g1' },
    });
  });

  it('drops onto a group’s row first inside it, and never into what’s dragged', () => {
    const group1 = rows[2] as GroupRow;
    expect(headerDrop(group1, drag('d:e'))?.target).toEqual({
      pane: null,
      parent: 'g1',
      behind: null,
    });
    expect(headerDrop(group1, { ...drag('d:r'), pane: 'rsi-1' })).toBeNull();
    expect(headerDrop(group1, drag('g:g1'))).toBeNull();
    expect(headerDrop(rows[4] as GroupRow, drag('g:g1'))).toBeNull();
    expect(gapDrop(rows, 5, 2, drag('g:g1'))).toBeNull();
    // Just behind itself, a drawing or a group.
    expect(gapDrop(rows, 7, 1, drag('d:b'))).toBeNull();
    expect(gapDrop(rows, 7, 0, drag('g:g1'))).toBeNull();
  });
});

describe('the Object tree’s symbol row (D3c)', () => {
  it('names the ticker, its exchange and the interval, as TradingView’s', () => {
    expect(treeSymbolLabel('NASDAQ:AAPL', '1D')).toBe('AAPL · NASDAQ, 1D');
    expect(treeSymbolLabel('BINANCE:XRPUSDT', '60')).toBe('XRPUSDT · BINANCE, 1h');
    expect(treeSymbolLabel('BINANCE:XRPUSDT', '1')).toBe('XRPUSDT · BINANCE, 1');
  });

  it('names a formula without an exchange', () => {
    expect(treeSymbolLabel('BINANCE:BTCUSDT/BINANCE:ETHUSDT', '1D')).toBe('BTCUSDT/ETHUSDT, 1D');
  });
});
