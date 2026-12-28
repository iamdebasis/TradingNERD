import { describe, expect, it } from 'vitest';
import {
  type DrawingPoint,
  newDrawing,
  POSITION_STAT_NAMES,
  type PositionTool,
  settledPoints,
} from './index.ts';
import type { Bar } from './market.ts';
import {
  ACCOUNT_CURRENCIES,
  DEFAULT_POSITION,
  inWholeShares,
  otherPosition,
  POSITION_STATS,
  type PositionInput,
  type PositionSettings,
  positionAmount,
  positionAt,
  positionLevels,
  positionPnl,
  positionPnlAt,
  positionQty,
  positionRatio,
  positionRun,
  positionSums,
  reversedPosition,
  toTick,
} from './positions.ts';

/**
 * The Long position's and the Short position's sums and run (D9a; docs/SPEC.md §4.58), against
 * TradingView's own published formulas and images.
 */

const settings = (changes: Partial<PositionSettings> = {}): PositionSettings => ({
  ...DEFAULT_POSITION,
  ...changes,
});

const long = (entry: number, target: number, stop: number, changes: Partial<PositionInput> = {}) =>
  positionSums({
    long: true,
    levels: { entry, target, stop },
    settings: settings(),
    tick: 0.01,
    rate: 1,
    ...changes,
  });

describe('a Qty that comes out a hair under a whole number', () => {
  it('is that number, not a share less', () => {
    const { qty } = long(1.1, 1.3, 1);
    expect(qty).toBeLessThan(2500);
    expect(positionQty(qty as number, null, true)).toBe('2500');
    expect(positionQty(qty as number, null, false)).toBe('2500');
    // A Qty that isn't whole is still cut.
    expect(positionQty(2499.99, null, true)).toBe('2499');
  });
});

describe('a price on the symbol’s ticks', () => {
  it('is the nearest one, with no more digits than it has', () => {
    expect(toTick(0.1 + 0.2, 0.01)).toBe(0.3);
    expect(toTick(1.23456, 0.0001)).toBe(1.2346);
    expect(toTick(101.13, 0.25)).toBe(101.25);
    expect(toTick(-5.004, 0.01)).toBe(-5);
    expect(toTick(79_786.4, 1)).toBe(79_786);
  });

  it('is as it was without a tick to go by', () => {
    expect(toTick(1.23456, 0)).toBe(1.23456);
  });
});

