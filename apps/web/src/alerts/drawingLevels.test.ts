import { type Bar, type DrawingPoint, MarketSchedule, sessionClock } from '@tradingnerd/core';
import { NYSE_2026 } from '@tradingnerd/core/testing';
import { describe, expect, it } from 'vitest';
import type { AlertTool, DrawingCondition, DrawingOperator, PriceMove } from './alertModel';
import {
  type Band,
  barTime,
  DrawingLevels,
  drawingConditionMet,
  verticalCrossed,
} from './drawingLevels';

/**
 * Where an alert's drawing is on its bars, and when the price meets its operator (D6b): Help
 * Center, Getting started with technical alerts and Learn how to configure alerts; TradingView's
 * blog, Rectangle alerts now support Greater than and Less than conditions (21 August 2026).
 */

const DAY = 86_400;
const T0 = Date.UTC(2026, 0, 5) / 1000; // a Monday

const bar = (time: number, close = 100): Bar => ({
  time,
  open: close,
  high: close,
  low: close,
  close,
  volume: 1,
});

/** Daily bars, every day. */
const daily = (count: number): Bar[] => Array.from({ length: count }, (_, i) => bar(T0 + i * DAY));

/** A stock's daily bars: weekdays only, so Friday's next bar is Monday's. */
const weekdays = (count: number): Bar[] => {
  const bars: Bar[] = [];
  for (let day = 0; bars.length < count; day++) {
    const weekday = (day % 7) + 1; // T0 is a Monday: 1..7
    if (weekday <= 5) bars.push(bar(T0 + day * DAY));
  }
  return bars;
};

const pt = (time: number, price: number): DrawingPoint => ({ time, price });

const on = (tool: AlertTool, points: DrawingPoint[]): DrawingCondition => ({
  kind: 'drawing',
  drawing: 'd1',
  tool,
  operator: 'crossing',
  points,
});

