import type { BarClock } from './clock.ts';
import type { Bar } from './market.ts';
import {
  isIntraday,
  parseResolution,
  type Resolution,
  resolutionDurationMs,
} from './resolution.ts';
import type { ProfileSettings } from './volumeTools.ts';

/**
 * A volume profile's numbers (D9c; docs/SPEC.md §4.60): the volume traded over a stretch of bars,
 * by price. It's worked out from bars of a shorter interval than the chart's, each one's volume
 * spread evenly from its low to its high, in rows of whole ticks. Every rule here is checked
 * against profiles drawn on TradingView, as it saved them: the rows' volumes to a hundred-thousandth
 * of a percent, the point of control and the value area in 350 of 350.
 */

/** How a profile's prices are cut into rows: row `i` is from `start + i × size`, `size` high. */
export interface ProfileCut {
  start: number;
  size: number;
  count: number;
}

export interface Profile extends ProfileCut {
  /** The lowest and the highest price traded: its box. Its rows may go past the highest. */
  low: number;
  high: number;
  /** Each row's volume of bars that rose, and of bars that fell. */
  up: Float64Array;
  down: Float64Array;
  /** The row with the most volume, and the lowest and highest rows of the value area. */
  poc: number;
  area: [number, number];
}

/**
 * The most rows a profile is cut into (ours: TradingView gives no limit beyond its Row Size's; the
 * most on any chart of its seen are 3,000; provisional §11). One that asks for more gets rows twice
 * as high, or four times, until they fit.
 */
export const MAX_PROFILE_ROWS = 100_000;

/** A hair's breadth, in rows: what a division of two doubles may be off. */
const HAIR = 1e-9;

/**
 * The rows between two prices. "Number of rows": each as many whole ticks as the height asks for,
 * rounded up or down, whichever gives the number of rows nearer the one asked, from the lowest
 * price up (588 rows for 500, where two ticks each would give 294). "Ticks per row": on whole
 * multiples of a row's height. Right for all 176 of TradingView's whose rows are whole ticks.
 */
export function cutRows(
  low: number,
  high: number,
  { layout, rowSize }: Pick<ProfileSettings, 'layout' | 'rowSize'>,
  tick: number,
): ProfileCut {
  const span = (high - low) / tick;
  const rowsOf = (ticks: number) => Math.max(1, Math.ceil(span / ticks - HAIR));
  if (layout === 'ticks') {
    let size = rowSize * tick;
    for (;;) {
      const start = Math.floor(low / size + HAIR) * size;
      const count = Math.max(1, Math.ceil((high - start) / size - HAIR));
      if (count <= MAX_PROFILE_ROWS) return { start, size, count };
      size *= 2;
    }
  }
  const asked = Math.min(rowSize, MAX_PROFILE_ROWS);
  const each = span / asked;
  const fewer = Math.max(1, Math.floor(each + HAIR));
  const more = Math.max(1, Math.ceil(each - HAIR));
  let ticks = Math.abs(rowsOf(more) - asked) < Math.abs(rowsOf(fewer) - asked) ? more : fewer;
  while (rowsOf(ticks) > MAX_PROFILE_ROWS) ticks *= 2;
  return { start: low, size: ticks * tick, count: rowsOf(ticks) };
}

/**
 * Whether each bar's volume is up: its close over its open, or for a flat bar over the bar's
 * before; flat there too, as the one before was (TradingView's Help Center, Volume Delta). The
 * first bar, flat, is up ("if close >= open, we take it as an up volume": its Volume profile
 * indicators: basic concepts).
 */
export function upBars(bars: readonly Bar[]): boolean[] {
  const ups: boolean[] = [];
  for (const [i, { open, close }] of bars.entries()) {
    const before = bars[i - 1]?.close ?? open;
    const move = close - open || close - before;
    ups.push(move > 0 || (move === 0 && (ups[i - 1] ?? true)));
  }
  return ups;
}

/**
 * Volumes added up by row. A bar's two end rows take their part of it at once; the rows between,
 * all alike, are added up only when asked for, so a bar costs as much over a thousand rows as
 * over three.
 */
class RowSums {
  readonly cut: ProfileCut;
  private readonly ends: Float64Array;
  private readonly steps: Float64Array;
  /** How many bars start or stop covering a row whole: no volume there is none, not a hair of it. */
  private readonly covers: Int32Array;

  constructor(cut: ProfileCut) {
    this.cut = cut;
    this.ends = new Float64Array(cut.count);
    this.steps = new Float64Array(cut.count + 1);
    this.covers = new Int32Array(cut.count + 1);
  }

