import { describe, expect, it } from 'vitest';
import { sessionClock, UTC_CLOCK } from './clock.ts';
import type { Bar } from './market.ts';
import { parseResolution, type Resolution } from './resolution.ts';
import { MarketSchedule } from './schedule.ts';
import { NYSE_2026 } from './testing.ts';
import {
  areaHigh,
  areaLow,
  countBars,
  cutRows,
  developingLines,
  MAX_PROFILE_ROWS,
  pocPrice,
  pointOfControl,
  profileIntervals,
  upBars,
  valueArea,
  volumeProfile,
} from './volumeProfile.ts';

const bar = (low: number, high: number, volume: number, open = low, close = high): Bar => ({
  time: 0,
  open,
  high,
  low,
  close,
  volume,
});

const ROWS = { layout: 'rows', rowSize: 24, valueArea: 70 } as const;
const r = (text: string) => parseResolution(text) as Resolution;
const at = (iso: string) => Date.parse(iso);

/**
 * Two profiles of 24 rows, their rows' whole volume from the lowest up, as charts published on
 * TradingView saved them: Millat Tractors, weekly (tradingview.com/chart/…/lfM75jLy, October 2025)
 * and the Nasdaq 100, hourly (…/m6V2swSN, August 2025), with the rows of their point of control and
 * of their value area's ends.
 */
const MILLAT = [
  2_629_365, 1_191_208, 2_390_219, 3_279_558, 1_613_886, 3_271_153, 3_659_325, 1_975_585, 350_595,
  763_096, 4_016_343, 5_290_230, 10_477_627, 14_975_112, 13_069_213, 11_157_552, 9_106_232,
  6_227_632, 5_051_371, 3_266_264, 3_301_097, 3_054_451, 1_551_725, 756_386,
];
const NASDAQ = [
  34_103, 145_626, 129_690, 109_691, 63_613, 85_971, 176_218, 368_863, 463_178, 391_186, 346_900,
  238_504, 175_399, 220_217, 262_732, 327_533, 316_019, 306_243, 387_976, 272_215, 214_318, 448_333,
  90_525, 37_101,
];

describe('a volume profile’s rows', () => {
  it('are so many whole ticks each, rounded whichever way comes nearer the number asked', () => {
    // Saved on TradingView: [lowest, highest, tick, asked] → [ticks a row, rows].
    const saved = [
      [2973, 2990.55, 0.01, 50, 35, 51],
      [8.08, 12.98, 0.01, 500, 1, 490],
      [0.702, 1.86, 0.001, 500, 2, 579],
      [0.2756, 0.4158, 0.0001, 500, 3, 468],
      [0.3141, 0.3729, 0.0001, 500, 1, 588],
      [129.6, 134.97, 0.01, 50, 11, 49],
      [66_624.3, 69_985, 0.1, 250, 134, 251],
      [27_294.75, 27_793, 0.25, 75, 27, 74],
      [1.17117, 1.17591, 0.00001, 1000, 1, 474],
    ] as const;
    for (const [low, high, tick, rowSize, ticks, count] of saved) {
      const cut = cutRows(low, high, { layout: 'rows', rowSize }, tick);
      expect(cut.count).toBe(count);
      expect(cut.size / tick).toBeCloseTo(ticks, 6);
      expect(cut.start).toBe(low);
    }
  });

  it('are on whole multiples of their height when it’s their ticks that are set', () => {
    // Gold, 10 ticks a row; Nasdaq futures, 40 of a quarter; both saved on TradingView.
    const gold = cutRows(3942.27, 4037.77, { layout: 'ticks', rowSize: 10 }, 0.01);
    expect(gold.start).toBeCloseTo(3942.2, 8);
    expect(gold.count).toBe(956);
    const futures = cutRows(26_370.5, 26_951.25, { layout: 'ticks', rowSize: 40 }, 0.25);
    expect(futures).toEqual({ start: 26_370, size: 10, count: 59 });
  });

  it('are one at least, for a price that never moved', () => {
    expect(cutRows(5, 5, ROWS, 0.01)).toEqual({ start: 5, size: 0.01, count: 1 });
    expect(cutRows(5, 5, { layout: 'ticks', rowSize: 3 }, 0.01).count).toBe(1);
  });

  it('are higher where there would be too many', () => {
    const cut = cutRows(20_000, 70_000, { layout: 'ticks', rowSize: 1 }, 0.01);
    expect(cut.count).toBeLessThanOrEqual(MAX_PROFILE_ROWS);
    expect(cut.size).toBeCloseTo(0.64, 10);
    const asked = cutRows(20_000, 70_000, { layout: 'rows', rowSize: 1_000_000 }, 0.01);
    expect(asked.count).toBeLessThanOrEqual(MAX_PROFILE_ROWS);
  });
});

