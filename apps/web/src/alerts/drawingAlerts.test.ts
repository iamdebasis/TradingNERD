import {
  type Bar,
  DEFAULT_POSITION,
  type Drawing,
  type DrawingLevel,
  type DrawingPoint,
  type ExchangeRates,
  MarketSchedule,
  newDrawing,
  type PositionSettings,
  type PriceSource,
  sessionClock,
} from '@tradingnerd/core';
import { NYSE_2026 } from '@tradingnerd/core/testing';
import {
  type ContextData,
  compileScript,
  DEFAULT_SYMBOL,
  type RequestKey,
  requestKeyText,
} from '@tradingnerd/pine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AlertFeed, AlertRunner } from './AlertRunner';
import {
  ALERT_TOOLS,
  type AlertDef,
  type AlertTool,
  alertDrawing,
  alertNeedsRate,
  alertOn,
  alertTitle,
  conditionLabel,
  type DrawingCondition,
  type DrawingOperator,
  drawingAlertMarks,
  drawingAlertText,
  drawingConditionOf,
  drawingMessage,
  drawingOperators,
  drawingTitle,
  drawingWord,
  firstLevels,
  isAlertTool,
  isZoneOperator,
  levelRows,
  markAlert,
  markRow,
  NO_LEVELS,
  offeredLevels,
  type PositionSymbol,
  positionSymbol,
  takesAlert,
} from './alertModel';
import { ALERTS_KEY, AlertStore, type NewAlert } from './alertStore';

/**
 * The alert runner on drawing alerts (D6b): each on its symbol's bars on the timeframe it was made
 * on, the price's moves checked against the drawing's place on those bars (Help Center, Getting
 * started with technical alerts; How do I set an alert at a preset time?).
 */

const DAY = 86_400;
const T0 = Date.UTC(2026, 0, 5) / 1000;
const BTC: RequestKey = { symbol: 'BINANCE:BTCUSDT', timeframe: '1D' };

const daily = (closes: readonly number[]): Bar[] =>
  closes.map((close, i) => ({
    time: T0 + i * DAY,
    open: close,
    high: close,
    low: close,
    close,
    volume: 5,
  }));

/** A feed of one symbol's daily bars, moved by hand: the runner's loader stand-in. */
function fakeFeed(bars: Bar[], key: RequestKey = BTC, clock = DEFAULT_SYMBOL.clock) {
  const held = bars;
  const ticker = key.symbol.slice(key.symbol.indexOf(':') + 1);
  let data: ContextData | 'invalid' = {
    symbol: { ...DEFAULT_SYMBOL, tickerid: key.symbol, ticker, timeframe: key.timeframe, clock },
    bars,
    live: true,
    fromListing: true,
    version: 1,
    history: 1,
  };
  let loaded = true;
  let settling = false;
  let ended = false;
  let callbacks: { onHistory(): void; onLive(): void } = { onHistory() {}, onLive() {} };
  const wants: { used: string[]; reaches: Map<string, number> }[] = [];
  const asked: RequestKey[] = [];
  const feed: AlertFeed = {
    data: (k) => {
      asked.push(k);
      if (!loaded) return null;
      return requestKeyText(k) === requestKeyText(key) ? data : null;
    },
    settling: () => settling,
    ended: () => ended,
    want: (_missing, used, _reach, reaches) => {
      wants.push({ used: used.map(requestKeyText), reaches: new Map(reaches) });
    },
    dispose: () => {},
  };
  const live = () => data as ContextData;
  return {
    make(next: { onHistory(): void; onLive(): void }) {
      callbacks = next;
      return feed;
    },
    wants,
    asked,
    /** Not loaded yet, or still paging back. */
    hold(state: 'unloaded' | 'settling' | 'ready') {
      loaded = state !== 'unloaded';
      settling = state === 'settling';
      callbacks.onHistory();
    },
    invalid() {
      data = 'invalid';
      callbacks.onHistory();
    },
    /** No older bars are to come. */
    end() {
      ended = true;
      data = { ...live(), version: live().version + 1, history: live().history + 1 };
      callbacks.onHistory();
    },
    /** Whether the symbol trades volume. */
    volume(hasVolume: boolean) {
      data = { ...live(), symbol: { ...live().symbol, hasVolume } };
      callbacks.onHistory();
    },
    /** The live bar trades between `low` and `high`, ending at `close`. */
    move(low: number, high: number, close: number) {
      const last = held.at(-1) as Bar;
      held[held.length - 1] = {
        ...last,
        low: Math.min(last.low, low),
        high: Math.max(last.high, high),
        close,
      };
      data = { ...live(), version: live().version + 1 };
      callbacks.onLive();
    },
    tick(close: number) {
      this.move(close, close, close);
    },
    /** A new bar opens at `close`: the last one closes. */
    open(close: number) {
      const last = held.at(-1) as Bar;
      held.push({ ...last, time: last.time + DAY, open: close, high: close, low: close, close });
      data = { ...live(), version: live().version + 1 };
      callbacks.onLive();
    },
    /** A new bar opens at `time` (a stock's Monday after its Friday), at `close`. */
    openAt(time: number, close: number) {
      const last = held.at(-1) as Bar;
      held.push({ ...last, time, open: close, high: close, low: close, close });
      data = { ...live(), version: live().version + 1 };
      callbacks.onLive();
    },
    /** Older bars came in: new history. */
    older(list: Bar[]) {
      held.unshift(...list);
      data = { ...live(), version: live().version + 1, history: live().history + 1 };
      callbacks.onHistory();
    },
  };
}

const runners: AlertRunner[] = [];
afterEach(() => {
  for (const r of runners.splice(0)) r.dispose();
  vi.useRealTimers();
});

function runner(
  feed: ReturnType<typeof fakeFeed>,
  now = () => Date.UTC(2026, 0, 9, 12),
  rates: () => ExchangeRates | null = () => null,
) {
  const fired: { alert: string; message: string; goesOn?: true }[] = [];
  const errors: (string | null)[] = [];
  const r = new AlertRunner({
    makeFeed: (callbacks) => feed.make(callbacks),
    compile: (source) => compileScript(source),
    onFire: (alert, message, _time, goesOn) =>
      fired.push({ alert: alert.id, message, ...(goesOn ? { goesOn } : {}) }),
    onError: (_alert, message) => errors.push(message),
    rates,
    now,
  });
  runners.push(r);
  return { r, fired, errors };
}

const pt = (day: number, price: number): DrawingPoint => ({ time: T0 + day * DAY, price });

const condition = (
  tool: AlertTool,
  operator: DrawingOperator,
  points: DrawingPoint[],
): DrawingCondition => ({ kind: 'drawing', drawing: 'd1', tool, operator, points });

const def = (c: DrawingCondition, overrides: Partial<AlertDef> = {}): AlertDef => ({
  id: 'a1',
  name: '',
  symbol: 'BINANCE:BTCUSDT',
  interval: '1D',
  script: null,
  condition: c,
  trigger: 'once',
  message: '',
  popup: true,
  sound: false,
  status: 'active',
  created: 0,
  ...overrides,
});

/** A rising trend line: 100 on day 0, up 1 a day; today (day 4) it's at 104. */
const RISING = [pt(0, 100), pt(2, 102)];

