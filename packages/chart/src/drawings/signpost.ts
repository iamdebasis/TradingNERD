import type { DrawingPin, DrawingText } from '@tradingnerd/core';
import {
  distanceToSegment,
  insideRect,
  LINE_HIT,
  type Pt,
  type Rect,
  type Size,
  segmentTouchesRect,
} from './geometry';
import { linesOf, type NoteBody, noteTouches, onBody, roundedRect } from './notes';
import { fontOf } from './paint';
import type { PartHandle } from './parts';
import { type Measure, type TextField, widest, wrapLines } from './textBox';

/**
 * TradingView's Signpost (docs/SPEC.md §5.27, D5c): a label on a pole standing on its bar's high,
 * or hanging from its low, its label `position` per cent of the way from the bar to the pane's
 * top, or its bottom when the position is below 0. Worked out in CSS px from the pane's top left.
 * Pure, so each rule is tested on its own; `DrawingEngine` places it and `DrawingLayer` paints
 * what comes out.
 *
 * Sources: TradingView's Help Center, "Signpost drawing tool" ("It can only be extended strictly
 * vertically (straight up or straight down) from its initial anchor point"; "Price 1: … a vertical
 * position % and bar"), its blog, "Signposts in the Chart Window" (2020), the Charting Library's
 * linetoolsignpost (fontSize 12, bold and italic off), and its image of a Signpost (2026, at 2
 * device px a CSS px: "Buy the dip" at 12 px in a label 82 × 26 outside, a 1 px border round it,
 * its pole #808080 from under it). Where those don't show a rule, the third-party capture of
 * TradingView's own (lightweight-charts-drawing 0.11.2, MIT: its LineToolSignpost and
 * LineToolWithRelativePriceCoordinate), read for comparison only, whose label that image bears
 * out. Provisional where marked (§11).
 */

/**
 * The Signpost's measures and its dark theme's colors: its pole `off` px off its bar's high or
 * low, `poleWidth` wide; its label's text padded `padX` across and `padY` down, its lines its size
 * and `spacing` apart, broken at spaces to fit `wrap` px, the box as wide as an even number of px,
 * its corners `radius` round, a `border` px border round it outside the box (the capture's,
 * which TradingView's image of 2026 measures: 80 × 24 inside for "Buy the dip", 82 × 26 with its
 * border). Its label the chart's background, edged #2E2E2E, its pole #808080 (the capture's
 * dark theme: cold-gray-900 and 800, its pole cold-gray-500; TradingView's light image, 2026: a
 * white label edged #EBEBEB on a white chart, the pole #808080).
 */
export const SIGNPOST = {
  off: 3,
  poleWidth: 1,
  padX: 8,
  padY: 6,
  spacing: 3,
  wrap: 134,
  radius: 4,
  border: 1,
  pole: '#808080',
  fill: '#0F0F0F',
  edge: '#2E2E2E',
} as const;

/**
 * The Signpost's Emoji pin (D5d1), measured in TradingView's image of a Signpost with its pin
 * (light theme, 2.5 device px a CSS px; 19 December 2026), from its label down: 8 px of pole, a
 * ring of the chart's background about 1.2 px, a plate 69.6 px across in its color (#2962FF),
 * its emoji about 32 px across inside it, then the pole on down to its bar. In whole px here: 8,
 * 1, a radius of 35 and 32 (provisional §11).
 */
export const SIGNPOST_PIN = { gap: 8, ring: 1, radius: 35, emoji: 32 } as const;
/** From the label's near edge to the plate's centre: its gap, its ring and its radius. */
const PIN_CENTRE = SIGNPOST_PIN.gap + SIGNPOST_PIN.ring + SIGNPOST_PIN.radius;
/** From the label's near edge to the ring's far side, which the label keeps from its bar. */
const PIN_SPAN = PIN_CENTRE + SIGNPOST_PIN.radius + SIGNPOST_PIN.ring;

/** A bar's high and low on the pane, CSS px down. */
export interface BarSpan {
  high: number;
  low: number;
}