describe('a volume profile', () => {
  it('spreads each bar’s volume evenly from its low to its high', () => {
    // Four rows of 1. The first bar covers them all, the second half a row.
    const profile = volumeProfile(
      [bar(0, 4, 8), bar(2.25, 2.75, 3)],
      { layout: 'rows', rowSize: 4, valueArea: 70 },
      0.25,
    );
    expect(profile?.up).toEqual(Float64Array.of(2, 2, 5, 2));
    expect(profile?.down).toEqual(Float64Array.of(0, 0, 0, 0));
    expect(profile).toMatchObject({ low: 0, high: 4, start: 0, size: 1, count: 4, poc: 2 });
    expect(pocPrice(profile as NonNullable<typeof profile>)).toBe(2.5);
  });

  it('takes a part of a row as a part of it, and a flat bar whole into its own row', () => {
    const profile = volumeProfile(
      [bar(0.5, 3.5, 30), bar(0, 0, 7), bar(4, 4, 9)],
      { layout: 'rows', rowSize: 4, valueArea: 70 },
      0.25,
    );
    const total = profile?.up.map((volume, i) => volume + (profile.down[i] as number)) ?? [];
    expect([...total]).toEqual([12, 10, 10, 14]);
  });

  it('adds thousands of rows up to the same volume as a few', () => {
    const bars = Array.from({ length: 300 }, (_, i) =>
      bar(100 + Math.sin(i) * 9, 112 + Math.cos(i * 2) * 11, 1 + (i % 7)),
    );
    const sum = (rowSize: number) => {
      const profile = volumeProfile(bars, { layout: 'rows', rowSize, valueArea: 70 }, 0.001);
      return [...(profile?.up ?? []), ...(profile?.down ?? [])].reduce((a, b) => a + b, 0);
    };
    const all = bars.reduce((a, { volume }) => a + volume, 0);
    for (const rowSize of [1, 24, 5_000]) expect(sum(rowSize)).toBeCloseTo(all, 6);
  });

  it('leaves no trace in a row nothing traded in', () => {
    // Two stretches with a gap between, over rows enough to be added up from their changes.
    const bars = [bar(0, 30, 0.1), bar(0, 30, 0.2), bar(60, 90, 0.3)];
    const profile = volumeProfile(bars, { layout: 'rows', rowSize: 90, valueArea: 70 }, 1);
    expect([...(profile?.up.slice(30, 60) ?? [])].every((volume) => volume === 0)).toBe(true);
  });

  it('is none where nothing traded', () => {
    expect(volumeProfile([], ROWS, 0.01)).toBeNull();
    expect(volumeProfile([bar(1, 2, 0)], ROWS, 0.01)).toBeNull();
  });

  it('takes a flat bar’s side from the bar before, and from the one before that', () => {
    const flat = (price: number) => bar(price - 1, price + 1, 1, price, price);
    const fell = bar(4, 6, 1, 6, 5);
    expect(upBars([fell, flat(5), flat(5), flat(7), flat(7), flat(3)])).toEqual([
      false,
      false,
      false,
      true,
      true,
      false,
    ]);
    // With none before it, it's up.
    expect(upBars([flat(5), flat(5)])).toEqual([true, true]);
  });
});

