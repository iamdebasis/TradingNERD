import {
  type PositionLevels,
  type PositionRun,
  type PositionSettings,
  type PositionSide,
  type PositionStat,
  type PositionSums,
  positionAmount,
  positionPnl,
  positionQty,
  positionRatio,
} from '@tradingnerd/core';
import { groupThousands } from '../format';
import type { Pt, Rect } from './geometry';
import { fontOf } from './paint';
import type { Measure } from './textBox';

/**
 * TradingView's Long position and Short position on a pane (docs/SPEC.md §6.36, D9a): its two
 * zones, how far the trade ran, the dashed line from its entry to its exit, and its three labels'
 * words and places, measured from TradingView's own images (§4.58). Pure, so each rule is tested on
 * its own; the sums and the trade's run are the core's (`positions.ts` there), and `positionPaint`
 * paints what comes from here.
 */

export type PositionLevel = 'target' | 'stop';

/** The side a box's price goes to from the entry: its rect, and its level's height. */
export interface PositionZone {
  rect: Rect;
  y: number;
  color: string;
}

export interface PositionLabel {
  kind: PositionLevel | 'entry';
  lines: string[];
  box: Rect;
  color: string;
}

export interface PositionParts {
  /** The whole box, from its upper level to its lower one. */
  box: Rect;
  entry: number;
  target: PositionZone;
  stop: PositionZone;
  /** Where the price has gone from the entry: the zone it's in, painted once more. */
  ran: { rect: Rect; color: string } | null;
  /** From the entry to where the trade ended, or is now. */
  path: [Pt, Pt] | null;
  /** Lines' color and thickness: the entry's line and the dashed one. */
  line: { color: string; width: number };
  labels: PositionLabel[];
  text: { font: string; size: number; color: string };
}

/** A label's sizes in its text's own: its sides' and its top's padding, and a line's height. */
const PAD_X = 0.4;
const PAD_Y = 1 / 3;
/** How far its labels step from their lines once one is wider than the box, CSS px. */
const LABEL_STEP = 15;
/** The middle label's color while the trade's PnL isn't known (the library's labelBackground). */
export const UNKNOWN_COLOR = '#585858';
/** What a number not known yet is written as: never a wrong one (ours, §11 item 599). */
export const UNKNOWN = '—';

/** A trade's PnL in prices, per unit, or null while it isn't known: below 0 it's losing. */
export function positionMove(run: PositionRun | null, long: boolean, entry: number): number | null {
  return run === null ? null : (long ? 1 : -1) * (run.close - entry);
}

export interface PositionTexts {
  target: string | null;
  stop: string | null;
  /** The label on the entry: its PnL and Qty, then its ratio. */
  entry: string[];
}

export interface PositionWords {
  sums: PositionSums;
  /** `positionMove`, and whether the trade has ended. */
  move: number | null;
  closed: boolean;
  settings: PositionSettings;
  /** A price as the symbol's are written. */
  price: (value: number) => string;
  /** Whether the symbol counts in whole shares (Qty). */
  shares: boolean;
}

/**
 * Its labels' words, as TradingView writes them since August 2026 ("Target: 6.40 (2.358%) 640,
 * Amount: 1250, PnL: 250.00", "Open PnL: −8, Qty: 1.543", "Risk/reward ratio: 1"), and its Compact
 * stats mode's, the numbers alone ("9.04 (3.242%) 904 1250", "−9.04 ~ 27", "1"). A stat unticked
 * leaves its number out, and its name; with none left, there's no label. Which words stay with some
 * stats off, no source shows (provisional, §11 item 600).
 */
export function positionTexts(words: PositionWords): PositionTexts {
  const { sums, move, closed, settings, price, shares } = words;
  const { stats, compact } = settings;
  const known = (value: number | null, text: (value: number) => string) =>
    value === null ? UNKNOWN : text(value);

  const level = (name: string, side: PositionSide, keys: LevelStats): string | null => {
    const percent = known(side.percent, (value) => `${value.toFixed(3)}%`);
    const away = [
      stats[keys.offset] ? price(side.offset) : null,
      stats[keys.percent] ? (stats[keys.offset] ? `(${percent})` : percent) : null,
      stats[keys.ticks] ? groupThousands(String(side.ticks)) : null,
    ].filter((part) => part !== null);
    const parts = [
      named(name, away.join(' '), compact),
      named('Amount', stats[keys.amount] ? known(side.amount, positionAmount) : '', compact),
      named('PnL', stats[keys.pnl] ? known(side.pnl, positionPnl) : '', compact),
    ].filter((part) => part !== '');
    return parts.length === 0 ? null : parts.join(compact ? ' ' : ', ');
  };

  const pnl = stats.pnl ? known(move, price) : '';
  const qty = stats.qty
    ? known(sums.qty, (value) => positionQty(value, settings.qtyPrecision, shares))
    : '';
  const ratio = stats.ratio ? known(sums.ratio, positionRatio) : '';
  return {
    target: level('Target', sums.target, TARGET_STATS),
    stop: level('Stop', sums.stop, STOP_STATS),
    entry: [
      [named(closed ? 'Closed PnL' : 'Open PnL', pnl, compact), named('Qty', qty, compact)]
        .filter((part) => part !== '')
        .join(compact ? ' ~ ' : ', '),
      named('Risk/reward ratio', ratio, compact),
    ].filter((line) => line !== ''),
  };
}

