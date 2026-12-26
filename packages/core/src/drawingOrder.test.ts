import { describe, expect, it } from 'vitest';
import {
  availableMoves,
  availableSeriesMoves,
  moveItems,
  moveSeries,
  reorderDrawings,
  reorderItems,
  reorderSeries,
  type SeriesMove,
  type StackItem,
  VISUAL_ORDER_MOVES,
  VISUAL_ORDER_NAMES,
} from './drawingOrder.ts';
import { type Drawing, type DrawingGroup, type DrawingTool, newDrawing } from './drawings.ts';
import { BARS, BARS_ID, type StackSeries } from './paintOrder.ts';

/** A drawing at a place, on a pane (null: the price pane). */
const make = (id: string, z: number, pane: string | null = null, tool: DrawingTool = 'ray') => ({
  ...newDrawing(
    id,
    tool,
    tool === 'vertical-line'
      ? [{ time: 1, price: 1 }]
      : [
          { time: 1, price: 1 },
          { time: 2, price: 2 },
        ],
    pane,
  ),
  z,
});

const g = (id: string): DrawingGroup => ({ id, name: id.toUpperCase() });
const inGroups = (drawing: Drawing, ...groups: DrawingGroup[]) => ({ ...drawing, groups });
const group = (id: string) => ({ kind: 'group' as const, id });
const drawing = (id: string) => ({ kind: 'drawing' as const, id });

/** An indicator over the candles' pane, and one on a pane of its own. */
const ema = { id: 'ema-1', pane: null, z: -100 } satisfies StackSeries;
const sma = { id: 'sma-1', pane: null, z: -200 } satisfies StackSeries;
const rsi = { id: 'rsi-1', pane: 'rsi-1', z: -150 } satisfies StackSeries;

/** The paint order, bottom first: "id" or "id(A/B)" with its groups; the candles as "|". */
const stack = (drawings: readonly Drawing[], series: readonly StackSeries[] = [BARS]) =>
  [
    ...drawings.map((d) => ({
      z: d.z,
      name: `${d.id}${d.groups.length ? `(${d.groups.map((x) => x.id).join('/')})` : ''}`,
    })),
    ...series.map((s) => ({ z: s.z, name: s === BARS ? '|' : s.id })),
  ]
    .sort((a, b) => a.z - b.z)
    .map((item) => item.name)
    .join(' ');

/** Every list of drawings stays in its paint order, no two at one place. */
const rises = (drawings: readonly Drawing[]) =>
  drawings.every((d, i) => i === 0 || (drawings[i - 1] as Drawing).z < d.z);

