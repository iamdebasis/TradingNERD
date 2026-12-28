import type { Drawing, DrawingPoint, PositionTool } from './drawings.ts';
import type { Bar, SymbolKind } from './market.ts';

/**
 * TradingView's Long position and Short position (D9a; docs/SPEC.md §4.58): a trade planned on the
 * chart. What its settings keep, its sums by the formulas TradingView publishes, and how its trade
 * ran over the bars. The chart draws it (packages/chart, positions.ts), the settings and the alerts
 * use the same sums.
 */

/**
 * The Stats drop-down's thirteen, in its order (TradingView's Help Center, Long position: its image
 * of February 2026): TP is the target ("take profit"), SL the stop ("stop loss").
 */
export const POSITION_STATS = [
  'tpOffset',
  'tpPercent',
  'tpTicks',
  'tpAmount',
  'tpPnl',
  'pnl',
  'qty',
  'ratio',
  'slOffset',
  'slPercent',
  'slTicks',
  'slAmount',
  'slPnl',
] as const;
export type PositionStat = (typeof POSITION_STATS)[number];

export const POSITION_STAT_NAMES: Record<PositionStat, string> = {
  tpOffset: 'TP price offset',
  tpPercent: 'TP percent offset',
  tpTicks: 'TP tick offset',
  tpAmount: 'TP amount',
  tpPnl: 'TP PL',
  pnl: 'Open/closed PL',
  qty: 'Qty',
  ratio: 'Risk/reward ratio',
  slOffset: 'SL price offset',
  slPercent: 'SL percent offset',
  slTicks: 'SL tick offset',
  slAmount: 'SL amount',
  slPnl: 'SL PL',
};

/**
 * The account's currencies, after "Default", the symbol's own: TradingView's list as far as its
 * blog's GIF of 25 December 2024 scrolls it (USD to INR), then the other currencies its Pine
 * Script names, by name (their place is provisional: docs/SPEC.md §11 item 598).
 */
export const ACCOUNT_CURRENCIES =
  'USD EUR AUD GBP NZD CAD CHF HKD JPY NOK RUB SEK SGD TRY ZAR BTC ETH MYR KRW USDT INR AED ARS BDT BHD BRL CLP CNY COP CZK DKK EGP HUF IDR ILS ISK KES KWD LKR MAD MXN NGN PEN PHP PKR PLN QAR RON RSD SAR THB TND TWD VES VND'.split(
    ' ',
  ) as readonly string[];

/** The Risk field is a share of the account, "%", or an amount in its currency. */
export const RISK_MODES = ['percent', 'amount'] as const;
export type RiskMode = (typeof RISK_MODES)[number];

/** The most decimals QTY precision offers, after "Default" (provisional: §11 item 595). */
export const MAX_QTY_PRECISION = 8;

/** A position's Inputs, and what of its Style no other tool has (protocol 40). */
export interface PositionSettings {
  accountSize: number;
  /** One of ACCOUNT_CURRENCIES, or null for "Default": the symbol's own. */
  currency: string | null;
  lotSize: number;
  /** In percents of the account or in its currency, as `riskMode` says. */
  risk: number;
  riskMode: RiskMode;
  leverage: number;
  /** Qty's decimals, 0 to MAX_QTY_PRECISION, or null for "Default". */
  qtyPrecision: number | null;
  /** The zone up to the target and the one to the stop, "#RRGGBBAA". */
  profitColor: string;
  stopColor: string;
  /** Compact stats mode: the labels' numbers without their names. */
  compact: boolean;
  stats: Record<PositionStat, boolean>;
}

/**
 * TradingView's own defaults (Charting Library docs, RiskrewardlongLineToolOverrides and
 * RiskrewardshortLineToolOverrides, read 2026-12-28: accountSize 1000, currency NONE, lotSize 1,
 * risk 25 in percents, profitBackground rgba(8, 153, 129, 0.2), stopBackground
 * rgba(242, 54, 69, 0.2), compact false; the leverage and QTY precision its Help Center's image of
 * the Inputs tab, 10000.0 and Default). Every stat but the two levels' own PnL at first (its labels
 * in every image of a tool just placed).
 */
export const DEFAULT_POSITION: PositionSettings = {
  accountSize: 1000,
  currency: null,
  lotSize: 1,
  risk: 25,
  riskMode: 'percent',
  leverage: 10_000,
  qtyPrecision: null,
  profitColor: '#08998133',
  stopColor: '#F2364533',
  compact: false,
  stats: Object.fromEntries(
    POSITION_STATS.map((stat) => [stat, stat !== 'tpPnl' && stat !== 'slPnl']),
  ) as Record<PositionStat, boolean>,
};

