import { describe, expect, it } from 'vitest';
import { type BarClock, sessionClock, UTC_CLOCK } from './clock.ts';
import { FutureBars } from './futureBars.ts';
import { parseResolution, type Resolution } from './resolution.ts';
import { MarketSchedule } from './schedule.ts';
import { NYSE_2026 } from './testing.ts';

/**
 * The bars to come after a chart's last one (docs/SPEC.md §4.57): TradingView's published charts
 * skip weekends, holidays and closed hours ahead, and shorten an early close's day.
 */

const nyse = new MarketSchedule(NYSE_2026);
const regular = sessionClock(nyse);
const extended = sessionClock(nyse, 'extended');
const r = (text: string): Resolution => {
  const resolution = parseResolution(text);
  if (!resolution) throw new Error(text);
  return resolution;
};
const at = (iso: string) => Date.parse(iso) / 1000;
/** The next `count` bars' opens, UTC. */
const coming = (clock: BarClock, interval: string, last: string, count: number): string[] => {
  const bars = new FutureBars(clock, r(interval), at(last));
  return Array.from({ length: count }, (_, i) =>
    new Date(bars.timeOf(i + 1) * 1000).toISOString().slice(0, 16),
  );
};

describe('a market open around the clock', () => {
  it('has a bar every day and every hour', () => {
    expect(coming(UTC_CLOCK, '1D', '2026-12-25T00:00:00Z', 3)).toEqual([
      '2026-12-26T00:00',
      '2026-12-27T00:00',
      '2026-12-28T00:00',
    ]);
    expect(coming(UTC_CLOCK, '60', '2026-12-31T22:00:00Z', 2)).toEqual([
      '2026-12-31T23:00',
      '2027-01-01T00:00',
    ]);
  });

  it('has its months at the first of each, however long they are', () => {
    expect(coming(UTC_CLOCK, '1M', '2026-12-01T00:00:00Z', 4)).toEqual([
      '2027-01-01T00:00',
      '2027-02-01T00:00',
      '2027-03-01T00:00',
      '2027-04-01T00:00',
    ]);
  });
});

describe('a stock market', () => {
  it('skips weekends and holidays', () => {
    // Christmas is a Friday; then the weekend.
    expect(coming(regular, '1D', '2026-12-23T14:30:00Z', 3)).toEqual([
      '2026-12-24T14:30',
      '2026-12-28T14:30',
      '2026-12-29T14:30',
    ]);
  });

  it('skips closed hours, and shortens an early close’s day', () => {
    // The day after Thanksgiving closes at 13:00: 09:30 to 12:30, then Monday.
    expect(coming(regular, '60', '2026-11-25T20:30:00Z', 5)).toEqual([
      '2026-11-27T14:30',
      '2026-11-27T15:30',
      '2026-11-27T16:30',
      '2026-11-27T17:30',
      '2026-11-30T14:30',
    ]);
  });

  it('starts at 04:00 with extended hours, across a clock change', () => {
    // New York's clocks go back on Sunday 1 November: 04:00 is 08:00 UTC, then 09:00.
    expect(coming(extended, '60', '2026-10-29T23:00:00Z', 1)).toEqual(['2026-10-30T08:00']);
    expect(coming(extended, '60', '2026-10-30T23:00:00Z', 1)).toEqual(['2026-11-02T09:00']);
  });
});

describe('times among the coming bars', () => {
  // Friday 20 November; Thanksgiving is Thursday the 26th.
  const friday = at('2026-11-20T14:30:00Z');
  const bars = new FutureBars(regular, r('1D'), friday);

  it('counts bars, not days', () => {
    expect(bars.barsTo(friday)).toBe(0);
    expect(bars.barsTo(at('2026-11-23T14:30:00Z'))).toBe(1);
    expect(bars.barsTo(at('2026-11-30T14:30:00Z'))).toBe(5);
  });

  it('puts a time between two bars between them, in proportion', () => {
    expect(bars.barsTo((friday + at('2026-11-23T14:30:00Z')) / 2)).toBeCloseTo(0.5, 12);
    expect(bars.timeOf(0.5)).toBe((friday + at('2026-11-23T14:30:00Z')) / 2);
  });

  it('turns a number of bars back into itself, as far as anyone goes', () => {
    for (const n of [0, 1, 4.25, 250, 9_999.5, 10_000, 12_345.75]) {
      expect(bars.barsTo(bars.timeOf(n))).toBeCloseTo(n, 6);
    }
  });

  it('works out no more bars than it needs', () => {
    let asked = 0;
    const counted: BarClock = {
      ...UTC_CLOCK,
      next: (resolution, ms) => {
        asked++;
        return UTC_CLOCK.next(resolution, ms);
      },
    };
    const minutes = new FutureBars(counted, r('1'), at('2026-12-28T00:00:00Z'));
    expect(asked).toBe(0);
    minutes.timeOf(40);
    minutes.timeOf(40);
    expect(asked).toBe(40);
    // A thousand years ahead: 10,000 one by one, the rest at their pace.
    expect(minutes.barsTo(at('3026-12-28T00:00:00Z'))).toBeGreaterThan(5e8);
    expect(asked).toBe(10_000);
  });
});
