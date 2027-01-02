import type { ProfileBars, ProfileFeed, ProfileRange } from '@tradingnerd/chart';
import {
  type Bar,
  type BarClock,
  countBars,
  parseResolution,
  profileIntervals,
  type Resolution,
  type SessionHours,
  type SymbolInfo,
} from '@tradingnerd/core';
import { ApiError, type MarketApi } from '../data/api';
import type { LiveFeed } from '../data/GatewayConnection';

/**
 * The bars the volume profiles on a chart are worked out from (docs/SPEC.md §6.38, D9c): for each
 * one's stretch of the chart, those of a shorter interval, from the same exchange by the gateway,
 * and kept live while the stretch has the chart's last bar in it. One loader a symbol and interval.
 */

/** Bars a page, at most: the gateway's most (MAX_COUNT_BACK). */
const PAGE_BARS = 5_000;
/** A stretch that changes again sooner, as an end of it is dragged, isn't asked for. */
export const SETTLE_MS = 150;
/** After a failed load, it's tried again after this long. */
export const VOLUME_RETRY_MS = 5_000;

export interface VolumeLoaderOptions {
  api: MarketApi;
  feed: LiveFeed;
  info: SymbolInfo;
  /** The chart's interval, its clock, and its session's hours on intraday bars. */
  resolution: Resolution;
  clock: BarClock;
  hours: SessionHours;
  /** Some profile's bars came in, or changed. */
  onChange: () => void;
  now?: () => number;
}

/** Bars of one interval from a time on, up to another or live: what a stretch is cut from. */
interface Pool {
  /** Null: the chart's own, which the chart has. */
  interval: string | null;
  from: number;
  /** Where they end, seconds, exclusive; null while they're live. */
  to: number | null;
  bars: Bar[];
}

interface Entry {
  range: ProfileRange;
  pool: Pool | null;
  /** The stretch of the pool its range is, as last cut. */
  cut: { key: string; bars: readonly Bar[] } | null;
  version: number;
  history: number;
  /** Its load under way, and the next one waiting. */
  abort: AbortController | null;
  timer: ReturnType<typeof setTimeout> | undefined;
}

/** An interval's live bars, shared by the profiles that are worked out from it. */
interface Live {
  stop: () => void;
  entries: Set<Entry>;
  /** What may have been missed: the bars from this time on, seconds; null when nothing was. */
  missedFrom: number | null;
  /** When it was last asked for, ms, and the next asking, waiting for its turn. */
  refilledAt: number;
  timer: ReturnType<typeof setTimeout> | undefined;
  /** The live bars heard since it was asked for, by time; null while it isn't. */
  heard: Map<number, Bar> | null;
}

export class VolumeLoader implements ProfileFeed {
  private readonly options: VolumeLoaderOptions;
  private readonly now: () => number;
  private readonly entries = new Map<string, Entry>();
  private readonly live = new Map<string, Live>();
  private disposed = false;

  constructor(options: VolumeLoaderOptions) {
    this.options = options;
    this.now = options.now ?? Date.now;
  }

  want(ranges: readonly ProfileRange[]): void {
    if (this.disposed) return;
    const wanted = new Set(ranges.map(({ id }) => id));
    for (const [id, entry] of this.entries) {
      if (wanted.has(id)) continue;
      this.letGo(entry);
      this.entries.delete(id);
    }
    for (const range of ranges) {
      const entry = this.entries.get(range.id);
      if (!entry) {
        const made = this.entry(range);
        this.entries.set(range.id, made);
        this.load(made);
        continue;
      }
      entry.range = range;
      if (this.covers(entry)) {
        // A load for where it was before isn't needed any more.
        this.cancel(entry);
        continue;
      }
      // Its bars are another stretch's until the new ones are in: none are shown.
      if (entry.pool && !this.holds(entry.pool, range)) this.drop(entry);
      this.cancel(entry);
      entry.timer = setTimeout(() => this.load(entry), SETTLE_MS);
    }
  }

