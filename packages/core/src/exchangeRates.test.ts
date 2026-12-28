import { describe, expect, it } from 'vitest';
import { type ExchangeRates, parseExchangeRates, rateBetween } from './exchangeRates.ts';

const rates: ExchangeRates = {
  time: 1,
  perDollar: { USD: 1, EUR: 0.9357502776758823, JPY: 162.8731666666667, USDT: 1.0009909810712605 },
};

describe('what one currency is worth in another', () => {
  it('goes through the dollar', () => {
    expect(rateBetween(rates, 'EUR', 'USD')).toBeCloseTo(1.06866, 5);
    expect(rateBetween(rates, 'USD', 'JPY')).toBe(162.8731666666667);
    expect(rateBetween(rates, 'EUR', 'JPY')).toBeCloseTo(174.0562, 4);
    expect(rateBetween(rates, 'EUR', 'USDT')).toBeCloseTo(1.06972, 5);
  });

  it('is 1 for the same one, known or not, and null for one that isn’t known', () => {
    expect(rateBetween(null, 'USDT', 'USDT')).toBe(1);
    expect(rateBetween(rates, 'XYZ', 'XYZ')).toBe(1);
    expect(rateBetween(rates, 'XYZ', 'USD')).toBeNull();
    expect(rateBetween(rates, 'USD', 'XYZ')).toBeNull();
    expect(rateBetween(rates, 'USD', 'constructor')).toBeNull();
    expect(rateBetween(null, 'EUR', 'USD')).toBeNull();
  });
});

describe('the rates as the gateway sends them', () => {
  it('are read back as sent', () => {
    expect(parseExchangeRates(JSON.parse(JSON.stringify(rates)))).toEqual(rates);
  });

  it('leave out what isn’t a currency’s worth', () => {
    const perDollar = { EUR: 0.9, JPY: 0, GBP: -1, CHF: '0.9', INR: null, 'a b': 2 };
    expect(parseExchangeRates({ time: 5, perDollar })).toEqual({
      time: 5,
      perDollar: { EUR: 0.9 },
    });
  });

  it('are none when they aren’t an answer', () => {
    for (const body of [null, 'x', [], {}, { time: 5 }, { time: 'x', perDollar: {} }]) {
      expect(parseExchangeRates(body)).toBeNull();
    }
    expect(parseExchangeRates({ time: 5, perDollar: [] })).toBeNull();
  });
});
