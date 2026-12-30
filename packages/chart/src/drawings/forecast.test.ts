import { type DrawingStyle, defaultDrawingStyle } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { formatPrice } from '../format';
import { pointAt } from './ellipses';
import {
  type ForecastPlace,
  forecastArc,
  forecastParts,
  forecastTouches,
  forecastWords,
  labelPlace,
  onForecast,
} from './forecast';
import type { Pt } from './geometry';

/**
 * A Position forecast's words and layout (D9b), against TradingView's own image of Ford, 1D, at 2.5
 * device px per CSS px (its Help Center; docs/SPEC.md §4.59).
 */

const p = (x: number, y: number): Pt => ({ x, y });
const DAY = 86_400;
const AUG_4 = Date.UTC(2023, 7, 4) / 1000;
const JAN_12 = Date.UTC(2024, 0, 12) / 1000;
const iso = (time: number, spaces: number) => {
  const text = new Date(time * 1000).toISOString();
  return time % DAY === 0
    ? text.slice(0, 10)
    : `${text.slice(0, 10)}${' '.repeat(spaces)}${text.slice(11, 16)}`;
};
const price = (value: number) => formatPrice(value, 2);

/** Its texts' widths there, px: the date 59, the change 158 at 14, its price 29 and date 65 at 10. */
const WIDTHS: Record<string, number> = {
  '13.05': 32,
  '2023-08-04': 59,
  '−1.05 (−8.03%) in 161d': 158,
  '12.00': 29,
  '2024-01-12': 65,
  SUCCESS: 66,
  FAILURE: 60,
};
const measure = (text: string) => WIDTHS[text] ?? text.length * 7;

/** Ford's forecast, its points where its image has them, from its pane's left edge. */
function ford(change: Partial<ForecastPlace> = {}, edit: (style: DrawingStyle) => void = () => {}) {
  const style = defaultDrawingStyle('position-forecast');
  edit(style);
  const anchors: ForecastPlace['anchors'] = [
    // Between the cents, as a click puts them: the change's per cent is of the prices themselves.
    { time: AUG_4, price: 13.052 },
    { time: JAN_12, price: 12.004 },
  ];
  const place: ForecastPlace = {
    points: [p(436, 316.5), p(1162, 410.5)],
    anchors,
    close: 11.85,
    size: { width: 1264.6, height: 700 },
    style,
    family: 'Inter',
    measure,
    ...change,
  };
  return forecastParts(place, forecastWords(...place.anchors, price, price, iso));
}

describe('a Position forecast’s words', () => {
  const words = (from: number, to: number, start: number, end: number, digits = 2) => {
    const text = (value: number) => formatPrice(value, digits);
    return forecastWords({ time: start, price: from }, { time: end, price: to }, text, text, iso);
  };

  it('are TradingView’s: the source’s price and date, the change, how long it takes, the target’s', () => {
    expect(words(13.052, 12.004, AUG_4, JAN_12)).toEqual({
      source: ['13.05', '2023-08-04'],
      target: ['−1.05 (−8.03%) in 161d', '12.00', '2024-01-12'],
    });
  });

  it('have no plus for a rise, and an intraday date’s time, one space before the source’s, two before the target’s', () => {
    // NQ1! 5m, a video's still of May 2026.
    const start = Date.UTC(2026, 4, 8, 8, 35) / 1000;
    const end = Date.UTC(2026, 4, 10, 21, 55) / 1000;
    expect(words(28_857, 29_396.25, start, end)).toEqual({
      source: ['28,857.00', '2026-05-08 08:35'],
      target: ['539.25 (1.87%) in 2d 13h 20m', '29,396.25', '2026-05-10  21:55'],
    });
  });

  it('write the change its own way: four decimals for a stock’s under a dollar', () => {
    // INR 1m, a video's still of January 2026: "0.0694 (0.49%) in 53m" between 14.24 and 14.31.
    const start = Date.UTC(2026, 0, 6, 15, 15) / 1000;
    const end = Date.UTC(2026, 0, 6, 16, 8) / 1000;
    const source = { time: start, price: 14.2421 };
    const target = { time: end, price: 14.3115 };
    const [change, at] = forecastWords(source, target, price, (v) => formatPrice(v, 4), iso).target;
    expect([change, at]).toEqual(['0.0694 (0.49%) in 53m', '14.31']);
  });

  it('say no time for two points on one bar', () => {
    expect(words(10, 12.5, AUG_4, AUG_4).target).toEqual([
      '2.50 (25.00%) in 0s',
      '12.50',
      '2023-08-04',
    ]);
  });

  it('leave the per cent out from a price of zero, and take a true minus back in time (ours)', () => {
    expect(words(0, 5, AUG_4, AUG_4 + 3 * DAY).target[0]).toBe('5.00 in 3d');
    expect(words(10, 11, JAN_12, AUG_4).target[0]).toBe('1.00 (10.00%) in −161d');
  });
});

