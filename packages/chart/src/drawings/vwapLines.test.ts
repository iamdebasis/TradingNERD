import {
  type Bar,
  DEFAULT_VWAP,
  type VwapRun,
  type VwapSettings,
  vwapRun,
} from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { type VwapLayout, vwapParts } from './vwapLines';

/** Ten bars, each all at one price, each with a volume of 1. */
const BARS: Bar[] = [10, 20, 30, 20, 10, 40, 50, 60, 10, 30].map((price, time) => ({
  time,
  open: price,
  high: price,
  low: price,
  close: price,
  volume: 1,
}));

const settings = (change: Partial<VwapSettings> = {}): VwapSettings => ({
  ...structuredClone(DEFAULT_VWAP),
  ...change,
});

/** Bars 10 px apart, a price a px up from 500. */
const parts = (change: Partial<VwapLayout> = {}, from = 2) =>
  vwapParts({
    run: vwapRun(BARS, from, 'close') as VwapRun,
    settings: settings(),
    style: { color: '#1E88E5', width: 1, lineStyle: 'solid' },
    view: [0, 9],
    xOf: (bar) => bar * 10 + 5,
    yOf: (price) => 500 - price,
    ringBars: () => [],
    ...change,
  });

describe('an Anchored VWAP on its pane', () => {
  it('runs from its anchor’s bar to the last, over its first pair of bands', () => {
    const made = parts();
    expect(made?.lines.map(({ look }) => look.color)).toEqual(['#4CAF50', '#4CAF50', '#1E88E5']);
    const [lower, upper, line] = made?.lines ?? [];
    expect(line?.chains).toHaveLength(1);
    expect(line?.chains[0]?.map(({ x }) => x)).toEqual([25, 35, 45, 55, 65, 75, 85, 95]);
    // 30, then (30 + 20) / 2, its deviation 5.
    expect(line?.chains[0]?.slice(0, 2).map(({ y }) => y)).toEqual([470, 475]);
    expect(upper?.chains[0]?.[1]?.y).toBe(470);
    expect(lower?.chains[0]?.[1]?.y).toBe(480);
    expect(made?.anchor).toEqual({ x: 25, y: 470 });
    expect(made?.last?.price).toBeCloseTo(250 / 8, 10);
  });

  it('draws only the bars in view, its anchor and its value now aside', () => {
    const made = parts({ view: [4, 6] });
    expect(made?.lines.at(-1)?.chains[0]?.map(({ x }) => x)).toEqual([45, 55, 65]);
    expect(made?.anchor.x).toBe(25);
    expect(made?.last?.price).toBeCloseTo(250 / 8, 10);
    // Wholly off to the left: nothing drawn.
    expect(parts({ view: [20, 30] })?.lines).toEqual([]);
  });

  it('has a pair of bands for each multiplier that’s on, each line shown or not', () => {
    const set = settings();
    for (const band of set.bands) band.on = true;
    const third = set.bands[2] as VwapSettings['bands'][number];
    third.upper.visible = false;
    const made = parts({ settings: set });
    // The third pair under the second, the second under the first, the VWAP over them all.
    expect(made?.lines.map(({ look }) => look.color)).toEqual([
      '#00897B',
      '#808000',
      '#808000',
      '#4CAF50',
      '#4CAF50',
      '#1E88E5',
    ]);
    expect(made?.lines[2]?.chains[0]?.[1]?.y).toBe(500 - 25 - 2 * 5);
  });

  it('fills the first pair alone, and not with its multiplier or its background off', () => {
    const made = parts();
    expect(made?.background?.color).toBe('#4CAF500D');
    // Along the top from left to right, then back along the foot.
    expect(made?.background?.areas[0]?.map(({ x }) => x)).toEqual([
      ...[25, 35, 45, 55, 65, 75, 85, 95],
      ...[95, 85, 75, 65, 55, 45, 35, 25],
    ]);
    expect(made?.background?.areas[0]?.at(1)?.y).toBe(470);
    expect(made?.background?.areas[0]?.at(-2)?.y).toBe(480);
    const off = settings({ background: { on: false, color: '#4CAF500D' } });
    expect(parts({ settings: off })?.background).toBeNull();
    const none = settings();
    (none.bands[0] as VwapSettings['bands'][number]).on = false;
    expect(parts({ settings: none })?.background).toBeNull();
    expect(parts({ settings: none })?.lines).toHaveLength(1);
  });

  it('has bands a percent of itself away in that mode', () => {
    const made = parts({ settings: settings({ mode: 'percent' }) });
    expect(made?.lines[1]?.chains[0]?.[0]?.y).toBeCloseTo(500 - 30 * 1.01, 10);
  });

  it('breaks where its line can’t be placed, and is none with its anchor’s bar unplaced', () => {
    const made = parts({ xOf: (bar) => (bar === 5 ? null : bar * 10 + 5) });
    expect(made?.lines.at(-1)?.chains.map((chain) => chain.length)).toEqual([3, 4]);
    expect(parts({ xOf: () => null })).toBeNull();
  });

  it('has rings on each of its lines at the same bars', () => {
    const asked: number[][] = [];
    const made = parts({
      view: [3, 8],
      ringBars: (from, to) => {
        asked.push([from, to]);
        return [4, 7];
      },
    });
    expect(asked).toEqual([[3, 8]]);
    expect(made?.rings.map(({ x }) => x)).toEqual([45, 75, 45, 75, 45, 75]);
  });
});