  add({ low, high, volume }: Bar): void {
    if (!(volume > 0)) return;
    const { start, size, count } = this.cut;
    const { ends } = this;
    const at = (price: number) => (price - start) / size;
    const first = Math.min(count - 1, Math.max(0, Math.floor(at(low) + HAIR)));
    const last = Math.min(count - 1, Math.max(first, Math.ceil(at(high) - HAIR) - 1));
    if (first === last) {
      ends[first] = (ends[first] as number) + volume;
      return;
    }
    const whole = volume / (at(high) - at(low));
    ends[first] = (ends[first] as number) + whole * (first + 1 - at(low));
    ends[last] = (ends[last] as number) + whole * (at(high) - last);
    if (last - first < 2) return;
    this.steps[first + 1] = (this.steps[first + 1] as number) + whole;
    this.steps[last] = (this.steps[last] as number) - whole;
    this.covers[first + 1] = (this.covers[first + 1] as number) + 1;
    this.covers[last] = (this.covers[last] as number) - 1;
  }

  into(rows: Float64Array): void {
    let whole = 0;
    let covering = 0;
    for (let i = 0; i < rows.length; i++) {
      whole += this.steps[i] as number;
      covering += this.covers[i] as number;
      if (covering === 0) whole = 0;
      rows[i] = (this.ends[i] as number) + whole;
    }
  }
}

/**
 * The point of control: the row with the most volume, and of several as full, the one nearest the
 * profile's middle.
 */
export function pointOfControl(total: Float64Array): number {
  let most = 0;
  for (const volume of total) most = Math.max(most, volume);
  const middle = (total.length - 1) / 2;
  let poc = -1;
  for (let i = 0; i < total.length; i++) {
    if ((total[i] as number) < most * (1 - HAIR)) continue;
    if (poc < 0 || Math.abs(i - middle) < Math.abs(poc - middle)) poc = i;
  }
  return poc;
}

/**
 * The value area round the point of control: a row at a time, the fuller of the two beside it, until
 * the next would take it past its share of the volume; of two as full, the one nearer the point of
 * control, and of two as near, the one above (TradingView's Help Center, Volume profile indicators:
 * basic concepts). At 100% it's every row: a hair past the share is none.
 */
export function valueArea(total: Float64Array, poc: number, percent: number): [number, number] {
  let all = 0;
  for (const volume of total) all += volume;
  const share = ((all * percent) / 100) * (1 + HAIR);
  let low = poc;
  let high = poc;
  let held = total[poc] ?? 0;
  while (low > 0 || high < total.length - 1) {
    const over = high < total.length - 1 ? (total[high + 1] as number) : -1;
    const under = low > 0 ? (total[low - 1] as number) : -1;
    // As full as each other, but for what adding up in another order may be off.
    const even = Math.abs(over - under) <= HAIR * Math.max(over, under);
    const above = even ? high - poc <= poc - low : over > under;
    held += above ? over : under;
    if (held > share) break;
    if (above) high++;
    else low--;
  }
  return [low, high];
}

/** The profile of these bars, or null when nothing traded in them. */
export function volumeProfile(
  bars: readonly Bar[],
  settings: Pick<ProfileSettings, 'layout' | 'rowSize' | 'valueArea'>,
  tick: number,
): Profile | null {
  const [low, high] = pricesOf(bars, 0, bars.length);
  if (!(low <= high) || !bars.some((bar) => bar.volume > 0)) return null;
  const cut = cutRows(low, high, settings, tick);
  const ups = upBars(bars);
  const upSums = new RowSums(cut);
  const downSums = new RowSums(cut);
  for (const [i, bar] of bars.entries()) (ups[i] ? upSums : downSums).add(bar);
  const up = new Float64Array(cut.count);
  const down = new Float64Array(cut.count);
  upSums.into(up);
  downSums.into(down);
  const total = up.map((volume, i) => volume + (down[i] as number));
  const poc = pointOfControl(total);
  return { ...cut, low, high, up, down, poc, area: valueArea(total, poc, settings.valueArea) };
}

function pricesOf(bars: readonly Bar[], from: number, to: number): [number, number] {
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  for (let i = from; i < to; i++) {
    const bar = bars[i] as Bar;
    low = Math.min(low, bar.low);
    high = Math.max(high, bar.high);
  }
  return [low, high];
}

/** A point of control's price: its row's middle. */
export const pocPrice = ({ start, size, poc }: Profile): number => start + (poc + 0.5) * size;
/** The value area's low: its lowest row's lower edge. */
export const areaLow = ({ start, size, area }: Profile): number => start + area[0] * size;
/** The value area's high: its highest row's upper edge. */
export const areaHigh = ({ start, size, area }: Profile): number => start + (area[1] + 1) * size;

/** A profile's lines as they were at each of the chart's bars. NaN before anything traded. */
export interface DevelopingLines {
  poc: number[];
  high: number[];
  low: number[];
}

