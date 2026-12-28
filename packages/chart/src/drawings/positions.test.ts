import {
  DEFAULT_POSITION,
  POSITION_STATS,
  type PositionLevels,
  type PositionSettings,
  type PositionStat,
  positionSums,
} from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import type { Rect } from './geometry';
import {
  opaque,
  type PositionPlace,
  type PositionTexts,
  positionLabels,
  positionMove,
  positionParts,
  positionTexts,
  UNKNOWN_COLOR,
} from './positions';

/**
 * A Long position's and a Short position's words and layout (D9a), against TradingView's own
 * images (docs/SPEC.md §4.58).
 */

const settings = (changes: Partial<PositionSettings> = {}): PositionSettings => ({
  ...DEFAULT_POSITION,
  ...changes,
});

const only = (...on: PositionStat[]) =>
  Object.fromEntries(POSITION_STATS.map((stat) => [stat, on.includes(stat)])) as Record<
    PositionStat,
    boolean
  >;

const price = (value: number) => {
  const text = Math.abs(value).toFixed(2);
  return value < 0 ? `−${text}` : text;
};

interface Case extends Partial<PositionSettings> {
  long?: boolean;
  levels?: PositionLevels;
  move?: number | null;
  closed?: boolean;
  shares?: boolean;
  rate?: number | null;
}

/** The labels of a trade of a stock at 271.42, its target 6.40 and its stop 6.40 away. */
function texts({ long = true, levels, move = -8, closed, shares, rate = 1, ...rest }: Case = {}) {
  const at = levels ?? { entry: 271.42, target: 277.82, stop: 265.02 };
  const chosen = settings(rest);
  const sums = positionSums({ long, levels: at, settings: chosen, tick: 0.01, rate });
  return positionTexts({
    sums,
    move,
    closed: closed ?? false,
    settings: chosen,
    price,
    shares: shares ?? false,
  });
}

describe('a position’s words', () => {
  it('are TradingView’s of August 2026, every stat but the levels’ PnL shown at first', () => {
    expect(texts()).toEqual({
      target: 'Target: 6.40 (2.358%) 640, Amount: 1250',
      stop: 'Stop: 6.40 (2.358%) 640, Amount: 750',
      entry: ['Open PnL: −8.00, Qty: 39.063', 'Risk/reward ratio: 1'],
    });
  });

  it('say Closed PnL once the trade has ended, and count whole shares as such', () => {
    expect(texts({ closed: true, move: 6.4, shares: true }).entry).toEqual([
      'Closed PnL: 6.40, Qty: 39',
      'Risk/reward ratio: 1',
    ]);
  });

  it('have the levels’ PnL once those stats are ticked', () => {
    const { target, stop } = texts({
      stats: { ...DEFAULT_POSITION.stats, tpPnl: true, slPnl: true },
    });
    expect(target).toBe('Target: 6.40 (2.358%) 640, Amount: 1250, PnL: 250.00');
    expect(stop).toBe('Stop: 6.40 (2.358%) 640, Amount: 750, PnL: −250.00');
  });

  it('are the numbers alone in the compact mode', () => {
    expect(texts({ compact: true })).toEqual({
      target: '6.40 (2.358%) 640 1250',
      stop: '6.40 (2.358%) 640 750',
      entry: ['−8.00 ~ 39.063', '1'],
    });
  });

  it('write a level’s ticks with commas, and its percentage alone without brackets', () => {
    const levels = { entry: 1343.28, target: 1679.1, stop: 1108.38 };
    expect(texts({ levels, stats: only('tpTicks', 'slPercent') })).toMatchObject({
      target: 'Target: 33,582',
      stop: 'Stop: 17.487%',
    });
  });

  it('leave out each stat that’s off with its name, and a label with none left', () => {
    expect(texts({ stats: only('tpAmount', 'qty') })).toEqual({
      target: 'Amount: 1250',
      stop: null,
      entry: ['Qty: 39.063'],
    });
    expect(texts({ stats: only('slOffset', 'ratio') })).toEqual({
      target: null,
      stop: 'Stop: 6.40',
      entry: ['Risk/reward ratio: 1'],
    });
    expect(texts({ stats: only('pnl') }).entry).toEqual(['Open PnL: −8.00']);
    expect(texts({ stats: only() })).toEqual({ target: null, stop: null, entry: [] });
  });

  it('write what isn’t known as —, never as a number that would be wrong', () => {
    const stats = Object.fromEntries(POSITION_STATS.map((stat) => [stat, true])) as Record<
      PositionStat,
      boolean
    >;
    expect(texts({ rate: null, stats, move: null })).toEqual({
      target: 'Target: 6.40 (2.358%) 640, Amount: —, PnL: —',
      stop: 'Stop: 6.40 (2.358%) 640, Amount: —, PnL: —',
      entry: ['Open PnL: —, Qty: —', 'Risk/reward ratio: 1'],
    });
  });
});

describe('a position’s PnL', () => {
  const run = { entry: 3, exit: null, end: null, last: 9, close: 105 };
  it('is how far the price has gone from the entry, a short one’s the other way', () => {
    expect(positionMove(run, true, 100)).toBe(5);
    expect(positionMove(run, false, 100)).toBe(-5);
    expect(positionMove(null, true, 100)).toBeNull();
  });
});

const NARROW = (line: string) => line.length;
const WIDE = (line: string) => 10 * line.length;
const WORDS: PositionTexts = { target: 'target!', stop: 'stop!!!', entry: ['entry!!', 'ratio'] };
const COLORS = { target: 't', stop: 's', entry: 'e' };
const BOX: Rect = { left: 100, right: 160, top: 100, bottom: 200 };

