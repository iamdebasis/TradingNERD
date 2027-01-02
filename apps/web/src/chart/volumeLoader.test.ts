import type { ProfileRange } from '@tradingnerd/chart';
import {
  type Bar,
  type BarsResponse,
  parseResolution,
  type Resolution,
  resolutionDurationMs,
  type SymbolInfo,
  UTC_CLOCK,
} from '@tradingnerd/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type MarketApi } from '../data/api';
import type { BarHandlers, LiveFeed } from '../data/GatewayConnection';
import { SETTLE_MS, VOLUME_RETRY_MS, VolumeLoader } from './volumeLoader';

const HOUR = 3_600;
const DAY = 24 * HOUR;
/** Friday 1 January 2027, 06:30 UTC: the chart's last day is trading. */
const TODAY = Date.UTC(2027, 0, 1) / 1000;
const NOW = TODAY + 6.5 * HOUR;

const INFO: SymbolInfo = {
  id: 'BINANCE:ETHUSDT',
  exchange: 'BINANCE',
  exchangeName: 'Binance',
  ticker: 'ETHUSDT',
  base: 'ETH',
  quote: 'USDT',
  description: 'ETH / TetherUS',
  type: 'spot',
  tickSize: 0.01,
  pricePrecision: 2,
  resolutions: ['1', '1D'],
  timezone: 'Etc/UTC',
  delayMs: 0,
  hasBook: true,
};

const secondsOf = (interval: string) =>
  (resolutionDurationMs(parseResolution(interval) as Resolution) as number) / 1000;

const bar = (time: number, volume = 1): Bar => ({
  time,
  open: 10,
  high: 12,
  low: 9,
  close: 11,
  volume,
});

/** A bar every so often from a time to now, a volume of 1 a second. */
const barsOf = (interval: string, from: number, to = NOW): Bar[] => {
  const step = secondsOf(interval);
  const bars: Bar[] = [];
  for (let time = from; time < to; time += step) bars.push(bar(time, Math.min(step, to - time)));
  return bars;
};

/** The exchange: each interval's bars from a time of its own on, by its name; none of the rest. */
function exchange(since: Record<string, number>) {
  const calls: string[] = [];
  const failing = { on: false };
  const gone: AbortSignal[] = [];
  const api: MarketApi = {
    resolveSymbol: async () => INFO,
    async getBars(_symbol, interval, to, countBack, signal): Promise<BarsResponse> {
      calls.push(`${interval} ${to === null ? 'now' : (to - TODAY) / DAY} ${countBack}`);
      if (signal) gone.push(signal);
      await Promise.resolve();
      if (failing.on) throw new ApiError('upstream_error', 'Not answering');
      const from = since[interval];
      if (from === undefined) throw new ApiError('unsupported_resolution', interval);
      // The page alone: the bars before `to`, as many as asked for, up to this moment.
      const step = secondsOf(interval);
      const now = Date.now() / 1000;
      const end = Math.min(to ?? now, now);
      const last = from + Math.ceil((end - from) / step) * step;
      const first = Math.max(from, last - countBack * step);
      return { bars: barsOf(interval, first, end), hasMore: first > from, fromListing: false };
    },
  };
  return { api, calls, failing, gone };
}

function fakeFeed() {
  const live = new Map<string, BarHandlers>();
  const feed: LiveFeed = {
    subscribeBars(_symbol, interval, handlers) {
      live.set(interval, handlers);
      return () => live.delete(interval);
    },
    subscribeBook: () => () => {},
  };
  return { feed, live };
}

const LONG_AGO = TODAY - 2_000 * DAY;
const EVERY = Object.fromEntries(
  ['1S', '1', '5', '15', '30', '60', '240', '1D'].map((name) => [name, LONG_AGO]),
);