describe('a drawing’s place on its alert’s bars', () => {
  it('a horizontal line or ray is its price at any time', () => {
    for (const tool of ['horizontal-line', 'horizontal-ray'] as const) {
      const levels = new DrawingLevels(on(tool, [pt(T0 + 3 * DAY, 105)]), daily(10), '1D');
      expect(levels.at(T0)).toEqual({ lower: 105, upper: 105 });
      expect(levels.at(T0 + 40 * DAY)).toEqual({ lower: 105, upper: 105 });
    }
  });

  it('a trend line runs on past its points, both ways, bar by bar', () => {
    const line = on('trend-line', [pt(T0 + 2 * DAY, 100), pt(T0 + 4 * DAY, 110)]);
    const levels = new DrawingLevels(line, daily(10), '1D');
    expect(levels.at(T0 + 3 * DAY)?.lower).toBeCloseTo(105);
    // Past its end: TradingView's alert on a trend line that ended months before.
    expect(levels.at(T0 + 9 * DAY)?.lower).toBeCloseTo(135);
    expect(levels.at(T0)?.lower).toBeCloseTo(90);
    // Into the future, at the interval's length past the last bar.
    expect(levels.at(T0 + 12 * DAY)?.upper).toBeCloseTo(150);
  });

  it('a line drawn into the future is the same before and after its bars arrive', () => {
    const clock = sessionClock(new MarketSchedule(NYSE_2026));
    // From Friday 9 January to Friday the 16th, 5 bars later: a weekend between them. Bars are
    // at the open, 09:30 in New York.
    const open = 14.5 * 3_600;
    const opens = weekdays(20).map((b) => bar(b.time + open));
    const line = on('trend-line', [pt(T0 + 4 * DAY + open, 100), pt(T0 + 11 * DAY + open, 150)]);
    // 100 on its Friday, then 10 more on each bar: 110 on Monday the 12th.
    for (const count of [5, 6, 8, 10, 20]) {
      const levels = new DrawingLevels(line, opens.slice(0, count), '1D', clock);
      expect(levels.at(T0 + 4 * DAY + open)?.lower).toBeCloseTo(100);
      expect(levels.at(T0 + 7 * DAY + open)?.lower).toBeCloseTo(110);
      expect(levels.at(T0 + 9 * DAY + open)?.lower).toBeCloseTo(130);
    }
  });

  it('a ray and an extended line are their whole line too', () => {
    for (const tool of ['ray', 'extended-line'] as const) {
      const levels = new DrawingLevels(
        on(tool, [pt(T0 + 2 * DAY, 100), pt(T0 + 4 * DAY, 110)]),
        daily(10),
        '1D',
      );
      expect(levels.at(T0 + 8 * DAY)?.lower).toBeCloseTo(130);
    }
  });

  it('counts bars, not days: a stock’s weekend is no step of the line, as on its chart', () => {
    const bars = weekdays(10); // Mon..Fri, Mon..Fri
    const thursday = barTime(bars[3] as Bar);
    const friday = barTime(bars[4] as Bar);
    const monday = barTime(bars[5] as Bar);
    const levels = new DrawingLevels(
      on('trend-line', [pt(thursday, 100), pt(friday, 101)]),
      bars,
      '1D',
    );
    // Monday is the next bar after Friday: one step on, not three days.
    expect(levels.at(monday)?.lower).toBeCloseTo(102);
    expect(levels.at(barTime(bars[9] as Bar))?.lower).toBeCloseTo(106);
  });

  it('a parallel channel is its two lines, the second through point 3', () => {
    const channel = on('parallel-channel', [
      pt(T0, 100),
      pt(T0 + 10 * DAY, 110),
      pt(T0 + 5 * DAY, 95), // 10 below the first line there
    ]);
    const levels = new DrawingLevels(channel, daily(30), '1D');
    const band = levels.at(T0 + 20 * DAY) as Band;
    expect(band.lower).toBeCloseTo(110);
    expect(band.upper).toBeCloseTo(120);
    // Point 3 above the first line: the first line is the lower one.
    const above = on('parallel-channel', [pt(T0, 100), pt(T0 + 10 * DAY, 110), pt(T0, 104)]);
    const up = new DrawingLevels(above, daily(30), '1D').at(T0 + 10 * DAY) as Band;
    expect(up.lower).toBeCloseTo(110);
    expect(up.upper).toBeCloseTo(114);
  });

  it('a rectangle is its bottom and top at any time, its corners either way round', () => {
    const rect = on('rectangle', [pt(T0 + 5 * DAY, 120), pt(T0 + 2 * DAY, 100)]);
    const levels = new DrawingLevels(rect, daily(10), '1D');
    expect(levels.at(T0)).toEqual({ lower: 100, upper: 120 });
    expect(levels.at(T0 + 9 * DAY)).toEqual({ lower: 100, upper: 120 });
  });

  it('a Fib tool’s level is its price at any time, a zone its two, either way round (D7b)', () => {
    const fib = (coeffs: number[], reverse = false): DrawingCondition => ({
      ...on('fib-retracement', [pt(T0 + 2 * DAY, 100), pt(T0 + 5 * DAY, 200)]),
      fib: { levels: coeffs.map((coeff, row) => ({ row, coeff, text: '' })), reverse },
    });
    const at = (condition: DrawingCondition, time: number) =>
      new DrawingLevels(condition, daily(10), '1D').at(time);
    // 0 is at its second point, 1 at its first; Reverse turns them round.
    expect(at(fib([0.25]), T0)).toEqual({ lower: 175, upper: 175 });
    expect(at(fib([0.25]), T0 + 9 * DAY)).toEqual({ lower: 175, upper: 175 });
    expect(at(fib([0.25], true), T0)).toEqual({ lower: 125, upper: 125 });
    expect(at(fib([0.25, 0.75]), T0)).toEqual({ lower: 125, upper: 175 });
    expect(at(fib([0.75, 0.25]), T0)).toEqual({ lower: 125, upper: 175 });
    expect(at(fib([0.25, 0.75], true), T0)).toEqual({ lower: 125, upper: 175 });
    // An extension's counts from its third point.
    const extension: DrawingCondition = {
      ...fib([0.5]),
      tool: 'trend-based-fib-extension',
      points: [pt(T0, 100), pt(T0 + 2 * DAY, 200), pt(T0 + 5 * DAY, 150)],
    };
    expect(at(extension, T0)).toEqual({ lower: 200, upper: 200 });
  });

  it('a Fib tool’s level on a logarithmic scale is where its line is drawn there (D7f)', () => {
    const at = (condition: DrawingCondition) =>
      new DrawingLevels(condition, daily(10), '1D').at(T0) as Band;
    const fib = (coeffs: number[], log?: true): DrawingCondition => ({
      ...on('fib-retracement', [pt(T0 + 2 * DAY, 100), pt(T0 + 5 * DAY, 400)]),
      fib: {
        levels: coeffs.map((coeff, row) => ({ row, coeff, text: '' })),
        reverse: false,
        ...(log && { log }),
      },
    });
    // Halfway in the logarithms of 100 and 400 is 200; in price it's 250.
    expect(at(fib([0.5])).lower).toBe(250);
    expect(at(fib([0.5], true)).lower).toBeCloseTo(200, 3);
    const zone = at(fib([0.25, 0.75], true));
    expect(zone.lower).toBeCloseTo(100 * Math.SQRT2, 3);
    expect(zone.upper).toBeCloseTo(200 * Math.SQRT2, 3);
  });

  it('a vertical line, a line standing on end and no bars have no price', () => {
    expect(new DrawingLevels(on('vertical-line', [pt(T0, 0)]), daily(5), '1D').at(T0)).toBeNull();
    const upright = on('trend-line', [pt(T0 + DAY, 100), pt(T0 + DAY, 120)]);
    expect(new DrawingLevels(upright, daily(5), '1D').at(T0)).toBeNull();
    const line = on('trend-line', [pt(T0, 100), pt(T0 + DAY, 120)]);
    expect(new DrawingLevels(line, [], '1D').at(T0)).toBeNull();
  });
});