describe('a position’s sums', () => {
  it('are TradingView’s of BTCUSD in its video of 28 August 2026', () => {
    // Entry 79,786, both levels 162 away: "Qty: 1.543", "Risk/reward ratio: 1", "Amount: 1250".
    const sums = long(79_786, 79_948, 79_624, { tick: 1 });
    expect(positionQty(sums.qty as number, null, false)).toBe('1.543');
    expect(positionRatio(sums.ratio as number)).toBe('1');
    expect(sums.target).toMatchObject({ offset: 162, ticks: 162 });
    expect(positionAmount(sums.target.amount as number)).toBe('1250');
    expect(positionAmount(sums.stop.amount as number)).toBe('750');
    expect(positionPnl(sums.target.pnl as number)).toBe('250.00');
    expect(positionPnl(sums.stop.pnl as number)).toBe('−250.00');
  });

  it('use the Qty worked out, not the whole shares its label shows', () => {
    // A guide's still (NIFTY 1D): target 1679.10 away and a stop 234.90, "Qty: 1", "Risk/Reward
    // Ratio: 7.15", "Amount: 2787.04", "33582" ticks of 0.05: with 1 share it would be 2679.10.
    const sums = long(15_404.6, 17_083.7, 15_169.7, { tick: 0.05 });
    expect(sums.target.ticks).toBe(33_582);
    expect(positionQty(sums.qty as number, null, true)).toBe('1');
    expect(positionRatio(sums.ratio as number)).toBe('7.15');
    expect(positionAmount(sums.target.amount as number)).toBe('2787.04');
    expect((sums.target.percent as number).toFixed(2)).toBe('10.90');
  });

  it('are the other way round for a short position', () => {
    const sums = positionSums({
      long: false,
      levels: { entry: 100, target: 80, stop: 110 },
      settings: settings(),
      tick: 0.01,
      rate: 1,
    });
    expect(sums).toEqual({
      qty: 25,
      target: { offset: 20, percent: 20, ticks: 2000, amount: 1500, pnl: 500 },
      stop: { offset: 10, percent: 10, ticks: 1000, amount: 750, pnl: -250 },
      ratio: 2,
    });
  });

  it('buy no more than the account and its leverage can', () => {
    // 25% of 1000 over a 1 move is 250; the account alone buys 10 at 100, at 5 times 50.
    const bought = (leverage: number) =>
      long(100, 110, 99, { settings: settings({ leverage }) }).qty;
    expect(bought(10_000)).toBe(250);
    expect(bought(5)).toBe(50);
    expect(bought(1)).toBe(10);
  });

  it('take the risk as an amount too, and count lots', () => {
    const risked = long(100, 110, 90, { settings: settings({ risk: 50, riskMode: 'amount' }) });
    expect(risked.qty).toBe(5);
    expect(risked.stop.amount).toBe(950);
    // In lots of 10 a tenth as many, each worth ten times as much.
    const lots = long(100, 110, 90, { settings: settings({ lotSize: 10 }) });
    expect(lots.qty).toBe(2.5);
    expect(lots.stop.amount).toBe(750);
    expect(lots.target.amount).toBe(1250);
  });

  it('turn an account in another currency into the symbol’s once, and its results back once', () => {
    // €1,000 at 1.0686 dollars: 25% at risk is $267.15 over a 10 move.
    const sums = long(100, 120, 90, { settings: settings({ currency: 'EUR' }), rate: 1.0686 });
    expect(sums.qty).toBeCloseTo(26.715, 10);
    // €250 lost, €500 won. TradingView's GIF of 25 December 2024 has 732.09 where 750 is right.
    expect(sums.stop.amount).toBeCloseTo(750, 9);
    expect(sums.target.amount).toBeCloseTo(1500, 9);
  });

  it('leave out what needs a rate that isn’t known, and nothing else', () => {
    const sums = long(100, 120, 90, { rate: null });
    expect(sums.qty).toBeNull();
    expect(sums.target).toEqual({
      offset: 20,
      percent: 20,
      ticks: 2000,
      amount: null,
      pnl: null,
    });
    expect(sums.ratio).toBe(2);
    expect(positionPnlAt({ ...input, rate: null }, 105)).toBeNull();
  });

  const input: PositionInput = {
    long: true,
    levels: { entry: 100, target: 120, stop: 90 },
    settings: settings(),
    tick: 0.01,
    rate: 1,
  };

  it('say what the trade has made at any price', () => {
    expect(positionPnlAt(input, 104)).toBe(100);
    expect(positionPnlAt(input, 90)).toBe(-250);
    const short = { ...input, long: false, levels: { entry: 100, target: 80, stop: 110 } };
    expect(positionPnlAt(short, 104)).toBe(-100);
    // In euros: 26.715 bought, 4 dollars each, at 1.0686 dollars.
    expect(positionPnlAt({ ...input, rate: 1.0686 }, 104)).toBeCloseTo(100, 9);
  });

  it('have no quantity where nothing limits it, nor a ratio with no risk', () => {
    const free = long(0, 1, 0);
    expect(free.qty).toBeNull();
    expect(free.ratio).toBeNull();
    expect(free.target.percent).toBeNull();
    expect(long(-10, 5, -20).target.percent).toBe(150);
  });
});

