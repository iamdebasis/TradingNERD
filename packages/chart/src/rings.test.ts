import { describe, expect, it } from 'vitest';
import { LAST_BAR_NUMBER, ringBars, ringStep } from './rings';

describe('the rings on the selected candles or indicator', () => {
  it('puts one every so many bars as TradingView does at each bar width measured', () => {
    for (const [spacing, step] of [
      [6, 20],
      [23.5, 5],
      [27, 4],
      [6.94, 17],
      [6.327, 18],
      [4.302, 27],
      [6.87, 17],
      [10.6, 11],
    ] as const) {
      expect(ringStep(spacing), `${spacing} px`).toBe(step);
    }
  });

  it('keeps the step when a scroll gives the same bar width back a hair off', () => {
    for (const spacing of [6, 6.000000000000002, 5.999999999999998]) {
      expect(ringStep(spacing), `${spacing} px`).toBe(20);
      expect(ringBars(0, 60, spacing, 0)).toEqual([10, 30, 50]);
    }
  });

  it('puts one on every bar when they are far apart, and never fewer', () => {
    expect(ringStep(70)).toBe(1);
    expect(ringStep(500)).toBe(1);
    expect(ringBars(3, 6, 500, 0)).toEqual([3, 4, 5, 6]);
  });

  it('starts half a step past a whole one, by the bars’ numbers', () => {
    expect(ringBars(0, 60, 6, 0)).toEqual([10, 30, 50]);
    // A step of 5 (23.5 px a bar): 2 bars past a whole one.
    expect(ringBars(0, 13, 23.5, 0)).toEqual([2, 7, 12]);
    // Between bars at the view's edges: only whole bars.
    expect(ringBars(9.4, 30.2, 6, 0)).toEqual([10, 30]);
    expect(ringBars(10.1, 29.9, 6, 0)).toEqual([]);
  });

  it('keeps them on their bars when older ones come in before them', () => {
    const bars = 400;
    const origin = LAST_BAR_NUMBER - (bars - 1);
    const before = ringBars(0, bars - 1, 6, origin);
    const page = 137;
    const after = ringBars(0, bars + page - 1, 6, origin - page);
    expect(after.filter((bar) => bar >= page).map((bar) => bar - page)).toEqual(before);
    // The first load's last bar is number 300: at 6 px a bar the last ring is 10 bars before it.
    expect(before.at(-1)).toBe(bars - 1 - 10);
  });

  it('gives none without bars', () => {
    expect(ringBars(0, -1, 6, 301)).toEqual([]);
  });
});