describe('visual order (D3a), one stack with the candles and the indicators (§4.46)', () => {
  const list = [make('a', -4), make('b', -3), make('c', -2), make('d', -1)];
  const chart = [sma, ema, BARS];
  const move = (ids: string[], how: (typeof VISUAL_ORDER_MOVES)[number], from = list) =>
    reorderDrawings(from, ids, how, chart);
  const show = (drawings: readonly Drawing[]) => stack(drawings, chart);

  it('starts with the drawings behind the candles and over the indicators', () => {
    expect(show(list)).toBe('sma-1 ema-1 a b c d |');
  });

  it('brings drawings to the front over the candles, keeping their own order', () => {
    const front = move(['b', 'a'], 'bring-to-front');
    expect(show(front)).toBe('sma-1 ema-1 c d | a b');
    expect(rises(front)).toBe(true);
  });

  it('sends drawings to the back under every other and every indicator', () => {
    const sent = move(['c', 'b'], 'send-to-back');
    expect(show(sent)).toBe('b c sma-1 ema-1 a d |');
    expect(rises(sent)).toBe(true);
    expect(show(move(['b'], 'bring-to-front', sent as Drawing[]))).toBe('c sma-1 ema-1 a d | b');
  });

  it('brings one forward past the next thing, one step at a time: a drawing, then the candles', () => {
    const once = move(['c'], 'bring-forward') as Drawing[];
    expect(show(once)).toBe('sma-1 ema-1 a b d c |');
    const twice = move(['c'], 'bring-forward', once) as Drawing[];
    expect(show(twice)).toBe('sma-1 ema-1 a b d | c');
    expect(move(['c'], 'bring-forward', twice)).toBe(twice);
  });

  it('sends one backward past each drawing and each indicator in turn', () => {
    let at = list as readonly Drawing[];
    const seen = [];
    for (let i = 0; i < 4; i++) {
      at = move(['b'], 'send-backward', at as Drawing[]);
      seen.push(show(at));
    }
    expect(seen).toEqual([
      'sma-1 ema-1 b a c d |',
      'sma-1 b ema-1 a c d |',
      'b sma-1 ema-1 a c d |',
      'b sma-1 ema-1 a c d |',
    ]);
    // And forward again, between the two indicators.
    expect(show(move(['b'], 'bring-forward', at as Drawing[]))).toBe('sma-1 b ema-1 a c d |');
  });

  it('steps past what’s on its own pane only', () => {
    const panes = [make('a', -4), make('r1', -3, 'rsi-1'), make('b', -2), make('r2', -1, 'rsi-1')];
    const all = [...chart, rsi];
    const on = (ids: string[], how: (typeof VISUAL_ORDER_MOVES)[number]) =>
      stack(reorderDrawings(panes, ids, how, all), all);
    expect(stack(panes, all)).toBe('sma-1 rsi-1 ema-1 a r1 b r2 |');
    expect(on(['a'], 'bring-forward')).toBe('sma-1 rsi-1 ema-1 r1 b a r2 |');
    expect(on(['r2'], 'send-backward')).toBe('sma-1 rsi-1 ema-1 a r2 r1 b |');
    // Under the RSI's own line, past the moving average, which isn't on its pane.
    expect(on(['r1'], 'send-backward')).toBe('sma-1 r1 rsi-1 ema-1 a b r2 |');
    // At the front of its own pane, the candles over it on another: nothing to pass.
    expect(reorderDrawings(panes, ['r2'], 'bring-forward', all)).toBe(panes);
    expect(reorderDrawings(panes, ['r2'], 'bring-to-front', all)).toBe(panes);
  });

  it('steps a vertical line, which crosses every pane, past the next drawing of any pane', () => {
    const panes = [make('v', -3, null, 'vertical-line'), make('r1', -2, 'rsi-1'), make('b', -1)];
    expect(stack(reorderDrawings(panes, ['v'], 'bring-forward', [BARS]))).toBe('r1 v b |');
    const kept = { ...panes[0], style: { ...(panes[0] as Drawing).style, extendPanes: false } };
    expect(
      stack(reorderDrawings([kept as Drawing, ...panes.slice(1)], ['v'], 'bring-forward', [BARS])),
    ).toBe('r1 b v |');
  });

  it('moves several together, a block at the top staying put', () => {
    const over = [make('a', 1), make('b', 2), make('c', 3), make('d', 4)];
    expect(show(move(['a', 'b'], 'bring-forward', over))).toBe('sma-1 ema-1 | c a b d');
    expect(show(move(['c', 'd'], 'send-backward', over))).toBe('sma-1 ema-1 | a c d b');
    expect(move(['c', 'd'], 'bring-forward', over)).toBe(over);
  });

  it('gives the same list back when nothing moves', () => {
    const over = [make('a', -300), make('b', 2)];
    expect(move(['b'], 'bring-to-front', over)).toBe(over);
    expect(move(['b'], 'bring-forward', over)).toBe(over);
    expect(move(['zz'], 'send-to-back', over)).toBe(over);
    expect(move(['a'], 'send-to-back', over)).toBe(over);
    expect(move(['a'], 'send-backward', over)).toBe(over);
  });

  it('keeps every drawing it doesn’t move as it was, its place too', () => {
    const next = move(['a'], 'bring-to-front');
    for (const kept of next.filter((d) => d.id !== 'a')) expect(list).toContain(kept);
  });

  it('finds room between two neighbours however close they are', () => {
    const tight = [make('a', -1 - Number.EPSILON), make('b', -1), make('c', 5)];
    const next = reorderDrawings(
      reorderDrawings(tight, ['c'], 'send-backward', [BARS]),
      ['c'],
      'send-backward',
      [BARS],
    );
    expect(stack(next)).toBe('a c b |');
    expect(rises(next)).toBe(true);
  });
});