type LevelStats = Record<'offset' | 'percent' | 'ticks' | 'amount' | 'pnl', PositionStat>;

const TARGET_STATS: LevelStats = {
  offset: 'tpOffset',
  percent: 'tpPercent',
  ticks: 'tpTicks',
  amount: 'tpAmount',
  pnl: 'tpPnl',
};

const STOP_STATS: LevelStats = {
  offset: 'slOffset',
  percent: 'slPercent',
  ticks: 'slTicks',
  amount: 'slAmount',
  pnl: 'slPnl',
};

function named(name: string, text: string, compact: boolean): string {
  return text === '' || compact ? text : `${name}: ${text}`;
}

export interface PositionPlace {
  long: boolean;
  /** Its box's left and right edges, and its three prices' heights. */
  left: number;
  right: number;
  y: PositionLevels;
  /** The run, its bars' middles and its last price's height, or null before it's entered. */
  run: { from: number; to: number; ended: boolean; y: number } | null;
}

export interface PositionLook {
  settings: PositionSettings;
  color: string;
  width: number;
  text: { size: number; color: string; bold: boolean; italic: boolean };
  family: string;
}

/** A position laid out on its pane; its labels' words come with whether it's winning. */
export function positionParts(
  place: PositionPlace,
  look: PositionLook,
  texts: PositionTexts,
  move: number | null,
  measure: Measure,
): PositionParts {
  const { left, right, y } = place;
  const { profitColor, stopColor } = look.settings;
  const across = (from: number, to: number): Rect => ({
    left,
    right,
    top: Math.min(from, to),
    bottom: Math.max(from, to),
  });
  const target: PositionZone = { rect: across(y.entry, y.target), y: y.target, color: profitColor };
  const stop: PositionZone = { rect: across(y.entry, y.stop), y: y.stop, color: stopColor };
  const { run } = place;
  let ran: PositionParts['ran'] = null;
  let path: PositionParts['path'] = null;
  if (run) {
    const rect = across(y.entry, run.y);
    // Up to the bar it ended on, or the box's end while it's open (measured).
    if (rect.top < rect.bottom) {
      const wins = place.long ? run.y < y.entry : run.y > y.entry;
      const color = wins ? profitColor : stopColor;
      ran = { rect: { ...rect, left: run.from, right: run.ended ? run.to : right }, color };
    }
    path = [
      { x: run.from, y: y.entry },
      { x: run.to, y: run.y },
    ];
  }
  const { size } = look.text;
  const font = fontOf(size, look.family, look.text.bold, look.text.italic);
  const box = across(y.target, y.stop);
  return {
    box,
    entry: y.entry,
    target,
    stop,
    ran,
    path,
    line: { color: look.color, width: look.width },
    labels: positionLabels(box, y, texts, (line) => measure(line, font), size, {
      target: opaque(profitColor),
      stop: opaque(stopColor),
      entry: move === null ? UNKNOWN_COLOR : opaque(move < 0 ? stopColor : profitColor),
    }),
    text: { font, size, color: look.text.color },
  };
}

/**
 * Its labels' boxes, centred across the box (measured on TradingView's images, §4.58): the levels'
 * touch their lines from outside the box, and the entry's is centred on its own; once any of them
 * is wider than the box, each steps 15 px from its line, the entry's into the taller zone, the
 * stop's when they're as tall. A line of text is as tall as its size, with a third of it over the
 * first and under the last: one is 20 px high at 12, two are 32.
 */
export function positionLabels(
  box: Rect,
  y: PositionLevels,
  texts: PositionTexts,
  widthOf: (line: string) => number,
  size: number,
  colors: Record<PositionLabel['kind'], string>,
): PositionLabel[] {
  const middle = (box.left + box.right) / 2;
  const sized = (['target', 'stop', 'entry'] as const).flatMap((kind) => {
    const text = texts[kind];
    const lines = typeof text === 'string' ? [text] : (text ?? []);
    if (lines.length === 0) return [];
    const width = Math.max(...lines.map(widthOf)) + 2 * PAD_X * size;
    return [{ kind, lines, width, height: size * (lines.length + 2 * PAD_Y) }];
  });
  const step = sized.some(({ width }) => width > box.right - box.left) ? LABEL_STEP : 0;
  const taller = Math.abs(y.target - y.entry) > Math.abs(y.stop - y.entry) ? y.target : y.stop;
  return sized.map(({ kind, lines, width, height }) => {
    const line = y[kind];
    let top: number;
    if (kind !== 'entry') top = line < y.entry ? line - step - height : line + step;
    else if (step === 0) top = line - height / 2;
    else top = taller < line ? line - step - height : line + step;
    const left = middle - width / 2;
    return {
      kind,
      lines,
      box: { left, right: left + width, top, bottom: top + height },
      color: colors[kind],
    };
  });
}

/** A zone's color with nothing showing through, as its labels are. */
export function opaque(color: string): string {
  return color.slice(0, 7);
}
