import { parseResolution, type Resolution } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import {
  formatCountdown,
  formatCrosshairTime,
  formatIsoTime,
  formatPrice,
  formatRowVolume,
  formatSignedPercent,
  formatSignedPrice,
  formatSignedValue,
  formatTickMark,
  formatValue,
  formatVolume,
  groupThousands,
} from './format';

const MINUS = '−';
const res = (text: string): Resolution => {
  const parsed = parseResolution(text);
  if (!parsed) throw new Error(`bad resolution ${text}`);
  return parsed;
};
const at = (iso: string) => Date.parse(`${iso}Z`) / 1000;

describe('price formatting', () => {
  it('uses the symbol precision', () => {
    expect(formatPrice(1.2955, 4)).toBe('1.2955');
    expect(formatPrice(1.3, 4)).toBe('1.3000');
    expect(formatPrice(108123.456, 2)).toBe('108,123.46');
  });

  it('prints negatives with a true minus sign and never as −0', () => {
    expect(formatPrice(-0.5, 2)).toBe(`${MINUS}0.50`);
    expect(formatPrice(-0.00001, 4)).toBe('0.0000');
  });

  it('signs changes like the TradingView legend', () => {
    expect(formatSignedPrice(0.0106, 4)).toBe('+0.0106');
    expect(formatSignedPrice(-0.0163, 4)).toBe(`${MINUS}0.0163`);
    expect(formatSignedPrice(0, 4)).toBe('0.0000');
    expect(formatSignedPrice(-0.00001, 4)).toBe('0.0000');
    expect(formatSignedPrice(0.00001, 4)).toBe('0.0000');
  });

  it('signs percentages with two decimals', () => {
    expect(formatSignedPercent(2.7612)).toBe('+2.76%');
    expect(formatSignedPercent(-1.2345)).toBe(`${MINUS}1.23%`);
    expect(formatSignedPercent(0)).toBe('0.00%');
  });

  it('groups thousands with commas from 1,000 as rounded, signed or not (§4.53)', () => {
    expect(formatPrice(999.994, 2)).toBe('999.99');
    expect(formatPrice(999.995, 2)).toBe('1,000.00');
    expect(formatPrice(79658, 0)).toBe('79,658');
    expect(formatPrice(-20000, 2)).toBe(`${MINUS}20,000.00`);
    expect(formatPrice(1041724313303, 0)).toBe('1,041,724,313,303');
    expect(formatSignedPrice(1234.5, 1)).toBe('+1,234.5');
    expect(formatSignedPrice(-1021.6, 1)).toBe(`${MINUS}1,021.6`);
    expect(formatSignedPercent(2082.194)).toBe('+2,082.19%');
    expect(formatValue(76319.67, 2)).toBe('76,319.67');
    // Pine's manual: "If a number is extremely large", it's written "in E notation (e.g., 1e+21 )".
    expect(formatPrice(1e21, 2)).toBe('1e+21');
  });

  it('groups only the digits before the point, leaving units and grouped texts as they are', () => {
    expect(groupThousands(`${MINUS}3040.00`)).toBe(`${MINUS}3,040.00`);
    expect(groupThousands('-3040')).toBe('-3,040');
    expect(groupThousands('1234567')).toBe('1,234,567');
    // A published chart's Fib label with many decimals: "389,708.705132938".
    expect(groupThousands('389708.705132938')).toBe('389,708.705132938');
    expect(groupThousands('999.99')).toBe('999.99');
    expect(groupThousands('2.65T')).toBe('2.65T');
    expect(groupThousands('0.000123')).toBe('0.000123');
    expect(groupThousands('1,234,567.8')).toBe('1,234,567.8');
    expect(groupThousands('')).toBe('');
  });
});