describe('visual order with groups (D3c2)', () => {
  const list = [
    make('a', -5),
    inGroups(make('b', -4), g('g1')),
    inGroups(make('c', -3), g('g1')),
    make('d', -2),
    make('e', -1),
  ];
  const chart = [ema, BARS];
  const show = (drawings: readonly Drawing[]) => stack(drawings, chart);

  it('lists the moves in TradingView’s submenu order', () => {
    expect(VISUAL_ORDER_MOVES.map((move) => VISUAL_ORDER_NAMES[move])).toEqual([
      'Bring to front',
      'Send to back',
      'Bring forward',
      'Send backward',
    ]);
  });

  it('moves a group as one, its drawings together, past an indicator too', () => {
    expect(show(reorderItems(list, [group('g1')], 'bring-to-front', chart))).toBe(
      'ema-1 a d e | b(g1) c(g1)',
    );
    expect(show(reorderItems(list, [group('g1')], 'bring-forward', chart))).toBe(
      'ema-1 a d b(g1) c(g1) e |',
    );
    const back = reorderItems(list, [group('g1')], 'send-backward', chart);
    expect(show(back)).toBe('ema-1 b(g1) c(g1) a d e |');
    expect(show(reorderItems(back, [group('g1')], 'send-backward', chart))).toBe(
      'b(g1) c(g1) ema-1 a d e |',
    );
  });

  it('steps a drawing past a whole group, never into it', () => {
    expect(show(reorderItems(list, [drawing('a')], 'bring-forward', chart))).toBe(
      'ema-1 b(g1) c(g1) a d e |',
    );
    expect(show(reorderDrawings(list, ['d'], 'send-backward', chart))).toBe(
      'ema-1 a d b(g1) c(g1) e |',
    );
  });

  it('moves a drawing in a group among the group’s own items only, on the places it has', () => {
    const next = reorderItems(list, [drawing('b')], 'bring-to-front', chart);
    expect(show(next)).toBe('ema-1 a c(g1) b(g1) d e |');
    expect(next.map((d) => d.z)).toEqual([-5, -4, -3, -2, -1]);
    // Already at the group's front: nothing moves, even with drawings over the group.
    expect(reorderItems(list, [drawing('c')], 'bring-to-front', chart)).toBe(list);
    expect(reorderItems(list, [drawing('c')], 'bring-forward', chart)).toBe(list);
  });

  it('moves nothing for items in different groups, as TradingView’s menu has no Visual order then', () => {
    expect(reorderItems(list, [drawing('a'), drawing('b')], 'bring-to-front', chart)).toBe(list);
    expect(reorderDrawings(list, ['c', 'e'], 'send-to-back', chart)).toBe(list);
  });

  it('says which moves would change anything, for the greyed ones', () => {
    // The frontmost drawing, still behind the candles: it can go over them.
    expect(availableMoves(list, [drawing('e')], chart)).toEqual({
      'bring-to-front': true,
      'send-to-back': true,
      'bring-forward': true,
      'send-backward': true,
    });
    expect(availableMoves([make('x', 1)], [drawing('x')], chart)).toEqual({
      'bring-to-front': false,
      'send-to-back': true,
      'bring-forward': false,
      'send-backward': true,
    });
    expect(availableMoves(list, [drawing('b')], chart)).toEqual({
      'bring-to-front': true,
      'send-to-back': false,
      'bring-forward': true,
      'send-backward': false,
    });
  });
});

