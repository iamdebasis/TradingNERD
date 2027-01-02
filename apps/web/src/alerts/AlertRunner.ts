import { type ScriptRunner, scriptInputs, UNKNOWN_NUMBER } from '@tradingnerd/chart';
import { type Bar, type ExchangeRates, positionPnl, positionPnlAt } from '@tradingnerd/core';
import {
  type CompileResult,
  type ContextData,
  canonicalTimeframe,
  fillPlaceholders,
  type PlaceholderContext,
  RemoteRun,
  type RequestFeed,
  type RequestKey,
  type ResultFor,
  requestKeyText,
  type ScriptDescription,
  ScriptRun,
  type StrategyFill,
} from '@tradingnerd/pine';
import type { ChartReach } from '../chart/requestLoader';
import type { LiveFeed } from '../data/GatewayConnection';
import {
  type AlertDef,
  type DrawingCondition,
  drawingMessage,
  NO_VOLUME,
  ORDER_FILL_MESSAGE,
  type PriceCondition,
  type PriceMove,
  PriceTrigger,
  PriceWatch,
  positionInput,
  priceAlertText,
  TriggerState,
  takesCalls,
  takesFills,
} from './alertModel';
import {
  type Band,
  barTime,
  DrawingLevels,
  drawingConditionMet,
  isSloped,
  verticalCrossed,
} from './drawingLevels';
import { HIT_WORDS, type HitOnBar, PositionWatch } from './positionWatch';

/** The data alerts run on: the app's request loader, or a test's. */
export interface AlertFeed extends RequestFeed {
  want(
    missing: readonly RequestKey[],
    used: readonly RequestKey[],
    reach: ChartReach,
    reaches?: ReadonlyMap<string, number>,
  ): void;
  /** Whether there are no bars older than those a context has (RequestLoader.ended). */
  ended?(key: RequestKey): boolean;
  dispose(): void;
}

export interface AlertRunnerOptions {
  /** Its own loader (AlertsHost: a RequestLoader), told when bars load or move. */
  makeFeed(callbacks: { onHistory(): void; onLive(): void }): AlertFeed;
  /** Compiles an alert's copy of its script (with the libraries it imports). */
  compile(source: string): CompileResult;
  /**
   * An alert triggered. `goesOn`: a position's entry was reached, and the alert keeps watching its
   * target and its stop (D9a).
   */
  onFire(alert: AlertDef, message: string, time: number, goesOn?: boolean): void;
  /**
   * Why an alert can't run (its script's compile or runtime error, its symbol's stream refused);
   * null once it runs.
   */
  onError?(alert: AlertDef, message: string | null): void;
  /** The live bars price alerts watch (AlertsHost: the gateway). Without it they don't run. */
  live?: Pick<LiveFeed, 'subscribeBars'>;
  /**
   * Runs each alert's copy of its script in a worker of its own (docs/SPEC.md §6.22), so an
   * alert never holds the page; without one, or when it gives none, the script runs here.
   */
  runner?: ScriptRunner;
  /**
   * What currencies are worth now, for a position whose account is in another than its symbol's.
   */
  rates?(): ExchangeRates | null;
  now?(): number;
}

/**
 * The stream a price alert watches: 1-minute bars, whose running high and low show what traded
 * between updates and start afresh each minute. A symbol without them (a market cap's) is watched
 * on the timeframe its alert was made on, which its chart showed.
 */
export const PRICE_RESOLUTION = '1';

/** One price alert watching its symbol's live price. */
interface PriceWatching {
  def: AlertDef;
  trigger: PriceTrigger;
  unsubscribe: () => void;
  /** Stopped, or a "Once only" alert that triggered and waits to be stopped. */
  done: boolean;
  error: string | null;
}

/**
 * One drawing alert watching its symbol's bars on its timeframe (D6b): each live update's move of
 * the price against the drawing's place on the bars (drawingLevels.ts).
 */