/** What a Signpost is laid out from. */
export interface SignpostInput {
  /** Its bar's x on the pane, CSS px. */
  x: number;
  /** Its bar's high and low on the pane, or null off the bars (none there, or a pane of its own). */
  bar: BarSpan | null;
  /** Its height: from 0 to 100 over its bar, from -100 to below 0 under it (protocol 26). */
  position: number;
  size: Size;
  text: DrawingText;
  family: string;
  measure: Measure;
  /** Its text is typed on the chart now (as a Note's: notes.ts). */
  exact: boolean;
  /** Its Emoji pin's emoji and plate color, or null while it's off (D5d1). */
  pin: Pick<DrawingPin, 'emoji' | 'plate'> | null;
}

/** A Signpost's Emoji pin on its pane (D5d1). */
export interface SignpostPin {
  centre: Pt;
  /** Its plate's radius, and the ring round it in the chart's background, CSS px. */
  radius: number;
  ring: number;
  plate: string;
  emoji: string;
  /** Its emoji's size across, CSS px. */
  size: number;
}

/** What a Signpost shows on its pane. */
export interface SignpostParts {
  /** Its pole, from by its bar to its label. */
  pole: [Pt, Pt];
  label: NoteBody;
  /** Its text, its lines centred on the pole, typed on the chart there. */
  field: TextField;
  /** A square at the middle of its label's far edge, which sets its height. */
  handle: PartHandle;
  /** Over its bar, or under it. */
  above: boolean;
  /** Its Emoji pin, on its pole between its label and its bar; null while it's off (D5d1). */
  pin: SignpostPin | null;
}

/** Where a Signpost's height is measured from: its bar's high over it, its low under it, or the pane's middle off the bars. */
function fromOf(bar: BarSpan | null, above: boolean, height: number): number {
  if (!bar) return height / 2;
  return above ? bar.high : bar.low;
}

/** How far it can go: from its bar up to the pane's top, or down to its bottom. */
function roomOf(from: number, above: boolean, height: number): number {
  return Math.min(height, Math.max(0, above ? from : height - from));
}

/**
 * Where a Signpost's label's far edge is for its position (the capture's positionToCoordinate):
 * that share of the way from its bar to the pane's edge.
 */
export function edgeOfPosition(position: number, bar: BarSpan | null, height: number): number {
  const above = position >= 0;
  const from = fromOf(bar, above, height);
  const room = roomOf(from, above, height);
  const distance = (room * Math.abs(position)) / 100;
  return above ? from - distance : from + distance;
}

/**
 * The position for a label's far edge at `y` (as it's placed and dragged: "Next, drag your
 * cursor to position the text box", its Help Center): over the bar while `y` is over its low,
 * else under it, and the share of the way from its high, or its low, to the pane's edge; off the
 * bars, over or under the pane's middle. Half way when there's no room (the capture's
 * _updatePositionAndCorrectPoint).
 */
export function positionAt(y: number, bar: BarSpan | null, height: number): number {
  const above = bar ? y <= bar.low : y <= height / 2;
  const from = fromOf(bar, above, height);
  const room = roomOf(from, above, height);
  const distance = Math.min(height, Math.abs(y - from));
  const share = room > 0 ? Math.min(100, Math.max(0, (100 * distance) / room)) : 50;
  return above ? share : -share;
}

/** A number made even, up by one when it's odd (TradingView's text boxes' widths). */
const even = (value: number) => (value % 2 === 0 ? value : value + 1);

/**
 * A Signpost as it shows on its pane: its label at its position, kept clear of its bar (its near
 * edge never past where its pole starts: the capture's), its pole from 3 px over its bar's high,
 * or under its low, to the label (off the bars, from the pane's bottom, or its top under the
 * middle: ours, the capture's always the bottom; §11). Its text centred, its lines broken to fit
 * 134 px; with no text an "Add text", drawn faint (the capture's), as a Note's. Its Emoji pin, when
 * it's on, under its label over the bar (TradingView's image), over it under the bar (mirrored:
 * ours, §11), the label kept clear of the bar by the pin too (D5d1).
 */