describe('a position’s numbers', () => {
  it('cut a stock’s quantity to whole shares and round everything else’s', () => {
    // TradingView's images: 250/8.70, 250/0.38; the rest measured on its GIFs.
    expect(positionQty(28.74, null, true)).toBe('28');
    expect(positionQty(657.9, null, true)).toBe('657');
    expect(['0.03958', '0.03796', '0.02093', '1.5432'].map((n) => positionQty(+n, null, false))) //
      .toEqual(['0.04', '0.038', '0.021', '1.543']);
    expect(positionQty(28.74, 0, true)).toBe('29');
    expect(positionQty(28.74567, 4, true)).toBe('28.7457');
    expect(positionQty(10, 8, false)).toBe('10');
  });

  it('write amounts to two decimals at most, a level’s PnL to two always', () => {
    expect([1250, 1322.4, 732.0912, 1000].map(positionAmount)).toEqual([
      '1250',
      '1322.4',
      '732.09',
      '1000',
    ]);
    expect(positionAmount(-19)).toBe('−19');
    expect([250, -250, 3.381, -0.001].map(positionPnl)).toEqual([
      '250.00',
      '−250.00',
      '3.38',
      '0.00',
    ]);
    expect([1, 1.291, 0.5499, 100].map(positionRatio)).toEqual(['1', '1.29', '0.55', '100']);
  });
});

/** Bars from "open high low close", one a minute. */
const bars = (...rows: [number, number, number, number][]): Bar[] =>
  rows.map(([open, high, low, close], i) => ({
    time: 60 * i,
    open,
    high,
    low,
    close,
    volume: 1,
  }));
const levels = { entry: 100, target: 110, stop: 95 };

describe('how a position ran', () => {
  const quiet: [number, number, number, number] = [102, 103, 101, 102];

  it('is entered on the first bar whose range holds the entry, a wick counting', () => {
    const run = positionRun(bars(quiet, quiet, [102, 103, 100, 102], quiet), 0, 3, true, levels);
    expect(run).toEqual({ entry: 2, exit: null, end: null, last: 3, close: 102 });
  });

  it('ends on the first bar that reaches the target or the stop, at that price', () => {
    const entered: [number, number, number, number] = [100, 103, 99, 102];
    const won = bars(entered, quiet, [102, 111, 101, 104], [104, 104, 90, 91]);
    expect(positionRun(won, 0, 3, true, levels)).toEqual({
      entry: 0,
      exit: 2,
      end: 'target',
      last: 2,
      close: 110,
    });
    const lost = bars(entered, [102, 103, 95, 97], [104, 112, 90, 91]);
    expect(positionRun(lost, 0, 2, true, levels)).toMatchObject({ exit: 1, end: 'stop' });
    // A short position's target is below and its stop above.
    const short = { entry: 100, target: 95, stop: 110 };
    expect(positionRun(lost, 0, 2, false, short)).toMatchObject({ exit: 1, end: 'target' });
    expect(positionRun(won, 0, 3, false, short)).toMatchObject({ exit: 2, end: 'stop' });
  });

  it('counts only its box’s bars, both edges’ among them', () => {
    const rows = bars([100, 100, 100, 100], quiet, quiet, [102, 111, 101, 109]);
    // From the second bar it isn't entered; to the third it isn't ended.
    expect(positionRun(rows, 1, 3, true, levels)).toMatchObject({ entry: null, last: 3 });
    expect(positionRun(rows, 0, 2, true, levels)).toMatchObject({ entry: 0, exit: null, last: 2 });
    expect(positionRun(rows, 0, 3, true, levels)).toMatchObject({ exit: 3, end: 'target' });
    // An edge between two bars holds the ones inside it.
    expect(positionRun(rows, 0.4, 2.6, true, levels)).toMatchObject({ entry: null, last: 2 });
  });

  it('goes by the last price ahead of the bars, and by nothing before the first', () => {
    const rows = bars(quiet, [102, 103, 101, 102.5]);
    expect(positionRun(rows, 5, 9, true, levels)).toEqual({
      entry: null,
      exit: null,
      end: null,
      last: 1,
      close: 102.5,
    });
    expect(positionRun(rows, 0, 9, true, levels)).toMatchObject({ last: 1 });
    expect(positionRun(rows, -9, -5, true, levels)).toBeNull();
    expect(positionRun([], 0, 5, true, levels)).toBeNull();
  });

  it('reads a bar that holds both levels from its open to the nearer end first', () => {
    const entered: [number, number, number, number] = [100, 101, 99, 100];
    const end = (row: [number, number, number, number]) =>
      positionRun(bars(entered, row), 0, 1, true, levels)?.end;
    // Nearer the high: up first. Nearer the low: down first. Halfway: up.
    expect(end([106, 111, 90, 100])).toBe('target');
    expect(end([99, 111, 90, 100])).toBe('stop');
    expect(end([100.5, 111, 90, 100])).toBe('target');
    // Opened past a level: it's there at once, whichever end is nearer.
    expect(end([112, 113, 90, 100])).toBe('target');
    expect(end([94, 111, 93, 100])).toBe('stop');
    // Even when that end leads to the other level: it has ended by then.
    expect(end([112, 140, 90, 100])).toBe('target');
    expect(end([94, 111, 60, 100])).toBe('stop');
  });

  it('counts, on the bar it’s entered on, only what comes after the entry', () => {
    const end = (row: [number, number, number, number]) =>
      positionRun(bars(row), 0, 0, true, levels);
    // Up to 111 first, then down through the entry to 99: the target came before the entry.
    expect(end([108, 111, 99, 101])).toMatchObject({ entry: 0, end: null, close: 101 });
    // Down through the entry, then up to the target.
    expect(end([101, 111, 99, 109])).toMatchObject({ entry: 0, exit: 0, end: 'target' });
    // Up through the entry to 109, then down to the stop.
    expect(end([98, 109, 86, 96])).toMatchObject({ entry: 0, exit: 0, end: 'stop' });
    // Down to the stop's price before the entry was touched, then up through it.
    expect(end([98, 109, 94, 106])).toMatchObject({ entry: 0, end: null, close: 106 });
    // Up, down past the entry, and up to the close, which reaches the target.
    expect(end([108, 110.5, 99, 110])).toMatchObject({ entry: 0, exit: 0, end: 'target' });
  });
});