describe('the alert runner, on a drawing alert', () => {
  it('triggers Crossing a rising trend line once, named for its drawing', () => {
    const feed = fakeFeed(daily([90, 91, 92, 93, 103]));
    const { r, fired } = runner(feed);
    r.setAlerts([def(condition('trend-line', 'crossing', RISING))]);
    expect(r.isRunning('a1')).toBe(true);
    // The first price seen crosses nothing: 103, below the line at 104.
    expect(fired).toEqual([]);
    feed.tick(103.9);
    expect(fired).toEqual([]);
    feed.tick(104.2);
    expect(fired).toEqual([{ alert: 'a1', message: 'BTCUSDT, 1D Crossing trendline' }]);
    expect(r.isRunning('a1')).toBe(false);
    feed.tick(103);
    feed.tick(105);
    expect(fired).toHaveLength(1);
  });

  it('measures each price against the line on its own bar: the next bar’s line is a step up', () => {
    const feed = fakeFeed(daily([90, 91, 92, 93, 103.5]));
    const { r, fired } = runner(feed);
    r.setAlerts([def(condition('trend-line', 'crossing_up', RISING), { trigger: 'bar' })]);
    // A new bar opens at 104.5: above today's 104, below tomorrow's 105. Not crossed.
    feed.open(104.5);
    expect(fired).toEqual([]);
    feed.tick(105);
    expect(fired).toHaveLength(1);
  });

  it('crosses a line rising through a price that stands still', () => {
    // Today (day 4) the line is at 104 and the price 104.5, above it; tomorrow the line is at 105.
    const feed = fakeFeed(daily([90, 91, 92, 93, 104.5]));
    const { r, fired } = runner(feed);
    r.setAlerts([
      def(condition('trend-line', 'crossing', RISING)),
      def(condition('trend-line', 'crossing_up', RISING), { id: 'a2' }),
    ]);
    feed.open(104.5);
    expect(fired).toEqual([{ alert: 'a1', message: 'BTCUSDT, 1D Crossing trendline' }]);
  });

  it('a stock’s next bar after a weekend is one step of its line, as on its chart', () => {
    // Weekdays from Monday 5 January: Thursday 8th at 100, Friday 9th at 101, a point a bar.
    const days = [0, 1, 2, 3, 4];
    const bars = days.map((d) => ({ ...(daily([100.5])[0] as Bar), time: T0 + d * DAY }));
    const feed = fakeFeed(bars);
    const { r, fired } = runner(feed);
    r.setAlerts([def(condition('trend-line', 'crossing_up', [pt(3, 100), pt(4, 101)]))]);
    // Monday 12th opens at 103: above the line's 102 there, one bar on (not 104, three days on).
    feed.openAt(T0 + 7 * DAY, 103);
    expect(fired).toEqual([{ alert: 'a1', message: 'BTCUSDT, 1D Crossing Up trendline' }]);
  });

  it('a stock’s line drawn over a weekend ahead is where its chart draws it', () => {
    // From Thursday (day 3) at 100 to Monday (day 7) at 120: two bars, so Friday's is 110. Were
    // Saturday and Sunday bars, it would be 105.
    const open = 14.5 * 3_600;
    const at = (day: number, price: number) => ({ time: T0 + day * DAY + open, price });
    const bars = daily([90, 90, 90, 90, 103]).map((b) => ({ ...b, time: b.time + open }));
    const key: RequestKey = { symbol: 'NASDAQ:AAPL', timeframe: '1D' };
    const feed = fakeFeed(bars, key, sessionClock(new MarketSchedule(NYSE_2026)));
    const { r, fired } = runner(feed);
    const line = condition('trend-line', 'crossing', [at(3, 100), at(7, 120)]);
    r.setAlerts([def(line, { symbol: 'NASDAQ:AAPL' })]);
    feed.tick(109);
    expect(fired).toEqual([]);
    feed.tick(111);
    expect(fired).toHaveLength(1);
  });

  it('asks its loader for its bars back to a sloped drawing’s first point, and lets go when done', () => {
    const feed = fakeFeed(daily([90, 91, 92, 93, 103]));
    const { r } = runner(feed);
    const early = [pt(-400, 50), pt(2, 102)];
    r.setAlerts([
      def(condition('trend-line', 'crossing', early)),
      def(condition('horizontal-line', 'crossing', [pt(1, 120)]), { id: 'a2' }),
    ]);
    const last = feed.wants.at(-1);
    expect(last?.used).toEqual([requestKeyText(BTC), requestKeyText(BTC)]);
    expect([...(last?.reaches ?? [])]).toEqual([[requestKeyText(BTC), T0 - 400 * DAY]]);
    // The line is at about 102.26 today: 100 crosses it down, and the alert is done.
    feed.tick(100);
    expect(r.isRunning('a1')).toBe(false);
    expect(feed.wants.at(-1)?.used).toEqual([requestKeyText(BTC)]);
    expect(feed.wants.at(-1)?.reaches.size).toBe(0);
  });

  it('waits for its bars, then takes the first price where it stands: Greater Than meets it', () => {
    const feed = fakeFeed(daily([90, 91, 92, 93, 130]));
    feed.hold('unloaded');
    const { r, fired } = runner(feed);
    r.setAlerts([
      def(condition('horizontal-ray', 'greater_than', [pt(1, 120)])),
      def(condition('horizontal-ray', 'crossing', [pt(1, 120)]), { id: 'a2' }),
    ]);
    expect(fired).toEqual([]);
    feed.hold('settling');
    expect(fired).toEqual([]);
    feed.hold('ready');
    expect(fired).toEqual([{ alert: 'a1', message: 'BTCUSDT, 1D Greater Than horizontal ray' }]);
  });

  it('triggers Once per bar once a bar, and Once per minute at most once a minute', () => {
    let now = Date.UTC(2026, 0, 9, 12);
    const feed = fakeFeed(daily([90, 91, 92, 93, 99]));
    const { r, fired } = runner(feed, () => now);
    const above = condition('horizontal-line', 'greater_than', [pt(0, 100)]);
    r.setAlerts([def(above, { trigger: 'bar' }), def(above, { id: 'a2', trigger: 'minute' })]);
    feed.tick(101);
    now += 30_000;
    feed.tick(102);
    expect(fired.map((f) => f.alert)).toEqual(['a1', 'a2']);
    now += 31_000;
    feed.tick(103);
    expect(fired.map((f) => f.alert)).toEqual(['a1', 'a2', 'a2']);
    feed.open(104);
    expect(fired.map((f) => f.alert)).toEqual(['a1', 'a2', 'a2', 'a1']);
  });

  it('triggers Once per bar close on the bar that closed beyond, as the next bar opens', () => {
    const feed = fakeFeed(daily([90, 91, 92, 93, 103]));
    const { r, fired } = runner(feed);
    r.setAlerts([def(condition('trend-line', 'crossing_up', RISING), { trigger: 'close' })]);
    // Through the line and back within the bar: its close stays below.
    feed.move(103, 106, 103.5);
    feed.open(104.5);
    expect(fired).toEqual([]);
    // Today's line is 105: the bar closes at 106 above it, from 104.5 below the line before.
    feed.tick(106);
    expect(fired).toEqual([]);
    feed.open(107);
    expect(fired).toEqual([{ alert: 'a1', message: 'BTCUSDT, 1D Crossing Up trendline' }]);
    // The bar that closed is checked once, not again on the next bar's ticks.
    feed.tick(108);
    expect(fired).toHaveLength(1);
  });

  it('a parallel channel: Exiting as the price leaves it, Inside while it’s in', () => {
    const feed = fakeFeed(daily([90, 91, 92, 93, 106]));
    const { r, fired } = runner(feed);
    // The lower line rises from 100 (day 0) a point a day; the upper is 10 above it.
    const channel = [pt(0, 100), pt(2, 102), pt(1, 111)];
    r.setAlerts([
      def(condition('parallel-channel', 'exiting', channel)),
      def(condition('parallel-channel', 'inside', channel), { id: 'a2' }),
    ]);
    expect(fired.map((f) => f.message)).toEqual(['BTCUSDT, 1D Inside parallel channel']);
    feed.tick(110);
    expect(fired).toHaveLength(1);
    feed.tick(114.5);
    expect(fired.map((f) => f.message)).toEqual([
      'BTCUSDT, 1D Inside parallel channel',
      'BTCUSDT, 1D Exiting parallel channel',
    ]);
  });

  it('a rectangle: Entering from below its bottom, Less Than below it', () => {
    const feed = fakeFeed(daily([90, 91, 92, 93, 95]));
    const { r, fired } = runner(feed);
    const box = [pt(1, 110), pt(3, 100)];
    r.setAlerts([
      def(condition('rectangle', 'entering', box), { trigger: 'bar' }),
      def(condition('rectangle', 'less_than', box), { id: 'a2', trigger: 'bar' }),
    ]);
    // Less Than meets the first price, 95; Entering doesn't.
    expect(fired.map((f) => f.alert)).toEqual(['a2']);
    feed.tick(99.99);
    feed.tick(100);
    expect(fired.map((f) => f.alert)).toEqual(['a2', 'a1']);
  });

  it('a vertical line triggers at its time, whether or not the symbol trades then', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(Date.UTC(2026, 0, 9, 12));
    const feed = fakeFeed(daily([90, 91, 92, 93, 95]));
    const { r, fired } = runner(feed, Date.now);
    const at = Date.UTC(2026, 0, 9, 12, 30) / 1000;
    r.setAlerts([def(condition('vertical-line', 'crossing', [{ time: at, price: 0 }]))]);
    vi.advanceTimersByTime(30 * 60_000 - 1);
    expect(fired).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(fired).toEqual([{ alert: 'a1', message: 'BTCUSDT, 1D Crossing vertical line' }]);
    expect(r.isRunning('a1')).toBe(false);
  });

  it('a vertical line already behind when its alert starts never triggers', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(Date.UTC(2026, 0, 9, 12));
    const feed = fakeFeed(daily([90, 91, 92, 93, 95]));
    const { r, fired } = runner(feed, Date.now);
    const at = Date.UTC(2026, 0, 9, 11) / 1000;
    r.setAlerts([def(condition('vertical-line', 'crossing', [{ time: at, price: 0 }]))]);
    feed.tick(96);
    vi.advanceTimersByTime(DAY * 1000);
    feed.tick(97);
    expect(fired).toEqual([]);
    expect(r.isRunning('a1')).toBe(true);
  });

  it('fills in its message’s placeholders, and keeps its own text when the message is empty', () => {
    const feed = fakeFeed(daily([90, 91, 92, 93, 99]));
    const { r, fired } = runner(feed);
    r.setAlerts([
      def(condition('horizontal-line', 'crossing', [pt(0, 100)]), {
        message: '{{ticker}} at {{close}}',
      }),
      def(condition('horizontal-line', 'crossing', [pt(0, 100)]), { id: 'a2' }),
    ]);
    feed.tick(100.5);
    expect(fired.map((f) => f.message)).toEqual([
      'BTCUSDT at 100.5',
      'BTCUSDT, 1D Crossing horizontal line',
    ]);
  });

  it('runs on when only its name or message changes, and starts afresh when its drawing moves', () => {
    const feed = fakeFeed(daily([90, 91, 92, 93, 99]));
    const { r, fired, errors } = runner(feed);
    const alert = def(condition('horizontal-line', 'crossing', [pt(0, 100)]), { trigger: 'bar' });
    r.setAlerts([alert]);
    expect(errors).toEqual([null]);
    r.setAlerts([{ ...alert, name: 'Mine', message: 'Neckline' }]);
    expect(errors).toEqual([null]);
    feed.tick(100.5);
    expect(fired.map((f) => f.message)).toEqual(['Neckline']);
    // Moved to 105: it restarts, its first price crossing nothing.
    r.setAlerts([{ ...alert, condition: condition('horizontal-line', 'crossing', [pt(0, 105)]) }]);
    expect(errors).toEqual([null, null]);
    feed.tick(104);
    feed.tick(106);
    expect(fired).toHaveLength(2);
    // Stopped, it no longer looks.
    r.setAlerts([{ ...alert, status: 'stopped' }]);
    expect(r.isRunning('a1')).toBe(false);
    feed.tick(99);
    expect(fired).toHaveLength(2);
  });

  it('says why it can’t run on a symbol that doesn’t exist', () => {
    const feed = fakeFeed(daily([90, 91, 92, 93, 99]));
    const { r, errors } = runner(feed);
    r.setAlerts([def(condition('horizontal-line', 'crossing', [pt(0, 100)]))]);
    feed.invalid();
    expect(errors.at(-1)).toBe('Invalid symbol "BINANCE:BTCUSDT"');
    expect(r.isRunning('a1')).toBe(false);
  });

  it('runs on the hours its chart showed: a stock’s extended hours', () => {
    const key: RequestKey = { symbol: 'NASDAQ:AAPL', timeframe: '5', session: 'extended' };
    const feed = fakeFeed(daily([90, 91, 92, 93, 99]), key);
    const { r } = runner(feed);
    const alert = def(condition('horizontal-line', 'crossing', [pt(0, 100)]), {
      symbol: 'NASDAQ:AAPL',
      interval: '5',
      session: 'extended',
    });
    r.setAlerts([alert]);
    expect(feed.wants.at(-1)?.used).toEqual([requestKeyText(key)]);
    expect(r.isRunning('a1')).toBe(true);
  });

  it('its own text is the symbol, the interval and its condition', () => {
    const c = condition('rectangle', 'outside', [pt(0, 1), pt(1, 2)]);
    expect(drawingAlertText('BINANCE:BTCUSDT', '240', c)).toBe('BTCUSDT, 4h Outside rectangle');
  });
});

