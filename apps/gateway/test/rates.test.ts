import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { MarketError } from '../src/market/types.ts';
import { parseCoinbaseRates, RatesService } from '../src/rates/RatesService.ts';
import { registerRatesRoutes } from '../src/routes/rates.ts';

const MINUTE = 60_000;

/** Coinbase's answer as it sends it, each rate a decimal string. */
const answer = (rates: Record<string, unknown> = { EUR: '0.9357502776758823', USD: '1.0' }) => ({
  data: { currency: 'USD', rates },
});

/** A stand-in for Coinbase: counts what it's asked, and can stop answering. */
function fakeCoinbase() {
  const asked: { url: string; init: RequestInit | undefined }[] = [];
  const state = { body: answer() as unknown, status: 200, dead: false };
  const fetchFn = (async (url: string, init?: RequestInit) => {
    asked.push({ url, init });
    if (state.dead) throw new TypeError('fetch failed');
    return new Response(JSON.stringify(state.body), { status: state.status });
  }) as unknown as typeof fetch;
  return { asked, state, fetch: fetchFn };
}

function service(options: { restUrl?: string } = {}) {
  const coinbase = fakeCoinbase();
  const clock = { now: 1_000_000_000_000 };
  const rates = new RatesService({
    ...options,
    fetch: coinbase.fetch,
    now: () => clock.now,
    retryDelaysMs: [],
  });
  return { coinbase, clock, rates };
}

describe('RatesService', () => {
  it("asks Coinbase for every currency's worth in dollars, and says when", async () => {
    const { coinbase, rates } = service();
    expect(await rates.rates()).toEqual({
      time: 1_000_000_000_000,
      perDollar: { EUR: 0.9357502776758823, USD: 1 },
    });
    expect(coinbase.asked.map(({ url }) => url)).toEqual([
      'https://api.coinbase.com/v2/exchange-rates?currency=USD',
    ]);
  });

  it('sends nothing with the request but its timeout', async () => {
    const { coinbase, rates } = service();
    await rates.rates();
    expect(Object.keys(coinbase.asked[0]?.init ?? {})).toEqual(['signal']);
  });

  it('asks another address when it is given one', async () => {
    const { coinbase, rates } = service({ restUrl: 'http://127.0.0.1:9/' });
    await rates.rates();
    expect(coinbase.asked[0]?.url).toBe('http://127.0.0.1:9/v2/exchange-rates?currency=USD');
  });

  it('asks once for everyone asking at the same time, and again only after ten minutes', async () => {
    const { coinbase, clock, rates } = service();
    await Promise.all([rates.rates(), rates.rates(), rates.rates()]);
    expect(coinbase.asked).toHaveLength(1);
    clock.now += 10 * MINUTE - 1;
    await rates.rates();
    expect(coinbase.asked).toHaveLength(1);
    clock.now += 1;
    coinbase.state.body = answer({ EUR: '0.9' });
    expect((await rates.rates()).perDollar).toEqual({ EUR: 0.9 });
    expect(coinbase.asked).toHaveLength(2);
  });

  it('gives the last rates for an hour while Coinbase does not answer, then its error', async () => {
    const { coinbase, clock, rates } = service();
    const first = await rates.rates();
    coinbase.state.dead = true;
    clock.now += 60 * MINUTE - 1;
    expect(await rates.rates()).toEqual(first);
    expect(coinbase.asked).toHaveLength(2);
    clock.now += 1;
    await expect(rates.rates()).rejects.toThrow('Coinbase is unreachable');
    // It's asked again the next time, not left on its error.
    coinbase.state.dead = false;
    expect((await rates.rates()).time).toBe(clock.now);
  });

  it('fails rather than guess when Coinbase refuses or sends something else', async () => {
    const refused = service();
    refused.coinbase.state.status = 429;
    await expect(refused.rates.rates()).rejects.toMatchObject({ code: 'rate_limited' });
    const other = service();
    other.coinbase.state.body = { data: { currency: 'EUR', rates: { USD: '1.07' } } };
    await expect(other.rates.rates()).rejects.toMatchObject({ code: 'upstream_error' });
  });
});

describe('parseCoinbaseRates', () => {
  it('keeps the rates that are amounts and leaves the rest out', () => {
    const rates = { EUR: '0.93', JPY: 162.87, 'A-B': '1', XXX: '0', YYY: 'none', ZZZ: null };
    expect(parseCoinbaseRates(answer(rates))).toEqual({ EUR: 0.93, JPY: 162.87 });
  });

  it('takes an answer with no rate in it for none', () => {
    for (const body of [null, [], {}, { data: {} }, answer({}), answer({ XXX: '0' })]) {
      expect(() => parseCoinbaseRates(body)).toThrow(MarketError);
    }
  });
});

describe('GET /api/rates', () => {
  let app: FastifyInstance | null = null;
  afterEach(async () => {
    await app?.close();
    app = null;
  });

  it('serves the rates', async () => {
    const { rates } = service();
    app = Fastify();
    registerRatesRoutes(app, rates);
    const response = await app.inject('/api/rates');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      time: 1_000_000_000_000,
      perDollar: { EUR: 0.9357502776758823, USD: 1 },
    });
  });
});