/** What the Inputs' numbers may be (ours: this only guards the sums; TradingView sets no limit). */
export const MAX_POSITION_NUMBER = 1e15;
/** The least account, lot and leverage: none can be nothing. */
export const MIN_POSITION_NUMBER = 1e-9;

/**
 * A price on the symbol's ticks, where a position's three always are, as its dialog counts them
 * ("Ticks"): the nearest one, with no rounding error in its last digits. As it is with no tick.
 */
export function toTick(price: number, tick: number): number {
  if (!(tick > 0)) return price;
  return Number((Math.round(price / tick) * tick).toPrecision(15));
}

export interface PositionLevels {
  entry: number;
  target: number;
  stop: number;
}

/** A position's prices, from its points (see TOOL_POINTS), or null for another drawing. */
export function positionLevels(points: readonly DrawingPoint[]): PositionLevels | null {
  const [entry, , target, stop] = points;
  if (!entry || !target || !stop) return null;
  return { entry: entry.price, target: target.price, stop: stop.price };
}

/** One level's numbers: how far from the entry, and what the account is worth there. */
export interface PositionSide {
  /** The price from the entry to it, never negative. */
  offset: number;
  /** The same in percents of the entry, or null for an entry of 0. */
  percent: number | null;
  ticks: number;
  /** The account once the trade ends there, and what it won or lost: in the account's currency. */
  amount: number | null;
  pnl: number | null;
}

export interface PositionSums {
  /** Null while its currency's rate isn't known. */
  qty: number | null;
  target: PositionSide;
  stop: PositionSide;
  /** Null when its stop is at its entry. */
  ratio: number | null;
}

/** What a position's sums need of its settings: an alert on it keeps these. */
export type PositionAccount = Pick<
  PositionSettings,
  'accountSize' | 'currency' | 'lotSize' | 'risk' | 'riskMode' | 'leverage' | 'qtyPrecision'
>;

/** A position's settings as its sums need them, the rest left out. */
export function positionAccount(settings: PositionAccount): PositionAccount {
  const { accountSize, currency, lotSize, risk, riskMode, leverage, qtyPrecision } = settings;
  return { accountSize, currency, lotSize, risk, riskMode, leverage, qtyPrecision };
}

export interface PositionInput {
  long: boolean;
  levels: PositionLevels;
  settings: PositionAccount;
  /** The symbol's smallest price move. */
  tick: number;
  /**
   * What one unit of the account's currency is in the symbol's: 1 when they're the same, null
   * while it isn't known, when the sums that need it aren't either.
   */
  rate: number | null;
}

/**
 * A position's sums, by TradingView's formulas (its Help Center, How to use long and short position
 * drawing tools, read 2026-12-28), its point value 1 for every symbol we have:
 *
 *     Qty = min(QtyRisk, QtyLvg)
 *     QtyRisk = (RiskSize / ((EntryPrice - StopPrice) * Point value)) / Lot size
 *     QtyLvg = (Account size * Leverage / (EntryPrice * Point value)) / Lot size
 *     Amount = AccountSize + (ProfitPrice - EntryPrice) * Qty * Point value * Lot size
 *     Risk/reward ratio = (ProfitPrice - EntryPrice) / (EntryPrice - StopPrice)
 *
 * and a short position's the other way round. An account in another currency buys with its worth in
 * the symbol's, and its results are turned back into its own: the rate counts once each way.
 * (TradingView's GIF of 25 December 2024 counts it twice: €1,000 with 25% at risk ends at 732.09
 * there, 750 here.)
 */