describe('a position’s labels', () => {
  const boxes = (y: PositionLevels, widthOf = NARROW, words = WORDS) =>
    Object.fromEntries(
      positionLabels(BOX, y, words, widthOf, 12, COLORS).map(({ kind, box }) => [
        kind,
        [box.top, box.bottom],
      ]),
    );

  it('touch the levels’ lines from outside the box, the entry’s centred on its line', () => {
    expect(boxes({ entry: 150, target: 100, stop: 200 })).toEqual({
      target: [80, 100],
      stop: [200, 220],
      entry: [134, 166],
    });
    // A short position's: its target under, its stop over.
    expect(boxes({ entry: 150, target: 200, stop: 100 })).toEqual({
      target: [200, 220],
      stop: [80, 100],
      entry: [134, 166],
    });
  });

  it('each step 15 px from their lines once one is wider than the box', () => {
    // The entry's goes into the taller zone, the stop's when they're as tall.
    expect(boxes({ entry: 150, target: 100, stop: 200 }, WIDE)).toEqual({
      target: [65, 85],
      stop: [215, 235],
      entry: [165, 197],
    });
    expect(boxes({ entry: 170, target: 100, stop: 200 }, WIDE).entry).toEqual([123, 155]);
    expect(boxes({ entry: 120, target: 100, stop: 200 }, WIDE).entry).toEqual([135, 167]);
    expect(boxes({ entry: 150, target: 200, stop: 100 }, WIDE).entry).toEqual([103, 135]);
  });

  it('are centred across the box, 0.4 of the text’s size wider than it on each side', () => {
    const [target] = positionLabels(
      BOX,
      { entry: 150, target: 100, stop: 200 },
      WORDS,
      () => 30,
      10,
      COLORS,
    );
    expect(target?.box.left).toBeCloseTo(111, 9);
    expect(target?.box.right).toBeCloseTo(149, 9);
    expect(target).toMatchObject({ lines: ['target!'], color: 't' });
  });

  it('aren’t there without words, and one line high with one line', () => {
    const y = { entry: 150, target: 100, stop: 200 };
    expect(boxes(y, NARROW, { target: null, stop: null, entry: [] })).toEqual({});
    expect(boxes(y, NARROW, { target: null, stop: null, entry: ['ratio'] })).toEqual({
      entry: [140, 160],
    });
  });
});

describe('a position laid out', () => {
  const look = {
    settings: DEFAULT_POSITION,
    color: '#808080',
    width: 1,
    text: { size: 12, color: '#ffffff', bold: false, italic: false },
    family: 'Inter',
  };
  const Y = { entry: 150, target: 100, stop: 200 };
  const parts = (place: Partial<PositionPlace>, move: number | null = 1) =>
    positionParts(
      { long: true, left: 100, right: 160, y: Y, run: null, ...place },
      look,
      WORDS,
      move,
      NARROW,
    );
  const color = (kind: string, laid: ReturnType<typeof parts>) =>
    laid.labels.find((label) => label.kind === kind)?.color;

  it('has a zone from its entry to each level, and no run before it’s entered', () => {
    expect(parts({})).toMatchObject({
      box: { left: 100, right: 160, top: 100, bottom: 200 },
      entry: 150,
      target: { rect: { top: 100, bottom: 150 }, y: 100, color: '#08998133' },
      stop: { rect: { top: 150, bottom: 200 }, y: 200, color: '#F2364533' },
      ran: null,
      path: null,
      line: { color: '#808080', width: 1 },
    });
  });

  it('goes deeper where the price went: up to the box’s end while the trade’s open', () => {
    const open = parts({ run: { from: 110, to: 140, ended: false, y: 120 } });
    expect(open.ran).toEqual({
      rect: { left: 110, right: 160, top: 120, bottom: 150 },
      color: '#08998133',
    });
    // The dashed line ends on the last bar.
    expect(open.path).toEqual([
      { x: 110, y: 150 },
      { x: 140, y: 120 },
    ]);
  });

  it('goes deeper up to the bar it ended on, in the zone it ended in', () => {
    const closed = parts({ run: { from: 110, to: 140, ended: true, y: 200 } }, -1);
    expect(closed.ran).toEqual({
      rect: { left: 110, right: 140, top: 150, bottom: 200 },
      color: '#F2364533',
    });
  });

  it('has a short one’s zones the other way round', () => {
    const short = { long: false, y: { entry: 150, target: 200, stop: 100 } };
    const run = { from: 110, to: 140, ended: false };
    expect(parts({ ...short, run: { ...run, y: 170 } }).ran?.color).toBe('#08998133');
    expect(parts({ ...short, run: { ...run, y: 130 } }).ran?.color).toBe('#F2364533');
  });

  it('has nothing deeper while the price is back at its entry', () => {
    const flat = parts({ run: { from: 110, to: 140, ended: false, y: 150 } }, 0);
    expect(flat.ran).toBeNull();
    expect(flat.path).toHaveLength(2);
  });

  it('colors its labels as its zones without their see-through, the entry’s by its PnL', () => {
    expect(color('target', parts({}))).toBe('#089981');
    expect(color('stop', parts({}))).toBe('#F23645');
    expect(color('entry', parts({}, 0.5))).toBe('#089981');
    expect(color('entry', parts({}, 0))).toBe('#089981');
    expect(color('entry', parts({}, -0.5))).toBe('#F23645');
    expect(color('entry', parts({}, null))).toBe(UNKNOWN_COLOR);
    expect(opaque('#12345678')).toBe('#123456');
    expect(opaque('#123456')).toBe('#123456');
  });
});