describe('the Object tree’s drag (D3c, D3c2, §4.46)', () => {
  const list = [
    make('u', -300),
    make('a', -7),
    inGroups(make('b', -6), g('g1')),
    inGroups(make('c', -5), g('g1'), g('g2')),
    inGroups(make('d', -4), g('g1')),
    make('e', -3),
    make('r', -2, 'rsi-1'),
  ];
  const chart = [sma, ema, BARS];
  const into = (parent: string | null, behind: StackItem | null = null) => ({
    pane: null,
    parent,
    behind,
  });
  const drop = (
    items: Parameters<typeof moveItems>[1],
    target: Parameters<typeof moveItems>[2],
    from: readonly Drawing[] = list,
  ) => moveItems(from, items, target, chart);
  const show = (drawings: readonly Drawing[]) =>
    stack(
      drawings.filter((d) => d.pane === null),
      chart,
    );

  it('puts drawings just behind another, keeping their own order', () => {
    expect(show(list)).toBe('u sma-1 ema-1 a b(g1) c(g1/g2) d(g1) e |');
    expect(show(drop([drawing('e'), drawing('u')], into(null, drawing('a'))))).toBe(
      'sma-1 ema-1 u e a b(g1) c(g1/g2) d(g1) |',
    );
  });

  it('puts one between two indicators, just behind the candles, and in front of them', () => {
    const between = drop([drawing('e')], into(null, { kind: 'series', id: 'ema-1' }));
    expect(show(between)).toBe('u sma-1 e ema-1 a b(g1) c(g1/g2) d(g1) |');
    expect(show(drop([drawing('a')], into(null, { kind: 'series', id: 'bars' })))).toBe(
      'u sma-1 ema-1 b(g1) c(g1/g2) d(g1) e a |',
    );
    expect(show(drop([drawing('a')], into(null)))).toBe('u sma-1 ema-1 b(g1) c(g1/g2) d(g1) e | a');
    expect(show(drop([drawing('a')], into(null, { kind: 'series', id: 'sma-1' })))).toBe(
      'u a sma-1 ema-1 b(g1) c(g1/g2) d(g1) e |',
    );
  });

  it('puts one behind a group as a whole, and into it just behind one of its items', () => {
    expect(show(drop([drawing('e')], into(null, group('g1'))))).toBe(
      'u sma-1 ema-1 a e b(g1) c(g1/g2) d(g1) |',
    );
    expect(show(drop([drawing('a')], into('g1', drawing('d'))))).toBe(
      'u sma-1 ema-1 b(g1) c(g1/g2) a(g1) d(g1) e |',
    );
    expect(show(drop([drawing('a')], into('g1', group('g2'))))).toBe(
      'u sma-1 ema-1 b(g1) a(g1) c(g1/g2) d(g1) e |',
    );
  });

  it('puts one at a group’s front with nothing to go behind', () => {
    expect(show(drop([drawing('a')], into('g1')))).toBe(
      'u sma-1 ema-1 b(g1) c(g1/g2) d(g1) a(g1) e |',
    );
    expect(show(drop([drawing('a')], into('g2')))).toBe(
      'u sma-1 ema-1 b(g1) c(g1/g2) a(g1/g2) d(g1) e |',
    );
  });

  it('takes drawings out of their group, an emptied group going with them', () => {
    expect(show(drop([drawing('c')], into(null)))).toBe('u sma-1 ema-1 a b(g1) d(g1) e | c');
  });

  it('moves a group with what’s inside it into another place or group', () => {
    expect(show(drop([group('g2')], into(null, drawing('a'))))).toBe(
      'u sma-1 ema-1 c(g2) a b(g1) d(g1) e |',
    );
    const two = [...list, inGroups(make('f', -1), g('g3'))];
    expect(show(drop([group('g3')], into('g1', drawing('b')), two))).toBe(
      'u sma-1 ema-1 a f(g1/g3) b(g1) c(g1/g2) d(g1) e |',
    );
  });

  it('never drops a group into itself or one inside it, nor moves what isn’t on the pane', () => {
    expect(drop([group('g1')], into('g2'))).toBe(list);
    expect(drop([group('g1')], into('g1'))).toBe(list);
    expect(drop([drawing('r')], into(null))).toBe(list);
    expect(drop([drawing('b')], into('g1', drawing('b')))).toBe(list);
    expect(drop([group('g1')], into(null, drawing('c')))).toBe(list);
    expect(drop([drawing('a')], into(null, drawing('zz')))).toBe(list);
    expect(drop([drawing('zz')], into(null))).toBe(list);
  });

  it('gives the same list back when a drop leaves things where they were', () => {
    expect(drop([drawing('b')], into('g1', group('g2')))).toBe(list);
    expect(drop([drawing('d')], into('g1'))).toBe(list);
    expect(drop([drawing('e')], into(null, { kind: 'series', id: 'bars' }))).toBe(list);
    expect(drop([drawing('a')], into(null, group('g1')))).toBe(list);
  });

  it('keeps the list in its paint order', () => {
    for (const target of [into(null), into('g1'), into(null, { kind: 'series', id: 'ema-1' })]) {
      expect(rises(drop([drawing('u'), drawing('e')], target))).toBe(true);
    }
  });
});