describe('market caps in thousands to trillions', () => {
  it("writes TradingView's units with up to two decimals, trailing zeros dropped", () => {
    // From the user's screenshots 20–22.
    expect(formatVolume(2.652e12)).toBe('2.65T');
    expect(formatVolume(758.92e9)).toBe('758.92B');
    expect(formatVolume(213.6e9)).toBe('213.6B');
    expect(formatVolume(1.8e12)).toBe('1.8T');
    expect(formatVolume(3.8e9)).toBe('3.8B');
    expect(formatVolume(245.77e6)).toBe('245.77M');
    expect(formatVolume(142e6)).toBe('142M');
    expect(formatVolume(12_345)).toBe('12.35K');
    expect(formatVolume(523)).toBe('523');
    expect(formatVolume(0)).toBe('0');
  });

  it('moves to the next unit when rounding reaches a thousand', () => {
    expect(formatVolume(999.999e6)).toBe('1B');
    expect(formatVolume(999.996e9)).toBe('1T');
    expect(formatVolume(999.999)).toBe('1K');
  });

  it('groups what is past 999 trillion, as a month of a small coin trades', () => {
    expect(formatVolume(999.99e12)).toBe('999.99T');
    expect(formatVolume(1.3335e15)).toBe('1,333.5T');
    expect(formatVolume(-2e15)).toBe(`${MINUS}2,000T`);
    expect(formatSignedValue(1.3335e15, 0, 'volume')).toBe('+1,333.5T');
  });

  it('signs a change with a true minus, and a plus in the legend', () => {
    expect(formatVolume(-36.71e9)).toBe(`${MINUS}36.71B`);
    expect(formatVolume(-0.001)).toBe('0');
    expect(formatSignedValue(-18.03e9, 0, 'volume')).toBe(`${MINUS}18.03B`);
    expect(formatSignedValue(2.11e9, 0, 'volume')).toBe('+2.11B');
    expect(formatSignedValue(0, 0, 'volume')).toBe('0');
  });

  it("follows the symbol's format, decimals otherwise", () => {
    expect(formatValue(2.652e12, 0, 'volume')).toBe('2.65T');
    expect(formatValue(1.2955, 4)).toBe('1.2955');
    expect(formatValue(60.734, 2, 'price')).toBe('60.73');
    expect(formatSignedValue(0.0106, 4)).toBe('+0.0106');
  });
});

describe('formatIsoTime', () => {
  it('writes a day alone on daily bars and longer, and its time too intraday (D9b)', () => {
    const time = at('2026-05-10T21:55:07');
    for (const interval of ['1D', '1W', '1M']) {
      expect(formatIsoTime(time, res(interval), 2)).toBe('2026-05-10');
    }
    expect(formatIsoTime(time, res('5'), 1)).toBe('2026-05-10 21:55');
    expect(formatIsoTime(time, res('240'), 2)).toBe('2026-05-10  21:55');
    expect(formatIsoTime(time, res('1S'), 2)).toBe('2026-05-10  21:55:07');
  });
});

describe('formatCrosshairTime', () => {
  // 2022-12-08 was a Thursday, as on the reference screenshot's time axis label.
  it('shows the date for daily and weekly bars', () => {
    expect(formatCrosshairTime(at('2022-12-08T00:00:00'), res('1D'))).toBe("Thu 08 Dec '22");
    expect(formatCrosshairTime(at('2022-12-05T00:00:00'), res('1W'))).toBe("Mon 05 Dec '22");
  });

  it('adds the UTC clock time for intraday bars', () => {
    expect(formatCrosshairTime(at('2022-12-08T14:35:00'), res('15'))).toBe("Thu 08 Dec '22  14:35");
    expect(formatCrosshairTime(at('2022-12-08T04:05:07'), res('1S'))).toBe(
      "Thu 08 Dec '22  04:05:07",
    );
  });

  it('shows month and year for monthly bars', () => {
    expect(formatCrosshairTime(at('2022-12-01T00:00:00'), res('1M'))).toBe("Dec '22");
    expect(formatCrosshairTime(at('2009-01-01T00:00:00'), res('1M'))).toBe("Jan '09");
  });
});

describe('formatCountdown', () => {
  it.each([
    [45_000, '00:45'],
    [59 * 60_000 + 59_000, '59:59'],
    [3_600_000, '01:00:00'],
    [(7 * 3600 + 50 * 60 + 6) * 1000, '07:50:06'],
    [(3 * 86_400 + 7 * 3600 + 50 * 60 + 6) * 1000, '3d 07:50:06'],
    [999, '00:00'],
    [-5_000, '00:00'],
  ])('%d ms → %s', (ms, text) => {
    expect(formatCountdown(ms)).toBe(text);
  });
});

describe('formatTickMark', () => {
  it("shows a tick bar's first trade as a UTC clock time", () => {
    expect(formatTickMark(Date.UTC(2026, 9, 18, 16, 9, 54, 321))).toBe('16:09:54');
    expect(formatTickMark(Date.UTC(2026, 9, 18, 0, 0, 5))).toBe('00:00:05');
  });
});

describe('a volume profile’s volumes', () => {
  it('have two decimals at most and a thin space before their unit; whole under a thousand', () => {
    // As TradingView's published charts write them (SPEC §4.60).
    expect(
      [5_460, 56_228_976, 56_196_249, 347_746, 756_386, 1_203_979].map(formatRowVolume),
    ).toEqual([
      '5.46\u2009K',
      '56.23\u2009M',
      '56.2\u2009M',
      '347.75\u2009K',
      '756.39\u2009K',
      '1.2\u2009M',
    ]);
    expect([0, 0.3, 7.8, 46.7, 603.1, 999.4].map(formatRowVolume)).toEqual([
      '0',
      '0',
      '8',
      '47',
      '603',
      '999',
    ]);
    expect(formatRowVolume(999.6)).toBe('1\u2009K');
    expect(formatRowVolume(3.3e12)).toBe('3.3\u2009T');
  });
});