describe('a Position forecast’s curve and arrow', () => {
  it('is a quarter of an ellipse, level at its source and upright at its target, any way round', () => {
    for (const [dx, dy] of [
      [300, 80],
      [300, -80],
      [-300, 80],
      [-300, -80],
    ] as const) {
      const [from, to] = [p(500, 200), p(500 + dx, 200 + dy)];
      const arc = forecastArc(from, to);
      if (!arc) throw new Error('no curve');
      const ends = [pointAt(arc, arc.from), pointAt(arc, arc.to)];
      for (const point of [from, to]) {
        const near = Math.min(...ends.map((end) => Math.hypot(end.x - point.x, end.y - point.y)));
        expect(near).toBeLessThan(1e-9);
      }
      // Half of the way along the bars it has gone 1 − √(1 − ¼) of the way up or down.
      const { centre, rx, ry } = arc;
      const x = from.x + dx / 2;
      const y = from.y + dy * (1 - Math.sqrt(0.75));
      expect(((x - centre.x) / rx) ** 2 + ((y - centre.y) / ry) ** 2).toBeCloseTo(1, 9);
      expect(arc.to - arc.from).toBeCloseTo(Math.PI / 2, 12);
    }
  });

  it('is a line between points level or on one bar', () => {
    expect(forecastArc(p(10, 50), p(90, 50))).toBeNull();
    expect(forecastArc(p(10, 50), p(10, 90))).toBeNull();
    const parts = ford({ points: [p(100, 300), p(400, 300)] });
    expect(parts.runs).toHaveLength(1);
    expect(parts.runs[0]?.from).toEqual(p(100, 300));
    expect(parts.runs[0]?.pieces.at(-1)?.to).toEqual(p(392, 300));
    expect(parts.head).toEqual([p(400, 300), p(392, 304), p(392, 296)]);
  });

  it('ends in an arrow 8 px long and wide, its tip on the target, its back on the curve', () => {
    const { head, runs } = ford();
    const [tip, a, b] = head;
    expect(tip).toEqual(p(1162, 410.5));
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeCloseTo(8, 9);
    const back = p((a.x + b.x) / 2, (a.y + b.y) / 2);
    expect(Math.hypot(tip.x - back.x, tip.y - back.y)).toBeCloseTo(8, 6);
    const end = runs[0]?.pieces.at(-1)?.to as Pt;
    expect(Math.hypot(end.x - back.x, end.y - back.y)).toBeLessThan(1e-6);
    // It comes in from up the curve, a little left of the target (measured: 14 to 17° there).
    const angle = (Math.atan2(tip.x - back.x, tip.y - back.y) * 180) / Math.PI;
    expect(angle).toBeGreaterThan(13);
    expect(angle).toBeLessThan(19);
  });

  it('ends in its arrow whichever way it goes, its curve whole from the source to it', () => {
    for (const [dx, dy] of [
      [300, 80],
      [300, -80],
      [-300, 80],
      [-300, -80],
    ] as const) {
      const [from, to] = [p(500, 300), p(500 + dx, 300 + dy)];
      const { head, runs } = ford({ points: [from, to] });
      const [tip, a, b] = head;
      const back = p((a.x + b.x) / 2, (a.y + b.y) / 2);
      expect(Math.hypot(tip.x - back.x, tip.y - back.y)).toBeCloseTo(8, 6);
      const ends = [runs[0]?.from as Pt, runs[0]?.pieces.at(-1)?.to as Pt];
      for (const point of [from, back]) {
        const near = Math.min(...ends.map((end) => Math.hypot(end.x - point.x, end.y - point.y)));
        expect(near, `${dx}, ${dy}`).toBeLessThan(1e-6);
      }
    }
  });

  it('has an arrow four times a thicker line’s thickness, and that alone between points nearer', () => {
    const thick = ford({}, (style) => {
      style.width = 4;
    });
    const [, a, b] = thick.head;
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeCloseTo(16, 9);
    const near = ford({ points: [p(100, 100), p(103, 104)] });
    expect(near.runs).toEqual([]);
    expect(near.head[0]).toEqual(p(103, 104));
  });
});

