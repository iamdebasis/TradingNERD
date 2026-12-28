import type { Bar, DrawingPoint } from '@tradingnerd/core';
import { DEFAULT_POSITION, positionAccount } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import type { DrawingCondition, PriceMove } from './alertModel';
import { type PositionHit, PositionWatch, positionHits } from './positionWatch';

/** An alert on a Long or Short position (D9a), by TradingView's rules (positionWatch.ts). */

const LONG = { entry: 100, target: 110, stop: 95 };
const SHORT = { entry: 100, target: 90, stop: 105 };

const move = (from: number, low: number, high: number, close: number): PriceMove => ({
  from,
  low,
  high,
  close,
});
/** The price goes straight from one to another. */
const straight = (from: number, close: number) =>
  move(from, Math.min(from, close), Math.max(from, close), close);

describe('the levels one move of the price reaches', () => {
  const cases: [string, PriceMove, typeof LONG, boolean, PositionHit[]][] = [
    ['none by the first price seen', move(Number.NaN, 90, 120, 100), LONG, false, []],
    ['none while it stays between them', straight(101, 109.9), LONG, true, []],
    ['the entry, from above', straight(103, 99), LONG, false, ['entry']],
    ['the entry, from below', straight(98, 100), LONG, false, ['entry']],
    ['the entry only once', straight(103, 99), LONG, true, []],
    ['none that the price stands at', straight(100, 101), LONG, false, []],
    ['the target', straight(101, 111), LONG, true, ['target']],
    ['the stop', straight(101, 95), LONG, true, ['stop']],
    ['a short’s target, below', straight(99, 89), SHORT, true, ['target']],
    ['a short’s stop, above', straight(99, 106), SHORT, true, ['stop']],
    ['the entry, then the stop it goes on to', straight(103, 94), LONG, false, ['entry', 'stop']],
    ['the target from beyond it', straight(112, 109), LONG, true, ['target']],
    // From above both: the target is the first on the way down, and ends it.
    ['the first on the way alone', straight(115, 90), LONG, false, ['target']],
    // Its high and low since the last look, its nearer end first.
    ['the high first when it’s nearer', move(103, 94, 111, 100), LONG, true, ['target']],
    ['the low first when it’s nearer', move(97, 94, 111, 100), LONG, true, ['stop']],
    ['the entry on the way to its low', move(102, 99.5, 103, 102.5), LONG, false, ['entry']],
    ['the target after its entry', move(101, 99, 111, 105), LONG, false, ['entry', 'target']],
    // It's never reached before its entry, and that doesn't matter (provisional, item 604).
    ['the target with its entry not reached', straight(105, 111), LONG, false, ['target']],
  ];
  it.each(cases)('%s', (_name, moved, levels, entered, hits) => {
    expect(positionHits(moved, levels, entered)).toEqual(hits);
  });
});

const DAY = 86_400;
const T0 = Date.UTC(2026, 0, 5) / 1000;
const bar = (day: number, low: number, high: number, close: number): Bar => ({
  time: T0 + day * DAY,
  open: close,
  high,
  low,
  close,
  volume: 1,
});

/** A long from `day` on: entry 100, target 110, stop 95. */
function condition(day: number, entered?: true): DrawingCondition {
  const point = (at: number, price: number): DrawingPoint => ({ time: T0 + at * DAY, price });
  return {
    kind: 'drawing',
    drawing: 'p1',
    tool: 'long-position',
    operator: 'hits',
    points: [point(day, 100), point(day + 9, 100), point(day, 110), point(day, 95)],
    position: {
      account: positionAccount(DEFAULT_POSITION),
      symbol: { tick: 0.01, currency: 'USD', shares: false },
      qty: '50',
      ...(entered ? { entered } : {}),
    },
  };
}

describe('a position’s alert over its bars', () => {
  const words = (watch: PositionWatch, bars: Bar[]) => watch.update(bars).map(({ hit }) => hit);

  it('tells its entry once, then its target, wherever the price was when it was made', () => {
    const bars = [bar(0, 101, 106, 103)];
    const watch = new PositionWatch(condition(0), bars, '1D');
    expect(words(watch, bars)).toEqual([]);
    bars[0] = bar(0, 100, 106, 100);
    expect(words(watch, bars)).toEqual(['entry']);
    // Back over the entry and under it again: told already.
    bars[0] = bar(0, 98, 106, 104);
    expect(words(watch, bars)).toEqual([]);
    bars[0] = bar(0, 97, 106, 97);
    expect(words(watch, bars)).toEqual([]);
    bars.push(bar(1, 97, 110, 109));
    expect(words(watch, bars)).toEqual(['target']);
  });

  it('is past its entry when a bar since its left edge has been there', () => {
    const bars = [bar(0, 98, 106, 103), bar(1, 101, 106, 103)];
    // From day 0, whose bar holds 100: only its exits are left.
    const open = new PositionWatch(condition(0), [...bars], '1D');
    const later = [bars[0] as Bar, bar(1, 94, 106, 94)];
    expect(words(open, later)).toEqual(['stop']);
    // From day 1, whose bar hasn't been there.
    const waiting = new PositionWatch(condition(1), [...bars], '1D');
    expect(words(waiting, later)).toEqual(['entry', 'stop']);
  });

  it('is past its entry once that was told, whatever its bars say', () => {
    const bars = [bar(0, 101, 106, 103)];
    const watch = new PositionWatch(condition(0, true), bars, '1D');
    expect(words(watch, [bar(0, 99, 106, 99)])).toEqual([]);
  });

  it('reads its left edge on the bar that holds it, on a longer timeframe too', () => {
    // A week's bar holds day 3: the entry was reached in it.
    const week: Bar = { ...bar(0, 99, 106, 103) };
    const watch = new PositionWatch(condition(3), [week], '1W');
    expect(words(watch, [{ ...week, low: 98, close: 98 }])).toEqual([]);
  });

  it('watches from the start one that begins ahead of the bars', () => {
    const bars = [bar(0, 99, 106, 103)];
    const watch = new PositionWatch(condition(4), bars, '1D');
    expect(words(watch, [bar(0, 99, 106, 99.5)])).toEqual(['entry']);
  });

  it('takes the bars that came in together one by one, each hit on its own, to its exit', () => {
    const bars = [bar(0, 101, 106, 103)];
    const watch = new PositionWatch(condition(0), bars, '1D');
    const slept = [
      bar(0, 99, 106, 101),
      bar(1, 100, 104, 104),
      bar(2, 103, 112, 111),
      bar(3, 90, 111, 92),
    ];
    const hits = watch.update(slept);
    expect(hits.map(({ hit, bar: on }) => [hit, on.time])).toEqual([
      ['entry', T0],
      ['target', T0 + 2 * DAY],
    ]);
  });
});