describe('a position’s four points', () => {
  const box = (tool: PositionTool): DrawingPoint[] => {
    const [target, stop] = tool === 'long-position' ? [110, 95] : [95, 110];
    return [
      { time: 1000, price: 100 },
      { time: 4000, price: 100 },
      { time: 1000, price: target },
      { time: 1000, price: stop },
    ];
  };
  const moved = (tool: PositionTool, index: number, change: Partial<DrawingPoint>) =>
    settledPoints(
      tool,
      box(tool).map((point, i) => (i === index ? { ...point, ...change } : point)),
      index,
      0.5,
    );
  const prices = (points: DrawingPoint[]) => points.map((point) => point.price);
  const times = (points: DrawingPoint[]) => points.map((point) => point.time);

  it('stay as they are when they fit', () => {
    for (const tool of ['long-position', 'short-position'] as const) {
      for (let i = 0; i < 4; i++) expect(settledPoints(tool, box(tool), i, 0.5)).toEqual(box(tool));
    }
  });

  it('move the entry with the left edge, its levels’ prices kept', () => {
    const points = moved('long-position', 0, { time: 2000, price: 104 });
    expect(prices(points)).toEqual([104, 104, 110, 95]);
    expect(times(points)).toEqual([2000, 4000, 2000, 2000]);
  });

  it('keep the entry a tick inside its levels, and the box no less than nothing wide', () => {
    expect(prices(moved('long-position', 0, { price: 140 }))).toEqual([109.5, 109.5, 110, 95]);
    expect(prices(moved('long-position', 0, { price: 1 }))).toEqual([95.5, 95.5, 110, 95]);
    expect(prices(moved('short-position', 0, { price: 140 }))).toEqual([109.5, 109.5, 95, 110]);
    expect(times(moved('long-position', 0, { time: 9000 }))).toEqual([4000, 4000, 4000, 4000]);
  });

  it('move the right edge along the time axis alone, never past the entry', () => {
    const points = moved('long-position', 1, { time: 6000, price: 300 });
    expect(points).toEqual(
      box('long-position').map((p, i) => (i === 1 ? { ...p, time: 6000 } : p)),
    );
    expect(times(moved('long-position', 1, { time: 10 }))).toEqual([1000, 1000, 1000, 1000]);
  });

  it('move a level up and down alone, on its own side of the entry', () => {
    expect(moved('long-position', 2, { time: 3000, price: 120 })[2]).toEqual({
      time: 1000,
      price: 120,
    });
    expect(prices(moved('long-position', 2, { price: 90 }))).toEqual([100, 100, 100.5, 95]);
    expect(prices(moved('long-position', 3, { price: 105 }))).toEqual([100, 100, 110, 99.5]);
    expect(prices(moved('short-position', 2, { price: 105 }))).toEqual([100, 100, 99.5, 110]);
    expect(prices(moved('short-position', 3, { price: 90 }))).toEqual([100, 100, 95, 100.5]);
  });

  it('go with an entry typed, each level as far from it as before', () => {
    const drawing = newDrawing('a', 'long-position', box('long-position'));
    const at = (price: number, from = drawing) => prices(positionAt(from, price, 0.5).points);
    expect(prices(drawing.points)).toEqual([100, 100, 110, 95]);
    expect(at(200)).toEqual([200, 200, 210, 195]);
    // On whole ticks, wherever it's typed.
    expect(at(99.7)).toEqual([99.5, 99.5, 109.5, 94.5]);
    // Past its own target, its stop under it still.
    expect(at(1000)).toEqual([1000, 1000, 1010, 995]);
    // A stop that would be at 0 or below stays above it.
    expect(at(5)).toEqual([5, 5, 15, 0.5]);
    expect(at(0.5)).toEqual([0.5, 0.5, 10.5, 0.25]);
    // A formula's prices can be below 0.
    const below = positionAt(drawing, -20, 0.5);
    expect(prices(below.points)).toEqual([-20, -20, -10, -25]);
    expect(positionAt(drawing, 200, 0.5).points.map((point) => point.time)).toEqual(
      drawing.points.map((point) => point.time),
    );
  });

  it('turn the other way with Reverse, the target the stop, everything else kept', () => {
    const drawing = newDrawing('a', 'long-position', box('long-position'));
    drawing.name = 'Breakout';
    drawing.style.position.accountSize = 5000;
    const reversed = reversedPosition(drawing);
    expect(reversed).toEqual({
      ...drawing,
      tool: 'short-position',
      points: [
        { time: 1000, price: 100 },
        { time: 4000, price: 100 },
        { time: 1000, price: 95 },
        { time: 1000, price: 110 },
      ],
    });
    expect(settledPoints('short-position', reversed.points, 1, 0.5)).toEqual(reversed.points);
    expect(reversedPosition(reversed)).toEqual(drawing);
    expect(otherPosition('short-position')).toBe('long-position');
    expect(positionLevels(reversed.points)).toEqual({ entry: 100, target: 95, stop: 110 });
    expect(positionLevels(reversed.points.slice(0, 3))).toBeNull();
  });
});