describe('a point of control and a value area', () => {
  it('are TradingView’s own on its saved profiles', () => {
    const millat = Float64Array.from(MILLAT);
    expect(pointOfControl(millat)).toBe(13);
    expect(valueArea(millat, 13, 70)).toEqual([11, 18]);
    const nasdaq = Float64Array.from(NASDAQ);
    expect(pointOfControl(nasdaq)).toBe(8);
    expect(valueArea(nasdaq, 8, 70)).toEqual([6, 17]);
  });

  it('have the row nearest the middle, of several as full', () => {
    expect(pointOfControl(Float64Array.of(9, 1, 9, 1, 1))).toBe(2);
    expect(pointOfControl(Float64Array.of(1, 9, 9, 1))).toBe(1);
  });

  it('go on to the nearer of two rows as full, and to the upper of two as near', () => {
    // 40 of 100 held; each row beside has 10: above first, then below, then above again.
    const even = Float64Array.of(10, 10, 10, 40, 10, 10, 10);
    expect(valueArea(even, 3, 50)).toEqual([3, 4]);
    expect(valueArea(even, 3, 60)).toEqual([2, 4]);
    expect(valueArea(even, 3, 70)).toEqual([2, 5]);
    // As full but for a hair, as adding up in another order leaves them.
    const hair = Float64Array.of(10, 10 + 1e-14, 40, 10, 10);
    expect(valueArea(hair, 2, 65)).toEqual([2, 3]);
  });

  it('stop before the row that would take them past their share', () => {
    expect(valueArea(Float64Array.of(5, 30, 50, 15), 2, 79)).toEqual([2, 2]);
    expect(valueArea(Float64Array.of(5, 30, 50, 15), 2, 80)).toEqual([1, 2]);
  });

  it('cover every row at 100%, whatever a sum of doubles leaves out', () => {
    // In another order than they're added in, 0.1 + 0.2 + 0.3 + … isn't the same.
    for (const rows of [
      [0.1, 0.2, 0.3, 0.7],
      [0.3, 0.1, 0.7, 0.2, 0.6],
      NASDAQ.map((v) => v / 7),
    ]) {
      const total = Float64Array.from(rows);
      expect(valueArea(total, pointOfControl(total), 100)).toEqual([0, rows.length - 1]);
    }
    expect(valueArea(Float64Array.of(1, 5, 1), 1, 0)).toEqual([1, 1]);
  });

  it('end at their rows’ edges', () => {
    const bars = [bar(0, 1, 1), bar(1, 2, 10), bar(2, 3, 4), bar(3, 4, 1)];
    const profile = volumeProfile(bars, { layout: 'rows', rowSize: 4, valueArea: 90 }, 1);
    expect(profile?.area).toEqual([1, 2]);
    expect(areaLow(profile as NonNullable<typeof profile>)).toBe(1);
    expect(areaHigh(profile as NonNullable<typeof profile>)).toBe(3);
  });
});

describe('a profile’s developing lines', () => {
  const bars = Array.from({ length: 240 }, (_, i) => {
    const low = 100 + Math.round(Math.sin(i / 9) * 400 + Math.cos(i / 31) * 900) / 100;
    return bar(low, low + 1 + (i % 5) / 4, 1 + ((i * 37) % 11), low + 0.5, low + (i % 3) / 2);
  });

  it('are at each bar the profile of every bar up to it', () => {
    const ends = Array.from({ length: 24 }, (_, i) => (i + 1) * 10);
    const settings = { layout: 'rows', rowSize: 30, valueArea: 70 } as const;
    const lines = developingLines(bars, ends, settings, 0.01);
    for (const [i, end] of ends.entries()) {
      const whole = volumeProfile(bars.slice(0, end), settings, 0.01);
      if (!whole) throw new Error('no profile');
      expect(lines.poc[i]).toBeCloseTo(pocPrice(whole), 9);
      expect(lines.high[i]).toBeCloseTo(areaHigh(whole), 9);
      expect(lines.low[i]).toBeCloseTo(areaLow(whole), 9);
    }
  });

  it('are none until something traded', () => {
    const lines = developingLines([bar(1, 2, 0), bar(1, 2, 3)], [0, 1, 2], ROWS, 0.01);
    expect(lines.poc.slice(0, 2)).toEqual([Number.NaN, Number.NaN]);
    expect(lines.poc[2]).toBeGreaterThan(1);
  });
});

