import { DEFAULT_PATTERN, type PatternBar, type PatternSettings } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { onPattern, type PatternPlace, patternGuides, patternParts } from './barsPattern';
import type { Pt } from './geometry';

/** A Bars pattern's layout (D9b), against what TradingView's own charts show (SPEC §4.59). */

const p = (x: number, y: number): Pt => ({ x, y });
const BARS: PatternBar[] = [
  [10, 14, 9, 12],
  [12, 13, 8, 9],
  [9, 11, 7, 10.5],
];

/** On a pane 200 by 100 px whose price is 100 less its y. */
const laid = (change: Partial<PatternPlace> = {}, settings: Partial<PatternSettings> = {}) =>
  patternParts({
    bars: BARS,
    settings: { ...DEFAULT_PATTERN, ...settings },
    x: [40, 60],
    prices: [54, 47],
    yOf: (price) => 100 - price,
    log: false,
    color: '#2962FF',
    size: { width: 200, height: 100 },
    ...change,
  });

describe('a Bars pattern’s layout', () => {
  it('spreads its bars evenly between its points, on the scale they make', () => {
    // First high 14 at 54, last low 7 at 47: 40 higher, at their own size.
    expect(laid().bars).toEqual([
      { x: 40, top: 46, bottom: 51 },
      { x: 50, top: 47, bottom: 52 },
      { x: 60, top: 49, bottom: 53 },
    ]);
    // Dragged twice as high and three times as wide.
    const tall = laid({ x: [40, 100], prices: [54, 40] });
    expect(tall.bars).toEqual([
      { x: 40, top: 46, bottom: 56 },
      { x: 70, top: 48, bottom: 58 },
      { x: 100, top: 52, bottom: 60 },
    ]);
  });

  it('runs back to front once its second point is left of its first', () => {
    expect(laid({ x: [60, 40] }).bars.map(({ x }) => x)).toEqual([60, 50, 40]);
  });

  it('is a line of closes, opens, highs, lows or middles in those modes', () => {
    const line = laid({ prices: [52, 50.5] }, { mode: 'close' });
    expect(line.bars).toEqual([]);
    expect(line.line).toEqual([p(40, 48), p(50, 51), p(60, 49.5)]);
  });

  it('goes by the scale’s logarithms on a logarithmic one, as on the screen', () => {
    // A pane of 100 px a tenfold: y = 300 − 100 · log₁₀(price).
    const yOf = (price: number) => 300 - 100 * Math.log10(price);
    const own = laid({ prices: [14, 7], yOf, log: true });
    const away = laid({ prices: [140, 70], yOf, log: true });
    // Ten times the price is the same shape 100 px higher.
    own.bars.forEach((bar, i) => {
      expect(away.bars[i]?.top).toBeCloseTo(bar.top - 100, 9);
      expect(away.bars[i]?.bottom).toBeCloseTo(bar.bottom - 100, 9);
    });
    // On plain prices it wouldn't be: the scale matters.
    const plain = laid({ prices: [140, 70], yOf });
    expect(plain.bars[1]?.top).toBeCloseTo(away.bars[1]?.top as number, 9);
    const stretched = { prices: [140, 35] as [number, number], yOf };
    expect(laid(stretched).bars[1]?.top).not.toBeCloseTo(
      laid({ ...stretched, log: true }).bars[1]?.top as number,
      1,
    );
  });

  it('lays out only the bars that show, and a line one past each edge', () => {
    const bars: PatternBar[] = Array.from({ length: 1001 }, (_, i) => [i, i + 1, i - 1, i]);
    const wide = laid({ bars, x: [-5000, 5000], prices: [1, 999] });
    // Ten px a bar: from 20 px left of the pane to 20 px right of it.
    expect(wide.bars).toHaveLength(25);
    expect([wide.bars[0]?.x, wide.bars.at(-1)?.x]).toEqual([-20, 220]);
    const line = laid({ bars, x: [-5000, 5000], prices: [0, 1000] }, { mode: 'close' });
    expect([line.line[0]?.x, line.line.at(-1)?.x]).toEqual([-30, 230]);
    expect(laid({ x: [500, 600] }).bars).toEqual([]);
    expect(laid({ x: [500, 500] }).bars).toEqual([]);
    expect(laid({ x: [50, 50] }).bars).toHaveLength(3);
  });

  it('leaves out a bar whose price the scale can’t place', () => {
    const parts = laid({ yOf: (price) => (price > 52 ? null : 100 - price) });
    expect(parts.bars.map(({ x }) => x)).toEqual([60]);
  });

  it('is a line down the pane at each bar and one between the clicks while it’s placed', () => {
    const size = { width: 200, height: 100 };
    const { guides } = patternGuides([p(40, 30), p(90, 60)], '#2962FF', size);
    expect(guides).toEqual({ xs: [40, 90], join: [p(40, 30), p(90, 60)], height: 100 });
    expect(patternGuides([p(40, 30), p(40, 30)], '#2962FF', size).guides?.join).toBeNull();
  });
});

describe('taking a Bars pattern', () => {
  it('is on its bars, within a line’s reach, not between them', () => {
    const parts = laid({ x: [40, 100], prices: [54, 47] });
    expect(onPattern(parts, p(40, 48))).toBe(true);
    expect(onPattern(parts, p(46, 48))).toBe(true);
    expect(onPattern(parts, p(47, 48))).toBe(false);
    expect(onPattern(parts, p(70, 56.5))).toBe(true);
    expect(onPattern(parts, p(70, 58))).toBe(false);
    expect(onPattern(laid({ x: [500, 600] }), p(100, 50))).toBe(false);
  });

  it('is on its line', () => {
    const parts = laid({ x: [40, 100], prices: [52, 50.5] }, { mode: 'close' });
    expect(onPattern(parts, p(55, 49.5))).toBe(true);
    expect(onPattern(parts, p(55, 57))).toBe(false);
  });
});