export function positionSums({ long, levels, settings, tick, rate }: PositionInput): PositionSums {
  const { entry, target, stop } = levels;
  const { accountSize, lotSize, leverage, risk, riskMode } = settings;
  const way = long ? 1 : -1;
  const gain = way * (target - entry);
  const loss = way * (entry - stop);
  const riskSize = riskMode === 'percent' ? (risk / 100) * accountSize : risk;
  let qty: number | null = null;
  if (rate !== null && rate > 0) {
    const byRisk = loss > 0 ? (riskSize * rate) / loss / lotSize : Number.POSITIVE_INFINITY;
    const byLeverage =
      entry > 0 ? (accountSize * rate * leverage) / entry / lotSize : Number.POSITIVE_INFINITY;
    const least = Math.min(byRisk, byLeverage);
    if (Number.isFinite(least)) qty = least;
  }
  const side = (offset: number, sign: 1 | -1): PositionSide => {
    const pnl = qty === null || rate === null ? null : (sign * offset * qty * lotSize) / rate;
    return {
      offset,
      percent: entry === 0 ? null : (offset / Math.abs(entry)) * 100,
      ticks: tick > 0 ? Math.round(offset / tick) : 0,
      amount: pnl === null ? null : accountSize + pnl,
      pnl,
    };
  };
  return {
    qty,
    target: side(gain, 1),
    stop: side(loss, -1),
    ratio: loss > 0 ? gain / loss : null,
  };
}

/** What a position has won or lost at a price, in its account's currency (an alert's PnL). */
export function positionPnlAt(input: PositionInput, price: number): number | null {
  const { qty } = positionSums(input);
  if (qty === null || input.rate === null) return null;
  const move = (input.long ? 1 : -1) * (price - input.levels.entry);
  return (move * qty * input.settings.lotSize) / input.rate;
}

/**
 * Qty as its label writes it (TradingView's images, measured: docs/SPEC.md §4.58): a stock's cut to
 * whole shares (28.74 is 28, 657.9 is 657), everything else to three decimals (0.03958 is 0.04,
 * 1.5432 is 1.543); QTY precision's own count of decimals, rounded.
 */
export function positionQty(qty: number, precision: number | null, shares: boolean): string {
  if (precision !== null) return trimmed(qty, precision);
  return shares ? String(Math.trunc(settled(qty))) : trimmed(qty, 3);
}

/**
 * Whether a symbol of this kind counts in whole shares: every one but a coin and a formula. A
 * stock's Qty does, and an index's (TradingView's images: NIFTY's is 1 where the formula gives
 * 1.06; docs/SPEC.md §4.58).
 */
export function inWholeShares(kind: SymbolKind): boolean {
  return kind !== 'spot' && kind !== 'spread';
}

/** An amount as its label writes it: at most two decimals, no commas (1250, 1322.4, 732.09). */
export function positionAmount(amount: number): string {
  return trimmed(amount, 2);
}

/** A level's PnL as its label writes it: two decimals always (250.00, −250.00). */
export function positionPnl(pnl: number): string {
  return withMinus(settled(pnl).toFixed(2));
}

/** The risk/reward ratio, at most two decimals (1, 1.29, 0.55). */
export function positionRatio(ratio: number): string {
  return trimmed(ratio, 2);
}

/**
 * A number without its sum's rounding error: 250 at risk on an entry of 1.1 with its stop at 1 is
 * 2,500 shares, and comes out as 2499.9999999999977, which cutting to whole ones would make 2,499.
 */
function settled(value: number): number {
  return Number(value.toPrecision(12));
}

function trimmed(value: number, decimals: number): string {
  const text = settled(value).toFixed(decimals);
  return withMinus(text.includes('.') ? text.replace(/\.?0+$/, '') : text);
}

/** With TradingView's minus sign, U+2212, and none before a zero. */
function withMinus(text: string): string {
  if (!text.startsWith('-')) return text;
  return /[1-9]/.test(text) ? `\u2212${text.slice(1)}` : text.slice(1);
}

/** How a position's trade ran over its box's bars. */
export interface PositionRun {
  /** The bar it was entered on, or null while its entry's price hasn't been reached. */
  entry: number | null;
  /** The bar it ended on, at its target or its stop, or null while it's open. */
  exit: number | null;
  end: 'target' | 'stop' | null;
  /** The last bar it's worked out to, and its close: an open position's PnL is up to there. */
  last: number;
  close: number;
}

/**
 * How a trade planned on bars `from` to `to` ran (their indices, both counted), as TradingView
 * shows it: entered on the first bar whose range holds the entry's price, a wick counting, and
 * ended on the first that reaches the target or the stop from there; what's left open is worth the
 * close of the box's last bar ("PositionRightEdgeClosePrice"), or the last price when the whole box
 * is ahead of the bars ("LastPrice": its Help Center's formulas, and its images, measured:
 * docs/SPEC.md §4.58). Null with no bar to go by.
 *
 * Which came first on a bar that holds several of the three prices, a bar alone can't say. Read as
 * TradingView's Strategy Tester does: from the open to the nearer of the high and the low, then to
 * the other, then to the close, an open halfway going up first (its Pine Script manual, Broker
 * emulator; packages/pine, strategy.ts). No source shows the drawing's own rule: provisional, §11
 * item 594.
 */