describe('the bars a profile is worked out from', () => {
  const hours = (count: number) => count * 3_600_000;
  const from = at('2026-10-01T00:00:00Z');

  it('have the first interval of TradingView’s list with fewer than 5,000', () => {
    const first = (chart: string, span: number) =>
      profileIntervals(r(chart), UTC_CLOCK, from, from + span)[0];
    // An hourly chart's 18 bars: minutes (1,080 of them, as TradingView used).
    expect(first('60', hours(18))).toBe('1');
    expect(first('1D', hours(24 * 3))).toBe('1');
    expect(first('1D', hours(24 * 4))).toBe('5');
    // 7 days and 7.5 on TradingView: 5 minutes, and no 3 minutes in between.
    expect(first('1D', hours(24 * 7))).toBe('5');
    expect(first('1W', hours(24 * 30))).toBe('15');
    expect(first('1D', hours(24 * 100))).toBe('30');
    expect(first('1D', hours(24 * 200))).toBe('60');
    expect(first('1D', hours(24 * 800))).toBe('240');
    expect(first('1W', hours(24 * 900))).toBe('1D');
  });

  it('are fewer than 5,000, not as many', () => {
    const minutes = (count: number) =>
      profileIntervals(r('5'), UTC_CLOCK, from, from + count * 60_000);
    expect(minutes(4_999)).toEqual(['1', null]);
    expect(minutes(5_000)).toEqual([null]);
  });

  it('are never longer than the chart’s own, and the chart’s own when none shorter is few enough', () => {
    // 6,294 bars of 4 hours stayed bars of 4 hours on TradingView.
    expect(profileIntervals(r('240'), UTC_CLOCK, from, from + hours(4 * 6_294))).toEqual([null]);
    expect(profileIntervals(r('1'), UTC_CLOCK, from, from + hours(20))).toEqual([null]);
    expect(profileIntervals(r('1D'), UTC_CLOCK, from, from + hours(24 * 1_000))).toEqual([null]);
  });

  it('are seconds for five minutes or less, and on a chart of seconds', () => {
    expect(profileIntervals(r('5'), UTC_CLOCK, from, from + 300_000)).toEqual(['1S', '1', null]);
    expect(profileIntervals(r('5'), UTC_CLOCK, from, from + 600_000)).toEqual(['1', null]);
    expect(profileIntervals(r('30S'), UTC_CLOCK, from, from + 900_000)).toEqual(['1S', null]);
    expect(profileIntervals(r('1S'), UTC_CLOCK, from, from + 900_000)).toEqual([null]);
  });

  it('each fit whole in the chart’s, and a tick chart has its own alone', () => {
    expect(profileIntervals(r('45'), UTC_CLOCK, from, from + hours(9))).toEqual([
      '1',
      '5',
      '15',
      null,
    ]);
    expect(profileIntervals(r('100T'), UTC_CLOCK, 1, 50)).toEqual([null]);
  });

  it('are counted by the market’s hours: a stock’s nights and weekends have none', () => {
    const clock = sessionClock(new MarketSchedule(NYSE_2026), 'regular');
    // Monday 19 October's open to Friday's close: 5 days of 390 minutes.
    const week = [at('2026-10-19T13:30:00Z'), at('2026-10-23T20:00:00Z')] as const;
    expect(countBars(r('1'), clock, ...week)).toBe(1_950);
    expect(countBars(r('60'), clock, ...week)).toBe(35);
    expect(countBars(r('1D'), clock, ...week)).toBe(5);
    // From the middle of a day on.
    expect(countBars(r('5'), clock, at('2026-10-19T19:30:00Z'), week[1])).toBe(6 + 4 * 78);
    // 54 daily bars: minutes would be 21,060, and TradingView used 5 minutes.
    const days = profileIntervals(r('1D'), clock, at('2026-08-03T13:30:00Z'), week[1]);
    expect(days[0]).toBe('5');
    // Pre- and post-market's too, where the chart has them.
    const long = sessionClock(new MarketSchedule(NYSE_2026), 'extended');
    expect(countBars(r('60'), long, at('2026-10-19T08:00:00Z'), at('2026-10-20T00:00:00Z'))).toBe(
      16,
    );
  });
});
