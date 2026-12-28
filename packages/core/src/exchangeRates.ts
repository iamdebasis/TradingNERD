/**
 * What currencies are worth against each other now, for a Long or Short position whose account is
 * in another currency than its symbol (D9a; docs/SPEC.md §4.58): the answer of GET /api/rates.
 */
export interface ExchangeRates {
  /** When the provider was asked, in epoch ms. */
  time: number;
  /** How much of each currency one US dollar buys, by its code. */
  perDollar: Record<string, number>;
}

const CODE = /^[A-Z0-9]{2,20}$/;

/** What one unit of `from` is worth in `to`, or null when either isn't known. */
export function rateBetween(rates: ExchangeRates | null, from: string, to: string): number | null {
  if (from === to) return 1;
  const a = rates ? perDollar(rates, from) : null;
  const b = rates ? perDollar(rates, to) : null;
  return a === null || b === null ? null : b / a;
}

function perDollar(rates: ExchangeRates, code: string): number | null {
  if (code === 'USD') return 1;
  return Object.hasOwn(rates.perDollar, code) ? (rates.perDollar[code] as number) : null;
}

/**
 * The rates as sent, each one that isn't a currency's worth left out; null when it isn't an answer.
 */
export function parseExchangeRates(value: unknown): ExchangeRates | null {
  if (typeof value !== 'object' || value === null) return null;
  const { time, perDollar: sent } = value as Record<string, unknown>;
  if (typeof time !== 'number' || !Number.isFinite(time)) return null;
  if (typeof sent !== 'object' || sent === null || Array.isArray(sent)) return null;
  const rates: Record<string, number> = {};
  for (const [code, rate] of Object.entries(sent)) {
    if (CODE.test(code) && typeof rate === 'number' && Number.isFinite(rate) && rate > 0) {
      rates[code] = rate;
    }
  }
  return { time, perDollar: rates };
}
