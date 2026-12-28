import { type ExchangeRates, newDrawing } from '@tradingnerd/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { needsRate, RATES_EVERY_MS, RATES_KEPT_MS, RATES_RETRY_MS, RatesStore } from './ratesStore';

let now = 0;
let asked = 0;
let fails = false;
let waiting: { run: () => void; ms: number }[] = [];

const api = {
  load: async (): Promise<ExchangeRates> => {
    asked++;
    if (fails) throw new Error('The local gateway is not reachable');
    return { time: now, perDollar: { EUR: 0.85 + asked / 1000 } };
  },
};
const schedule = (run: () => void, ms: number) => {
  const task = { run, ms };
  waiting.push(task);
  return () => {
    waiting = waiting.filter((item) => item !== task);
  };
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
/** Moves the clock to the one task waiting, and runs it. */
const next = async () => {
  const [task] = waiting.splice(0);
  if (!task) throw new Error('Nothing waits');
  now += task.ms;
  task.run();
  await settle();
};

it('a position in another currency than its symbol’s needs a rate, and nothing else does', () => {
  const points = Array.from({ length: 4 }, (_, i) => ({ time: 60 * i, price: 10 + i }));
  const position = newDrawing('p', 'long-position', points);
  expect(needsRate(position, 'USDT')).toBe(false);
  position.style.position.currency = 'USDT';
  expect([needsRate(position, 'USDT'), needsRate(position, 'USD')]).toEqual([false, true]);
  const line = newDrawing('l', 'trend-line', points.slice(0, 2));
  line.style.position.currency = 'EUR';
  expect(needsRate(line, 'USD')).toBe(false);
});

describe('the exchange rates', () => {
  beforeEach(() => {
    now = 1_000_000;
    asked = 0;
    fails = false;
    waiting = [];
  });

  it('are asked for only once something needs them, whoever needs them first', async () => {
    const store = new RatesStore(api, schedule, () => now);
    store.want('chart', false);
    await settle();
    expect([asked, store.get()]).toEqual([0, null]);
    let told = 0;
    store.subscribe(() => told++);
    store.want('chart', true);
    store.want('alerts', true);
    store.want('chart', true);
    await settle();
    expect([asked, told, store.get()?.perDollar.EUR]).toEqual([1, 1, 0.851]);
  });

  it('are asked for again every ten minutes while they’re needed, and no longer', async () => {
    const store = new RatesStore(api, schedule, () => now);
    store.want('chart', true);
    store.want('alerts', true);
    await settle();
    expect(waiting.map((task) => task.ms)).toEqual([RATES_EVERY_MS]);
    await next();
    expect(asked).toBe(2);
    store.want('chart', false);
    expect(waiting).toHaveLength(1);
    store.want('alerts', false);
    expect(waiting).toHaveLength(0);
    // Needed again soon after: those it has are used, and renewed when they're ten minutes old.
    now += 60_000;
    store.want('chart', true);
    await settle();
    expect(asked).toBe(2);
    expect(waiting.map((task) => task.ms)).toEqual([RATES_EVERY_MS - 60_000]);
    store.want('chart', false);
    now += RATES_EVERY_MS;
    store.want('chart', true);
    await settle();
    expect(asked).toBe(3);
  });

  it('are asked for sooner after a failure, the last ones kept for an hour and no longer', async () => {
    const store = new RatesStore(api, schedule, () => now);
    store.want('chart', true);
    await settle();
    const got = now;
    fails = true;
    await next();
    expect(waiting.map((task) => task.ms)).toEqual([RATES_RETRY_MS]);
    while (now + RATES_RETRY_MS - got < RATES_KEPT_MS) await next();
    expect(store.get()?.time).toBe(got);
    await next();
    expect([now - got >= RATES_KEPT_MS, store.get()]).toEqual([true, null]);
    fails = false;
    await next();
    expect(store.get()?.time).toBe(now);
    expect(waiting.map((task) => task.ms)).toEqual([RATES_EVERY_MS]);
  });

  it('aren’t asked for again when nothing needs them by the time they come', async () => {
    const store = new RatesStore(api, schedule, () => now);
    store.want('chart', true);
    store.want('chart', false);
    await settle();
    expect([asked, waiting.length]).toEqual([1, 0]);
  });

  it('are asked for once more, not twice, when they’re let go of and needed again meanwhile', async () => {
    const store = new RatesStore(api, schedule, () => now);
    store.want('chart', true);
    store.want('chart', false);
    store.want('chart', true);
    await settle();
    expect([asked, waiting.length]).toEqual([1, 1]);
  });
});
