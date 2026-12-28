import {
  type Drawing,
  isPositionTool,
  MAX_POSITION_NUMBER,
  MIN_POSITION_NUMBER,
  type PositionSettings,
  positionAt,
  positionLevels,
  settledPoints,
  toTick,
} from '@tradingnerd/core';

/**
 * The numbers of a Long or Short position's Inputs tab (docs/SPEC.md §4.58, §5.36; D9a): how each
 * is written, and what one typed makes of the drawing, or null when it can't be one, the field then
 * showing the number kept as it's left.
 */

/** The chart's symbol as the prices need it: its smallest move and their decimals. */
export interface PositionPrices {
  tick: number;
  decimals: number;
}

export type PositionLevel = 'target' | 'stop';
/** Where each level's point is (core's TOOL_POINTS). */
const LEVEL_POINT: Record<PositionLevel, number> = { target: 2, stop: 3 };

/**
 * A number as its field writes it: all its own decimals, `least` or more, no commas ("1000",
 * "25.00", "10000.0": TradingView's Help Center image of a Long position's Inputs, February 2026).
 */
export function inputText(value: number, least = 0): string {
  return value.toLocaleString('en-US', {
    useGrouping: false,
    minimumFractionDigits: least,
    maximumFractionDigits: 10,
  });
}

/** One of the account's numbers typed, or null when it can't be. */
export function withSetting(
  drawing: Drawing,
  key: 'accountSize' | 'lotSize' | 'risk' | 'leverage',
  value: number,
): Drawing | null {
  const least = key === 'risk' ? 0 : MIN_POSITION_NUMBER;
  if (!(value >= least && value <= MAX_POSITION_NUMBER)) return null;
  return withPosition(drawing, { [key]: value });
}

export function withPosition(drawing: Drawing, change: Partial<PositionSettings>): Drawing {
  const { style } = drawing;
  return { ...drawing, style: { ...style, position: { ...style.position, ...change } } };
}

/** The entry's price typed: the target and the stop go with it (core's positionAt). */
export function withEntry(drawing: Drawing, price: number, { tick }: PositionPrices) {
  const levels = positionLevels(drawing.points);
  if (!levels || !isPrice(price, levels.entry)) return null;
  const next = positionAt(drawing, price, tick);
  return { ...next, points: settledPoints(next.tool, next.points, LEVEL_POINT.target, tick) };
}

/** A level's price typed: only on its own side of the entry, a tick from it or more. */
export function withLevel(
  drawing: Drawing,
  level: PositionLevel,
  price: number,
  { tick }: PositionPrices,
): Drawing | null {
  const levels = positionLevels(drawing.points);
  if (!levels || !isPositionTool(drawing.tool) || !isPrice(price, levels.entry)) return null;
  const at = toTick(price, tick);
  if (above(drawing, level) ? !(at > levels.entry) : !(at < levels.entry)) return null;
  const index = LEVEL_POINT[level];
  const points = drawing.points.map((point, i) => (i === index ? { ...point, price: at } : point));
  return { ...drawing, points: settledPoints(drawing.tool, points, index, tick) };
}

/** A level's distance from the entry typed, in whole ticks: 1 or more, as `withLevel` keeps to. */
export function withTicks(
  drawing: Drawing,
  level: PositionLevel,
  ticks: number,
  prices: PositionPrices,
): Drawing | null {
  const levels = positionLevels(drawing.points);
  if (!levels || !Number.isInteger(ticks) || !(prices.tick > 0)) return null;
  const move = ticks * prices.tick * (above(drawing, level) ? 1 : -1);
  return withLevel(drawing, level, levels.entry + move, prices);
}

/** Whether a level of this position is over its entry: a long one's target, a short one's stop. */
function above(drawing: Drawing, level: PositionLevel): boolean {
  return (drawing.tool === 'long-position') === (level === 'target');
}

/** A number a price can be: where the entry is above 0, so is it. */
function isPrice(price: number, entry: number): boolean {
  if (!Number.isFinite(price) || Math.abs(price) > MAX_POSITION_NUMBER) return false;
  return entry <= 0 || price > 0;
}