interface DrawingWatching {
  def: AlertDef;
  condition: DrawingCondition;
  key: RequestKey;
  /** What it runs on (drawingRunKey): an edit that changes it starts the alert afresh. */
  runKey: string;
  /** The data it last saw: its version and history, and how many bars. */
  version: number;
  history: number;
  length: number;
  levels: DrawingLevels | null;
  /** A position's three levels, in place of `levels` and `watch` (D9a). */
  position: PositionWatch | null;
  watch: PriceWatch;
  /** The time of the bar the update before was on (barTime): where its price was measured. */
  lastBar: number | null;
  /** Where the drawing was at the update before: an Anchored VWAP moves with each trade (D9c). */
  lastBand: Band | null;
  /** When it last looked, ms: a vertical line's crossing. */
  lastNow: number | null;
  /** A vertical line's look at its time, when that's still ahead. */
  timer: ReturnType<typeof setTimeout> | null;
  state: TriggerState;
  /** A "Once only" alert that triggered: it waits to be stopped. */
  done: boolean;
  error: string | null;
}

/**
 * What a drawing alert runs on: its symbol, timeframe and hours, its drawing's shape, its operator
 * and trigger. Its name, message and notifications aren't: an edit of those leaves it running.
 */
const drawingRunKey = (def: AlertDef): string => {
  const c = def.condition as DrawingCondition;
  return JSON.stringify([
    def.symbol.toUpperCase(),
    def.interval,
    def.session ?? 'regular',
    c.drawing,
    c.tool,
    c.operator,
    c.points,
    // A Fib tool's levels: their prices are what it runs on, their texts aren't (D7b).
    // A position's three are its points; its account only counts in its messages (D9a).
    c.fib ? [c.fib.reverse, c.fib.log, c.fib.levels.map((level) => level.coeff)] : null,
    c.source ?? null,
    def.trigger,
  ]);
};

/** An alert's copy of its script: run here, or in its worker (whose results come later). */
type AlertRun = ScriptRun | RemoteRun;

/** A live change as its run saw it: the bars from `from` to the end, and whether a bar opened. */
interface LiveChange {
  from: number;
  bars: readonly Bar[];
  opened: boolean;
}

/** One alert running: its copy of the script on its symbol and timeframe. */
interface Running {
  def: AlertDef;
  key: RequestKey;
  program: Extract<CompileResult, { ok: true }>['program'] | null;
  run: AlertRun | null;
  /** Its plots, for {{plot_N}}: the description its inputs give. */
  description: ScriptDescription | null;
  /** The data its run was given: its version and history, and how many bars. */
  version: number;
  history: number;
  length: number;
  /** Its first realtime bar: fills before it are history. */
  realtimeFrom: number;
  fillsSeen: number;
  state: TriggerState;
  /** A "Once only" alert that triggered: it waits to be stopped. */
  done: boolean;
  error: string | null;
  /** The contexts a worker's run waited for that it was last run afresh for, by their texts. */
  rerunFor: string;
}

/** The longest a timer waits: setTimeout's most, 2^31 − 1 ms. */
const MAX_TIMER_MS = 2_147_483_647;

/** The chart's reach doesn't apply: an alert's data is one page back from now. */
const REACH: ChartReach = { firstBarTime: null, timeframe: '1D' };

/**
 * Runs the active alerts while the app is open (alertModel.ts): each its own copy of the script
 * on its own symbol and timeframe, whatever the chart shows, as TradingView runs an alert on what
 * it was made on. After each live update it takes the run's alert() events, its alertcondition()
 * values and a strategy's new fills, and reports what triggers. Events of runs afresh (history
 * loading, a correction) are let go: "alerts only trigger in the realtime bar", on its updates.
 * With a runner each copy runs in a worker of its own, as TradingView runs alerts on its servers
 * (Help Center, Will alerts work if TradingView is not open): its updates are checked when their
 * results come, in the order they were sent, on the bars each ran on.
 */
export class AlertRunner {
  private readonly options: AlertRunnerOptions;
  private readonly running = new Map<string, Running>();
  private readonly prices = new Map<string, PriceWatching>();
  private readonly drawings = new Map<string, DrawingWatching>();
  private readonly feed: AlertFeed;
  private readonly now: () => number;

  constructor(options: AlertRunnerOptions) {
    this.options = options;
    this.now = options.now ?? Date.now;
    this.feed = options.makeFeed({
      onHistory: () => this.refresh('history'),
      onLive: () => this.refresh('live'),
    });
  }

