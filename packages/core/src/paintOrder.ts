/**
 * The chart's paint order (docs/SPEC.md §4.46, §5.27): one stack for a pane's drawings, its
 * indicators and the candles, as TradingView keeps one (its Charting Library's bringToFront puts
 * a thing "in front of all other chart objects"). Each has a place, a number, the higher painted
 * over the lower. The candles are at 0 until they're moved (§4.47). By TradingView's own words of
 * May 2015 "all drawings are put behind data series, but every new drawing is in front of the old
 * ones (though still behind the data series)"; and by every image of its charts measured (§4.46)
 * a new indicator goes to the very back, and the first drawing of a pane too.
 *
 * A place at the very back is the moment it's given, as a number below 0: so an indicator added
 * now is behind every drawing made before it, on every symbol, with nothing to look up.
 */

/** The candles' place until Visual order or the Object tree moves them. */
export const BARS_PLACE = 0;
/** The candles' id among a pane's series; no indicator's id is this (theirs end in "-1"). */
export const BARS_ID = 'bars';

/** The candles or an indicator, as they stand in the stack. */
export interface StackSeries {
  /** BARS_ID, or the indicator's id. */
  id: string;
  /** The pane it's painted on: null for the price pane, else its own indicator's id. */
  pane: string | null;
  z: number;
}

/** The candles, where every chart starts with them. */
export const BARS: StackSeries = Object.freeze({ id: BARS_ID, pane: null, z: BARS_PLACE });

/** A place as stored: any finite number a double keeps whole. */
export const isPlace = (value: unknown): value is number =>
  typeof value === 'number' && Math.abs(value) <= Number.MAX_SAFE_INTEGER;

/**
 * Places for what an older version of the app stored without one, put where TradingView's own
 * are (the user's chart of 24 December 2026: the candles over every drawing, the drawings over
 * the indicators): the price pane's drawings behind the candles and over the indicators, an
 * indicator pane's drawings behind its lines, everything keeping its order. An indicator's by its
 * row in the legend, the first on top (three of TradingView's charts, §4.46).
 */
export const OLDER = {
  drawing: (index: number, pane: string | null) => (pane === null ? -1e6 : -1e10) + index,
  indicator: (index: number) => -1e9 - index,
} as const;

/** The lowest place given at the very back in this page, so each new one is under it. */
let lowest = 0;

/**
 * The very back: under everything there is on any symbol now, and under `under` (the lowest place
 * of the things at hand). For `count` things, the lowest one's, the others one apart over it.
 * Each call's are lower than the last's.
 */
export function veryBack(under = 0, count = 1, now = Date.now()): number {
  lowest = Math.min(-now, lowest - 1, Math.floor(under) - 1) - (count - 1);
  return lowest;
}

/** The very front: over everything there is on any symbol now, and over `over`. */
export function veryFront(over = 0, now = Date.now()): number {
  return Math.max(now, Math.ceil(over) + 1);
}

/** How many of these series, by their places, a thing at `z` is painted over. */
export function seriesUnder(z: number, series: readonly number[]): number {
  let count = 0;
  for (const place of series) if (place < z) count++;
  return count;
}

/** Something in a stack being given its places again (see `settlePlaces`). */
export interface StackSlot {
  z: number;
  /** The candles or an indicator, whose place stays. */
  series: boolean;
  /** A drawing whose place must be given again: it was put here. Never a series. */
  loose: boolean;
}

/** `count` rising places between two others (null: nothing there), or null with no room. */
function between(low: number | null, high: number | null, count: number): number[] | null {
  const run = (from: number, step: number) =>
    Array.from({ length: count }, (_, k) => from + step * k);
  if (low === null) return run(veryBack(high ?? 0, count), 1);
  if (high === null) return run(Math.floor(low) + 1, 1);
  // Just over the one under, by whole numbers while they fit; else evenly spaced.
  const whole = Math.floor(low) + 1;
  if (whole + count - 1 < high) return run(whole, 1);
  const step = (high - low) / (count + 1);
  const places = run(low + step, step);
  const rises = places.every((place, k) => place > (places[k - 1] ?? low) && place < high);
  return rises ? places : null;
}

/**
 * The places of a stack listed bottom first, rising: a series keeps its own, a drawing too unless
 * it's loose, and the loose ones get places between their neighbours'. Where a double has no
 * number left between two, the drawings between the two series around them are all given theirs
 * again.
 */
export function settlePlaces(slots: readonly StackSlot[]): number[] {
  const places = slots.map((slot) => slot.z);
  /** Gives the loose ones from `from` to `to` (left out) their places; false with no room. */
  const give = (from: number, to: number): boolean => {
    const given = between(places[from - 1] ?? null, places[to] ?? null, to - from);
    given?.forEach((place, k) => {
      places[from + k] = place;
    });
    return given !== null;
  };
  for (let i = 0; i < slots.length; i++) {
    if (!slots[i]?.loose) continue;
    let end = i;
    while (slots[end]?.loose) end++;
    if (!give(i, end)) {
      let from = i;
      while (from > 0 && !slots[from - 1]?.series) from--;
      let to = end;
      while (to < slots.length && !slots[to]?.series) to++;
      give(from, to);
      end = to;
    }
    i = end - 1;
  }
  return places;
}

/**
 * The place the candles or an indicator take between two others, the nearest one to where they
 * came from (`up`: from under them), as the place is every symbol's while the drawings around it
 * are one symbol's: a whole number just past what they passed, else half way, or null with no
 * number left between.
 */
export function placeBetween(low: number, high: number, up: boolean): number | null {
  const whole = up ? Math.floor(low) + 1 : Math.ceil(high) - 1;
  if (whole > low && whole < high) return whole;
  const half = (low + high) / 2;
  return half > low && half < high ? half : null;
}