it('keeps older bars that came in while it ran, the line still on the same bars', () => {
  const feed = fakeFeed(daily([90, 91, 92, 93, 103]));
  const { r, fired } = runner(feed);
  r.setAlerts([def(condition('trend-line', 'crossing', RISING))]);
  const older = daily([80, 81]).map((b) => ({ ...b, time: b.time - 2 * DAY }));
  feed.older(older);
  expect(fired).toEqual([]);
  feed.tick(104.2);
  expect(fired).toEqual([{ alert: 'a1', message: 'BTCUSDT, 1D Crossing trendline' }]);
});

describe('a drawing alert’s words', () => {
  it('takes the thirteen tools TradingView takes, each with its operators', () => {
    expect(ALERT_TOOLS).toEqual([
      'trend-line',
      'ray',
      'extended-line',
      'horizontal-line',
      'horizontal-ray',
      'vertical-line',
      'parallel-channel',
      'rectangle',
      'fib-retracement',
      'trend-based-fib-extension',
      'long-position',
      'short-position',
      'anchored-vwap',
    ]);
    expect(isAlertTool('fib-channel')).toBe(false);
    expect(isAlertTool('fixed-range-profile')).toBe(false);
    expect(isAlertTool('anchored-profile')).toBe(false);
    const labels = (tool: AlertTool) => drawingOperators(tool).map((op) => op.label);
    expect(labels('trend-line')).toEqual([
      'Crossing',
      'Crossing Up',
      'Crossing Down',
      'Greater Than',
      'Less Than',
    ]);
    expect(labels('vertical-line')).toEqual(['Crossing']);
    expect(labels('long-position')).toEqual(['Hits entry, stop, or target level']);
    expect(labels('short-position')).toEqual(labels('long-position'));
    expect(labels('parallel-channel')).toEqual([
      'Entering channel',
      'Exiting channel',
      'Inside channel',
      'Outside channel',
    ]);
    expect(labels('rectangle')).toEqual([
      'Entering rectangle',
      'Exiting rectangle',
      'Inside rectangle',
      'Outside rectangle',
      'Greater Than',
      'Less Than',
    ]);
  });

  it('names its condition by the operator and the drawing’s tool', () => {
    const on = (tool: AlertTool, operator: DrawingOperator) =>
      conditionLabel(condition(tool, operator, []));
    expect(on('trend-line', 'crossing')).toBe('Crossing trendline');
    expect(on('extended-line', 'crossing_down')).toBe('Crossing Down extended line');
    expect(on('parallel-channel', 'entering')).toBe('Entering parallel channel');
    expect(on('rectangle', 'greater_than')).toBe('Greater Than rectangle');
    expect(on('rectangle', 'inside')).toBe('Inside rectangle');
    expect(drawingTitle(condition('ray', 'crossing', []))).toBe('Ray');
    // A drawing renamed keeps its tool's name in its alerts ("resistance zone" is "Rectangle" in
    // TradingView's video of 21 August 2026).
    const named = { ...newDrawing('r', 'rectangle', [pt(0, 1), pt(1, 2)]), name: 'resistance' };
    expect(drawingTitle(named)).toBe('Rectangle');
    expect(drawingWord(named)).toBe('rectangle');
    const alert = def(condition('trend-line', 'crossing_up', RISING), { interval: '60' });
    expect(alertTitle(alert)).toBe('BTCUSDT, 1h Crossing Up trendline');
  });
});

describe('the drawings an alert can be on', () => {
  const line = newDrawing('line-1', 'trend-line', [pt(0, 100), pt(2, 102)]);
  const level = newDrawing('level-1', 'horizontal-line', [pt(1, 101)]);

  it('are the thirteen tools on the price pane, their points whole', () => {
    expect(takesAlert(line)).toBe(true);
    expect(takesAlert(level)).toBe(true);
    expect(takesAlert({ ...line, pane: 'rsi-2' })).toBe(false);
    expect(takesAlert({ ...line, points: [pt(0, 100)] })).toBe(false);
    expect(takesAlert({ ...line, points: [pt(0, 100), { time: 60, price: Number.NaN }] })).toBe(
      false,
    );
    // Tools TradingView takes no alert on, or that aren't ours yet: the info line, a pitchfork.
    expect(takesAlert(newDrawing('info-1', 'info-line', [pt(0, 100), pt(2, 102)]))).toBe(false);
    const fork = newDrawing('fork-1', 'pitchfork', [pt(0, 100), pt(1, 104), pt(2, 98)]);
    expect(takesAlert(fork)).toBe(false);
  });

  it('are one selected alone, for Add alert and ⌥A', () => {
    const drawings = [line, level];
    expect(alertDrawing(drawings, ['level-1'])).toBe(level);
    expect(alertDrawing(drawings, ['line-1', 'level-1'])).toBeNull();
    expect(alertDrawing(drawings, [])).toBeNull();
    expect(alertDrawing(drawings, ['gone'])).toBeNull();
    expect(alertDrawing([{ ...line, pane: 'rsi-2' }], ['line-1'])).toBeNull();
  });

  it('give the alert their shape as it is, a copy of the points', () => {
    const made = drawingConditionOf(line, 'crossing_up');
    expect(made).toEqual({
      kind: 'drawing',
      drawing: 'line-1',
      tool: 'trend-line',
      operator: 'crossing_up',
      points: [pt(0, 100), pt(2, 102)],
    });
    expect(made?.points).not.toBe(line.points);
    expect(made?.points[0]).not.toBe(line.points[0]);
  });
});