  /** The alerts as they stand: active ones run (an edited one afresh), the others stop. */
  setAlerts(alerts: readonly AlertDef[]): void {
    const active = new Map(
      alerts.filter((alert) => alert.status === 'active').map((alert) => [alert.id, alert]),
    );
    for (const [id, r] of [...this.running]) {
      if (active.get(id)?.script) continue;
      this.stop(r);
      this.running.delete(id);
    }
    for (const [id, watching] of [...this.prices]) {
      if (active.get(id) === watching.def) continue;
      this.stopWatching(watching);
      this.prices.delete(id);
    }
    for (const [id, w] of [...this.drawings]) {
      const def = active.get(id);
      if (def?.condition.kind === 'drawing' && drawingRunKey(def) === w.runKey) {
        // Its name, message or notifications changed, or its level's text: it runs on.
        w.def = def;
        w.condition = def.condition;
        continue;
      }
      // Stopped, or its drawing or settings changed: "the alert automatically restarts with the
      // updated values" (TradingView's blog, Alerts come to long and short position drawings).
      this.dropDrawing(w);
    }
    for (const def of active.values()) {
      if (def.condition.kind === 'price') {
        if (!this.prices.has(def.id)) this.prices.set(def.id, this.watchPrice(def));
        continue;
      }
      if (def.condition.kind === 'drawing') {
        if (!this.drawings.has(def.id)) this.drawings.set(def.id, this.watchDrawing(def));
        continue;
      }
      const current = this.running.get(def.id);
      if (current?.def === def) continue;
      // Edited: its copy starts afresh, the old one's worker stopped.
      if (current) this.stop(current);
      this.running.set(def.id, this.start(def));
    }
    this.want();
    this.refresh('history');
  }

  /** Every alert afresh: their scripts compile again (the libraries they import changed). */
  reset(alerts: readonly AlertDef[]): void {
    for (const r of this.running.values()) this.stop(r);
    this.running.clear();
    this.setAlerts(alerts);
  }

  /** Whether an alert is running now (tests and the panel). */
  isRunning(id: string): boolean {
    const watching = this.prices.get(id) ?? this.drawings.get(id);
    if (watching) return !watching.done && watching.error === null;
    return this.running.get(id)?.run != null;
  }

  dispose(): void {
    for (const r of this.running.values()) this.stop(r);
    this.running.clear();
    for (const watching of this.prices.values()) this.stopWatching(watching);
    this.prices.clear();
    for (const w of [...this.drawings.values()]) this.dropDrawing(w);
    this.feed.dispose();
  }

  /** A price alert: its symbol's live bars, each update checked against its condition. */
  private watchPrice(def: AlertDef): PriceWatching {
    // Restarted, it starts without an earlier run's error (a stock's key added since, say).
    this.options.onError?.(def, null);
    const condition = def.condition as PriceCondition;
    const watching: PriceWatching = {
      def,
      trigger: new PriceTrigger(condition, def.trigger),
      unsubscribe: () => {},
      done: false,
      error: null,
    };
    this.subscribePrice(watching, PRICE_RESOLUTION);
    return watching;
  }

  private subscribePrice(watching: PriceWatching, resolution: string): void {
    const { live } = this.options;
    if (!live) return;
    const { def } = watching;
    watching.unsubscribe = live.subscribeBars(
      def.symbol,
      resolution,
      {
        onBar: (bar, historical) => {
          // A late correction to an earlier bar isn't the live price.
          if (historical || watching.done) return;
          this.priceError(watching, null);
          const now = this.now();
          if (!watching.trigger.update(bar, now)) return;
          if (def.trigger === 'once') watching.done = true;
          this.options.onFire(def, this.priceMessage(def, bar, now), now);
        },
        onState: () => {},
        onError: (code, message) => {
          if (watching.done) return;
          const fallback = def.interval;
          if (code === 'unsupported_resolution' && resolution !== fallback) {
            // Its bars' times change with the timeframe: the watch starts afresh.
            watching.trigger = new PriceTrigger(def.condition as PriceCondition, def.trigger);
            this.subscribePrice(watching, fallback);
            return;
          }
          this.priceError(watching, message);
        },
      },
      def.session,
    );
  }

  private stopWatching(watching: PriceWatching): void {
    watching.done = true;
    watching.unsubscribe();
  }

