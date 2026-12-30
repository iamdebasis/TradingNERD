import { describe, expect, it } from 'vitest';
import { copyStyle, type Drawing, newPatternDrawing } from './drawings.ts';
import {
  averageRange,
  DEFAULT_PATTERN,
  forecastResult,
  GHOST_AVERAGE_BARS,
  ghostAverage,
  ghostCandle,
  ghostSeed,
  PATTERN_MODE_NAMES,
  PATTERN_MODES,
  type PatternBar,
  type PatternMode,
  patternBar,
  patternPrices,
  patternShape,
  placedPattern,
  withDrawingStyle,
} from './forecasts.ts';

const at = (time: number, price: number) => ({ time, price });

describe('a Position forecast’s result', () => {
  it('is a success when the target date’s bar closes at the target or past it', () => {
    // Ford: 13.05 forecast to be 12.00 on 12 January 2024 (TradingView's Help Center).
    const [source, target] = [at(0, 13.05), at(1, 12)];
    expect(forecastResult(source, target, 11.85)).toBe('success');
    expect(forecastResult(source, target, 12)).toBe('success');
    expect(forecastResult(source, target, 12.01)).toBe('failure');
  });

  it('is a failure when the price was past a rising target before but not at its bar’s close', () => {
    // NQ1! 5m: a target of 29,265.25 whose bar closed at 29,240.50 (a video's still).
    const [source, target] = [at(0, 28_857), at(1, 29_265.25)];
    expect(forecastResult(source, target, 29_240.5)).toBe('failure');
    expect(forecastResult(source, target, 29_265.25)).toBe('success');
    expect(forecastResult(source, target, 29_300)).toBe('success');
  });

  it('takes a target at the source’s price as one to be at or over', () => {
    expect(forecastResult(at(0, 5), at(1, 5), 5)).toBe('success');
    expect(forecastResult(at(0, 5), at(1, 5), 4.99)).toBe('failure');
  });
});

