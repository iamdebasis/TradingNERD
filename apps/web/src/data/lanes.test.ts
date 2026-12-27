import { describe, expect, it } from 'vitest';
import { type Lane, RequestLanes } from './lanes';

/** Requests in lanes that answer when told, and which of them are under way. */
function bench() {
  const lanes = new RequestLanes();
  const under = new Set<string>();
  const answers = new Map<string, { ok: () => void; fail: (error: Error) => void }>();
  const ask = (lane: Lane, name: string, exchange = '', signal?: AbortSignal) =>
    lanes.run(
      lane,
      exchange,
      signal,
      () =>
        new Promise<string>((resolve, reject) => {
          under.add(name);
          const end = (then: () => void) => {
            under.delete(name);
            then();
          };
          answers.set(name, {
            ok: () => end(() => resolve(name)),
            fail: (error) => end(() => reject(error)),
          });
        }),
    );
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  const answer = async (name: string) => {
    answers.get(name)?.ok();
    await settle();
  };
  return { ask, answer, answers, settle, under: () => [...under] };
}

describe('the lanes of the requests that ask exchanges', () => {
  it('leave one of a browser’s six connections free, whatever is asked for', async () => {
    const { ask, settle, under } = bench();
    for (let i = 0; i < 8; i++) {
      void ask('chart', `chart ${i}`);
      void ask('background', `context ${i}`);
      void ask('lookup', `row ${i}`, `EXCHANGE${i}`);
    }
    await settle();
    expect(under()).toEqual(['chart 0', 'chart 1', 'chart 2', 'chart 3', 'chart 4']);
  });

  it('keep a place for the chart among the scripts’ requests, the alerts’ and the rows’', async () => {
    const { ask, answer, settle, under } = bench();
    for (let i = 0; i < 6; i++) void ask('background', `context ${i}`);
    void ask('lookup', 'row', 'OKX');
    await settle();
    expect(under()).toEqual(['context 0', 'context 1', 'context 2', 'context 3']);
    void ask('chart', 'chart');
    await settle();
    expect(under()).toContain('chart');
    // Room behind the chart goes to the scripts before the rows.
    await answer('context 1');
    expect(under()).toEqual(['context 0', 'context 2', 'context 3', 'chart', 'context 4']);
  });

  it('look a watchlist’s rows up one at a time per exchange, three in all', async () => {
    const { ask, answer, settle, under } = bench();
    for (const name of ['BTC', 'ETH', 'XRP']) void ask('lookup', `BINANCE:${name}`, 'BINANCE');
    for (const name of ['BTC', 'ETH']) void ask('lookup', `OKX:${name}`, 'OKX');
    void ask('lookup', 'KRAKEN:BTC', 'KRAKEN');
    void ask('lookup', 'BYBIT:BTC', 'BYBIT');
    await settle();
    expect(under()).toEqual(['BINANCE:BTC', 'OKX:BTC', 'KRAKEN:BTC']);
    // Binance never answers: the others' rows go on.
    await answer('OKX:BTC');
    expect(under()).toEqual(['BINANCE:BTC', 'KRAKEN:BTC', 'OKX:ETH']);
    await answer('OKX:ETH');
    await answer('KRAKEN:BTC');
    expect(under()).toEqual(['BINANCE:BTC', 'BYBIT:BTC']);
    await answer('BYBIT:BTC');
    await answer('BINANCE:BTC');
    expect(under()).toEqual(['BINANCE:ETH']);
  });

  it('give what was asked, and make room after a failure as after an answer', async () => {
    const { ask, answer, answers, settle, under } = bench();
    const first = ask('lookup', 'first', 'OKX');
    const second = ask('lookup', 'second', 'OKX');
    await settle();
    answers.get('first')?.fail(new Error('unreachable'));
    await expect(first).rejects.toThrow('unreachable');
    await settle();
    expect(under()).toEqual(['second']);
    await answer('second');
    await expect(second).resolves.toBe('second');
  });

  it('never send one given up while it waited', async () => {
    const { ask, answer, answers, settle, under } = bench();
    const abort = new AbortController();
    void ask('lookup', 'first', 'OKX');
    const second = ask('lookup', 'second', 'OKX', abort.signal);
    void ask('lookup', 'third', 'OKX');
    await settle();
    abort.abort();
    await expect(second).rejects.toMatchObject({ name: 'AbortError' });
    await expect(ask('chart', 'late', '', abort.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    await answer('first');
    expect(under()).toEqual(['third']);
    expect(answers.has('second')).toBe(false);
  });
});