const BTCUSD: PositionSymbol = { tick: 1, currency: 'USD', shares: false };

/** A drawing of a position from `day` on, 9 days wide. */
function positionOn(
  tool: 'long-position' | 'short-position',
  [entry, target, stop]: [number, number, number],
  settings: Partial<PositionSettings> = {},
  day = 0,
): Drawing {
  const drawing = newDrawing('p1', tool, [
    pt(day, entry),
    pt(day + 9, entry),
    pt(day, target),
    pt(day, stop),
  ]);
  drawing.style.position = { ...DEFAULT_POSITION, ...settings };
  return drawing;
}

const hits = (
  drawing: Drawing,
  symbol: PositionSymbol = BTCUSD,
  rates: ExchangeRates | null = null,
) => drawingConditionOf(drawing, 'hits', undefined, false, { symbol, rates }) as DrawingCondition;

describe('an alert on a Long or Short position (D9a)', () => {
  /** The drawing of TradingView's video of 28 August 2026: Qty 1.543. */
  const video = positionOn('long-position', [79_786, 79_948, 79_624]);

  it('keeps the drawing’s account, its symbol and its Qty, as the message has it', () => {
    const made = hits(video);
    expect(made).toEqual({
      kind: 'drawing',
      drawing: 'p1',
      tool: 'long-position',
      operator: 'hits',
      points: video.points,
      position: {
        account: {
          accountSize: 1000,
          currency: null,
          lotSize: 1,
          risk: 25,
          riskMode: 'percent',
          leverage: DEFAULT_POSITION.leverage,
          qtyPrecision: null,
        },
        symbol: BTCUSD,
        qty: '1.543',
      },
    });
    // Until its symbol is known, there's nothing to alert on.
    expect(drawingConditionOf(video, 'hits')).toBeNull();
    expect(positionSymbol({ tickSize: 0.05, quote: 'INR', type: 'stock' })).toEqual({
      tick: 0.05,
      currency: 'INR',
      shares: true,
    });
  });

  it('words its message as TradingView’s, its interval as every alert’s, with a full stop', () => {
    const made = hits(video);
    expect(drawingMessage('BITSTAMP:BTCUSD', '1', made)).toBe(
      'BTCUSD, 1 long position, price hits {{position.level}} at {{order.price}}. Qty: 1.543. PnL: {{PnL}}.',
    );
    const short = hits(positionOn('short-position', [100, 90, 105]));
    expect(conditionLabel(short)).toBe('short position, price hits entry, stop, or target level');
    expect(alertTitle(def(short))).toBe(
      'BTCUSDT, 1D short position, price hits entry, stop, or target level',
    );
    expect(drawingTitle(short)).toBe('Short position');
  });

  it('has no Qty while its account’s currency has no rate, and needs one only then', () => {
    const euro = positionOn('long-position', [79_786, 79_948, 79_624], { currency: 'EUR' });
    const waiting = hits(euro);
    expect(waiting.position?.qty).toBe('—');
    expect(alertNeedsRate({ condition: waiting })).toBe(true);
    const rated = hits(euro, BTCUSD, { time: 0, perDollar: { USD: 1, EUR: 0.8 } });
    // 25% of €1,000 is €250, worth $312.50: at $162 a coin.
    expect(rated.position?.qty).toBe('1.929');
    expect(alertNeedsRate({ condition: hits(video) })).toBe(false);
    const dollar = hits(positionOn('long-position', [2, 3, 1], { currency: 'USD' }));
    expect(alertNeedsRate({ condition: dollar })).toBe(false);
    expect(alertNeedsRate({ condition: condition('ray', 'crossing', RISING) })).toBe(false);
  });

  it('tells its entry at the price then, and its target at that level, which ends it', () => {
    // A long at 100, target 110, stop 95: 25% of 1,000 risked, so 50 coins.
    const made = hits(positionOn('long-position', [100, 110, 95]));
    const feed = fakeFeed(daily([103]));
    const { r, fired } = runner(feed);
    r.setAlerts([def(made)]);
    feed.tick(101);
    expect(fired).toEqual([]);
    feed.tick(99);
    const place = 'BTCUSDT, 1D long position, price hits';
    expect(fired).toEqual([
      { alert: 'a1', message: `${place} En at 99. Qty: 50. PnL: −50.00.`, goesOn: true },
    ]);
    expect(r.isRunning('a1')).toBe(true);
    feed.tick(104);
    feed.open(100);
    expect(fired).toHaveLength(1);
    feed.tick(112);
    expect(fired[1]).toEqual({ alert: 'a1', message: `${place} TP at 110. Qty: 50. PnL: 500.00.` });
    expect(r.isRunning('a1')).toBe(false);
    feed.tick(90);
    expect(fired).toHaveLength(2);
  });

  it('tells a short’s stop, with a message of one’s own', () => {
    const made = hits(positionOn('short-position', [100, 90, 105]));
    const feed = fakeFeed(daily([100]));
    const { r, fired } = runner(feed);
    r.setAlerts([def(made, { message: '{{position.level}} {{order.price}} {{PnL}} {{close}}' })]);
    // The bar it's drawn on stands at its entry: a trade open already.
    feed.tick(106.5);
    expect(fired).toEqual([{ alert: 'a1', message: 'SL 105 −250.00 106.5' }]);
  });

  it('writes its PnL in its account’s currency, and — while that isn’t known', () => {
    const drawing = positionOn('long-position', [100, 110, 95], { currency: 'EUR' });
    const made = hits(drawing, BTCUSD, { time: 0, perDollar: { USD: 1, EUR: 0.8 } });
    let rates: ExchangeRates | null = null;
    const feed = fakeFeed(daily([103]));
    const { r, fired } = runner(feed, undefined, () => rates);
    r.setAlerts([def(made, { message: '{{position.level}} {{PnL}}' })]);
    feed.tick(100);
    rates = { time: 0, perDollar: { USD: 1, EUR: 0.8 } };
    feed.tick(94);
    expect(fired.map((f) => f.message)).toEqual(['En —', 'SL −250.00']);
  });

  it('goes on where it was when it’s saved as entered, and starts afresh when it’s moved', () => {
    const drawing = positionOn('long-position', [100, 110, 95]);
    const feed = fakeFeed(daily([103]));
    const { r, fired } = runner(feed);
    const alert = def(hits(drawing), { message: '{{position.level}}' });
    r.setAlerts([alert]);
    feed.tick(100);
    const made = alert.condition as DrawingCondition;
    const entered = {
      ...made,
      position: { ...(made.position as NonNullable<typeof made.position>), entered: true as const },
    };
    r.setAlerts([{ ...alert, condition: entered }]);
    feed.tick(103);
    feed.tick(99);
    expect(fired.map((f) => f.message)).toEqual(['En']);
    // Moved up: its bars were at the new entry already, and its stop is next.
    const moved = positionOn('long-position', [101, 111, 98]);
    r.setAlerts([def(hits(moved), { message: '{{position.level}}' })]);
    feed.tick(97);
    expect(fired.map((f) => f.message)).toEqual(['En', 'SL']);
  });

  it('reaches back to its left edge for its bars', () => {
    const feed = fakeFeed(daily([103, 104]));
    const { r } = runner(feed);
    r.setAlerts([def(hits(positionOn('long-position', [100, 110, 95], {}, -40)))]);
    expect([...(feed.wants.at(-1)?.reaches.values() ?? [])]).toEqual([T0 - 40 * DAY]);
  });
});

