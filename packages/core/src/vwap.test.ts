import { describe, expect, it } from 'vitest';
import { PRICE_SOURCES } from './drawings.ts';
import type { Bar } from './market.ts';
import { bandReach, type VwapRun, vwapPrice, vwapRun } from './vwap.ts';

const bar = (
  time: number,
  [open, high, low, close]: readonly [number, number, number, number],
  volume: number,
): Bar => ({ time, open, high, low, close, volume });

/**
 * Seven days of gold from 6 November 2026, with the VWAP and its band above, as a chart published
 * on TradingView saved them (tradingview.com/chart/…/VwCLi22n: COMEX:GC1!, 1D, hlc3).
 */
const GOLD: readonly (readonly [Bar, number, number])[] = [
  [bar(1793919600, [4098.5, 4116.2, 4035.1, 4074.9], 178_024), 4075.4, 4075.4],
  [
    bar(1794178800, [4074.3, 4157.7, 4062.5, 4114.5], 190_642),
    4094.102255338617,
    4112.174993924594,
  ],
  [bar(1794265200, [4149, 4156.2, 4020.8, 4030.2], 196_165), 4085.4074311313184, 4104.255984050783],
  [
    bar(1794351600, [4043.7, 4074.7, 3989.6, 4000.5], 132_437),
    4073.288038363059,
    4103.524060809901,
  ],
  [bar(1794438000, [3994, 4005.9, 3856.7, 3885.3], 229_442), 4034.3372013538938, 4107.127994429956],
  [
    bar(1794524400, [3883.3, 3927.2, 3871.1, 3886.3], 155_960),
    4014.2462922220066,
    4097.515068599003,
  ],
  [bar(1794783600, [3869.7, 3904.3, 3835.2, 3853], 164_010), 3994.502204414926, 4087.2107110023326],
];
const BARS = GOLD.map(([item]) => item);

describe('an Anchored VWAP', () => {
  it('is TradingView’s own, and its first band a standard deviation weighted by volume', () => {
    const run = vwapRun(BARS, 0, 'hlc3') as VwapRun;
    for (const [i, [, vwap, upper]] of GOLD.entries()) {
      expect(run.mean[i]).toBeCloseTo(vwap, 8);
      expect((run.mean[i] as number) + (run.deviation[i] as number)).toBeCloseTo(upper, 7);
    }
  });

  it('takes any Source, hlcc4 too, as charts published there do', () => {
    // NIO on 2 hours, April 2023 (…/sxvGtFkQ), its Heikin Ashi bars.
    const nio = [
      bar(1, [9.765727481470392, 9.85, 9.75, 9.7975], 1_284_583),
      bar(2, [9.781613740735196, 9.82, 9.781613740735196, 9.805], 13_770),
      bar(3, [9.793306870367598, 9.83, 9.793306870367598, 9.8125], 6_080),
    ];
    const run = vwapRun(nio, 0, 'hlcc4');
    expect(run?.mean[0]).toBeCloseTo(9.79875, 10);
    expect(run?.mean[2]).toBeCloseTo(9.798855961168906, 10);
    const one = bar(0, [1, 8, 2, 5], 1);
    expect(PRICE_SOURCES.map((source) => vwapPrice(one, source))).toEqual([1, 8, 2, 5, 5, 5, 4, 5]);
  });

  it('starts at its anchor’s bar, whatever came before', () => {
    const run = vwapRun(BARS, 3, 'close');
    expect(run?.mean).toHaveLength(4);
    expect(run?.mean[0]).toBe(4000.5);
    expect(run?.deviation[0]).toBe(0);
  });

  it('has a band of nothing on its first bar, never of no number', () => {
    // 1/3 isn't a whole number of a double's steps: the average of one price is a hair off it.
    for (const price of [0.1, 1 / 3, 9.79875, 76_543.21]) {
      const one = vwapRun([bar(0, [price, price, price, price], 3.3)], 0, 'hlc3');
      expect(one?.deviation[0]).toBeCloseTo(0, 6);
    }
  });

  it('is no number until something has traded, and passes over a bar with no volume', () => {
    const quiet = [bar(0, [5, 5, 5, 5], 0), bar(1, [9, 9, 9, 9], 2), bar(2, [1, 1, 1, 1], 0)];
    expect(vwapRun(quiet, 0, 'close')?.mean).toEqual([Number.NaN, 9, 9]);
  });

  it('is none past the last bar', () => {
    expect(vwapRun(BARS, BARS.length, 'close')).toBeNull();
  });

  it('goes on from what it knew: a live bar changes, then the next one opens', () => {
    const bars = BARS.slice(0, 5);
    const known = vwapRun(bars, 1, 'hlc3') as VwapRun;
    bars[4] = { ...(bars[4] as Bar), close: 3900, volume: 300_000 };
    const moved = vwapRun(bars, 1, 'hlc3', known);
    expect(moved).toBe(known);
    expect(moved?.mean).toEqual(vwapRun(bars, 1, 'hlc3')?.mean);
    bars.push(BARS[5] as Bar, BARS[6] as Bar);
    const on = vwapRun(bars, 1, 'hlc3', known);
    expect(on?.mean).toEqual(vwapRun(bars, 1, 'hlc3')?.mean);
    expect(on?.deviation).toEqual(vwapRun(bars, 1, 'hlc3')?.deviation);
  });

  it('keeps what it knew as older bars come in before it, by its anchor’s own bar', () => {
    const known = vwapRun(BARS.slice(2), 1, 'hlc3') as VwapRun;
    const mean = [...known.mean];
    const moved = vwapRun(BARS, 3, 'hlc3', known);
    expect(moved).toBe(known);
    expect(moved?.from).toBe(3);
    expect(moved?.mean).toEqual(mean);
  });

  it('starts over when its Source, its anchor or a bar behind it changed', () => {
    const known = vwapRun(BARS, 1, 'hlc3') as VwapRun;
    expect(vwapRun(BARS, 1, 'close', known)).not.toBe(known);
    expect(vwapRun(BARS, 2, 'hlc3', known)).not.toBe(known);
    const mended = BARS.map((item) => ({ ...item }));
    const fresh = vwapRun(mended, 1, 'hlc3', known);
    expect(fresh).not.toBe(known);
  });
});

describe('an Anchored VWAP’s bands', () => {
  it('are standard deviations away, or percents of the VWAP: a multiplier of 1 is 1%', () => {
    expect(bandReach('deviation', 2, 4000, 15)).toBe(30);
    expect(bandReach('percent', 1, 4000, 15)).toBe(40);
  });
});