export function signpostParts(input: SignpostInput): SignpostParts {
  const { x, bar, position, size, text, family, measure, exact, pin } = input;
  const above = position >= 0;
  const font = fontOf(text.size, family, text.bold, text.italic);
  const lineHeight = text.size + SIGNPOST.spacing;
  const { lines: given, placeholder } = linesOf(text.value, exact);
  const lines = placeholder ? given : wrapLines(given, SIGNPOST.wrap, font, measure, true);
  const width = widest(lines, font, measure);
  const inner = {
    width: even(Math.round(width + 2 * SIGNPOST.padX)),
    height: lines.length * lineHeight - SIGNPOST.spacing + 2 * SIGNPOST.padY,
  };
  const outer = {
    width: inner.width + 2 * SIGNPOST.border,
    height: inner.height + 2 * SIGNPOST.border,
  };
  const start = bar
    ? above
      ? bar.high - SIGNPOST.off
      : bar.low + SIGNPOST.off
    : above
      ? size.height
      : 0;
  const wanted = edgeOfPosition(position, bar, size.height);
  const clear = outer.height + (pin ? PIN_SPAN : 0);
  const far = above ? Math.min(wanted, start - clear) : Math.max(wanted, start + clear);
  const near = above ? far + outer.height : far - outer.height;
  const top = Math.min(far, near);
  const left = x - outer.width / 2;
  const box: Rect = {
    left: left + SIGNPOST.border,
    top: top + SIGNPOST.border,
    right: left + outer.width - SIGNPOST.border,
    bottom: top + outer.height - SIGNPOST.border,
  };
  // Its border on its box's outside: the line's middle half its width out.
  const half = SIGNPOST.border / 2;
  const edge: Rect = {
    left: box.left - half,
    top: box.top - half,
    right: box.right + half,
    bottom: box.bottom + half,
  };
  // Its first line's middle `padY` + 0.55 of its size under the box's top (the capture's), the
  // rest `lineHeight` apart, centred on the pole within the wrap width, which the field typed in
  // is as wide as.
  const fieldTop = box.top + SIGNPOST.padY + 0.55 * text.size - lineHeight / 2;
  const fieldLeft = x - SIGNPOST.wrap / 2;
  return {
    pole: [
      { x, y: start },
      { x, y: near },
    ],
    label: {
      outline: roundedRect(edge, SIGNPOST.radius),
      holes: [],
      fill: SIGNPOST.fill,
      border: { color: SIGNPOST.edge, width: SIGNPOST.border },
      shadow: false,
      frame: edge,
    },
    field: {
      left: fieldLeft,
      top: fieldTop,
      width: SIGNPOST.wrap,
      height: lines.length * lineHeight,
      lines,
      lineHeight,
      font,
      size: text.size,
      color: text.color,
      wrapWidth: SIGNPOST.wrap,
      breakWords: true,
      align: 'center',
      placeholder,
      box: null,
      gap: null,
      angle: 0,
      pivot: { x: fieldLeft, y: fieldTop },
    },
    handle: { x, y: far, point: 0, square: true },
    above,
    pin: pin
      ? {
          centre: { x, y: above ? near + PIN_CENTRE : near - PIN_CENTRE },
          radius: SIGNPOST_PIN.radius,
          ring: SIGNPOST_PIN.ring,
          plate: pin.plate,
          emoji: pin.emoji,
          size: SIGNPOST_PIN.emoji,
        }
      : null,
  };
}

/**
 * Whether a place on the pane is on a Signpost: on its label, within reach of its pole, or on its
 * Emoji pin's plate or ring.
 */
export function onSignpost(parts: SignpostParts, at: Pt): boolean {
  const [a, b] = parts.pole;
  if (distanceToSegment(at, a, b) <= LINE_HIT + SIGNPOST.poleWidth / 2) return true;
  const { pin } = parts;
  if (pin && Math.hypot(at.x - pin.centre.x, at.y - pin.centre.y) <= pin.radius + pin.ring) {
    return true;
  }
  return onBody(parts.label, at);
}

/**
 * Whether a box on the pane touches a Signpost: its pole through it, its label in it, or its
 * Emoji pin's plate (the box's nearest point to its centre within its ring).
 */
export function signpostTouches(parts: SignpostParts, rect: Rect): boolean {
  const [a, b] = parts.pole;
  if (segmentTouchesRect(a, b, rect) || insideRect(parts.handle, rect)) return true;
  const { pin } = parts;
  if (pin) {
    const { x, y } = pin.centre;
    const dx = Math.max(rect.left - x, 0, x - rect.right);
    const dy = Math.max(rect.top - y, 0, y - rect.bottom);
    if (Math.hypot(dx, dy) <= pin.radius + pin.ring) return true;
  }
  return noteTouches({ leader: null, bodies: [parts.label], dot: null }, rect);
}