describe('a Position forecast’s labels', () => {
  it('are where TradingView’s are: falling, the source’s over its point, the target’s under it', () => {
    const { source, target } = ford();
    // Its image: 71 × 32 px, 20 px left of its point, its pointer 5 high and 10 wide, 6 off it.
    expect(source.box).toEqual({ left: 416, right: 487, top: 273.5, bottom: 305.5 });
    expect(source.pointer).toEqual([p(431, 305.5), p(436, 310.5), p(441, 305.5)]);
    expect(source.texts.map(({ text, at, font }) => [text, at, font])).toEqual([
      ['13.05', p(422, 287), '12px Inter'],
      ['2023-08-04', p(422, 299.5), '10px Inter'],
    ]);
    expect(target.box.bottom - target.box.top).toBe(38);
    expect(target.box.top).toBe(421.5);
    expect(target.texts.map(({ font }) => font)).toEqual([
      '14px Inter',
      '10px Inter',
      '10px Inter',
    ]);
  });

  it('move in from the pane’s right edge to 5 px of it, their pointers staying on the points', () => {
    // Its image: the target's box ends 5 px from the pane's edge, its pointer 72 px along it.
    const { target } = ford();
    expect(target.box.right).toBeCloseTo(1259.6, 9);
    expect(target.box.right - target.box.left).toBe(170);
    expect(target.pointer[1]).toEqual(p(1162, 416.5));
    // With room it's 20 px left of its point, as its other images have it.
    const free = ford({ size: { width: 2000, height: 700 } });
    expect(free.target.box.left).toBe(1142);
    // And in from the left edge (ours), never past its own pointer.
    const size = { width: 1000, height: 700 };
    expect(labelPlace(p(18, 100), true, 71, 32, size).box.left).toBe(5);
    expect(labelPlace(p(4, 100), true, 71, 32, size).box.left).toBe(-4);
    expect(labelPlace(p(998, 100), true, 71, 32, size).box.right).toBe(1006);
  });

  it('are the other way round rising: the source’s under, the target’s over, the result over that', () => {
    const { source, target, verdict } = ford({
      anchors: [
        { time: AUG_4, price: 12 },
        { time: JAN_12, price: 13.05 },
      ],
      points: [p(436, 410.5), p(1162, 316.5)],
      close: 13.1,
    });
    expect(source.box.top).toBe(421.5);
    expect(source.pointer[1]).toEqual(p(436, 416.5));
    expect(target.box.bottom).toBe(305.5);
    expect(verdict?.box.bottom).toBe(target.box.top - 2);
  });

  it('have the clock 3.5 px from the price before it and the date after it', () => {
    const { target } = ford();
    const [, second, date] = target.texts;
    if (!second || !date || !target.clock) throw new Error('no clock');
    expect(target.clock.x - 4.6 - (second.at.x + 29)).toBeCloseTo(3.5, 9);
    expect(date.at.x - (target.clock.x + 4.6)).toBeCloseTo(3.5, 9);
    expect(ford().source.clock).toBeNull();
  });
});

describe('a Position forecast’s result', () => {
  it('is a bar 18 px high, 2 px under the target’s box, as wide with its border, its word in its middle', () => {
    const { target, verdict } = ford();
    if (!verdict) throw new Error('no result');
    expect(verdict.result).toBe('success');
    expect(verdict.box).toEqual({
      // Its image: from 2722.8 to 3152 device px, as the border's outer edges are.
      left: target.box.left - 1,
      right: target.box.right + 1,
      top: target.box.bottom + 2,
      bottom: target.box.bottom + 20,
    });
    const middle = (target.box.left + target.box.right) / 2;
    expect(verdict.word.x).toBe(middle);
    // The check ends 4.8 px before the word (measured), 11.2 px wide.
    expect(verdict.mark.x).toBeCloseTo(middle - 33 - 4.8 - 5.6, 9);
    expect(verdict.font).toBe('bold 14px Inter');
  });

  it('says FAILURE in its own colors when the date’s bar closed short of the target', () => {
    const { verdict } = ford({ close: 12.3 }, (style) => {
      style.forecast.failureText = '#111111';
      style.forecast.failureBackground = '#222222';
    });
    expect(verdict).toMatchObject({ result: 'failure', text: '#111111', background: '#222222' });
  });

  it('isn’t there while its date has no bar, and widens a box too small for it', () => {
    expect(ford({ close: null }).verdict).toBeNull();
    const short = { '13.05': 5, '2023-08-04': 5, '−1.05 (−8.03%) in 161d': 5, '12.00': 5 };
    const narrow = (text: string) => short[text as keyof typeof short] ?? WIDTHS[text] ?? 5;
    const { target, verdict } = ford({ measure: narrow });
    if (!verdict) throw new Error('no result');
    expect(target.box.right - target.box.left).toBeCloseTo(66 + 2 * 16 + 12, 9);
    expect(verdict.mark.x - 5.6).toBeGreaterThan(target.box.left);
  });
});

describe('taking a Position forecast', () => {
  it('is on its curve, its labels and its result, not in the bend between', () => {
    const parts = ford();
    const { arc } = parts;
    if (!arc) throw new Error('no curve');
    const on = pointAt(arc, (arc.from + arc.to) / 2);
    expect(onForecast(parts, p(on.x, on.y + 5), 6)).toBe(true);
    expect(onForecast(parts, p(on.x, on.y + 9), 6)).toBe(false);
    expect(onForecast(parts, p(450, 290), 6)).toBe(true);
    const bar = parts.verdict?.box;
    expect(onForecast(parts, p(1200, (bar?.top ?? 0) + 5), 6)).toBe(true);
    expect(onForecast(parts, p(500, 400), 6)).toBe(false);
  });

  it('is touched by a box over its curve or a label', () => {
    const parts = ford();
    const box = (left: number, top: number, size = 10) => ({
      left,
      top,
      right: left + size,
      bottom: top + size,
    });
    expect(forecastTouches(parts, box(700, 316))).toBe(true);
    expect(forecastTouches(parts, box(450, 280))).toBe(true);
    expect(forecastTouches(parts, box(500, 380))).toBe(false);
    const flat = ford({ points: [p(100, 300), p(400, 300)] });
    expect(forecastTouches(flat, box(250, 295))).toBe(true);
    expect(forecastTouches(flat, box(250, 310))).toBe(false);
  });
});