  bars(id: string): ProfileBars | null {
    const entry = this.entries.get(id);
    const { pool, version, history } = entry ?? {};
    if (!entry || !pool || version === undefined || history === undefined) return null;
    return { bars: pool.interval === null ? null : this.cut(entry, pool), version, history };
  }

  dispose(): void {
    this.disposed = true;
    for (const entry of this.entries.values()) this.letGo(entry);
    this.entries.clear();
  }

  private entry(range: ProfileRange): Entry {
    return {
      range,
      pool: null,
      cut: null,
      version: 0,
      history: 0,
      abort: null,
      timer: undefined,
    };
  }

  private cancel(entry: Entry): void {
    clearTimeout(entry.timer);
    entry.timer = undefined;
    entry.abort?.abort();
    entry.abort = null;
  }

  private letGo(entry: Entry): void {
    this.cancel(entry);
    this.drop(entry);
  }

  /** An entry's bars go, and its place among their live ones. */
  private drop(entry: Entry): void {
    const interval = entry.pool?.interval;
    entry.pool = null;
    entry.cut = null;
    const live = interval ? this.live.get(interval) : undefined;
    if (!interval || !live?.entries.delete(entry) || live.entries.size > 0) return;
    live.stop();
    clearTimeout(live.timer);
    this.live.delete(interval);
  }

  /** A stretch's first moment and its last, ms: a live one's is now. */
  private span({ from, last, live }: ProfileRange): [number, number] {
    const { clock, resolution } = this.options;
    const start = from * 1000;
    if (resolution.unit === 'tick') return [start, last * 1000];
    const end = clock.close(resolution, last * 1000);
    return [start, live ? Math.min(end, Math.max(start + 1, this.now())) : end];
  }

  /** The intervals to try for a stretch, the best first (core's `profileIntervals`). */
  private intervals(range: ProfileRange): (string | null)[] {
    const { clock, resolution } = this.options;
    return profileIntervals(resolution, clock, ...this.span(range));
  }

  /** What's loaded has a stretch's every bar, of whatever interval. */
  private holds(pool: Pool, range: ProfileRange): boolean {
    if (pool.interval === null) return true;
    const [from, to] = this.span(range);
    return from >= pool.from * 1000 && (pool.to === null || (!range.live && to <= pool.to * 1000));
  }

  /** What's loaded is what its range would be given: its every bar, of the interval for it. */
  private covers({ pool, range }: Entry): boolean {
    if (!pool || !this.holds(pool, range)) return false;
    const intervals = this.intervals(range);
    // One further down the list: the exchange hadn't the first ones that far back.
    const at = intervals.indexOf(pool.interval);
    return at === 0 || (at > 0 && range.from === pool.from);
  }

  private cut(entry: Entry, pool: Pool): readonly Bar[] {
    const { range } = entry;
    const key = `${range.from}|${range.last}|${range.live}|${entry.version}`;
    if (entry.cut?.key === key) return entry.cut.bars;
    const [from, to] = this.span(range);
    const whole = range.from === pool.from && range.live;
    const bars = whole
      ? pool.bars
      : pool.bars.filter(({ time }) => time * 1000 >= from && (range.live || time * 1000 < to));
    entry.cut = { key, bars };
    return bars;
  }

  private load(entry: Entry): void {
    entry.timer = undefined;
    const abort = new AbortController();
    entry.abort = abort;
    const { range } = entry;
    const intervals = this.intervals(range);
    if (intervals[0] === null) {
      this.ready(entry, { interval: null, from: range.from, to: null, bars: [] });
      return;
    }
    void this.find(range, intervals, abort.signal).then(
      (pool) => {
        if (!abort.signal.aborted) this.ready(entry, pool);
      },
      () => {
        if (abort.signal.aborted) return;
        entry.abort = null;
        entry.timer = setTimeout(() => this.load(entry), VOLUME_RETRY_MS);
      },
    );
  }