  private priceError(watching: PriceWatching, message: string | null): void {
    if (watching.error === message) return;
    watching.error = message;
    this.options.onError?.(watching.def, message);
  }

  /**
   * A price alert's message, its placeholders filled in: {{close}} is the price that triggered
   * it, and the bar's are the 1-minute bar's (provisional, §11). An empty message is its own text.
   */
  private priceMessage(def: AlertDef, bar: Bar, now: number): string {
    const condition = def.condition as PriceCondition;
    return this.barMessage(def, priceAlertText(def.symbol, condition), bar, now);
  }

  /** An alert's message on a bar, its placeholders filled in; when empty, its own text. */
  private barMessage(
    def: AlertDef,
    own: string,
    bar: Bar,
    now: number,
    position?: PlaceholderContext['position'],
  ): string {
    const template = def.message.trim() ? def.message : own;
    const symbol = def.symbol.toUpperCase();
    const colon = symbol.indexOf(':');
    return fillPlaceholders(template, {
      exchange: colon < 0 ? '' : symbol.slice(0, colon),
      ticker: colon < 0 ? symbol : symbol.slice(colon + 1),
      interval: def.interval,
      bar: {
        time: bar.start ?? bar.time * 1000,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        volume: bar.volume,
      },
      now,
      plots: [],
      ...(position ? { position } : {}),
    });
  }

  /**
   * A drawing alert: its symbol's bars on the timeframe it was made on, as the chart showed them
   * (its hours too), each live update checked against the drawing's place on them.
   */
  private watchDrawing(def: AlertDef): DrawingWatching {
    // Restarted, it starts without an earlier run's error.
    this.options.onError?.(def, null);
    return {
      def,
      condition: def.condition as DrawingCondition,
      key: {
        symbol: def.symbol.toUpperCase(),
        timeframe: canonicalTimeframe(def.interval) ?? def.interval,
        ...(def.session === 'extended' ? { session: 'extended' as const } : {}),
      },
      runKey: drawingRunKey(def),
      version: -1,
      history: -1,
      length: 0,
      levels: null,
      position: null,
      watch: new PriceWatch(),
      lastBar: null,
      lastBand: null,
      lastNow: null,
      timer: null,
      state: new TriggerState(),
      done: false,
      error: null,
    };
  }

  private dropDrawing(w: DrawingWatching): void {
    if (w.timer !== null) clearTimeout(w.timer);
    w.timer = null;
    this.drawings.delete(w.def.id);
  }

  /**
   * A vertical line's look at its time, whether or not its symbol trades then (a polled feed's
   * updates come 30 s apart). Timers wait at most about 24.8 days: a later time is waited for in
   * steps.
   */
  private lookAt(w: DrawingWatching, delay: number): void {
    if (w.timer !== null) return;
    w.timer = setTimeout(
      () => {
        w.timer = null;
        if (this.drawings.get(w.def.id) !== w || w.done || w.error !== null) return;
        const data = this.feed.data(w.key);
        if (data && data !== 'invalid') this.advanceDrawing(w, data);
      },
      Math.min(Math.max(delay, 0), MAX_TIMER_MS),
    );
  }

  private drawingError(w: DrawingWatching, message: string | null): void {
    if (w.error === message) return;
    w.error = message;
    this.options.onError?.(w.def, message);
  }