describe('an alert on an Anchored VWAP (D9c)', () => {
  const vwap = (operator: DrawingOperator, day = 0, source: PriceSource = 'hlc3') => ({
    ...condition('anchored-vwap', operator, [pt(day, 0)]),
    source,
  });

  it('crosses its line as it is at each trade, which moves it', () => {
    // Four days at 100 and today at 90: 98. Each day has the same volume, and each price is its
    // high's, low's and close's average.
    const feed = fakeFeed(daily([100, 100, 100, 100, 90]));
    const { r, fired } = runner(feed);
    r.setAlerts([def(vwap('crossing'))]);
    // 99 is over the 98 it was, and under the 99.2 this trade makes it.
    feed.tick(99);
    expect(fired).toEqual([]);
    // 101 makes it 99.47.
    feed.tick(101);
    expect(fired).toEqual([{ alert: 'a1', message: 'BTCUSDT, 1D Crossing Anchored VWAP' }]);
    expect(r.isRunning('a1')).toBe(false);
  });

  it('measures the price before from where the line was then', () => {
    // At 99.5 today, under its hl2's average of 99.9. Then a dip to 80 and back: today's hl2 is
    // 89.75, the average 97.95, and 99.5 is over it.
    const feed = fakeFeed(daily([100, 100, 100, 100, 99.5]));
    const { r, fired } = runner(feed);
    r.setAlerts([def(vwap('crossing_up', 0, 'hl2')), def(vwap('crossing_down'), { id: 'a2' })]);
    feed.move(80, 99.5, 99.5);
    expect(fired.map(({ alert }) => alert)).toEqual(['a1']);
  });

  it('goes on to the next bar, whose own volume moves it', () => {
    const feed = fakeFeed(daily([100, 100, 100, 100, 90]));
    const { r, fired } = runner(feed);
    r.setAlerts([def(vwap('greater_than'), { trigger: 'bar' })]);
    // 98, then (490 + 97) / 6.
    feed.open(97);
    expect(fired).toEqual([]);
    feed.tick(99);
    expect(fired).toHaveLength(1);
  });

  it('on a bar’s close, takes its close against the line there, as the next one opens', () => {
    const feed = fakeFeed(daily([100, 100, 100, 100, 90]));
    const { r, fired } = runner(feed);
    r.setAlerts([def(vwap('crossing_down', 1), { trigger: 'close' })]);
    feed.tick(120);
    feed.tick(95);
    expect(fired).toEqual([]);
    // Today closed at 95, under it; yesterday at 100, on it.
    feed.open(200);
    expect(fired).toEqual([]);
    feed.tick(60);
    // Day 5 closes at 60, and day 4 closed under it already: no crossing.
    feed.open(60);
    expect(fired).toEqual([]);
    feed.tick(300);
    feed.open(10);
    feed.open(10);
    expect(fired).toHaveLength(1);
  });

  it('asks for its bars back to its anchor, and never starts from a part of them', () => {
    const feed = fakeFeed(daily([100, 100, 100, 100, 90]));
    const { r, fired } = runner(feed);
    r.setAlerts([def(vwap('greater_than', -3))]);
    expect([...(feed.wants.at(-1)?.reaches ?? [])]).toEqual([[requestKeyText(BTC), T0 - 3 * DAY]]);
    // Three days of its bars aren't here: a page of them couldn't be had yet.
    feed.tick(500);
    expect(fired).toEqual([]);
    // There are none older after all: it starts at the first there is.
    feed.end();
    expect(fired).toHaveLength(1);
  });

  it('starts at the bar that holds its anchor, and waits for one still to come', () => {
    const feed = fakeFeed(daily([100, 100, 100, 50, 90]));
    const { r, fired } = runner(feed);
    r.setAlerts([
      def(vwap('greater_than', 3.5)),
      def(vwap('less_than', 7), { id: 'a2' }),
      def(vwap('less_than', 1), { id: 'a3' }),
    ]);
    // 90 is over 70, the average from day 3 on; from day 1 it's 85.
    expect(fired.map(({ alert }) => alert)).toEqual(['a1']);
  });

  it('says why it can’t run on a symbol with no volume, and runs once there is some', () => {
    const feed = fakeFeed(daily([100, 100, 100, 100, 90]));
    feed.volume(false);
    const { r, fired, errors } = runner(feed);
    r.setAlerts([def(vwap('less_than'))]);
    expect(errors.at(-1)).toBe("The data vendor doesn't provide volume data for this symbol.");
    expect(r.isRunning('a1')).toBe(false);
    expect(fired).toEqual([]);
    feed.volume(true);
    expect(errors.at(-1)).toBeNull();
    expect(fired).toHaveLength(1);
  });

  it('keeps its drawing’s Source, and starts afresh with another', () => {
    const drawing = newDrawing('d1', 'anchored-vwap', [pt(0, 105)], null);
    expect(takesAlert(drawing)).toBe(true);
    expect(drawingConditionOf(drawing, 'crossing')).toEqual({
      ...condition('anchored-vwap', 'crossing', [pt(0, 105)]),
      source: 'hlc3',
    });
    expect(drawingTitle(drawing)).toBe('Anchored VWAP');
    // Today's bar from 90 to 110, at 101: its close averages 100.2, its high 102.
    const feed = fakeFeed(daily([100, 100, 100, 100, 101]));
    feed.move(90, 110, 101);
    const { r, fired } = runner(feed);
    r.setAlerts([def(vwap('greater_than', 0, 'high'))]);
    expect(fired).toEqual([]);
    r.setAlerts([def(vwap('greater_than', 0, 'close'))]);
    expect(fired).toHaveLength(1);
  });
});