/**
 * The point of control and the value area at each of the chart's bars: those of the profile from
 * its first bar to that one, its rows cut anew for what had traded by then (1,523 bars of 1,523 on
 * TradingView). `ends` has how many of the shorter bars there are by each chart bar's close. While
 * the prices stay within those before, a bar is only added to the rows there are.
 */
export function developingLines(
  bars: readonly Bar[],
  ends: readonly number[],
  settings: Pick<ProfileSettings, 'layout' | 'rowSize' | 'valueArea'>,
  tick: number,
): DevelopingLines {
  const lines: DevelopingLines = { poc: [], high: [], low: [] };
  let sums: RowSums | null = null;
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  let added = 0;
  let total = new Float64Array(0);
  for (const end of ends) {
    const [newLow, newHigh] = pricesOf(bars, added, end);
    if (!sums || newLow < low || newHigh > high) {
      low = Math.min(low, newLow);
      high = Math.max(high, newHigh);
      added = 0;
      sums = low <= high ? new RowSums(cutRows(low, high, settings, tick)) : null;
      if (sums && sums.cut.count !== total.length) total = new Float64Array(sums.cut.count);
    }
    for (; sums && added < end; added++) sums.add(bars[added] as Bar);
    sums?.into(total);
    const poc = sums ? pointOfControl(total) : -1;
    if (!sums || poc < 0 || !((total[poc] as number) > 0)) {
      for (const line of [lines.poc, lines.high, lines.low]) line.push(Number.NaN);
      continue;
    }
    const { start, size } = sums.cut;
    const area = valueArea(total, poc, settings.valueArea);
    lines.poc.push(start + (poc + 0.5) * size);
    lines.high.push(start + (area[1] + 1) * size);
    lines.low.push(start + area[0] * size);
  }
  return lines;
}

// ---- which bars a profile is worked out from ----

/** The intervals a profile's bars may have, as TradingView tries them: the first with few enough. */
export const PROFILE_INTERVALS = ['1', '5', '15', '30', '60', '240', '1D'] as const;
/** A profile's bars are fewer than this (its Help Center: "less than 5000 bars"). */
export const PROFILE_BARS = 5_000;
/** A range no longer than this is worked out from seconds, ms ("5 minutes or less"). */
const SECONDS_RANGE = 5 * 60_000;
/** A whole session, whatever its hours: the clock ends a bar with its session. */
const SESSION: Resolution = { unit: 'minute', count: 24 * 60 };

/**
 * The intervals to work a profile out from, the best first: those of TradingView's list shorter
 * than the chart's own, each bar of the chart's made of whole ones, with fewer than PROFILE_BARS
 * from `from` to `to` (ms); then the chart's own, which its bars are at hand for (`null`). Shorter
 * ranges, and charts of seconds, start from seconds. TradingView takes the first; the rest are for
 * an exchange that doesn't keep the first that far back.
 */
export function profileIntervals(
  chart: Resolution,
  clock: BarClock,
  from: number,
  to: number,
): (string | null)[] {
  if (chart.unit === 'tick') return [null];
  const names: string[] = [...PROFILE_INTERVALS];
  if (chart.unit === 'second' || to - from <= SECONDS_RANGE) names.unshift('1S');
  const fits = names.filter((name) => {
    const resolution = parseResolution(name);
    return (
      resolution !== null &&
      dividesInto(resolution, chart) &&
      countBars(resolution, clock, from, to, PROFILE_BARS) < PROFILE_BARS
    );
  });
  return [...fits, null];
}

/** A chart's bars are each made of whole bars of this shorter interval. */
function dividesInto(shorter: Resolution, chart: Resolution): boolean {
  if (!isIntraday(shorter)) return !isIntraday(chart) && !isOneDay(chart);
  if (!isIntraday(chart)) return true;
  const own = resolutionDurationMs(chart) ?? 0;
  const step = resolutionDurationMs(shorter) ?? own;
  return step < own && own % step === 0;
}

const isOneDay = ({ unit, count }: Resolution): boolean => unit === 'day' && count === 1;

/** How many bars there are from `from` to `to` (ms), by the market's clock: `most` at most. */
export function countBars(
  resolution: Resolution,
  clock: BarClock,
  from: number,
  to: number,
  most = Number.POSITIVE_INFINITY,
): number {
  const step = resolutionDurationMs(resolution);
  if (!step || to <= from) return 0;
  const sessions = isIntraday(resolution) ? SESSION : resolution;
  if (clock.continuous) return Math.min(most, Math.ceil((to - from) / step));
  let count = 0;
  for (let open = clock.open(sessions, from); open < to && count < most; ) {
    const close = clock.close(sessions, open);
    const length = Math.min(close, to) - Math.max(open, from);
    if (length > 0) count += isIntraday(resolution) ? Math.ceil(length / step) : 1;
    open = clock.next(sessions, open);
  }
  return Math.min(most, count);
}
