import { describe, expect, it } from 'vitest';
import {
  BARS,
  isPlace,
  OLDER,
  placeBetween,
  type StackSlot,
  seriesUnder,
  settlePlaces,
  veryBack,
  veryFront,
} from './paintOrder.ts';
import { PROTOCOL_VERSION } from './protocol.ts';

const now = Date.UTC(2026, 11, 25);
const kept = (z: number): StackSlot => ({ z, series: false, loose: false });
const loose = (z = 0): StackSlot => ({ z, series: false, loose: true });
const series = (z: number): StackSlot => ({ z, series: true, loose: false });

describe('places in the chart’s paint order (§4.46)', () => {
  it('is protocol 33', () => {
    expect(PROTOCOL_VERSION).toBe(33);
  });

  it('puts each new thing at the very back under the last one, and under all there is', () => {
    const first = veryBack(0, 1, now);
    expect(first).toBeLessThanOrEqual(-now);
    expect(veryBack(0, 1, now)).toBe(first - 1);
    expect(veryBack(first - 50, 1, now)).toBe(first - 51);
    // The clock put back: still under.
    expect(veryBack(0, 1, now - 86_400_000)).toBe(first - 52);
    // Three at once: the lowest one's place, the others over it and under the rest.
    expect(veryBack(0, 3, now)).toBe(first - 55);
  });

  it('puts a thing at the very front over all there is', () => {
    expect(veryFront(0, now)).toBe(now);
    expect(veryFront(now + 0.5, now)).toBe(now + 2);
  });

  it('puts an older file’s things as TradingView has them: indicators, drawings, candles', () => {
    expect(OLDER.indicator(200)).toBeGreaterThan(-now);
    expect(OLDER.indicator(1)).toBeLessThan(OLDER.indicator(0));
    expect(OLDER.indicator(0)).toBeLessThan(OLDER.drawing(0, null));
    expect(OLDER.drawing(4_999, null)).toBeLessThan(BARS.z);
    // An indicator pane's drawings behind its lines, the user's word for them.
    expect(OLDER.drawing(4_999, 'rsi-1')).toBeLessThan(OLDER.indicator(200));
  });

  it('takes any number as a place, and nothing else', () => {
    expect([-1.5, 0, now].every(isPlace)).toBe(true);
    expect([Number.NaN, Number.POSITIVE_INFINITY, 1e300, '3', null].some(isPlace)).toBe(false);
  });

  it('counts the series a thing is painted over', () => {
    expect(seriesUnder(-5, [-10, -7, 0])).toBe(2);
    expect(seriesUnder(3, [-10, -7, 0])).toBe(3);
    expect(seriesUnder(-20, [-10, -7, 0])).toBe(0);
    // At a series' own place: behind it, as `stackOf` lists them.
    expect(seriesUnder(-7, [-10, -7, 0])).toBe(1);
  });
});

describe('giving places (settlePlaces)', () => {
  it('leaves what’s settled, and gives one over everything the next whole number', () => {
    expect(settlePlaces([kept(-3), series(0), kept(2.5)])).toEqual([-3, 0, 2.5]);
    expect(settlePlaces([kept(-3), loose()])).toEqual([-3, -2]);
    expect(settlePlaces([series(0), kept(2.5), loose(), loose()])).toEqual([0, 2.5, 3, 4]);
  });

  it('gives whole numbers just over the one under while they fit, else halves', () => {
    expect(settlePlaces([kept(-10), loose(), loose(), series(0)])).toEqual([-10, -9, -8, 0]);
    expect(settlePlaces([kept(-1), loose(), series(0)])).toEqual([-1, -0.5, 0]);
    expect(settlePlaces([kept(-1), loose(), kept(-0.5), series(0)])).toEqual([-1, -0.75, -0.5, 0]);
  });

  it('goes to the very back with nothing under', () => {
    const [first, second, bars] = settlePlaces([loose(), loose(), series(0)]) as number[];
    expect(first).toBeLessThan(-1e12);
    expect(second).toBe((first as number) + 1);
    expect(bars).toBe(0);
  });

  it('sets the drawings between two series apart again when no number is left', () => {
    const low = -1;
    const high = -1 + Number.EPSILON / 2;
    const places = settlePlaces([series(-9), kept(low), loose(), kept(high), series(0), kept(1)]);
    expect(places[0]).toBe(-9);
    expect(places.slice(4)).toEqual([0, 1]);
    expect(places.every((z, i) => i === 0 || (places[i - 1] as number) < z)).toBe(true);
  });

  it('moves those over a full gap too, where the gap is just over a series', () => {
    const places = settlePlaces([series(1), loose(), kept(1 + Number.EPSILON), kept(7), series(9)]);
    expect([places[0], places[4]]).toEqual([1, 9]);
    expect(places.every((z, i) => i === 0 || (places[i - 1] as number) < z)).toBe(true);
  });

  it('keeps rising after a thousand new ones behind the candles', () => {
    let places = [kept(-1), series(0)];
    for (let i = 0; i < 1_000; i++) {
      const next = [...places.slice(0, -1), loose(), series(0)];
      places = settlePlaces(next).map((z, k) => ({ ...(next[k] as StackSlot), z, loose: false }));
    }
    expect(places).toHaveLength(1_002);
    expect(places.every((slot, i) => i === 0 || (places[i - 1]?.z ?? 0) < slot.z)).toBe(true);
    expect(places.at(-1)?.z).toBe(0);
  });
});

describe('a place for the candles or an indicator between two others (§4.47)', () => {
  it('is the whole number just past what it passed, up or down', () => {
    expect(placeBetween(-10, 0, true)).toBe(-9);
    expect(placeBetween(-10, 0, false)).toBe(-1);
    expect(placeBetween(-10.5, -2.5, true)).toBe(-10);
    expect(placeBetween(-10.5, -2.5, false)).toBe(-3);
  });

  it('is half way with no whole number between, and none with no number left', () => {
    expect(placeBetween(1, 2, true)).toBe(1.5);
    expect(placeBetween(1, 2, false)).toBe(1.5);
    expect(placeBetween(1, 1 + Number.EPSILON, true)).toBeNull();
    expect(placeBetween(3, 3, false)).toBeNull();
  });
});