describe('whole shares', () => {
  it('are what everything but a coin and a formula counts in', () => {
    expect((['stock', 'etf', 'dr', 'index'] as const).map(inWholeShares)).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect((['spot', 'spread'] as const).map(inWholeShares)).toEqual([false, false]);
  });
});

describe('a position’s lists', () => {
  it('have thirteen stats, all but the two levels’ own PnL on at first', () => {
    expect(POSITION_STATS.map((stat) => POSITION_STAT_NAMES[stat])).toEqual([
      'TP price offset',
      'TP percent offset',
      'TP tick offset',
      'TP amount',
      'TP PL',
      'Open/closed PL',
      'Qty',
      'Risk/reward ratio',
      'SL price offset',
      'SL percent offset',
      'SL tick offset',
      'SL amount',
      'SL PL',
    ]);
    const off = POSITION_STATS.filter((stat) => !DEFAULT_POSITION.stats[stat]);
    expect(off).toEqual(['tpPnl', 'slPnl']);
  });

  it('name each currency once, TradingView’s first ones in its order', () => {
    expect(ACCOUNT_CURRENCIES.slice(0, 5)).toEqual(['USD', 'EUR', 'AUD', 'GBP', 'NZD']);
    expect(new Set(ACCOUNT_CURRENCIES).size).toBe(ACCOUNT_CURRENCIES.length);
    expect(ACCOUNT_CURRENCIES).toHaveLength(55);
  });
});