  /**
   * A drawing alert's look at its bars. A vertical line's is the clock: crossed once its time
   * passes between two looks. The others' first look places the drawing on the bars and takes the
   * price where it stands (the first price seen); a new bar or new history places it again (a
   * stock's next bar after a weekend is one step of a line, as on the chart); each live update is
   * a move of the price, history reloading or not. "Once per bar close" looks at each bar's close
   * as the next bar opens, against the close before it.
   */
  private advanceDrawing(w: DrawingWatching, data: ContextData): void {
    const { def, condition } = w;
    const bars = data.bars;
    const last = bars.at(-1);
    if (!last) return;
    const now = this.now();
    if (condition.tool === 'vertical-line') {
      const before = w.lastNow;
      w.lastNow = now;
      const time = condition.points[0]?.time ?? Number.NaN;
      if (before !== null && verticalCrossed(time, before, now)) this.fireDrawing(w, last, now);
      else if (now < time * 1000) this.lookAt(w, time * 1000 - now);
      return;
    }
    if (condition.position) {
      this.advancePosition(w, data, now);
      return;
    }
    const fresh = w.levels === null;
    const reloaded = !fresh && data.history !== w.history;
    if (!fresh && !reloaded && data.version === w.version) return;
    // A bar opened on a live update; a reload's lengths say nothing (older pages came in).
    const opened = !fresh && !reloaded && bars.length === w.length + 1;
    if (fresh || reloaded || bars.length !== w.length) {
      const ended = this.feed.ended?.(w.key) ?? false;
      w.levels = new DrawingLevels(condition, bars, def.interval, data.symbol.clock, ended);
    } else w.levels?.moved(bars);
    w.history = data.history;
    w.version = data.version;
    w.length = bars.length;
    const move = w.watch.move(last);
    if (def.trigger !== 'close') {
      if (move) this.checkDrawing(w, move, last, false, now);
      return;
    }
    if (!opened) return;
    // The bar before closed: its close against the close before it, closes only.
    const closed = bars.at(-2) as Bar;
    const prior = bars.at(-3);
    w.lastBar = prior ? barTime(prior) : null;
    const from = prior ? prior.close : Number.NaN;
    this.checkDrawing(
      w,
      { from, low: closed.close, high: closed.close, close: closed.close },
      closed,
      true,
      now,
    );
  }

  /**
   * Whether one move meets a drawing alert's condition, against the drawing where the move ended
   * (`bar`) and where the update before it was; when its trigger lets it, the alert triggers.
   */
  private checkDrawing(
    w: DrawingWatching,
    move: PriceMove,
    bar: Bar,
    final: boolean,
    now: number,
  ): void {
    const levels = w.levels as DrawingLevels;
    const time = barTime(bar);
    // A line stays where it is as the last bar trades; an Anchored VWAP doesn't, and the price is
    // measured from where it was. At a bar's close, from where it was at the close before.
    const moves = w.condition.tool === 'anchored-vwap' && !final;
    const before = moves ? w.lastBand : w.lastBar === null ? null : levels.at(w.lastBar);
    w.lastBar = time;
    const band = levels.at(time);
    w.lastBand = band;
    if (!band) return;
    const met = drawingConditionMet(w.condition.operator, move, before, band);
    if (!w.state.conditionFires(w.def.trigger, met, final, time, now)) return;
    this.fireDrawing(w, bar, now);
  }

  /**
   * A position's look at its bars (positionWatch.ts): the first places it on them, and each after
   * takes the levels the price reached since, its history reloading or not.
   */
  private advancePosition(w: DrawingWatching, data: ContextData, now: number): void {
    const { def, condition } = w;
    if (!w.position) {
      w.position = new PositionWatch(condition, data.bars, def.interval, data.symbol.clock);
    } else if (data.version === w.version && data.history === w.history) return;
    w.version = data.version;
    w.history = data.history;
    for (const hit of w.position.update(data.bars)) this.firePosition(w, hit, now);
  }

  /**
   * A position's level reached. Its message says which, at what price and what the trade has won
   * or lost: at its entry, the price that reached it and its PnL there (TradingView's example has
   * "price hits En at 54 … PnL: 3.38": Help Center, How to use long and short position drawing
   * tools), and at its target or stop, that level's own (provisional, docs/SPEC.md §11 item 605).
   */
  private firePosition(w: DrawingWatching, { hit, bar }: HitOnBar, now: number): void {
    const { def, condition } = w;
    const kept = condition.position as NonNullable<DrawingCondition['position']>;
    const rates = this.options.rates?.() ?? null;
    const input = positionInput(condition, kept.account, { symbol: kept.symbol, rates });
    if (!input) return;
    const price = hit === 'entry' ? bar.close : input.levels[hit];
    const pnl = positionPnlAt(input, price);
    const own = drawingMessage(def.symbol, def.interval, condition);
    const message = this.barMessage(def, own, bar, now, {
      level: HIT_WORDS[hit],
      price,
      pnl: pnl === null ? UNKNOWN_NUMBER : positionPnl(pnl),
    });
    if (hit !== 'entry') w.done = true;
    this.options.onFire(def, message, now, hit === 'entry');
  }