  private ready(entry: Entry, pool: Pool): void {
    entry.abort = null;
    if (entry.pool) this.drop(entry);
    entry.pool = pool;
    entry.version++;
    entry.history++;
    if (pool.interval !== null && pool.to === null) this.follow(entry, pool.interval);
    this.options.onChange();
  }

  /** A stretch's bars, of the first interval that has them all. */
  private async find(
    range: ProfileRange,
    intervals: readonly (string | null)[],
    signal: AbortSignal,
  ): Promise<Pool> {
    const [from, to] = this.span(range);
    const ends = range.live ? null : to / 1000;
    for (const interval of intervals) {
      if (interval === null) break;
      const found = await this.fetch(interval, from, ends, signal);
      if (found && (found.reached || !missing(range.own(), found.bars))) {
        return { interval, from: range.from, to: ends, bars: found.bars };
      }
    }
    return { interval: null, from: range.from, to: null, bars: [] };
  }

  /**
   * An interval's bars from `from` (ms) to `to` (seconds, exclusive; null for now), a page at a
   * time; null when the exchange has no such interval. `reached`: whether a page went back past
   * `from`, so none of them are missing.
   */
  private async fetch(
    interval: string,
    from: number,
    to: number | null,
    signal: AbortSignal,
  ): Promise<{ bars: Bar[]; reached: boolean } | null> {
    const { api, clock, hours, info } = this.options;
    const resolution = parseResolution(interval);
    if (!resolution) return null;
    let bars: Bar[] = [];
    let before = to;
    for (;;) {
      const until = before === null ? this.now() : before * 1000;
      // Two more than there should be, so the page reaches past the first.
      const count = Math.min(PAGE_BARS, countBars(resolution, clock, from, until) + 2);
      let page: Awaited<ReturnType<MarketApi['getBars']>>;
      try {
        page = await api.getBars(info.id, interval, before, count, signal, hours);
      } catch (error) {
        if (error instanceof ApiError && error.code === 'unsupported_resolution') return null;
        throw error;
      }
      const first = page.bars[0]?.time;
      if (first === undefined || (before !== null && first >= before)) {
        return { bars, reached: false };
      }
      bars = [
        ...page.bars.filter(
          ({ time }) => time * 1000 >= from && (before === null || time < before),
        ),
        ...bars,
      ];
      const reached = first * 1000 <= from;
      if (reached || !page.hasMore) return { bars, reached };
      before = first;
    }
  }

  private follow(entry: Entry, interval: string): void {
    const known = this.live.get(interval);
    if (known) {
      known.entries.add(entry);
      this.refill(interval, known);
      return;
    }
    const { feed, info, hours } = this.options;
    const live: Live = {
      stop: () => {},
      entries: new Set([entry]),
      missedFrom: null,
      refilledAt: 0,
      timer: undefined,
      heard: null,
    };
    this.live.set(interval, live);
    // Away at first: bars may have ended between the answer and the first one heard.
    let away = true;
    live.stop = feed.subscribeBars(
      info.id,
      interval,
      {
        onBar: (bar, historical) => this.onBar(interval, live, bar, historical),
        onState: (state) => {
          // Here, or back after a break: what traded meanwhile.
          if (state !== 'live') away = true;
          else if (away) {
            away = false;
            this.refill(interval, live);
          }
        },
        onError: () => {},
      },
      hours,
    );
  }