describe('a Bars pattern', () => {
  const BARS: PatternBar[] = [
    [10, 14, 9, 12],
    [12, 13, 8, 9],
    [9, 11, 7, 10.5],
  ];
  const shape = (change: Partial<typeof DEFAULT_PATTERN> = {}) =>
    patternShape(BARS, { ...DEFAULT_PATTERN, ...change });
  const tops = (change: Partial<typeof DEFAULT_PATTERN>) => shape(change).bars.map((b) => b.top);

  it('has TradingView’s seven modes, by its names, in its order', () => {
    expect(PATTERN_MODES.map((mode) => PATTERN_MODE_NAMES[mode])).toEqual([
      'HL bars',
      'OC bars',
      'Line - close',
      'Line - open',
      'Line - high',
      'Line - low',
      'Line - HL/2',
    ]);
  });

  it('draws HL bars high to low, its points the first bar’s high and the last one’s low', () => {
    expect(shape()).toEqual({
      bars: [
        { top: 14, bottom: 9 },
        { top: 13, bottom: 8 },
        { top: 11, bottom: 7 },
      ],
      first: 14,
      last: 7,
      log: false,
    });
  });

  it('draws OC bars open to close, its points the first bar’s open and the last one’s close', () => {
    expect(shape({ mode: 'oc' })).toEqual({
      bars: [
        { top: 12, bottom: 10 },
        { top: 12, bottom: 9 },
        { top: 10.5, bottom: 9 },
      ],
      first: 10,
      last: 10.5,
      log: false,
    });
  });

  it('draws a line of closes, opens, highs, lows or their middles, its points the line’s ends', () => {
    const lines: Partial<Record<PatternMode, number[]>> = {
      close: [12, 9, 10.5],
      open: [10, 12, 9],
      high: [14, 13, 11],
      low: [9, 8, 7],
      hl2: [11.5, 10.5, 9],
    };
    for (const [mode, values] of Object.entries(lines)) {
      const drawn = shape({ mode: mode as PatternMode });
      expect(drawn.bars).toEqual(values.map((value) => ({ top: value, bottom: value })));
      expect([drawn.first, drawn.last]).toEqual([values[0], values.at(-1)]);
    }
  });

  it('turns upside down when Mirrored, each mode its own prices still', () => {
    expect(shape({ mirrored: true })).toEqual({
      bars: [
        { top: -9, bottom: -14 },
        { top: -8, bottom: -13 },
        { top: -7, bottom: -11 },
      ],
      first: -9,
      last: -11,
      log: false,
    });
    expect(tops({ mode: 'high', mirrored: true })).toEqual([-14, -13, -11]);
    expect(tops({ mode: 'low', mirrored: true })).toEqual([-9, -8, -7]);
    expect(tops({ mode: 'close', mirrored: true })).toEqual([-12, -9, -10.5]);
    expect(tops({ mode: 'hl2', mirrored: true })).toEqual([-11.5, -10.5, -9]);
  });

  it('turns left to right when Flipped, a bar’s open and close with it', () => {
    expect(tops({ flipped: true })).toEqual([11, 13, 14]);
    const { first, last } = shape({ mode: 'oc', flipped: true });
    expect([first, last]).toEqual([10.5, 10]);
    expect(tops({ mode: 'open', flipped: true })).toEqual([9, 12, 10]);
    expect(tops({ mode: 'low', flipped: true, mirrored: true })).toEqual([-7, -8, -9]);
  });

  it('goes to the chart’s prices on one straight scale through its two points', () => {
    const price = patternPrices({ first: 14, last: 7, log: false }, 20, 6);
    expect([14, 7, 10.5].map(price)).toEqual([20, 6, 13]);
    // Two points at one of its values: moved, not stretched.
    const moved = patternPrices({ first: 5, last: 5, log: false }, 8, 3);
    expect([5, 7].map(moved)).toEqual([8, 10]);
  });

  it('is placed at its bars’ own size, its first point where it was clicked', () => {
    // AAPL on TradingView's images: 3 May 2024's high 187.00 clicked at 190.43; 5 June's low 194.87.
    const aapl: PatternBar[] = [
      [186.65, 187, 182.66, 183.38],
      [195.4, 196.9, 194.87, 195.87],
    ];
    const [from, to] = placedPattern(aapl, DEFAULT_PATTERN, [at(1, 190.43), at(2, 5)]);
    expect(from).toEqual(at(1, 190.43));
    expect(to.time).toBe(2);
    expect(to.price).toBeCloseTo(198.3, 9);
    // PENN's three patterns published on TradingView, Line - close: 38.39 to 121.23 at 64.275.
    const penn: PatternBar[] = [
      [38, 39.4, 35.92, 38.39],
      [125.99, 127.99, 116.46, 121.23],
    ];
    const line = { ...DEFAULT_PATTERN, mode: 'close' as const };
    expect(placedPattern(penn, line, [at(1, 64.275), at(2, 0)])[1].price).toBeCloseTo(147.115, 9);
    // Placed from right to left, its last bar is where it was clicked (ours).
    const back = placedPattern(penn, line, [at(1, 0), at(2, 147.115)], false, 'last');
    expect(back[1]).toEqual(at(2, 147.115));
    expect(back[0].price).toBeCloseTo(64.275, 9);
  });

  // Crude oil's first and last bars of a pattern published on TradingView on a logarithmic chart
  // (TVC:USOIL, May 2022): it saved its points and its scale, 0.84348356.
  const OIL: PatternBar[] = [
    [30.15, 31.3, 28.25, 31.25],
    [140.6, 145.85, 139.17, 144.18],
  ];

  it('is on a straight scale of logarithms where the pane’s scale is logarithmic, as on screen', () => {
    const drawn = patternShape(OIL, DEFAULT_PATTERN, true);
    expect(drawn.log).toBe(true);
    const [first, last] = [107.15703020078743, 377.2232811318263];
    expect(Math.log(last / first) / (drawn.last - drawn.first)).toBeCloseTo(0.84348356, 5);
    const price = patternPrices(drawn, first, last);
    expect(price(drawn.first)).toBeCloseTo(first, 9);
    expect(price(drawn.last)).toBeCloseTo(last, 9);
    // Its lowest bar, 16.7: at 63 on the chart, where plain prices would put it at 71.
    expect(price(Math.log(16.7))).toBeCloseTo(first * (16.7 / 31.3) ** 0.84348356, 2);
    // Placed there at its own size, it covers its own bars.
    const [, to] = placedPattern(OIL, DEFAULT_PATTERN, [at(1, 62.6), at(2, 0)], true);
    expect(to.price).toBeCloseTo(2 * 139.17, 9);
    const back = placedPattern(OIL, DEFAULT_PATTERN, [at(1, 0), at(2, 278.34)], true, 'last');
    expect(back[0].price).toBeCloseTo(62.6, 9);
  });

  it('is worked out in prices on a logarithmic scale once one is zero or under', () => {
    const under: PatternBar[] = [
      [10, 14, 9, 12],
      [2, 3, -37, -36],
    ];
    expect(patternShape(under, DEFAULT_PATTERN, true)).toEqual(
      patternShape(under, DEFAULT_PATTERN),
    );
    const [, to] = placedPattern(OIL, DEFAULT_PATTERN, [at(1, -5), at(2, 0)], true);
    expect(to.price).toBeCloseTo(-5 + 139.17 - 31.3, 9);
  });

  const placed = (): Drawing => newPatternDrawing('p', BARS, [at(1, 20), at(3, 0)]);
  const styled = (drawing: Drawing, change: Partial<typeof DEFAULT_PATTERN>): Drawing => {
    const style = copyStyle(drawing.style);
    Object.assign(style.pattern, change);
    return withDrawingStyle(drawing, style);
  };

  it('keeps its first point and its scale when its Mode, Mirrored or Flipped change', () => {
    const drawing = placed();
    expect(drawing.points).toEqual([at(1, 20), at(3, 13)]);
    expect(styled(drawing, { mode: 'oc' }).points).toEqual([at(1, 20), at(3, 20.5)]);
    // Stretched to twice its height: 7 down is 14, and 0.5 up is 1.
    const tall = { ...drawing, points: [at(1, 20), at(3, 6)] };
    expect(styled(tall, { mode: 'oc' }).points).toEqual([at(1, 20), at(3, 21)]);
    expect(styled(tall, { mirrored: true }).points).toEqual([at(1, 20), at(3, 16)]);
    expect(styled(tall, { flipped: true }).points).toEqual([at(1, 20), at(3, 16)]);
    const back = styled(styled(tall, { mirrored: true }), { mirrored: false });
    expect(back.points).toEqual(tall.points);
  });

  it('keeps its first point when Flipped, its second as far the other way, as TradingView’s', () => {
    // A BTCUSD pattern published there, Line - close, its bars' ends 17,160.09 and 30,829.29: its
    // second point came to 17,160.09 − 13,669.20, dragged down later (docs/SPEC.md §4.59).
    const btc: PatternBar[] = [
      [18727.24, 18911.04, 16218, 17160.09],
      [31794.49, 31881.71, 30400, 30829.29],
    ];
    const drawing = newPatternDrawing('p', btc, [at(1, 17160.09), at(2, 0)]);
    const line = styled(drawing, { mode: 'close' });
    expect(line.points[1]?.price).toBeCloseTo(30829.29, 6);
    const flipped = styled(line, { flipped: true });
    expect(flipped.points[0]).toEqual(at(1, 17160.09));
    expect(flipped.points[1]?.price).toBeCloseTo(17160.09 - 13669.2, 6);
  });

  it('keeps its scale’s size on a logarithmic scale when its Mode changes', () => {
    const [from, to] = [at(1, 107.157), at(2, 377.223)];
    const drawing = { ...newPatternDrawing('p', OIL, [from, to]), points: [from, to] };
    const style = copyStyle(drawing.style);
    style.pattern.mode = 'oc';
    const { points } = withDrawingStyle(drawing, style, true);
    const by = Math.log(377.223 / 107.157) / Math.log(139.17 / 31.3);
    expect(points[0]).toEqual(from);
    expect(points[1]?.price).toBeCloseTo(107.157 * (144.18 / 30.15) ** by, 6);
    // On a plain one its height is the prices' own.
    const plain = withDrawingStyle(drawing, style).points[1]?.price;
    expect(plain).toBeCloseTo(107.157 + (144.18 - 30.15) * ((377.223 - 107.157) / 107.87), 6);
  });

  it('keeps both points when only its look changes, and never touches its bars', () => {
    const drawing = placed();
    const style = copyStyle(drawing.style);
    style.color = '#FF0000';
    const red = withDrawingStyle(drawing, style);
    expect(red.points).toBe(drawing.points);
    expect(styled(drawing, { mode: 'low' }).bars).toEqual(BARS);
  });

  it('copies a bar’s four prices', () => {
    expect(patternBar({ open: 1, high: 4, low: 0.5, close: 2 })).toEqual([1, 4, 0.5, 2]);
  });
});