  private fireDrawing(w: DrawingWatching, bar: Bar, now: number): void {
    const { def, condition } = w;
    if (def.trigger === 'once') w.done = true;
    const own = drawingMessage(def.symbol, def.interval, condition);
    this.options.onFire(def, this.barMessage(def, own, bar, now), now);
  }

  private start(def: AlertDef): Running {
    const script = def.script as NonNullable<AlertDef['script']>;
    const compiled = this.options.compile(script.source);
    const error = compiled.ok ? null : (compiled.errors[0]?.message ?? 'The script has an error');
    // Null clears an earlier run's error.
    this.options.onError?.(def, error);
    return {
      def,
      key: {
        symbol: def.symbol.toUpperCase(),
        timeframe: canonicalTimeframe(def.interval) ?? def.interval,
      },
      program: compiled.ok ? compiled.program : null,
      run: null,
      description: null,
      version: -1,
      history: -1,
      length: 0,
      realtimeFrom: 0,
      fillsSeen: 0,
      state: new TriggerState(),
      done: false,
      error,
      rerunFor: '',
    };
  }

  /**
   * Its copy of the script: in a worker of its own when the runner gives one, else here. A
   * worker's results come to result(), in the order its loads and updates were sent.
   */
  private begin(r: Running, data: ContextData): AlertRun {
    const program = r.program as NonNullable<Running['program']>;
    const inputs = scriptInputs(program, r.def.script?.inputs ?? {});
    const options = { program, inputs, symbol: data.symbol, feed: this.feed, alerts: true };
    const remote = this.options.runner?.run(options) ?? null;
    if (remote) {
      remote.onResult = (changed, ran) => this.result(r, remote, changed, ran);
      r.description = program.describe(remote.inputs);
      r.run = remote;
      return remote;
    }
    const local = new ScriptRun(program, inputs, data.symbol, this.feed);
    local.watchAlerts();
    r.description = local.description;
    r.run = local;
    return local;
  }

  /** Its worker stops (a run in the page just goes with it). */
  private stop(r: Running): void {
    if (r.run instanceof RemoteRun) r.run.dispose();
  }

  /**
   * Its loader keeps each alert's symbol and the contexts its script requests, and each drawing
   * alert's bars, back to its sloped drawing's first point, to a position's left edge, or to an
   * Anchored VWAP's anchor.
   */
  private want(): void {
    const used: RequestKey[] = [];
    const missing: RequestKey[] = [];
    for (const r of this.running.values()) {
      used.push(r.key);
      if (r.run) {
        used.push(...r.run.requested);
        missing.push(...r.run.missing);
      }
    }
    const reaches = new Map<string, number>();
    for (const w of this.drawings.values()) {
      if (w.done) continue;
      used.push(w.key);
      const { tool, position } = w.condition;
      if (!isSloped(tool) && !position && tool !== 'anchored-vwap') continue;
      const text = requestKeyText(w.key);
      const first = Math.min(...w.condition.points.map((p) => p.time));
      reaches.set(text, Math.min(reaches.get(text) ?? first, first));
    }
    this.feed.want(missing, used, REACH, reaches);
  }

  private refresh(kind: 'history' | 'live'): void {
    for (const r of this.running.values()) {
      if (!r.program || r.done) continue;
      const data = this.feed.data(r.key);
      if (!data) continue;
      if (data === 'invalid') {
        this.fail(r, `Invalid symbol "${r.key.symbol}"`);
        continue;
      }
      // A context its script waited for came in: it runs afresh.
      const waited = kind === 'history' && r.run !== null && r.run.waiting;
      this.advance(r, data, waited);
    }
    for (const w of this.drawings.values()) {
      if (w.done) continue;
      const data = this.feed.data(w.key);
      // Its bars still reaching back to its drawing: it waits for them.
      if (!data || (data !== 'invalid' && this.feed.settling?.(w.key))) continue;
      if (data === 'invalid') {
        this.drawingError(w, `Invalid symbol "${w.key.symbol}"`);
        continue;
      }
      // No volume to weigh its prices by: it's said, as on the chart (D9c).
      const unworked = w.condition.tool === 'anchored-vwap' && !data.symbol.hasVolume;
      this.drawingError(w, unworked ? NO_VOLUME : null);
      if (!unworked) this.advanceDrawing(w, data);
    }
    this.want();
  }

