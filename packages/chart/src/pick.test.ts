import { describe, expect, it } from 'vitest';
import { candleWidth, lineDistance, onCandle } from './pick';

describe('what the pointer is on, where a line and a candle meet (§4.52)', () => {
  const at = (x: number, y: number, drawn = true) => ({ x, y, drawn });

  it('measures the way to a straight line, a stepped one and one drawn as points', () => {
    const points = [at(0, 0), at(10, 10), at(20, 10)];
    expect(lineDistance({ x: 5, y: 5 }, points, 'line')).toBe(0);
    expect(lineDistance({ x: 15, y: 13 }, points, 'line')).toBe(3);
    // Along the first point's height, then up at the second.
    expect(lineDistance({ x: 5, y: 5 }, points, 'steps')).toBe(5);
    expect(lineDistance({ x: 6, y: 0 }, points, 'steps')).toBe(0);
    expect(lineDistance({ x: 10, y: 6 }, points, 'steps')).toBe(0);
    expect(lineDistance({ x: 5, y: 10 }, points, 'points')).toBe(5);
    expect(lineDistance({ x: 5, y: 10 }, [], 'line')).toBe(Number.POSITIVE_INFINITY);
  });

  it('finds nothing where a line is drawn clear', () => {
    // Clear from the second point on: the stretch after it isn't there, the one before it is.
    const points = [at(0, 0), at(10, 0, false), at(20, 0)];
    expect(lineDistance({ x: 5, y: 0 }, points, 'line')).toBe(0);
    expect(lineDistance({ x: 16, y: 0 }, points, 'line')).toBe(6);
    expect(lineDistance({ x: 10, y: 4 }, [at(10, 0, false), at(20, 0, false)], 'points')).toBe(
      Number.POSITIVE_INFINITY,
    );
    // A step up to a point whose own color is clear isn't drawn either.
    expect(lineDistance({ x: 10, y: 9 }, [at(0, 0), at(10, 9, false)], 'steps')).toBe(9);
  });

  it('takes a candle for its body and its wick, not for its whole slot', () => {
    const candle = { x: 100, open: 60, high: 40, low: 90, close: 50, width: 8 };
    expect(onCandle({ x: 103, y: 55 }, candle)).toBe(true);
    expect(onCandle({ x: 100, y: 45 }, candle)).toBe(true);
    expect(onCandle({ x: 101, y: 85 }, candle)).toBe(true);
    // Beside its wick, beside its body, and over its high.
    expect(onCandle({ x: 103, y: 45 }, candle)).toBe(false);
    expect(onCandle({ x: 105, y: 55 }, candle)).toBe(false);
    expect(onCandle({ x: 100, y: 39 }, candle)).toBe(false);
    // One that closed where it opened still has a line to point at.
    expect(onCandle({ x: 103, y: 61 }, { ...candle, close: 60 })).toBe(true);
  });

  it('knows a body’s width as the library paints it', () => {
    expect(candleWidth(3)).toBe(3);
    expect(candleWidth(1)).toBe(1);
    expect(candleWidth(6)).toBeCloseTo(6 * (1 - (0.2 * Math.atan(2)) / (Math.PI / 2)), 9);
    // Wide bars: near four fifths.
    expect(candleWidth(200) / 200).toBeCloseTo(0.8, 2);
  });
});