describe('a Ghost feed', () => {
  const bars = (heights: number[]) => heights.map((h) => ({ high: 100 + h, low: 100, close: 100 }));

  it('takes the chart’s ATR (14), Wilder’s, in the symbol’s smallest moves', () => {
    // The first fourteen averaged plainly, then each a fourteenth of the way.
    const first = Array.from({ length: GHOST_AVERAGE_BARS }, (_, i) => i + 1);
    expect(averageRange(bars(first))).toBeCloseTo(7.5, 12);
    expect(averageRange(bars([...first, 21.5]))).toBeCloseTo(8.5, 12);
    expect(ghostAverage(bars([...first, 21.5]), 0.01)).toBe(850);
  });

  it('counts a gap from the close before', () => {
    const gap = [
      { high: 10, low: 8, close: 9 },
      { high: 15, low: 14, close: 14.5 },
    ];
    expect(averageRange(gap)).toBe((2 + 6) / 2);
  });

  it('is a tick at least, with no bars or none that move', () => {
    expect(ghostAverage([], 0.01)).toBe(1);
    expect(ghostAverage(bars([0, 0]), 0.01)).toBe(1);
    expect(ghostAverage(bars([3]), 0)).toBe(1);
  });

  const all = (settings: { averageHL: number; variance: number }, seed = ghostSeed('a')) =>
    Array.from({ length: 4000 }, (_, i) => ghostCandle(seed, i % 7, Math.floor(i / 7), settings));

  it('spreads its candles’ heights evenly round the average, by half the Variance either way', () => {
    // TradingView's image at 480 and 50: 0.75 to 1.26 of it.
    const heights = all({ averageHL: 480, variance: 50 }).map((candle) => candle.height / 480);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(0.75);
    expect(Math.max(...heights)).toBeLessThanOrEqual(1.25);
    expect(Math.min(...heights)).toBeLessThan(0.76);
    expect(Math.max(...heights)).toBeGreaterThan(1.24);
    const mean = heights.reduce((sum, height) => sum + height, 0) / heights.length;
    expect(Math.abs(mean - 1)).toBeLessThan(0.01);
    expect(new Set(all({ averageHL: 480, variance: 0 }).map((c) => c.height))).toEqual(
      new Set([480]),
    );
  });

  it('puts the line’s price, the open and the close anywhere in a candle, none tied to another', () => {
    const candles = all({ averageHL: 480, variance: 50 });
    for (const key of ['at', 'open', 'close'] as const) {
      const values = candles.map((candle) => candle[key]);
      const tenths = Array.from({ length: 10 }, () => 0);
      for (const value of values)
        tenths[Math.floor(value * 10)] = (tenths[Math.floor(value * 10)] ?? 0) + 1;
      // 400 each, give or take: every tenth is filled alike.
      for (const count of tenths) expect(Math.abs(count - 400)).toBeLessThan(90);
    }
    const rising = candles.filter((candle) => candle.close >= candle.open).length;
    expect(Math.abs(rising - 2000)).toBeLessThan(150);
    const product = candles.reduce((sum, c) => sum + (c.open - 0.5) * (c.close - 0.5), 0) / 4000;
    expect(Math.abs(product)).toBeLessThan(0.005);
  });

  it('makes the same candle again for the same seed, whatever its settings, and others for another', () => {
    const settings = { averageHL: 480, variance: 50 };
    const seed = ghostSeed('d1');
    const candle = ghostCandle(seed, 2, 9, settings);
    expect(ghostCandle(seed, 2, 9, settings)).toEqual(candle);
    expect(ghostCandle(seed, 2, 9, { averageHL: 960, variance: 50 })).toEqual({
      ...candle,
      height: candle.height * 2,
    });
    const others = [
      ghostCandle(seed, 3, 9, settings),
      ghostCandle(seed, 2, 10, settings),
      ghostCandle(ghostSeed('d2'), 2, 9, settings),
    ];
    for (const other of others) expect(other).not.toEqual(candle);
  });

  it('has a seed of 32 bits, its id’s own', () => {
    const ids = Array.from({ length: 2000 }, (_, i) => `dabc${i.toString(36)}x`);
    const seeds = ids.map(ghostSeed);
    expect(new Set(seeds).size).toBe(ids.length);
    for (const seed of seeds) expect(seed >>> 0).toBe(seed);
    expect(ghostSeed('d1')).toBe(ghostSeed('d1'));
  });
});
