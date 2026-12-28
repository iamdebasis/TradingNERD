import type { ExchangeRates } from '@tradingnerd/core';
import { amount, getJson, isAsset, isObject, unexpected } from '../catalog/http.ts';

/** Coinbase's public API, no key: the host its pairs come from too (CoinbaseExchange). */
const COINBASE_URL = 'https://api.coinbase.com';

/** Rates this old are asked for again. */
const FRESH_MS = 10 * 60_000;
/** While Coinbase doesn't answer, the last ones are still given for this long. */
const KEPT_MS = 60 * 60_000;

export interface RatesServiceOptions {
  /** Another address than Coinbase's own (`COINBASE_REST_URL`; the tests'). */
  restUrl?: string | undefined;
  fetch?: typeof fetch;
  now?: () => number;
  /** Waits before asking again after a dropped connection (http.ts's by default). */
  retryDelaysMs?: readonly number[];
}

/**
 * What currencies are worth now, for a position whose account is in another currency than its
 * symbol (D9a; docs/SPEC.md §4.58): Coinbase's, 664 of them in one answer, every currency of
 * TradingView's list among them, within 0.1% of Kraken's pairs (measured 2026-12-28; the European
 * Central Bank's have no crypto or rouble, and one rate a day). Asked for only when the app asks,
 * once for everyone asking at the same time, and kept for ten minutes. The request carries nothing
 * of the user's: not the account, nor which currency it's in.
 */
export class RatesService {
  private readonly url: string;
  private readonly fetchFn: typeof fetch | undefined;
  private readonly now: () => number;
  private readonly retryDelaysMs: readonly number[] | undefined;
  private kept: ExchangeRates | null = null;
  private asking: Promise<ExchangeRates> | null = null;

  constructor({ restUrl, fetch, now, retryDelaysMs }: RatesServiceOptions = {}) {
    const base = (restUrl ?? COINBASE_URL).replace(/\/$/, '');
    this.url = `${base}/v2/exchange-rates?currency=USD`;
    this.fetchFn = fetch;
    this.now = now ?? Date.now;
    this.retryDelaysMs = retryDelaysMs;
  }

  /**
   * The rates, ten minutes old at most, an hour while Coinbase can't be reached; else its error.
   */
  async rates(): Promise<ExchangeRates> {
    if (this.kept && this.age(this.kept) < FRESH_MS) return this.kept;
    this.asking ??= this.ask().finally(() => {
      this.asking = null;
    });
    try {
      return await this.asking;
    } catch (error) {
      if (this.kept && this.age(this.kept) < KEPT_MS) return this.kept;
      throw error;
    }
  }

  private age(rates: ExchangeRates): number {
    return this.now() - rates.time;
  }

  private async ask(): Promise<ExchangeRates> {
    const time = this.now();
    const body = await getJson(this.url, 'Coinbase', {
      ...(this.fetchFn ? { fetch: this.fetchFn } : {}),
      ...(this.retryDelaysMs ? { retryDelaysMs: this.retryDelaysMs } : {}),
    });
    this.kept = { time, perDollar: parseCoinbaseRates(body) };
    return this.kept;
  }
}

/** `{ data: { currency: 'USD', rates: { EUR: '0.93…', … } } }`: how much of each a dollar buys. */
export function parseCoinbaseRates(body: unknown): Record<string, number> {
  const data = isObject(body) ? body.data : null;
  if (!isObject(data) || data.currency !== 'USD' || !isObject(data.rates)) {
    throw unexpected('Coinbase', 'exchange rates');
  }
  const perDollar: Record<string, number> = {};
  for (const [code, rate] of Object.entries(data.rates)) {
    const worth = amount(rate);
    if (isAsset(code) && worth > 0) perDollar[code] = worth;
  }
  if (Object.keys(perDollar).length === 0) throw unexpected('Coinbase', 'exchange rates');
  return perDollar;
}