const move = (from: number, low: number, high: number, close: number): PriceMove => ({
  from,
  low,
  high,
  close,
});
const first = (close: number) => move(Number.NaN, close, close, close);
const flat = (price: number): Band => ({ lower: price, upper: price });
const band = (lower: number, upper: number): Band => ({ lower, upper });
const met = (operator: DrawingOperator, m: PriceMove, before: Band | null, now: Band) =>
  drawingConditionMet(operator, m, before, now);

describe('a drawing alert’s operators', () => {
  it('Crossing a sloped line: the line rising through a still price crosses it', () => {
    // The price stays at 104.5; the line is at 104 on the bar before and 105 on this one.
    const still = move(104.5, 104.5, 104.5, 104.5);
    expect(met('crossing', still, flat(104), flat(105))).toBe(true);
    expect(met('crossing_down', still, flat(104), flat(105))).toBe(true);
    expect(met('crossing_up', still, flat(104), flat(105))).toBe(false);
    // Measured against a line that stood still, the same prices cross nothing.
    expect(met('crossing', still, flat(105), flat(105))).toBe(false);
  });

  it('Crossing Up and Down on a line: from one side to it, as a price alert’s value', () => {
    expect(met('crossing_up', move(99, 99, 100, 100), flat(100), flat(100))).toBe(true);
    expect(met('crossing_up', move(99, 99, 99.9, 99.9), flat(100), flat(100))).toBe(false);
    expect(met('crossing_down', move(101, 100, 101, 100), flat(100), flat(100))).toBe(true);
  });

  it('the first price seen crosses, enters and exits nothing', () => {
    for (const op of ['crossing', 'crossing_up', 'crossing_down'] as const) {
      expect(met(op, first(100), null, flat(100))).toBe(false);
    }
    expect(met('entering', first(102), null, band(100, 105))).toBe(false);
    expect(met('exiting', first(99), null, band(100, 105))).toBe(false);
    // Nor does a move from NaN with a band before it, nor one that traded below and back.
    expect(met('entering', first(102), band(100, 105), band(100, 105))).toBe(false);
    expect(met('entering', move(Number.NaN, 99, 102, 101), null, band(100, 105))).toBe(false);
    expect(met('exiting', move(Number.NaN, 99, 102, 99.5), null, band(100, 105))).toBe(false);
  });

  it('Greater Than above the top, Less Than below the bottom, not at them', () => {
    const box = band(100, 105);
    expect(met('greater_than', move(104, 104, 105.01, 105), box, box)).toBe(true);
    expect(met('greater_than', move(104, 104, 105, 105), box, box)).toBe(false);
    expect(met('greater_than', move(99, 99, 101, 101), box, box)).toBe(false);
    expect(met('less_than', move(101, 99.99, 101, 100), box, box)).toBe(true);
    expect(met('less_than', move(101, 100, 101, 100), box, box)).toBe(false);
    // The first price seen: where it stands.
    expect(met('greater_than', first(106), null, box)).toBe(true);
    expect(met('greater_than', first(104), null, box)).toBe(false);
    expect(met('less_than', first(99), null, box)).toBe(true);
  });

  it('Entering: reaching a boundary from outside, from below or above, or across in a gap', () => {
    const ch = band(100, 105);
    expect(met('entering', move(99, 99, 100, 100), ch, ch)).toBe(true);
    expect(met('entering', move(106, 105, 106, 105), ch, ch)).toBe(true);
    expect(met('entering', move(99, 99, 107, 107), ch, ch)).toBe(true);
    expect(met('entering', move(99, 98, 99.9, 99.9), ch, ch)).toBe(false);
    // Already inside: nothing to enter.
    expect(met('entering', move(102, 101, 104, 103), ch, ch)).toBe(false);
    // Out and back in within one update: it entered again.
    expect(met('entering', move(102, 99, 102, 101), ch, ch)).toBe(true);
  });

  it('Exiting: reaching a boundary from inside, either way', () => {
    const ch = band(100, 105);
    expect(met('exiting', move(102, 100, 102, 100), ch, ch)).toBe(true);
    expect(met('exiting', move(102, 102, 105, 105), ch, ch)).toBe(true);
    expect(met('exiting', move(102, 101, 104, 103), ch, ch)).toBe(false);
    // From below, in and out again.
    expect(met('exiting', move(99, 99, 101, 99.5), ch, ch)).toBe(true);
    expect(met('exiting', move(99, 98, 99.5, 99), ch, ch)).toBe(false);
  });

  it('Inside and Outside: strictly between the boundaries, strictly beyond one', () => {
    // "For example, the alert's channel is $100,000–$105,000. The Inside channel operator will
    // trigger the alert at $100,000.01 and $104,999.99. The Outside channel operator will trigger
    // the alert at $99,999.99 and $105,000.01."
    const ch = band(100_000, 105_000);
    const at = (price: number) => move(102_000, price, price, price);
    for (const price of [100_000.01, 104_999.99])
      expect(met('inside', at(price), ch, ch)).toBe(true);
    for (const price of [99_999.99, 105_000.01])
      expect(met('outside', at(price), ch, ch)).toBe(true);
    for (const price of [100_000, 105_000]) {
      expect(met('inside', move(99_000, price, price, price), ch, ch)).toBe(false);
      expect(met('outside', move(102_000, price, price, price), ch, ch)).toBe(false);
    }
    // The first price seen: where it stands.
    expect(met('inside', first(102_000), null, ch)).toBe(true);
    expect(met('outside', first(102_000), null, ch)).toBe(false);
    expect(met('outside', first(106_000), null, ch)).toBe(true);
  });

  it('measures each price from where the channel was: a falling channel leaving the price', () => {
    // The price stays at 100; the channel falls from 99..104 to 95..99.9 under it.
    const still = move(100, 100, 100, 100);
    expect(met('exiting', still, band(99, 104), band(95, 99.9))).toBe(true);
    expect(met('outside', still, band(99, 104), band(95, 99.9))).toBe(true);
    expect(met('inside', still, band(99, 104), band(95, 99.9))).toBe(false);
  });
});

describe('a vertical line’s alert', () => {
  it('triggers once its time is reached between two checks, not before nor again', () => {
    const line = T0 + DAY; // seconds
    const ms = line * 1000;
    expect(verticalCrossed(line, ms - 5_000, ms - 1)).toBe(false);
    expect(verticalCrossed(line, ms - 1, ms)).toBe(true);
    expect(verticalCrossed(line, ms - 1_000, ms + 1_000)).toBe(true);
    expect(verticalCrossed(line, ms, ms + 1_000)).toBe(false);
  });
});