  private advance(r: Running, data: ContextData, afresh: boolean): void {
    const bars = data.bars;
    const run = r.run ?? this.begin(r, data);
    if (afresh || data.history !== r.history) {
      this.load(r, run, data);
      return;
    }
    if (data.version === r.version) return;
    const last = bars.length - 1;
    const change = bars.length === r.length ? 'tick' : bars.length === r.length + 1 ? 'new' : null;
    if (!change) {
      this.load(r, run, data);
      return;
    }
    r.version = data.version;
    r.length = bars.length;
    if (run instanceof RemoteRun) {
      // Its result comes in order after what's on its way, and is checked then (result()).
      run.update(bars, change, last);
      return;
    }
    if (run.update(bars, change, last) === 'all') {
      this.settled(r, run, bars.length, data.live);
      return;
    }
    this.check(r);
    this.evaluate(r, run, { from: 0, bars, opened: change === 'new' });
  }

  /** A run afresh over its data: settled now in the page; in a worker, when its result comes. */
  private load(r: Running, run: AlertRun, data: ContextData): void {
    r.history = data.history;
    r.version = data.version;
    r.length = data.bars.length;
    run.setBars(data.bars, data.fromListing, data.live);
    if (run instanceof ScriptRun) this.settled(r, run, data.bars.length, data.live);
  }

  /**
   * After a run afresh over `length` bars, the last one forming or not: its events let go, its
   * fills so far history.
   */
  private settled(r: Running, run: AlertRun, length: number, live: boolean): void {
    run.takeAlerts();
    r.realtimeFrom = live ? Math.max(0, length - 1) : length;
    r.fillsSeen = run.strategy?.fills.length ?? 0;
    this.check(r);
  }

  /**
   * A worker's result for an alert's run, taken in the order its loads and updates were sent: a
   * run afresh settles it, a live change is checked on the bars it ran on, and a failure says
   * why. Its requests' contexts are kept up to date after each.
   */
  private result(
    r: Running,
    run: RemoteRun,
    changed: 'all' | readonly number[],
    ran: ResultFor | undefined,
  ): void {
    // Let go meanwhile (stopped, edited, reset): its worker was stopped.
    if (this.running.get(r.def.id) !== r || r.run !== run) return;
    if (!ran) this.check(r);
    else if (ran.kind === 'load') this.settled(r, run, ran.length, ran.live);
    else if (changed === 'all') {
      // The worker's run went afresh over the change (as a run in the page does): no events.
      this.settled(r, run, ran.from + ran.bars.length, true);
    } else if (!r.done) {
      this.check(r);
      this.evaluate(r, run, { from: ran.from, bars: ran.bars, opened: ran.change === 'new' });
    }
    this.want();
    if (ran?.kind === 'load') this.rerunIfArrived(r, run);
  }

  /**
   * A context the run waited for came in while that run was on its way (another alert's request
   * brought it): it runs afresh with it, once for those contexts, as a run in the page would on
   * their arrival.
   */
  private rerunIfArrived(r: Running, run: RemoteRun): void {
    if (!run.waiting) r.rerunFor = '';
    if (!run.waiting || r.done) return;
    const arrived = run.missing
      .filter((key) => this.feed.data(key) !== null)
      .map(requestKeyText)
      .join('|');
    if (!arrived || arrived === r.rerunFor) return;
    r.rerunFor = arrived;
    const data = this.feed.data(r.key);
    if (data && data !== 'invalid') this.load(r, run, data);
  }

  /** A runtime error stops the alert's script: the panel says why. */
  private check(r: Running): void {
    const error = r.run?.error?.message ?? null;
    if (error !== r.error) {
      r.error = error;
      this.options.onError?.(r.def, error);
    }
  }

  private fail(r: Running, message: string): void {
    if (r.error === message) return;
    r.error = message;
    this.options.onError?.(r.def, message);
  }