export function positionRun(
  bars: readonly Bar[],
  from: number,
  to: number,
  long: boolean,
  { entry, target, stop }: PositionLevels,
): PositionRun | null {
  const end = Math.min(Math.floor(to), bars.length - 1);
  const closing = bars[end];
  if (!closing) return null;
  const run: PositionRun = { entry: null, exit: null, end: null, last: end, close: closing.close };
  for (let i = Math.max(0, Math.ceil(from)); i <= end; i++) {
    const bar = bars[i] as Bar;
    const entered = run.entry !== null;
    if (!entered && !(bar.low <= entry && entry <= bar.high)) continue;
    if (!entered) run.entry = i;
    // Most bars reach neither: only one that does needs its path.
    const reached = long
      ? bar.high >= target || bar.low <= stop
      : bar.low <= target || bar.high >= stop;
    if (!reached) continue;
    const hit = firstReached(bar, entered ? null : entry, long, target, stop);
    if (!hit) continue;
    return { ...run, exit: i, end: hit, last: i, close: hit === 'target' ? target : stop };
  }
  return run;
}

/**
 * The level a bar reaches first along its path (see `positionRun`), after it has touched `entry`
 * when it's the bar the trade is entered on; null for neither.
 */
function firstReached(
  bar: Bar,
  entry: number | null,
  long: boolean,
  target: number,
  stop: number,
): 'target' | 'stop' | null {
  const highFirst = bar.high - bar.open <= bar.open - bar.low;
  const path = highFirst
    ? [bar.open, bar.high, bar.low, bar.close]
    : [bar.open, bar.low, bar.high, bar.close];
  // The price it's at, or none until the entry is touched. A bar that opens past a level has
  // reached it at once.
  let at = entry === null ? bar.open : null;
  if (at !== null) {
    if (long ? at >= target : at <= target) return 'target';
    if (long ? at <= stop : at >= stop) return 'stop';
  }
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1] as number;
    const to = path[i] as number;
    if (at === null) {
      if (entry === null || Math.min(from, to) > entry || Math.max(from, to) < entry) continue;
      at = entry;
    }
    // From there to this leg's end.
    const up = to > at;
    if (up && (long ? to >= target : to >= stop)) return long ? 'target' : 'stop';
    if (!up && (long ? to <= stop : to <= target)) return long ? 'stop' : 'target';
    at = to;
  }
  return null;
}

/**
 * A position with its entry typed at `price` (its dialog's Entry price): its target and its stop go
 * with it, as far from it as they were. TradingView's dialog counts a level "as a distance in ticks
 * from the entry price" (its Help Center, Long position); whether its levels go with a typed entry
 * isn't said (provisional: docs/SPEC.md §11 item 602). A level that would be at 0 or below, of a
 * trade above it, stays above: no price is.
 */
export function positionAt(drawing: Drawing, price: number, tick: number): Drawing {
  const levels = positionLevels(drawing.points);
  if (!levels) return drawing;
  const entry = toTick(price, tick);
  const least = entry > 0 && levels.entry > 0 ? Math.min(tick > 0 ? tick : entry, entry / 2) : null;
  const points = drawing.points.map((point, index) => {
    if (index < 2) return { ...point, price: entry };
    const moved = toTick(point.price + (entry - levels.entry), tick);
    const kept = least !== null && point.price > 0 && moved <= 0 ? least : moved;
    return { ...point, price: kept };
  });
  return { ...drawing, points };
}

/** The other of the two tools. */
export function otherPosition(tool: PositionTool): PositionTool {
  return tool === 'long-position' ? 'short-position' : 'long-position';
}

/**
 * A position turned the other way (Reverse): "The profit level will become the stop level and vice
 * versa" (TradingView's blog, Reversing long and short positions, 29 November 2024): the same box
 * and prices, a long position's target the short one's stop. Its settings and name stay.
 */
export function reversedPosition(drawing: Drawing): Drawing {
  const [entry, right, target, stop] = drawing.points;
  if (!entry || !right || !target || !stop) return drawing;
  return {
    ...drawing,
    tool: otherPosition(drawing.tool as PositionTool),
    points: [entry, right, stop, target],
  };
}