describe('an alert on a Fib retracement or extension (D7b)', () => {
  /** A retracement from 100 to 200, so level 0 is at 200 and level 1 at 100, 0.5 at 150. */
  const fib = (edit: (levels: DrawingLevel[]) => void = () => {}, reverse = false): Drawing => {
    const made = newDrawing('f', 'fib-retracement', [pt(0, 100), pt(4, 200)]);
    const levels = structuredClone(made.style.levels);
    edit(levels);
    return {
      ...made,
      style: { ...made.style, levels, fib: { ...made.style.fib, reverse } },
    };
  };
  const rowOf = (coeff: number) => fib().style.levels.findIndex((level) => level.coeff === coeff);
  const coeffs = (drawing: Drawing, rows: readonly number[]) =>
    rows.map((row) => drawing.style.levels[row]?.coeff);
  const only =
    (...shown: number[]) =>
    (levels: DrawingLevel[]) => {
      for (const level of levels) level.visible = shown.includes(level.coeff);
    };
  const made = (drawing: Drawing, operator: DrawingOperator, rows?: number[]) =>
    drawingConditionOf(drawing, operator, rows) as DrawingCondition;

  it('has nine operators in TradingView’s order and words, four of them on a zone', () => {
    for (const tool of ['fib-retracement', 'trend-based-fib-extension'] as const) {
      expect(drawingOperators(tool).map((op) => op.label)).toEqual([
        'Crossing',
        'Crossing Up',
        'Crossing Down',
        'Greater Than',
        'Less Than',
        'Entering Channel',
        'Exiting Channel',
        'Inside Channel',
        'Outside Channel',
      ]);
    }
    expect(drawingOperators('fib-retracement').map((op) => isZoneOperator(op.value))).toEqual([
      false,
      false,
      false,
      false,
      false,
      true,
      true,
      true,
      true,
    ]);
  });

  it('starts on 0.5, or on the middle level shown; a zone on 0.618 and 0.382, the higher first', () => {
    expect(coeffs(fib(), firstLevels(fib(), 'crossing'))).toEqual([0.5]);
    // From 100 up to 200, 0.382 is the higher price (161.8), 0.618 the lower.
    expect(coeffs(fib(), firstLevels(fib(), 'entering'))).toEqual([0.382, 0.618]);
    // Drawn down, or reversed, it's the other way round, as TradingView's image has them.
    const down = { ...fib(), points: [pt(0, 200), pt(4, 100)] };
    expect(coeffs(down, firstLevels(down, 'inside'))).toEqual([0.618, 0.382]);
    const reversed = fib(() => {}, true);
    expect(coeffs(reversed, firstLevels(reversed, 'inside'))).toEqual([0.618, 0.382]);
    const without = fib(only(0, 0.236, 0.786, 1));
    expect(coeffs(without, firstLevels(without, 'crossing'))).toEqual([0.236]);
    expect(coeffs(without, firstLevels(without, 'entering'))).toEqual([0.236, 0.786]);
    const one = fib(only(0.786));
    expect(coeffs(one, firstLevels(one, 'less_than'))).toEqual([0.786]);
    expect(firstLevels(one, 'outside')).toEqual([]);
    expect(drawingConditionOf(one, 'outside')).toBeNull();
    expect(firstLevels(fib(only()), 'crossing')).toEqual([]);
    expect(drawingConditionOf(fib(only()), 'crossing')).toBeNull();
  });

  it('keeps its level, or its zone’s two, with their texts and the drawing’s Reverse', () => {
    const drawing = fib((levels) => {
      (levels[rowOf(0.5)] as DrawingLevel).text = 'Strong resistance';
    }, true);
    expect(made(drawing, 'crossing').fib).toEqual({
      levels: [{ row: rowOf(0.5), coeff: 0.5, text: 'Strong resistance' }],
      reverse: true,
    });
    expect(made(drawing, 'exiting', [rowOf(1), rowOf(0.236)]).fib?.levels).toEqual([
      { row: rowOf(1), coeff: 1, text: '' },
      { row: rowOf(0.236), coeff: 0.236, text: '' },
    ]);
    // As many as its operator needs.
    expect(drawingConditionOf(drawing, 'exiting', [rowOf(1)])).toBeNull();
    expect(drawingConditionOf(drawing, 'crossing', [rowOf(1), rowOf(0)])).toBeNull();
  });

  it('keeps its levels as drawn: based on log scale only when so set, on a scale that is (D7f)', () => {
    const based = fib();
    based.style.fib.logScale = true;
    const kept = (drawing: Drawing, logScale: boolean) =>
      drawingConditionOf(drawing, 'crossing', undefined, logScale)?.fib;
    const half = { levels: [{ row: rowOf(0.5), coeff: 0.5, text: '' }], reverse: false };
    expect(kept(based, true)).toEqual({ ...half, log: true });
    expect(kept(based, false)).toEqual(half);
    expect(kept(fib(), true)).toEqual(half);
  });

  it('offers the drawing’s shown levels in its settings’ order, and those the alert is on', () => {
    const drawing = fib(only(1, 0.618, 0));
    const listed = (levels: readonly { coeff: number }[]) => levels.map((level) => level.coeff);
    expect(listed(offeredLevels(drawing))).toEqual([0, 0.618, 1]);
    const hidden = { row: rowOf(0.5), coeff: 0.5, text: '' };
    expect(listed(offeredLevels(drawing, [hidden]))).toEqual([0, 0.5, 0.618, 1]);
    // Its drawing not loaded: the alert's own.
    expect(offeredLevels(null, [hidden])).toEqual([hidden]);
  });

  it('goes on the levels chosen while they’re offered, a zone never on one level twice', () => {
    const drawing = fib(only(0, 0.382, 0.618, 1));
    const offered = offeredLevels(drawing);
    const rows = (operator: DrawingOperator, chosen: Partial<typeof NO_LEVELS>) =>
      coeffs(drawing, levelRows(drawing, offered, operator, { ...NO_LEVELS, ...chosen }));
    expect(rows('crossing', {})).toEqual([0.382]);
    expect(rows('crossing', { single: rowOf(1) })).toEqual([1]);
    // One since hidden: its first one.
    expect(rows('crossing', { single: rowOf(0.5) })).toEqual([0.382]);
    expect(rows('entering', {})).toEqual([0.382, 0.618]);
    expect(rows('entering', { upper: rowOf(0) })).toEqual([0, 0.618]);
    expect(rows('entering', { lower: rowOf(1) })).toEqual([0.382, 1]);
    expect(rows('entering', { upper: rowOf(1), lower: rowOf(0) })).toEqual([1, 0]);
    expect(rows('entering', { upper: rowOf(0.618) })[0]).toBe(0.618);
    expect(new Set(rows('entering', { upper: rowOf(0.618) })).size).toBe(2);
    expect(rows('entering', { lower: rowOf(0.382) })[1]).toBe(0.382);
    expect(new Set(rows('entering', { lower: rowOf(0.382) })).size).toBe(2);
    expect(new Set(rows('entering', { upper: rowOf(1), lower: rowOf(1) })).size).toBe(2);
    // Without its drawing, among its own.
    const own = [
      { row: 3, coeff: 0.382, text: '' },
      { row: 5, coeff: 0.618, text: '' },
    ];
    expect(levelRows(null, own, 'inside', { ...NO_LEVELS, upper: 5, lower: 3 })).toEqual([5, 3]);
    expect(levelRows(null, own, 'crossing', { ...NO_LEVELS, upper: 5, lower: 3 })).toEqual([3]);
    expect(levelRows(null, own.slice(1), 'inside', NO_LEVELS)).toEqual([]);
  });

  it('is named by its operator, tool and levels; its message is its one level’s text', () => {
    const words = (c: DrawingCondition) => drawingAlertText('NASDAQ:AAPL', '1D', c);
    expect(words(made(fib(), 'crossing'))).toBe('AAPL, 1D Crossing Fib retracement level 0.5');
    expect(words(made(fib(), 'entering'))).toBe(
      'AAPL, 1D Entering Channel Fib retracement levels 0.382 and 0.618',
    );
    const extension = newDrawing('e', 'trend-based-fib-extension', [
      pt(0, 100),
      pt(2, 200),
      pt(3, 150),
    ]);
    expect(words(made(extension, 'crossing_up', [rowOf(1)]))).toBe(
      'AAPL, 1D Crossing Up trend-based fib extension level 1',
    );
    const named = fib((levels) => {
      (levels[rowOf(0.5)] as DrawingLevel).text = ' Strong resistance ';
      (levels[rowOf(0.382)] as DrawingLevel).text = 'Zone';
      (levels[rowOf(0.618)] as DrawingLevel).text = 'Zone';
    });
    const message = (operator: DrawingOperator) =>
      drawingMessage('NASDAQ:AAPL', '1D', made(named, operator));
    // "Strong resistance", as its level's text is, in TradingView's image.
    expect(message('crossing')).toBe('Strong resistance');
    expect(message('entering')).toBe(
      'AAPL, 1D Entering Channel Fib retracement levels 0.382 and 0.618',
    );
    expect(drawingMessage('NASDAQ:AAPL', '1D', made(fib(), 'crossing'))).toBe(
      'AAPL, 1D Crossing Fib retracement level 0.5',
    );
  });

  it('has its clock mark on its level, a zone’s on its higher one, one mark a level', () => {
    const on = (id: string, c: DrawingCondition, status: AlertDef['status'] = 'active') =>
      def(c, { id, status });
    expect(markRow(made(fib(), 'crossing'))).toBe(rowOf(0.5));
    expect(markRow(made(fib(), 'inside'))).toBe(rowOf(0.382));
    expect(markRow(made(fib(), 'inside', [rowOf(1), rowOf(0)]))).toBe(rowOf(0));
    expect(markRow(condition('rectangle', 'inside', [pt(0, 1), pt(1, 2)]))).toBeNull();
    const alerts = [
      on('a', made(fib(), 'crossing'), 'triggered'),
      on('b', made(fib(), 'crossing', [rowOf(1)]), 'triggered'),
      on('c', made(fib(), 'greater_than')),
      on('d', made(fib(), 'entering')),
    ];
    expect(
      drawingAlertMarks(alerts, 'BINANCE:BTCUSDT').map(({ drawing, level, state }) => [
        drawing,
        level,
        state,
      ]),
    ).toEqual([
      ['f', rowOf(0.5), 'active'],
      ['f', rowOf(1), 'stopped'],
      ['f', rowOf(0.382), 'active'],
    ]);
    const at = (coeff: number) => markAlert(alerts, 'BINANCE:BTCUSDT', 'f', rowOf(coeff))?.id;
    expect([at(0.5), at(1), at(0.382), at(0.618)]).toEqual(['c', 'b', 'd', undefined]);
    expect(alertOn(alerts, 'BINANCE:BTCUSDT', 'f')?.id).toBe('c');
  });

  it('is on a retracement or an extension with a level that shows, not on a Fib channel', () => {
    expect(takesAlert(fib())).toBe(true);
    expect(takesAlert(fib(only()))).toBe(false);
    expect(takesAlert({ ...fib(), pane: 'rsi-2' })).toBe(false);
    const three = [pt(0, 100), pt(2, 200), pt(3, 150)];
    expect(takesAlert(newDrawing('e', 'trend-based-fib-extension', three))).toBe(true);
    expect(takesAlert(newDrawing('c', 'fib-channel', three))).toBe(false);
  });

  it('triggers at its level’s price, and a zone’s as the price enters between its two', () => {
    const feed = fakeFeed(daily([90, 91, 92, 93, 140]));
    const { r, fired } = runner(feed);
    r.setAlerts([
      def(made(fib(), 'crossing'), { id: 'half' }),
      def(made(fib(), 'entering'), { id: 'zone' }),
      def(made(fib(), 'less_than', [rowOf(1)]), { id: 'under' }),
    ]);
    // 0.618 is at 138.2, under the price: it's in the zone already.
    feed.tick(149);
    expect(fired).toEqual([]);
    feed.tick(150);
    expect(fired.map((f) => f.alert)).toEqual(['half']);
    expect(fired[0]?.message).toBe('BTCUSDT, 1D Crossing Fib retracement level 0.5');
    feed.tick(165);
    feed.tick(161);
    expect(fired.map((f) => f.alert)).toEqual(['half', 'zone']);
    feed.tick(99.9);
    expect(fired.map((f) => f.alert)).toEqual(['half', 'zone', 'under']);
  });

  it('runs on when its level’s text changes, and afresh when its price does', () => {
    const feed = fakeFeed(daily([90, 91, 92, 93, 140]));
    const { r, fired, errors } = runner(feed);
    const alert = def(made(fib(), 'crossing'), { trigger: 'bar' });
    r.setAlerts([alert]);
    const text = fib((levels) => {
      (levels[rowOf(0.5)] as DrawingLevel).text = 'Half';
    });
    r.setAlerts([{ ...alert, condition: made(text, 'crossing') }]);
    expect(errors).toEqual([null]);
    feed.tick(151);
    expect(fired.map((f) => f.message)).toEqual(['Half']);
    r.setAlerts([
      {
        ...alert,
        condition: made(
          fib(() => {}, true),
          'crossing',
          [rowOf(0.236)],
        ),
      },
    ]);
    expect(errors).toEqual([null, null]);
  });

  it('triggers where its level is drawn on a logarithmic scale, afresh when the scale turns', () => {
    const feed = fakeFeed(daily([90, 91, 92, 93, 140]));
    const { r, fired, errors } = runner(feed);
    const based = fib();
    based.style.fib.logScale = true;
    const on = (logScale: boolean) =>
      drawingConditionOf(based, 'crossing', undefined, logScale) as DrawingCondition;
    const alert = def(on(true), { trigger: 'bar' });
    r.setAlerts([alert]);
    // 0.5 of 100 to 200 is at 141.42 there, not at 150.
    feed.tick(141.4);
    expect(fired).toEqual([]);
    feed.tick(141.5);
    expect(fired).toHaveLength(1);
    r.setAlerts([{ ...alert, condition: on(false) }]);
    expect(errors).toEqual([null, null]);
    feed.tick(149.9);
    expect(fired).toHaveLength(1);
    feed.tick(150);
    expect(fired).toHaveLength(2);
  });
});

