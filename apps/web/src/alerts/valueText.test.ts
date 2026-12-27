import { formatPrice } from '@tradingnerd/chart';
import { describe, expect, it } from 'vitest';
import { readValue } from './valueText';

describe("a price alert's Value as typed", () => {
  it('reads what the field itself writes, at any size and sign', () => {
    for (const value of [0, 0.00000498, 1.2955, 999.99, 1_000, 77_000.5, -1_234.5, 1_234_567.89]) {
      for (const precision of [0, 2, 8]) {
        const written = formatPrice(value, precision);
        expect(readValue(written, precision), written).toBe(Number(value.toFixed(precision)));
      }
    }
  });

  it('reads “77,000” as seventy-seven thousand, never 77', () => {
    expect(readValue('77,000', 2)).toBe(77_000);
    expect(readValue(' 77,000 ', 1)).toBe(77_000);
    expect(readValue('77,000.50', 2)).toBe(77_000.5);
    expect(readValue('1,234', 4)).toBe(1_234);
    expect(readValue('-1,234', 2)).toBe(-1_234);
    expect(readValue('1,234,567', 2)).toBe(1_234_567);
    expect(readValue('1,00,000', 2)).toBe(100_000);
  });

  it('reads plain digits as before', () => {
    expect(readValue('77000', 2)).toBe(77_000);
    expect(readValue('1.35', 4)).toBe(1.35);
    expect(readValue('.5', 2)).toBe(0.5);
    expect(readValue('-5', 2)).toBe(-5);
  });

  it('reads a digit added in the middle, its commas out of place', () => {
    expect(readValue('77,1000.50', 2)).toBe(771_000.5);
    expect(readValue('7,000.50', 2)).toBe(7_000.5);
    expect(readValue('79,5531', 0)).toBe(795_531);
    expect(readValue('77,0001', 2)).toBe(770_001);
  });

  it('keeps a decimal comma where it can’t be between thousands', () => {
    expect(readValue('1,5', 4)).toBe(1.5);
    expect(readValue('77000,5', 2)).toBe(77_000.5);
    expect(readValue('0,001', 2)).toBe(0.001);
    expect(readValue('-0,125', 4)).toBe(-0.125);
    expect(readValue('1,2955', 4)).toBe(1.2955);
    // Where prices have no decimals, no comma is a decimal one.
    expect(readValue('1,5', 0)).toBe(15);
  });

  it('is no number for the rest', () => {
    for (const text of ['', '  ', ',', 'abc', '1.234,56', '77,000.50.1', '12 000']) {
      expect(readValue(text, 2), text).toBeNaN();
    }
  });
});
