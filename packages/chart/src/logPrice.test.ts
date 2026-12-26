import { describe, expect, it } from 'vitest';
import { fromLogUnits, logDigits, toLogUnits } from './logPrice';

describe('logDigits', () => {
  it('is 4 for a span of 1 or more, and for none', () => {
    expect([1, 63_000, 1e9, 0, Number.NaN].map(logDigits)).toEqual([4, 4, 4, 4, 4]);
  });

  it('grows with a span below 1, a digit for each before its first', () => {
    expect([0.99, 0.13, 0.07, 0.0042, 3e-8].map(logDigits)).toEqual([5, 5, 6, 7, 12]);
  });
});

describe('a price in a logarithmic scale’s units', () => {
  it('goes there and back', () => {
    for (const digits of [4, 5, 12]) {
      for (const price of [68_997.75, 1, 0.08834, 0.0000123, 0, -2.5]) {
        const back = fromLogUnits(toLogUnits(price, digits), digits);
        expect(Math.abs(back - price)).toBeLessThanOrEqual(Math.abs(price) * 1e-11 + 1e-15);
      }
    }
  });

  it('is even in the price’s logarithm, a tenfold rise one unit', () => {
    expect(toLogUnits(10_000, 4) - toLogUnits(1_000, 4)).toBeCloseTo(1, 6);
    expect(toLogUnits(1_000, 4) - toLogUnits(100, 4)).toBeCloseTo(1, 5);
  });

  it('mirrors a price below 0, with 0 between', () => {
    expect(toLogUnits(0, 4)).toBe(0);
    expect(toLogUnits(-250, 4)).toBe(-toLogUnits(250, 4));
    expect(toLogUnits(0.0001, 4)).toBeGreaterThan(0);
  });
});