  private onBar(interval: string, live: Live, bar: Bar, historical: boolean): void {
    if (this.disposed) return;
    live.heard?.set(bar.time, bar);
    const { clock } = this.options;
    const resolution = parseResolution(interval);
    let gap = false;
    let changed = false;
    for (const entry of live.entries) {
      const bars = entry.pool?.bars;
      if (!bars || bar.time * 1000 < this.span(entry.range)[0]) continue;
      const last = bars.at(-1);
      if (!last || bar.time > last.time) {
        gap ||=
          last !== undefined &&
          resolution !== null &&
          clock.next(resolution, last.time * 1000) < bar.time * 1000;
        bars.push(bar);
      } else if (bar.time === last.time) bars[bars.length - 1] = bar;
      else {
        const i = historical ? bars.findIndex(({ time }) => time === bar.time) : -1;
        if (i < 0) continue;
        bars[i] = bar;
        entry.history++;
      }
      entry.version++;
      changed = true;
    }
    if (changed) this.options.onChange();
    // Bars passed over: minutes without a trade, or ones that were missed.
    if (gap) this.refill(interval, live);
  }

  /** The bars since each profile's last ones are asked for again. */
  private refill(interval: string, live: Live): void {
    const from = Math.min(
      ...[...live.entries].map(({ pool, range }) => pool?.bars.at(-3)?.time ?? range.from),
    );
    live.missedFrom = Math.min(live.missedFrom ?? from, from);
    this.askMissed(interval, live);
  }

  /** What was missed, until it's in: one asking at a time, and no more often than a retry. */
  private askMissed(interval: string, live: Live): void {
    const from = live.missedFrom;
    if (from === null || live.heard || this.live.get(interval) !== live) return;
    clearTimeout(live.timer);
    const wait = live.refilledAt + VOLUME_RETRY_MS - this.now();
    if (wait > 0) {
      live.timer = setTimeout(() => this.askMissed(interval, live), wait);
      return;
    }
    const heard = new Map<number, Bar>();
    live.heard = heard;
    live.missedFrom = null;
    live.refilledAt = this.now();
    void this.fetch(interval, from * 1000, null, new AbortController().signal).then(
      (found) => {
        live.heard = null;
        if (this.disposed || this.live.get(interval) !== live) return;
        if (found?.bars.length) this.merge(live, found.bars, heard);
        this.askMissed(interval, live);
      },
      () => {
        live.heard = null;
        live.missedFrom = Math.min(live.missedFrom ?? from, from);
        this.askMissed(interval, live);
      },
    );
  }

  /** An answer's bars over those there are, and over both the ones heard since it was asked for. */
  private merge(live: Live, answer: readonly Bar[], heard: ReadonlyMap<number, Bar>): void {
    for (const entry of live.entries) {
      const { pool } = entry;
      if (!pool) continue;
      const bars = new Map(pool.bars.map((bar) => [bar.time, bar]));
      for (const bar of [...answer, ...heard.values()]) {
        if (bar.time >= pool.from) bars.set(bar.time, bar);
      }
      pool.bars = [...bars.values()].sort((a, b) => a.time - b.time);
      entry.version++;
      entry.history++;
    }
    this.options.onChange();
  }
}

/** How much less the shorter bars may add up to than the chart's own, as it's still trading. */
const SLACK = 0.01;

/**
 * Whether some of a stretch's volume isn't in its shorter bars, as the exchange doesn't keep them
 * that far back (Kraken has the last 720 of each interval): the chart's bars before the first of
 * them traded, or the one it's in traded more than they did. A symbol listed in the middle of a day
 * has all of that day's.
 */
function missing(own: readonly Bar[], bars: readonly Bar[]): boolean {
  const first = bars[0]?.time ?? Number.POSITIVE_INFINITY;
  let held = own.findIndex(({ time }) => time > first) - 1;
  if (held < 0) held = own.length - 1;
  const bar = own[held];
  if (bars.length === 0 || !bar) return own.some(({ volume }) => volume > 0);
  if (own.slice(0, held).some(({ volume }) => volume > 0)) return true;
  if (bar.time >= first) return false;
  const end = own[held + 1]?.time ?? Number.POSITIVE_INFINITY;
  let traded = 0;
  for (const { time, volume } of bars) if (time < end) traded += volume;
  return traded < bar.volume * (1 - SLACK);
}