function make(since: Record<string, number> = EVERY, chart = '1D') {
  const { api, calls, failing, gone } = exchange(since);
  const { feed, live } = fakeFeed();
  let changes = 0;
  const loader = new VolumeLoader({
    api,
    feed,
    info: INFO,
    resolution: parseResolution(chart) as Resolution,
    clock: UTC_CLOCK,
    hours: 'regular',
    onChange: () => changes++,
    now: Date.now,
  });
  return { loader, calls, failing, gone, live, changes: () => changes };
}

/** A stretch of a daily chart: whole days before today, up to another, or today's. */
const days = (from: number, last = 0, id = 'p'): ProfileRange => ({
  id,
  from: TODAY - from * DAY,
  last: TODAY - last * DAY,
  live: last === 0,
  own: () => barsOf('1D', TODAY - from * DAY, last === 0 ? NOW : TODAY - (last - 1) * DAY),
});

/** Lets the loads under way run their course. */
const settle = () => vi.advanceTimersByTimeAsync(0);

describe('the volume profiles’ bars (docs/SPEC.md §6.38)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW * 1000);
  });
  afterEach(() => vi.useRealTimers());

  it('are the interval’s TradingView would take, every one of the stretch and no other', async () => {
    const { loader, calls, live, changes } = make();
    loader.want([days(10, 8)]);
    expect(loader.bars('p')).toBeNull();
    await settle();
    // Three whole days: 4,320 minutes, two more asked for to be sure of the first.
    expect(calls).toEqual(['1 -7 4322']);
    const { bars } = loader.bars('p') ?? {};
    expect(bars).toHaveLength(3 * 24 * 60);
    expect(bars?.[0]?.time).toBe(TODAY - 10 * DAY);
    expect(bars?.at(-1)?.time).toBe(TODAY - 7 * DAY - 60);
    expect(changes()).toBe(1);
    // It's over: nothing to follow.
    expect(live.size).toBe(0);
  });

  it('are longer ones for a longer stretch, and the chart’s own for the longest', async () => {
    const { loader, calls } = make();
    loader.want([days(100, 1, 'a'), days(1_500, 1, 'b')]);
    await settle();
    expect(calls).toEqual(['30 0 4802']);
    expect(loader.bars('a')?.bars).toHaveLength(4_800);
    // The engine has those at hand.
    expect(loader.bars('b')).toMatchObject({ bars: null });
  });

  it('are live while the last bar is in the stretch, one subscription for all of an interval', async () => {
    const { loader, live, changes } = make();
    loader.want([days(2, 0, 'a'), days(1, 0, 'b')]);
    await settle();
    expect([...live.keys()]).toEqual(['1']);
    const a = loader.bars('a');
    expect(a?.bars).toHaveLength(2 * 1_440 + 390);
    const before = changes();
    // The next minute opens, then trades on.
    live.get('1')?.onBar(bar(NOW, 5), false);
    live.get('1')?.onBar(bar(NOW, 7), false);
    expect(loader.bars('a')?.bars?.at(-1)).toMatchObject({ time: NOW, volume: 7 });
    expect(loader.bars('b')?.bars?.at(-1)).toMatchObject({ time: NOW, volume: 7 });
    expect(changes()).toBe(before + 2);
    expect(loader.bars('a')?.version).toBe((a?.version ?? 0) + 2);
    // Neither changed a bar before the last: the developing lines so far stand.
    expect(loader.bars('a')?.history).toBe(a?.history);
    loader.want([days(1, 0, 'b')]);
    expect(live.size).toBe(1);
    loader.want([]);
    expect(live.size).toBe(0);
  });

  it('change where the exchange corrects an older one', async () => {
    const { loader, live } = make();
    loader.want([days(1)]);
    await settle();
    const { history } = loader.bars('p') ?? {};
    live.get('1')?.onBar(bar(TODAY, 900), true);
    expect(loader.bars('p')?.bars?.find(({ time }) => time === TODAY)?.volume).toBe(900);
    expect(loader.bars('p')?.history).toBe((history ?? 0) + 1);
  });

  it('are the next interval’s where the exchange doesn’t keep the first one’s that far back', async () => {
    // As Kraken: the last 720 of each.
    const kept = (interval: string) => NOW - 720 * secondsOf(interval);
    const kraken = Object.fromEntries(
      ['1', '5', '15', '30', '60', '240', '1D'].map((name) => [name, kept(name)]),
    );
    const { loader, calls } = make(kraken);
    loader.want([days(3)]);
    await settle();
    // Three days and a bit: minutes go back 12 hours, 5 minutes 2.5 days, 15 minutes 7.5.
    expect(calls.map((call) => call.split(' ')[0])).toEqual(['1', '5', '15']);
    expect(loader.bars('p')?.bars?.[0]?.time).toBe(TODAY - 3 * DAY);
  });

  it('never leave out whole days, where the shorter ones start as a later one opens', async () => {
    const { loader, calls } = make({ ...EVERY, '1': TODAY - DAY });
    loader.want([days(3)]);
    await settle();
    expect(calls.map((call) => call.split(' ')[0])).toEqual(['1', '5']);
    expect(loader.bars('p')?.bars?.[0]?.time).toBe(TODAY - 3 * DAY);
  });

  it('never leave out a part of the first day, where the shorter ones start in its middle', async () => {
    // Today alone, its minutes from 02:00 on.
    const late = TODAY + 2 * HOUR;
    const { loader } = make({ ...EVERY, '1': late });
    const today = { ...days(0), own: () => [bar(TODAY, 6.5 * HOUR)] };
    loader.want([today]);
    await settle();
    expect(loader.bars('p')?.bars?.[0]).toMatchObject({ time: TODAY, volume: 300 });
    // A coin listed at 02:00: that is the whole of its day.
    const listed = make({ ...EVERY, '1': late });
    listed.loader.want([{ ...today, own: () => [bar(TODAY, 4.5 * HOUR)] }]);
    await settle();
    expect(listed.loader.bars('p')?.bars?.[0]).toMatchObject({ time: late, volume: 60 });
  });

  it('have a quiet start: bars before the stretch show the exchange keeps them that far back', async () => {
    // A stock's minutes: none in its first three, and its day's volume has more in it than theirs.
    const { api, calls } = exchange(EVERY);
    const quiet: MarketApi = {
      ...api,
      getBars: async (symbol, interval, to, count, signal) => {
        const page = await api.getBars(symbol, interval, to, count, signal);
        const from = TODAY - 2 * DAY;
        const open = ({ time }: Bar) => time < from || time >= from + 180;
        return { ...page, bars: page.bars.filter(open) };
      },
    };
    const loader = new VolumeLoader({
      api: quiet,
      feed: fakeFeed().feed,
      info: INFO,
      resolution: parseResolution('1D') as Resolution,
      clock: UTC_CLOCK,
      hours: 'regular',
      onChange: () => {},
    });
    loader.want([{ ...days(2, 1), own: () => [bar(TODAY - 2 * DAY, 2.2 * DAY)] }]);
    await settle();
    expect(calls.map((call) => call.split(' ')[0])).toEqual(['1']);
    expect(loader.bars('p')?.bars?.[0]?.time).toBe(TODAY - 2 * DAY + 180);
  });

  it('pass over an interval the exchange hasn’t got', async () => {
    const { '1S': _, ...noSeconds } = EVERY;
    const { loader, calls } = make(noSeconds, '5');
    const five: ProfileRange = {
      id: 'p',
      from: TODAY,
      last: TODAY,
      live: false,
      own: () => barsOf('5', TODAY, TODAY + 300),
    };
    loader.want([five]);
    await settle();
    expect(calls.map((call) => call.split(' ')[0])).toEqual(['1S', '1']);
    expect(loader.bars('p')?.bars).toHaveLength(5);
  });

  it('page on until the stretch’s first, when a page gives fewer than asked', async () => {
    const { api, calls } = exchange(EVERY);
    const short: MarketApi = {
      ...api,
      getBars: (symbol, interval, to, count, signal) =>
        api.getBars(symbol, interval, to, Math.min(count, 1_000), signal),
    };
    const { feed } = fakeFeed();
    const loader = new VolumeLoader({
      api: short,
      feed,
      info: INFO,
      resolution: parseResolution('1D') as Resolution,
      clock: UTC_CLOCK,
      hours: 'regular',
      onChange: () => {},
    });
    loader.want([days(3, 2)]);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(3);
    const bars = loader.bars('p')?.bars ?? [];
    expect(bars).toHaveLength(2_880);
    expect(new Set(bars.map(({ time }) => time)).size).toBe(2_880);
  });

  it('are cut from those there are as the stretch shrinks, and asked for once it has settled as it grows', async () => {
    const { loader, calls } = make();
    loader.want([days(10, 8)]);
    await settle();
    expect(calls).toHaveLength(1);
    loader.want([days(9, 8)]);
    expect(loader.bars('p')?.bars).toHaveLength(2 * 1_440);
    loader.want([days(10, 8)]);
    expect(loader.bars('p')?.bars).toHaveLength(3 * 1_440);
    await vi.advanceTimersByTimeAsync(SETTLE_MS * 2);
    expect(calls).toHaveLength(1);
    // Two days more, a day at a time: none are shown that aren't all there.
    loader.want([days(11, 8)]);
    expect(loader.bars('p')).toBeNull();
    await vi.advanceTimersByTimeAsync(SETTLE_MS - 1);
    loader.want([days(12, 8)]);
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    expect(calls.slice(1)).toEqual(['5 -7 1442']);
    expect(loader.bars('p')?.bars).toHaveLength(5 * 288);
  });

  it('take a finer interval once a shorter stretch has one, showing those there are meanwhile', async () => {
    const { loader, calls } = make();
    loader.want([days(12, 8)]);
    await settle();
    loader.want([days(10, 8)]);
    expect(loader.bars('p')?.bars).toHaveLength(3 * 288);
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    expect(calls.at(-1)).toBe('1 -7 4322');
    expect(loader.bars('p')?.bars).toHaveLength(3 * 1_440);
  });

  it('are tried again after a failure, and never once they’re not wanted', async () => {
    const { loader, calls, failing } = make();
    failing.on = true;
    loader.want([days(2, 1)]);
    await settle();
    expect(loader.bars('p')).toBeNull();
    failing.on = false;
    await vi.advanceTimersByTimeAsync(VOLUME_RETRY_MS);
    expect(calls).toHaveLength(2);
    expect(loader.bars('p')?.bars).toHaveLength(2_880);
    failing.on = true;
    loader.want([days(5, 4, 'q')]);
    await settle();
    loader.want([]);
    await vi.advanceTimersByTimeAsync(VOLUME_RETRY_MS * 3);
    expect(calls).toHaveLength(3);
  });

  it('are let go with the drawing, its load called off', async () => {
    const { loader, gone, changes } = make();
    loader.want([days(2, 1)]);
    loader.want([]);
    await settle();
    expect(gone[0]?.aborted).toBe(true);
    expect(changes()).toBe(0);
    loader.want([days(2, 1)]);
    loader.dispose();
    await settle();
    expect(changes()).toBe(0);
    loader.want([days(2, 1)]);
    expect(loader.bars('p')).toBeNull();
  });

  /** The last minutes of a profile's bars, as the time since NOW and their volume. */
  const lastBars = (loader: VolumeLoader, count: number, id = 'p') =>
    loader
      .bars(id)
      ?.bars?.slice(-count)
      .map(({ time, volume }) => [time - NOW, volume]);

  it('are whole where a minute ended while they loaded: asked for again as the live ones begin', async () => {
    const { loader, calls, live } = make();
    vi.setSystemTime((NOW + 30) * 1000);
    loader.want([days(1)]);
    await settle();
    expect(lastBars(loader, 1)).toEqual([[0, 30]]);
    // Live 40 s on: the answer's last minute had gone on for half of it.
    vi.setSystemTime((NOW + 70) * 1000);
    live.get('1')?.onState('live');
    await settle();
    expect(calls).toHaveLength(2);
    expect(lastBars(loader, 3)).toEqual([
      [-60, 60],
      [0, 60],
      [60, 10],
    ]);
    // Another profile on the same live minutes: what it missed itself is asked for too.
    loader.want([days(1), days(1, 0, 'q')]);
    await settle();
    await vi.advanceTimersByTimeAsync(VOLUME_RETRY_MS);
    expect(calls).toHaveLength(4);
    expect(lastBars(loader, 1, 'q')).toEqual([[60, 15]]);
  });

  it('are made up after a break: what traded while the line was down', async () => {
    const { loader, calls, live } = make();
    loader.want([days(1)]);
    await settle();
    const handlers = live.get('1');
    handlers?.onState('reconnecting');
    vi.setSystemTime((NOW + 600) * 1000);
    handlers?.onState('live');
    await settle();
    expect(calls).toHaveLength(2);
    // Ten minutes more, and no bar twice.
    const times = loader.bars('p')?.bars?.map(({ time }) => time) ?? [];
    expect(times).toHaveLength(24 * 60 + 6.5 * 60 + 10);
    expect(new Set(times).size).toBe(times.length);
  });

  it('are made up after a break too soon for it, and after an answer that never came', async () => {
    const { loader, calls, failing, live } = make();
    loader.want([days(1)]);
    await settle();
    const handlers = live.get('1');
    handlers?.onState('live');
    await settle();
    expect(calls).toHaveLength(2);
    // Off and on again at once: its turn comes 5 s after the last.
    vi.setSystemTime((NOW + 2) * 1000);
    handlers?.onState('reconnecting');
    handlers?.onState('live');
    await settle();
    expect(calls).toHaveLength(2);
    failing.on = true;
    await vi.advanceTimersByTimeAsync(VOLUME_RETRY_MS);
    expect(calls).toHaveLength(3);
    failing.on = false;
    expect(lastBars(loader, 1)).toEqual([[-60, 60]]);
    await vi.advanceTimersByTimeAsync(VOLUME_RETRY_MS);
    expect(calls).toHaveLength(4);
    expect(lastBars(loader, 2)).toEqual([
      [-60, 60],
      [0, 10],
    ]);
    // In: nothing more is asked for.
    await vi.advanceTimersByTimeAsync(10 * VOLUME_RETRY_MS);
    expect(calls).toHaveLength(4);
  });

  it('keep what was heard while an answer was on its way', async () => {
    const { loader, live } = make();
    vi.setSystemTime((NOW + 30) * 1000);
    loader.want([days(1)]);
    await settle();
    const handlers = live.get('1');
    handlers?.onState('live');
    // The answer has half of this minute; by the time it's here the minute is over.
    handlers?.onBar(bar(NOW, 60), false);
    handlers?.onBar(bar(NOW + 60, 5), false);
    await settle();
    expect(lastBars(loader, 3)).toEqual([
      [-60, 60],
      [0, 60],
      [60, 5],
    ]);
  });

  it('are made up too when a bar comes that isn’t the next one', async () => {
    const { loader, calls, live } = make();
    loader.want([days(1)]);
    await settle();
    live.get('1')?.onBar(bar(NOW + 300, 3), false);
    await settle();
    expect(calls).toHaveLength(2);
    expect(loader.bars('p')?.bars?.at(-1)).toMatchObject({ time: NOW + 300, volume: 3 });
    // Minutes without a trade would ask again and again: once in a while is enough.
    live.get('1')?.onBar(bar(NOW + 900, 3), false);
    await settle();
    expect(calls).toHaveLength(2);
  });
});