  /**
   * What triggers on a live change: alert() calls, alertcondition() values, order fills, read on
   * the bars the run saw (a worker's result can come after newer ticks).
   */
  private evaluate(r: Running, run: AlertRun, change: LiveChange): void {
    const { def, state } = r;
    const now = this.now();
    // Bars before the change are as the feed has them (only a correction changes those, and a
    // correction runs it afresh).
    const data = change.from > 0 ? this.feed.data(r.key) : null;
    const before = data && data !== 'invalid' ? data.bars : [];
    const barAt = (bar: number): Bar | undefined =>
      bar >= change.from ? change.bars[bar - change.from] : before[bar];
    const timeOf = (bar: number) => barAt(bar)?.time ?? 0;
    const events = run.takeAlerts();
    if (takesCalls(def.condition)) {
      for (const event of events) {
        if (event.bar < r.realtimeFrom) continue;
        if (state.callFires(event, timeOf(event.bar))) this.options.onFire(def, event.message, now);
      }
    }
    if (def.condition.kind === 'condition') {
      const index = def.condition.index;
      const last = change.from + change.bars.length - 1;
      // A new bar: the one before it closed (its run final), and the new one's first run.
      const runs: [number, boolean][] = change.opened
        ? [
            [last - 1, true],
            [last, false],
          ]
        : [[last, false]];
      for (const [bar, final] of runs) {
        if (bar < r.realtimeFrom || r.done) continue;
        const value = run.conditionOn(index, bar) === true;
        if (!state.conditionFires(def.trigger, value, final, timeOf(bar), now)) continue;
        this.options.onFire(
          def,
          fillPlaceholders(def.message, this.context(r, run, barAt(bar), bar, now)),
          now,
        );
        if (def.trigger === 'once') r.done = true;
      }
    }
    if (takesFills(def.condition)) {
      const fills = run.strategy?.fills ?? [];
      if (fills.length < r.fillsSeen) r.fillsSeen = fills.length;
      for (const fill of fills.slice(r.fillsSeen)) {
        if (fill.bar < r.realtimeFrom) continue;
        const ctx = {
          ...this.context(r, run, barAt(fill.bar), fill.bar, now),
          order: orderOf(fill),
        };
        this.options.onFire(def, fillPlaceholders(def.message || ORDER_FILL_MESSAGE, ctx), now);
      }
      r.fillsSeen = fills.length;
    }
    // "Once only" triggered: its worker stops now; the alert goes when the store stops it.
    if (r.done) this.stop(r);
  }

  /** What its message's placeholders read on bar `bar`, which is `b`. */
  private context(
    r: Running,
    run: AlertRun,
    b: Bar | undefined,
    bar: number,
    now: number,
  ): PlaceholderContext {
    const symbol = r.key.symbol;
    const colon = symbol.indexOf(':');
    // {{plot_N}} counts the script's plots in their order; a candle's other parts aren't plots.
    const plots = (r.description?.plots ?? []).flatMap((plot, p) =>
      plot.kind === 'part'
        ? []
        : [{ title: plot.title, value: run.values[p]?.[bar] ?? Number.NaN }],
    );
    return {
      exchange: colon < 0 ? '' : symbol.slice(0, colon),
      ticker: colon < 0 ? symbol : symbol.slice(colon + 1),
      interval: r.def.interval,
      bar: b
        ? {
            time: b.start ?? b.time * 1000,
            open: b.open,
            high: b.high,
            low: b.low,
            close: b.close,
            volume: b.volume,
          }
        : {
            time: Number.NaN,
            open: Number.NaN,
            high: Number.NaN,
            low: Number.NaN,
            close: Number.NaN,
            volume: Number.NaN,
          },
      now,
      plots,
    };
  }
}

/** An order fill as its alert's {{strategy.*}} placeholders read it. */
function orderOf(fill: StrategyFill): NonNullable<PlaceholderContext['order']> {
  const side = (size: number): 'long' | 'short' | 'flat' =>
    size > 0 ? 'long' : size < 0 ? 'short' : 'flat';
  return {
    action: fill.qty > 0 ? 'buy' : 'sell',
    contracts: Math.abs(fill.qty),
    price: fill.price,
    id: fill.id,
    comment: fill.comment,
    alertMessage: fill.alertMessage,
    positionSize: fill.position,
    marketPosition: side(fill.position),
    prevMarketPosition: side(fill.position - fill.qty),
  };
}