describe('the clock marks of a chart’s drawings', () => {
  const on = (
    id: string,
    drawing: string,
    status: AlertDef['status'],
    symbol = 'BINANCE:BTCUSDT',
  ) => def({ ...condition('trend-line', 'crossing', RISING), drawing }, { id, status, symbol });

  it('mark each drawing of the symbol with alerts, active while one of them is', () => {
    const alerts = [
      on('a', 'line-1', 'triggered'),
      on('b', 'line-1', 'active'),
      // An active one marks it active, whatever comes after it.
      on('f', 'line-1', 'stopped'),
      on('c', 'line-2', 'stopped'),
      on('d', 'line-3', 'active', 'BINANCE:ETHUSDT'),
      {
        ...on('e', 'line-4', 'active'),
        condition: { kind: 'price', operator: 'crossing', value: 100, precision: 2 },
      } as AlertDef,
    ];
    const title = 'BTCUSDT, 1D Crossing trendline';
    expect(drawingAlertMarks(alerts, 'binance:btcusdt')).toEqual([
      // Its tooltip names each of its alerts, one a line.
      { drawing: 'line-1', level: null, state: 'active', title: `${title}\n${title}\n${title}` },
      { drawing: 'line-2', level: null, state: 'stopped', title },
    ]);
    expect(drawingAlertMarks(alerts, 'BINANCE:ETHUSDT')).toEqual([
      {
        drawing: 'line-3',
        level: null,
        state: 'active',
        title: 'ETHUSDT, 1D Crossing trendline',
      },
    ]);
  });

  it('open the drawing’s first active alert, else its first', () => {
    const alerts = [
      on('a', 'line-1', 'triggered'),
      on('b', 'line-1', 'active'),
      on('c', 'line-2', 'stopped'),
      on('d', 'line-2', 'triggered'),
    ];
    expect(markAlert(alerts, 'BINANCE:BTCUSDT', 'line-1', null)?.id).toBe('b');
    expect(markAlert(alerts, 'BINANCE:BTCUSDT', 'line-2', null)?.id).toBe('c');
    expect(markAlert(alerts, 'BINANCE:ETHUSDT', 'line-1', null)).toBeNull();
    expect(markAlert(alerts, 'BINANCE:BTCUSDT', 'gone', null)).toBeNull();
    // The toolbar's alert button is lit by an active one alone.
    expect(alertOn(alerts, 'BINANCE:BTCUSDT', 'line-1')?.id).toBe('b');
    expect(alertOn(alerts, 'BINANCE:BTCUSDT', 'line-2')).toBeNull();
    expect(alertOn(alerts, 'BINANCE:ETHUSDT', 'line-1')).toBeNull();
  });
});

