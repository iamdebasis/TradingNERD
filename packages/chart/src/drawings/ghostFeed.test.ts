import { DEFAULT_GHOST, ghostCandle } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import type { Pt } from './geometry';
import { type GhostPlace, ghostParts, ghostTouches, onGhost } from './ghostFeed';

/** A Ghost feed's layout (D9b), against TradingView's own candles (docs/SPEC.md §4.59). */

const p = (x: number, y: number): Pt => ({ x, y });
const SETTINGS = { ...DEFAULT_GHOST, averageHL: 8 };

/** On a pane 400 by 300 px, 10 px a bar from bar 0 at 5 px, its price 300 less its y. */
const feed = (bars: number[], ys: number[], change: Partial<GhostPlace> = {}) =>
  ghostParts({
    points: bars.map((bar, i) => p(5 + 10 * bar, ys[i] as number)),
    bars,
    seed: 7,
    settings: SETTINGS,
    transparency: 50,
    color: '#808080',
    width: 1,
    tick: 1,
    xOf: (bar) => 5 + 10 * bar,
    yOf: (price) => 300 - price,
    priceOf: (y) => 300 - y,
    spacing: 10,
    size: { width: 400, height: 300 },
    ...change,
  });
const barsOf = (parts: ReturnType<typeof feed>) => parts.candles.map(({ x }) => (x - 5) / 10);
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe('a Ghost feed’s layout', () => {
  it('has as many candles in a leg as bars between its points, its right end’s the next leg’s', () => {
    // Twelve legs TradingView saved have 12, 5 and 11, or 11, 7 and 8, bars and candles.
    const parts = feed([0, 12, 17, 28], [100, 200, 150, 250]);
    expect(barsOf(parts)).toEqual(range(0, 27));
    // Backwards: from the left end up to the bar before where the leg starts.
    expect(barsOf(feed([20, 13], [100, 200]))).toEqual(range(13, 19));
  });

  it('steps evenly from its left point’s height to its right one’s, the price in every candle', () => {
    const settings = { ...SETTINGS, averageHL: 1e-6 };
    const heights = (bars: number[], ys: number[]) =>
      feed(bars, ys, { settings }).candles.map(({ low }) => Math.round(low * 1000) / 1000);
    expect(heights([0, 5], [100, 180])).toEqual([100, 120, 140, 160, 180]);
    expect(heights([5, 0], [180, 100])).toEqual([100, 120, 140, 160, 180]);
    // One bar long, its only candle is at its left end's height (ours).
    expect(heights([3, 4], [100, 180])).toEqual([100]);
    const { candles } = feed([0, 30], [50, 250]);
    candles.forEach(({ low, high }, i) => {
      const line = 50 + (200 * i) / 29;
      expect(low).toBeGreaterThanOrEqual(line);
      expect(high).toBeLessThanOrEqual(line);
    });
  });

  it('makes each candle of the seed’s own: its height in ticks, its open and close in it', () => {
    const { candles } = feed([2, 9], [100, 100], { tick: 0.5 });
    candles.forEach((candle, i) => {
      const made = ghostCandle(7, 0, i, SETTINGS);
      const height = made.height * 0.5;
      expect(candle.low - candle.high).toBeCloseTo(height, 9);
      expect(candle.low - candle.open).toBeCloseTo(made.open * height, 9);
      expect(candle.low - candle.close).toBeCloseTo(made.close * height, 9);
      expect(candle.low - 100).toBeCloseTo(made.at * height, 9);
    });
  });

  it('keeps the candles a leg had when its far end is dragged, whichever way it goes', () => {
    const shapes = (bars: number[]) =>
      feed(bars, [100, 100]).candles.map(({ low, open, close }) => [low, open, close]);
    expect(shapes([4, 20]).slice(0, 6)).toEqual(shapes([4, 10]));
    // Leftwards it starts at its right end.
    expect(shapes([20, 4]).slice(-6)).toEqual(shapes([20, 14]));
  });

  it('works out only the candles that show, however long a leg', () => {
    const parts = feed([-5000, 5000], [100, 100]);
    // 400 px and 20 beyond each edge, 10 a bar.
    expect(barsOf(parts)).toEqual(range(-2, 41));
    expect(feed([-5000, 5000], [100, 100], { spacing: 0 }).candles).toEqual([]);
  });

  it('is on whole bars where another interval’s points are between them', () => {
    expect(barsOf(feed([1.4, 5.6], [100, 100]))).toEqual([2, 3, 4, 5]);
    // A point ahead may come back a hair off its bar.
    expect(barsOf(feed([1 + 1e-9, 4 - 1e-9], [100, 100]))).toEqual([1, 2, 3]);
    expect(barsOf(feed([2.2, 2.7], [100, 100]))).toEqual([]);
  });
});

describe('taking a Ghost feed', () => {
  const parts = feed([5, 25], [150, 150], { settings: { ...SETTINGS, averageHL: 60 } });
  it('is on its line and its candles', () => {
    expect(onGhost(parts, p(100, 155))).toBe(true);
    const [candle] = parts.candles;
    if (!candle) throw new Error('no candle');
    expect(onGhost(parts, p(candle.x, candle.high + 1))).toBe(true);
    expect(onGhost(parts, p(candle.x + 3, (candle.open + candle.close) / 2))).toBe(true);
    expect(onGhost(parts, p(100, 20))).toBe(false);
  });

  it('is on a candle’s wick only while it has one', () => {
    const bare = { ...parts, settings: { ...parts.settings, wick: false } };
    const far = parts.candles.find(
      ({ high, open, close }) => Math.min(open, close) - high > 8 && 150 - high > 12,
    );
    if (!far) throw new Error('no long wick');
    expect(onGhost(parts, p(far.x, far.high + 1))).toBe(true);
    expect(onGhost(bare, p(far.x, far.high + 1))).toBe(false);
  });

  it('is touched by a box over a candle', () => {
    const [candle] = parts.candles;
    if (!candle) throw new Error('no candle');
    const at = {
      left: candle.x - 1,
      right: candle.x + 1,
      top: candle.high,
      bottom: candle.high + 2,
    };
    expect(ghostTouches(parts, at)).toBe(true);
    expect(ghostTouches(parts, { ...at, left: 0, right: 20 })).toBe(false);
  });
});