describe('the candles and the indicators moved themselves (§4.47)', () => {
  const list = [make('a', -4), make('b', -3), make('c', -2)];
  const chart = [sma, ema, BARS];
  /** The chart after a move: its drawings, its series at their new places, and its order. */
  const after = (
    move: SeriesMove | null,
    drawings: readonly Drawing[],
    series: readonly StackSeries[],
  ) => {
    const places = move?.places ?? new Map<string, number>();
    const next = series.map((item) => ({ ...item, z: places.get(item.id) ?? item.z }));
    const order = [
      ...(move?.drawings ?? drawings).map((d) => ({ z: d.z, name: d.id })),
      ...next.map((item) => ({ z: item.z, name: item.id === BARS_ID ? '|' : item.id })),
    ]
      .sort((x, y) => x.z - y.z)
      .map((item) => item.name)
      .join(' ');
    return { drawings: move?.drawings ?? drawings, series: next, order };
  };
  const show = (
    id: string,
    how: (typeof VISUAL_ORDER_MOVES)[number],
    drawings: readonly Drawing[] = list,
    series: readonly StackSeries[] = chart,
  ) => after(reorderSeries(drawings, id, how, series), drawings, series).order;

  it('starts with the candles over every drawing and the drawings over the indicators', () => {
    expect(after(null, list, chart).order).toBe('sma-1 ema-1 a b c |');
  });

  it('sends the candles to the back under everything, and brings them to the front again', () => {
    const sent = after(reorderSeries(list, BARS_ID, 'send-to-back', chart), list, chart);
    expect(sent.order).toBe('| sma-1 ema-1 a b c');
    expect(show(BARS_ID, 'bring-to-front', sent.drawings, sent.series)).toBe('sma-1 ema-1 a b c |');
  });

  it('steps the candles past each thing in turn, a drawing then an indicator', () => {
    let now = after(null, list, chart);
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      now = after(
        reorderSeries(now.drawings, BARS_ID, 'send-backward', now.series),
        now.drawings,
        now.series,
      );
      seen.push(now.order);
    }
    expect(seen).toEqual([
      'sma-1 ema-1 a b | c',
      'sma-1 ema-1 a | b c',
      'sma-1 ema-1 | a b c',
      'sma-1 | ema-1 a b c',
      '| sma-1 ema-1 a b c',
      '| sma-1 ema-1 a b c',
    ]);
    // And back up the same way.
    expect(show(BARS_ID, 'bring-forward', now.drawings, now.series)).toBe('sma-1 | ema-1 a b c');
  });

  it('steps an indicator forward past an indicator, the drawings and the candles', () => {
    expect(show('sma-1', 'bring-forward')).toBe('ema-1 sma-1 a b c |');
    expect(show('ema-1', 'bring-forward')).toBe('sma-1 a ema-1 b c |');
    expect(show('ema-1', 'bring-to-front')).toBe('sma-1 a b c | ema-1');
    expect(show('ema-1', 'send-backward')).toBe('ema-1 sma-1 a b c |');
  });

  it('leaves every drawing and every other series as it was', () => {
    const move = reorderSeries(list, BARS_ID, 'send-backward', chart);
    expect(move?.drawings).toBe(list);
    expect([...(move?.places ?? [])]).toEqual([[BARS_ID, -2.5]]);
  });

  it('goes to the place nearest where it came from, as other symbols share it', () => {
    const apart = [make('a', -100), make('b', -50)];
    const placed = (id: string, how: (typeof VISUAL_ORDER_MOVES)[number]) =>
      reorderSeries(apart, id, how, [{ ...sma, z: -300 }, BARS])?.places.get(id);
    expect(placed(BARS_ID, 'send-backward')).toBe(-51);
    expect(placed('sma-1', 'bring-forward')).toBe(-99);
  });

  it('goes over or under every symbol’s things at its pane’s front and back', () => {
    const now = Date.now();
    expect(
      reorderSeries(list, 'ema-1', 'bring-to-front', chart)?.places.get('ema-1'),
    ).toBeGreaterThanOrEqual(now);
    expect(
      reorderSeries(list, BARS_ID, 'send-to-back', chart)?.places.get(BARS_ID),
    ).toBeLessThanOrEqual(-now);
    // Reached by a step, or by a drag, the same.
    const one = [make('a', -4)];
    expect(
      reorderSeries(one, BARS_ID, 'send-backward', [BARS])?.places.get(BARS_ID),
    ).toBeLessThanOrEqual(-now);
    expect(moveSeries(one, BARS_ID, drawing('a'), [BARS])?.places.get(BARS_ID)).toBeLessThanOrEqual(
      -now,
    );
  });

  it('passes a group as a whole, never into it', () => {
    const grouped = [
      inGroups(make('a', -5), g('one')),
      inGroups(make('b', -4), g('one')),
      make('c', -3),
    ];
    const once = after(reorderSeries(grouped, BARS_ID, 'send-backward', chart), grouped, chart);
    expect(once.order).toBe('sma-1 ema-1 a b | c');
    expect(show(BARS_ID, 'send-backward', once.drawings, once.series)).toBe('sma-1 ema-1 | a b c');
    expect(show('ema-1', 'bring-forward', grouped)).toBe('sma-1 a b ema-1 c |');
  });

  it('passes what’s on its own pane only', () => {
    // The RSI's own pane: its drawing r. A vertical line across every pane stays where the
    // candles are over or under it, so an indicator doesn't step past it.
    const panes = [make('p', -160), make('r', -140, 'rsi-1'), make('v', -3, null, 'vertical-line')];
    const crossing = panes.map((d) =>
      d.id === 'v' ? { ...d, style: { ...d.style, extendPanes: true } } : d,
    );
    const both = [rsi, BARS];
    expect(show('rsi-1', 'bring-forward', crossing, both)).toBe('p r v | rsi-1');
    expect(availableSeriesMoves(crossing, 'rsi-1', both)).toEqual({
      'bring-to-front': true,
      'send-to-back': false,
      'bring-forward': true,
      'send-backward': false,
    });
    expect(show(BARS_ID, 'send-backward', crossing, both)).toBe('p rsi-1 r | v');
    expect(show(BARS_ID, 'send-to-back', crossing, both)).toBe('| p rsi-1 r v');
    // That line just over the RSI: one step still goes past its own pane's drawing.
    const over = crossing.map((d) => (d.id === 'v' ? { ...d, z: -145 } : d));
    expect(show('rsi-1', 'bring-forward', over, both)).toBe('p v r | rsi-1');
  });

  it('goes over or under what crosses from another pane too, at its pane’s front and back', () => {
    const far = 9e12;
    const lines = [
      make('low', -far, 'rsi-1', 'vertical-line'),
      make('high', far, 'rsi-1', 'vertical-line'),
    ].map((d) => ({ ...d, style: { ...d.style, extendPanes: true } }));
    const placed = (how: (typeof VISUAL_ORDER_MOVES)[number]) =>
      reorderSeries(lines, 'ema-1', how, [...chart, rsi])?.places.get('ema-1');
    expect(placed('bring-to-front')).toBeGreaterThan(far);
    expect(placed('send-to-back')).toBeLessThan(-far);
    expect(placed('send-backward')).toBeLessThan(-far);
  });

  it('says which moves would change anything, for the greyed ones', () => {
    // A new average, at the very back: as TradingView's menu greys it (its GIF, October 2025).
    expect(availableSeriesMoves(list, 'sma-1', chart)).toEqual({
      'bring-to-front': true,
      'send-to-back': false,
      'bring-forward': true,
      'send-backward': false,
    });
    expect(availableSeriesMoves([], BARS_ID, [BARS])).toEqual({
      'bring-to-front': false,
      'send-to-back': false,
      'bring-forward': false,
      'send-backward': false,
    });
    expect(availableSeriesMoves(list, 'gone', chart)['bring-to-front']).toBe(false);
    expect(reorderSeries(list, 'gone', 'bring-to-front', chart)).toBeNull();
    expect(reorderSeries(list, BARS_ID, 'bring-to-front', chart)).toBeNull();
  });

  it('is dropped just behind another thing of its pane, or at its front', () => {
    const drop = (
      id: string,
      behind: StackItem | null,
      drawings: readonly Drawing[] = list,
      series: readonly StackSeries[] = chart,
    ) => after(moveSeries(drawings, id, behind, series), drawings, series).order;
    // TradingView's GIF of October 2025: the symbol's row under the average's.
    expect(drop(BARS_ID, { kind: 'series', id: 'sma-1' })).toBe('| sma-1 ema-1 a b c');
    expect(drop(BARS_ID, { kind: 'series', id: 'ema-1' })).toBe('sma-1 | ema-1 a b c');
    expect(drop(BARS_ID, drawing('b'))).toBe('sma-1 ema-1 a | b c');
    expect(drop('sma-1', null)).toBe('ema-1 a b c | sma-1');
    expect(drop('sma-1', { kind: 'series', id: BARS_ID })).toBe('ema-1 a b c sma-1 |');
    // A drawing and an indicator of the same id are told apart.
    const alike = [make('sma-1', -4), make('b', -3)];
    const named = (kind: 'series' | 'drawing') =>
      moveSeries(alike, BARS_ID, { kind, id: 'sma-1' }, chart)?.places.get(BARS_ID) ?? 0;
    expect(named('series')).toBeLessThan(sma.z);
    expect(named('drawing')).toBeGreaterThan(ema.z);
  });

  it('is dropped behind a group as a whole, even with one of its drawings named', () => {
    const grouped = [
      inGroups(make('a', -5), g('one')),
      inGroups(make('b', -4), g('one'), g('two')),
      make('c', -3),
    ];
    for (const behind of [group('one'), group('two'), drawing('b')]) {
      expect(after(moveSeries(grouped, BARS_ID, behind, chart), grouped, chart).order).toBe(
        'sma-1 ema-1 | a b c',
      );
    }
  });

  it('is dropped nowhere where it is, behind itself, or behind another pane’s thing', () => {
    expect(moveSeries(list, BARS_ID, null, chart)).toBeNull();
    expect(moveSeries(list, BARS_ID, { kind: 'series', id: BARS_ID }, chart)).toBeNull();
    expect(moveSeries(list, 'ema-1', drawing('a'), chart)).toBeNull();
    expect(moveSeries(list, 'gone', null, chart)).toBeNull();
    const panes = [...list, make('r', -1, 'rsi-1')];
    expect(moveSeries(panes, BARS_ID, drawing('r'), [rsi, BARS])).toBeNull();
    expect(moveSeries(panes, BARS_ID, { kind: 'series', id: 'rsi-1' }, [rsi, BARS])).toBeNull();
  });

  it('makes room where no number is left, moving as few as it can', () => {
    const tight = [make('a', 1), make('b', 1 + Number.EPSILON), make('c', 2.5), make('d', 9)];
    const move = reorderSeries(tight, BARS_ID, 'bring-forward', [BARS, { ...ema, z: 3.2 }]);
    // Past a: at 2, b then at 3, c at 4, the average at 5, d where it was.
    expect([...(move?.places ?? [])]).toEqual([
      [BARS_ID, 2],
      ['ema-1', 5],
    ]);
    expect(move?.drawings.map((d) => d.z)).toEqual([1, 3, 4, 9]);
    expect(move?.drawings[0]).toBe(tight[0]);
    expect(move?.drawings[3]).toBe(tight[3]);
    // Two at one place (another symbol's drawing at the candles' place): it goes between them.
    const level = [make('a', 0), make('b', 0)];
    expect(show(BARS_ID, 'send-backward', level, [BARS])).toBe('a | b');
  });

  it('gives the order asked for through a thousand moves of anything', () => {
    let seed = 7;
    const next = (count: number) => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % count;
    };
    let drawings: readonly Drawing[] = [...list, make('d', -1), make('e', 1)];
    let series: readonly StackSeries[] = chart;
    let wanted = ['sma-1', 'ema-1', 'a', 'b', 'c', 'd', BARS_ID, 'e'];
    const apply = (order: string[], id: string, how: (typeof VISUAL_ORDER_MOVES)[number]) => {
      const at = order.indexOf(id);
      const rest = order.filter((item) => item !== id);
      const to = {
        'bring-to-front': rest.length,
        'send-to-back': 0,
        'bring-forward': Math.min(rest.length, at + 1),
        'send-backward': Math.max(0, at - 1),
      }[how];
      return [...rest.slice(0, to), id, ...rest.slice(to)];
    };
    for (let i = 0; i < 1_000; i++) {
      const id = wanted[next(wanted.length)] as string;
      const how = VISUAL_ORDER_MOVES[next(4)] as (typeof VISUAL_ORDER_MOVES)[number];
      wanted = apply(wanted, id, how);
      if (series.some((item) => item.id === id)) {
        const done = after(reorderSeries(drawings, id, how, series), drawings, series);
        drawings = done.drawings;
        series = done.series;
      } else drawings = reorderDrawings(drawings, [id], how, series);
      const order = [...drawings, ...series].sort((x, y) => x.z - y.z);
      expect(order.map((item) => item.id)).toEqual(wanted);
      expect(new Set(order.map((item) => item.z)).size).toBe(order.length);
    }
  });
});