describe('drawing alerts in the store', () => {
  let stored: Map<string, string>;
  beforeEach(() => {
    stored = new Map();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => stored.set(key, value),
        removeItem: (key: string) => stored.delete(key),
      },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const made = (overrides: Partial<NewAlert> = {}): NewAlert => ({
    name: '',
    symbol: 'BINANCE:BTCUSDT',
    interval: '1D',
    script: null,
    condition: condition('trend-line', 'crossing', RISING),
    trigger: 'bar',
    message: '',
    popup: true,
    sound: false,
    ...overrides,
  });

  it('are kept across a reload, with their drawing, shape, trigger and hours', () => {
    const store = new AlertStore();
    const alert = store.create(made({ session: 'extended' }));
    const channel = store.create(
      made({ condition: condition('parallel-channel', 'exiting', [pt(0, 1), pt(1, 2), pt(0, 3)]) }),
    );
    expect(new AlertStore().get().alerts).toEqual([alert, channel]);
  });

  it('keep a Fib tool’s level or zone, and leave out one whose levels don’t fit its operator', () => {
    const drawing = newDrawing('f', 'fib-retracement', [pt(0, 100), pt(4, 200)]);
    const store = new AlertStore();
    const one = store.create(
      made({ condition: drawingConditionOf(drawing, 'crossing') as DrawingCondition }),
    );
    const zone = store.create(
      made({ condition: drawingConditionOf(drawing, 'entering') as DrawingCondition }),
    );
    const reversed = structuredClone(drawing);
    reversed.style.fib.reverse = true;
    const turned = store.create(
      made({ condition: drawingConditionOf(reversed, 'crossing') as DrawingCondition }),
    );
    expect(new AlertStore().get().alerts).toEqual([one, zone, turned]);
    expect((turned.condition as DrawingCondition).fib?.reverse).toBe(true);
    // Its levels even on a logarithmic scale (D7f), kept as true alone.
    const logged = { levels: [{ row: 4, coeff: 0.5, text: '' }], reverse: false };
    const read = (log: unknown) => {
      const alert = { ...one, condition: { ...one.condition, fib: { ...logged, log } } };
      stored.set(ALERTS_KEY, JSON.stringify([alert]));
      const [back] = new AlertStore().get().alerts;
      return (back as AlertDef & { condition: DrawingCondition }).condition.fib;
    };
    expect(read(true)).toEqual({ ...logged, log: true });
    expect(read('yes')).toEqual(logged);
    const bad = (alert: AlertDef, fib: unknown) => ({
      ...alert,
      condition: { ...alert.condition, fib },
    });
    const level = { row: 4, coeff: 0.5, text: '' };
    stored.set(
      ALERTS_KEY,
      JSON.stringify([
        bad(one, undefined),
        bad(one, { levels: [level, { ...level, row: 5 }], reverse: false }),
        bad(one, { levels: [{ ...level, row: -1 }], reverse: false }),
        bad(one, { levels: [{ ...level, row: 1.5 }], reverse: false }),
        bad(one, { levels: [{ ...level, coeff: null }], reverse: false }),
        bad(one, { levels: [null], reverse: false }),
        bad(zone, { levels: [level], reverse: false }),
        bad(zone, { levels: [level, level], reverse: false }),
      ]),
    );
    expect(new AlertStore().get().alerts).toEqual([]);
    // One without its text or Reverse reads as none and off.
    stored.set(ALERTS_KEY, JSON.stringify([bad(one, { levels: [{ row: 4, coeff: 0.5 }] })]));
    expect(new AlertStore().get().alerts[0]?.condition).toEqual({
      ...one.condition,
      fib: { levels: [level], reverse: false },
    });
  });

  it('keep a position’s account, symbol and Qty, and leave out one without its symbol', () => {
    const store = new AlertStore();
    const alert = store.create(
      made({ condition: hits(positionOn('short-position', [100, 90, 105])), trigger: 'once' }),
    );
    expect(new AlertStore().get().alerts).toEqual([alert]);
    const { position } = alert.condition as DrawingCondition;
    const read = (changed: unknown, trigger = 'once') => {
      const condition = { ...alert.condition, position: changed };
      stored.set(ALERTS_KEY, JSON.stringify([{ ...alert, condition, trigger }]));
      return new AlertStore().get().alerts;
    };
    expect(read(undefined)).toEqual([]);
    expect(read({ ...position, symbol: { currency: 'USD' } })).toEqual([]);
    expect(read({ ...position, symbol: { tick: 1 } })).toEqual([]);
    // A damaged account reads as the settings read theirs: its defaults.
    expect(read({ ...position, account: { accountSize: 'much' } })).toEqual([alert]);
    // It has one trigger.
    expect(read(position, 'bar')).toEqual([alert]);
  });

  it('a position’s stays active after its entry, which it keeps, and ends at its exit', () => {
    const store = new AlertStore();
    const condition = hits(positionOn('long-position', [100, 110, 95]));
    const alert = store.create(made({ condition, trigger: 'once' }));
    const entered = (list = store) => {
      const { condition: kept } = list.get().alerts[0] as AlertDef;
      return kept.kind === 'drawing' ? kept.position?.entered : null;
    };
    store.fire(alert, 'En', 1, true);
    expect(store.get().alerts[0]?.status).toBe('active');
    expect(entered()).toBe(true);
    // Kept across a reload, so its entry isn't told twice.
    expect(entered(new AlertStore())).toBe(true);
    // Edited while it runs, it goes on.
    const { id, created: _, status: __, ...rest } = store.get().alerts[0] as AlertDef;
    store.update(id, { ...rest, name: 'Mine' });
    expect(entered()).toBe(true);
    store.fire(alert, 'TP', 2);
    expect(store.get().alerts[0]?.status).toBe('triggered');
    expect(store.get().log.map((entry) => entry.message)).toEqual(['TP', 'En']);
    // Started again, it looks for its entry again; so does one edited after it ended.
    store.restart(id);
    expect(store.get().alerts[0]?.status).toBe('active');
    expect(entered()).toBeUndefined();
    store.fire(alert, 'En', 3, true);
    store.fire(alert, 'SL', 4);
    store.update(id, { ...rest });
    expect(store.get().alerts[0]?.status).toBe('active');
    expect(entered()).toBeUndefined();
  });

  it('drop the drawing’s own name an alert saved before D7b kept', () => {
    const store = new AlertStore();
    const alert = store.create(made());
    const old = { ...alert, condition: { ...alert.condition, name: 'Neckline' } };
    stored.set(ALERTS_KEY, JSON.stringify([old]));
    expect(new AlertStore().get().alerts).toEqual([alert]);
  });

  it('keep an Anchored VWAP’s Source, and leave out one without it (D9c)', () => {
    const store = new AlertStore();
    const on = { ...condition('anchored-vwap', 'crossing', [pt(1, 10)]), source: 'ohlc4' as const };
    const { id: _, status: _status, created: _created, ...alert } = def(on);
    store.create(alert, 1);
    const kept = JSON.parse(stored.get(ALERTS_KEY) ?? '[]') as { condition: object }[];
    expect(new AlertStore().get().alerts.map((alert) => alert.condition)).toEqual([on]);
    for (const source of [undefined, 'volume']) {
      const damaged = kept.map((alert) => ({ ...alert, condition: { ...on, source } }));
      stored.set(ALERTS_KEY, JSON.stringify(damaged));
      expect(new AlertStore().get().alerts).toEqual([]);
    }
  });

  it('leave out a damaged one: an unknown tool, an operator not its own, a shape that doesn’t fit', () => {
    const store = new AlertStore();
    const alert = store.create(made());
    const bad = (c: Record<string, unknown>) => ({
      ...alert,
      condition: { ...alert.condition, ...c },
    });
    stored.set(
      ALERTS_KEY,
      JSON.stringify([
        bad({ tool: 'fib-channel' }),
        // A Fib tool's without its level.
        bad({ tool: 'fib-retracement' }),
        bad({ operator: 'entering' }),
        bad({ points: [pt(0, 1)] }),
        bad({ points: [pt(0, 1), { time: 'x', price: 2 }] }),
        bad({ drawing: '../../etc' }),
        bad({ drawing: 7 }),
      ]),
    );
    expect(new AlertStore().get().alerts).toEqual([]);
  });

  it('read a vertical line’s as Once only, and a missing trigger as Once only', () => {
    const store = new AlertStore();
    const vertical = store.create(
      made({ condition: condition('vertical-line', 'crossing', [pt(9, 0)]), trigger: 'bar' }),
    );
    const plain = store.create(made());
    stored.set(ALERTS_KEY, JSON.stringify([vertical, { ...plain, trigger: 'sometimes' }]));
    expect(new AlertStore().get().alerts.map((a) => a.trigger)).toEqual(['once', 'once']);
  });

  it('stop after triggering when Once only, and stay active otherwise', () => {
    const store = new AlertStore(false);
    const once = store.create(made({ trigger: 'once' }));
    const bar = store.create(made());
    store.fire(once, 'hit', 1);
    store.fire(bar, 'hit', 2);
    expect(store.get().alerts.map((a) => a.status)).toEqual(['triggered', 'active']);
  });

  it('replace their list at once (the drawings’ edits), saving only a change', () => {
    const store = new AlertStore();
    const alert = store.create(made());
    const before = stored.get(ALERTS_KEY);
    store.setAlerts(store.get().alerts);
    expect(stored.get(ALERTS_KEY)).toBe(before);
    const moved = {
      ...alert,
      condition: condition('trend-line', 'crossing', [pt(0, 1), pt(3, 4)]),
    };
    store.setAlerts([moved]);
    expect(new AlertStore().get().alerts).toEqual([moved]);
  });

  /**
   * The store and the runner as AlertsHost wires them: each change of the alerts reaches the
   * runner at once, within the store's own change, so a drawing alert can trigger inside it.
   */
  function hosted(feed: ReturnType<typeof fakeFeed>): AlertStore {
    const store = new AlertStore();
    const r = new AlertRunner({
      makeFeed: (callbacks) => feed.make(callbacks),
      compile: (source) => compileScript(source),
      onFire: (alert, message, time) => store.fire(alert, message, time),
      onError: (alert, message) => store.setError(alert.id, message),
      now: () => Date.UTC(2026, 0, 9, 12),
    });
    runners.push(r);
    let alerts = store.get().alerts;
    r.setAlerts(alerts);
    store.subscribe(() => {
      const next = store.get().alerts;
      if (next === alerts) return;
      alerts = next;
      r.setAlerts(alerts);
    });
    return store;
  }

  /** Today (day 4) line A has fallen to 98, under the price of 100; line B has risen to 102. */
  const lineA = (operator: DrawingOperator): DrawingCondition => ({
    ...condition('trend-line', operator, [pt(1, 104), pt(2, 102)]),
    drawing: 'A',
  });
  const lineB = (operator: DrawingOperator): DrawingCondition => ({
    ...condition('trend-line', operator, [pt(1, 96), pt(2, 98)]),
    drawing: 'B',
  });
  const statuses = (alerts: readonly AlertDef[]) => alerts.map((a) => a.status);

  it('save an alert that triggers as it is made, its bars already in, as triggered', () => {
    const store = hosted(fakeFeed(daily([90, 91, 92, 93, 100])));
    store.create(made({ condition: lineA('greater_than'), trigger: 'once' }));
    expect(statuses(store.get().alerts)).toEqual(['triggered']);
    // Saved as it stands: a reload doesn't bring it back to trigger again.
    const reloaded = new AlertStore().get();
    expect(statuses(reloaded.alerts)).toEqual(['triggered']);
    expect(reloaded.log).toHaveLength(1);
  });

  it('save both of two alerts one update triggers, each in the log', () => {
    // The real check of 2026-12-23: the second triggered within the first one's change, and the
    // first's save, made after, put back its status and log as they were before the second.
    const feed = fakeFeed(daily([90, 91, 92, 93, 100]));
    const store = hosted(feed);
    feed.hold('unloaded');
    const over = store.create(made({ condition: lineA('greater_than'), trigger: 'once' }));
    store.create(made({ condition: lineB('greater_than'), trigger: 'once' }));
    const under = store.create(made({ condition: lineB('less_than'), trigger: 'once' }));
    feed.hold('ready');
    expect(statuses(store.get().alerts)).toEqual(['triggered', 'active', 'triggered']);
    const reloaded = new AlertStore().get();
    expect(statuses(reloaded.alerts)).toEqual(['triggered', 'active', 'triggered']);
    expect(reloaded.log.map((entry) => entry.alert).sort()).toEqual([over.id, under.id].sort());
  });

  it('save a change a listener makes as it hears of another: the log cleared, then an alert', () => {
    const store = new AlertStore();
    const alert = store.create(made({ trigger: 'once' }));
    let heard = false;
    store.subscribe(() => {
      if (heard) return;
      heard = true;
      store.fire(alert, 'hit', 1);
    });
    store.clearLog();
    const reloaded = new AlertStore().get();
    expect(reloaded.log.map((entry) => entry.message)).toEqual(['hit']);
    expect(statuses(reloaded.alerts)).toEqual(['triggered']);
  });
});
