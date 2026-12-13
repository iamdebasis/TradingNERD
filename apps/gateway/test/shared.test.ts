import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  INSTRUMENTS_TTL_MS,
  type Instrument,
  InstrumentBook,
  RequestPacer,
} from '../src/exchanges/shared.ts';

const instrument = (ticker: string): Instrument => ({
  ticker,
  restId: ticker,
  streamId: ticker,
  base: ticker.slice(0, 3),
  quote: ticker.slice(3),
  tickSize: 0.0001,
});

describe('InstrumentBook', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('loads the pair list once, ahead of the first lookup when prepared', async () => {
    const load = vi.fn(async () => [instrument('XRPUSDT')]);
    const book = new InstrumentBook('Test', load);
    await book.prepare();
    expect(book.loaded('XRPUSDT')).toEqual(instrument('XRPUSDT'));
    expect(await book.get('XRPUSDT')).toEqual(instrument('XRPUSDT'));
    expect(load).toHaveBeenCalledTimes(1);
    await expect(book.get('NOPEUSDT')).rejects.toMatchObject({ code: 'unknown_symbol' });
  });

  it('answers from an aging list while it fetches a new one, so a lookup never waits on it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    let release: (list: Instrument[]) => void = () => {};
    const load = vi
      .fn<() => Promise<Instrument[]>>()
      .mockResolvedValueOnce([instrument('XRPUSDT')])
      .mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
    const book = new InstrumentBook('Test', load);
    await book.prepare();

    vi.setSystemTime(Date.now() + INSTRUMENTS_TTL_MS + 1);
    expect(await book.get('XRPUSDT')).toEqual(instrument('XRPUSDT')); // at once, from the old list
    expect(load).toHaveBeenCalledTimes(2);
    release([instrument('XRPUSDT'), instrument('LDOUSDT')]);
    await vi.waitFor(() => expect(book.loaded('LDOUSDT')).toBeDefined());
    expect(await book.get('LDOUSDT')).toEqual(instrument('LDOUSDT'));
  });

  it('tries again after a failed load', async () => {
    const load = vi
      .fn<() => Promise<Instrument[]>>()
      .mockRejectedValueOnce(new Error('unreachable'))
      .mockResolvedValueOnce([instrument('XRPUSDT')]);
    const book = new InstrumentBook('Test', load);
    await book.prepare(); // a failure here is quiet
    expect(await book.get('XRPUSDT')).toEqual(instrument('XRPUSDT'));
    expect(load).toHaveBeenCalledTimes(2);
  });
});

// On a fake clock, so each gap is the pacer's own. On the real one, anything that holds the thread
// between a request let go and its reading the clock (other test workers, a garbage collection)
// shortens the gap the test sees: 34 ms for 40 on the Mac's run of 13 December (docs/SPEC.md §9).
describe('RequestPacer', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('lets requests asked together go the given gap apart, in the order they asked', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] });
    const pacer = new RequestPacer(40);
    const start = Date.now();
    const went: [number, number][] = [];
    const all = Promise.all(
      [0, 1, 2].map(async (request) => {
        await pacer.wait();
        went.push([request, Date.now() - start]);
      }),
    );
    await vi.runAllTimersAsync();
    await all;
    expect(went).toEqual([
      [0, 0],
      [1, 40],
      [2, 80],
    ]);
  });

  it('lets a request go at once after a quiet spell, and one asked mid-gap waits out the rest of it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] });
    const pacer = new RequestPacer(40);
    const start = Date.now();
    const goesAt = async () => {
      const going = pacer.wait();
      await vi.runAllTimersAsync();
      await going;
      return Date.now() - start;
    };
    expect(await goesAt()).toBe(0);
    vi.advanceTimersByTime(100); // quiet for longer than the gap
    expect(await goesAt()).toBe(100);
    vi.advanceTimersByTime(15); // 15 ms into the next gap
    expect(await goesAt()).toBe(140);
  });
});
