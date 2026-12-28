import { ACCOUNT_CURRENCIES, rateBetween } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { RatesService } from '../../src/rates/RatesService.ts';

// Talks to Coinbase. Skipped unless LIVE=1 (`pnpm test:live`).
const LIVE = process.env.LIVE === '1';

describe.runIf(LIVE)("Coinbase's exchange rates (live)", () => {
  it('have every currency a position’s account can be in', async () => {
    const rates = await new RatesService().rates();
    const missing = ACCOUNT_CURRENCIES.filter((code) => rateBetween(rates, code, 'USD') === null);
    expect(missing).toEqual([]);
    // Dollars per euro, pound and tether, each roughly what it has been for years.
    expect(rateBetween(rates, 'EUR', 'USD')).toBeGreaterThan(0.8);
    expect(rateBetween(rates, 'EUR', 'USD')).toBeLessThan(1.6);
    expect(rateBetween(rates, 'USDT', 'USD')).toBeCloseTo(1, 1);
    expect(rateBetween(rates, 'BTC', 'USD')).toBeGreaterThan(1_000);
  });
});
