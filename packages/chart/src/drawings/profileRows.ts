import {
  areaHigh,
  areaLow,
  type DevelopingLines,
  type DrawingLine,
  type Profile,
  type ProfileSettings,
  pocPrice,
} from '@tradingnerd/core';
import { formatRowVolume } from '../format';
import type { Pt, Rect, Size } from './geometry';
import type { LineLook } from './paint';

/**
 * TradingView's volume profiles on their pane (docs/SPEC.md §4.60, §6.38, D9c): a row for each
 * stretch of prices, as long as its volume; the point of control's and the value area's lines
 * under them; the lines as they developed; each row's volume in words. Measured on TradingView's
 * own images and on charts published there.
 */

/** A piece of a row, painted whole: its up part, its down part, or one of a Delta's. */
export interface RowPiece {
  left: number;
  right: number;
  top: number;
  bottom: number;
  color: string;
}

export interface ProfileLine {
  price: number;
  y: number;
  left: number;
  right: number;
  look: LineLook;
}

export interface ProfileParts {
  tool: 'profile';
  /** From its lowest price to its highest, half a bar past its first bar and its last. */
  box: Rect;
  boxColor: string;
  /** Under its rows: the value area's two, then the point of control. */
  lines: ProfileLine[];
  pieces: RowPiece[];
  /** Each row whole, for the pointer. */
  rows: Rect[];
  /** Over its rows, in steps. */
  developing: { chains: Pt[][]; look: LineLook }[];
  /** Its rows' volumes, and its whole one under them: one size, from a side of each row. */
  texts: { x: number; y: number; text: string }[];
  font: { size: number; align: 'left' | 'right'; color: string } | null;
  /** Its two handles, or its one: the first point's, then the second's. */
  handles: Pt[];
  /** The places its developing lines have rings on while it's selected. */
  rings: Pt[];
}

/** A row's text, of its thinnest row's height, and no smaller than this: none is written under it. */
const TEXT_SIZE = 0.6;
const MIN_TEXT = 8;
/** A text's baseline, of its row's height up from its foot, and its gap to where the rows start. */
const TEXT_LIFT = 0.3;
const TEXT_GAP = 3;
/** A Delta's two dimmer parts: what the winning side matched, then the other's. */
const DELTA_DIM = [1, 0.5, 0.25] as const;
/** Rows thinner than this are painted several together, the longest of them, CSS px. */
const LEAST_ROW = 0.5;

export interface ProfileLayout {
  profile: Profile;
  developing: { lines: DevelopingLines; from: number } | null;
  settings: ProfileSettings;
  /** An Anchored one's rows and lines are the pane's width's, not its box's. */
  anchored: boolean;
  /** Its first bar's middle and its last's, and its two points' bars' (an Anchored one's first). */
  ends: [number, number];
  points: readonly number[];
  spacing: number;
  size: Size;
  /** The chart's bars in view, by index. */
  view: [number, number];
  xOf(bar: number): number | null;
  yOf(price: number): number | null;
  ringBars(from: number, to: number): readonly number[];
}

export function profileParts(layout: ProfileLayout): ProfileParts | null {
  const { profile, settings, anchored, ends, points, spacing, size, yOf } = layout;
  const { start, count, low, high } = profile;
  const edge = (row: number) => yOf(start + row * profile.size);
  const yLow = yOf(low);
  const yHigh = yOf(high);
  const foot = edge(0);
  const head = edge(count);
  if (yLow === null || yHigh === null || foot === null || head === null) return null;
  const box = {
    left: ends[0] - spacing / 2,
    right: ends[1] + spacing / 2,
    top: yHigh,
    bottom: yLow,
  };
  const across = anchored ? { left: 0, right: size.width } : box;

  const lineOf = (price: number, { visible, ...look }: DrawingLine): ProfileLine[] => {
    const y = visible ? yOf(price) : null;
    // An Anchored one's run past both of the pane's edges, so their ends never show.
    const reach = anchored ? 4 : 0;
    return y === null
      ? []
      : [{ price, y, left: across.left - reach, right: across.right + reach, look }];
  };
  const poc = pocPrice(profile);
  const parts: ProfileParts = {
    tool: 'profile',
    box,
    boxColor: settings.box,
    lines: [
      ...lineOf(areaHigh(profile), settings.vah),
      ...lineOf(areaLow(profile), settings.val),
      ...lineOf(poc, settings.poc),
    ],
    pieces: [],
    rows: [],
    developing: [],
    texts: [],
    font: null,
    handles: [],
    rings: [],
  };
  const [first, second] = points;
  const pocY = yOf(poc);
  if (anchored) {
    if (first !== undefined && pocY !== null) parts.handles.push({ x: first, y: pocY });
  } else {
    if (first !== undefined) parts.handles.push({ x: first, y: head });
    if (second !== undefined) parts.handles.push({ x: second, y: foot });
  }
  if (settings.histogram) {
    const right = settings.placement === 'right';
    const base = right ? across.right : across.left;
    const width = ((across.right - across.left) * settings.width) / 100;
    layRows(parts, layout, { base, toward: right ? -1 : 1, width, foot, head, edge });
  }
  layDeveloping(parts, layout, box.right);
  return parts;
}

interface RowFrame {
  /** Where the rows start, and the way they go. */
  base: number;
  toward: 1 | -1;
  /** The longest row's length. */
  width: number;
  /** The lowest row's foot and the highest one's head. */
  foot: number;
  head: number;
  edge(row: number): number | null;
}

function layRows(parts: ProfileParts, layout: ProfileLayout, frame: RowFrame): void {
  const { profile, settings, size } = layout;
  const { up, down, count, area } = profile;
  const { base, toward, width, foot, head, edge } = frame;
  const totalOf = (row: number) => (up[row] as number) + (down[row] as number);
  const scale = width / totalOf(profile.poc);
  // One size for them all, of the thinnest row: on a logarithmic scale that's the highest one.
  const thinnest = Math.min(foot - (edge(1) ?? foot), (edge(count - 1) ?? head) - head);
  const textSize = Math.round(thinnest * TEXT_SIZE);
  const written = settings.values && textSize >= MIN_TEXT;
  const textX = base + toward * TEXT_GAP;
  const sides = (rising: number, falling: number): string => {
    if (settings.volume === 'total') return formatRowVolume(rising + falling);
    if (settings.volume === 'delta') return formatRowVolume(Math.abs(rising - falling));
    // In the order its two parts stand in, from left to right.
    const texts = [formatRowVolume(rising), formatRowVolume(falling)];
    return (toward === 1 ? texts : texts.reverse()).join('x');
  };
  // From the first row in view, a step at a time, until they're past its top.
  let row = firstRow(count, (at) => (edge(at + 1) ?? 0) <= size.height);
  let bottom = edge(row) ?? foot;
  while (row < count && bottom >= 0) {
    let next = row + 1;
    let top = edge(next) ?? bottom;
    if (bottom - top < LEAST_ROW) {
      const together = bottom > top ? Math.ceil(LEAST_ROW / (bottom - top)) : count;
      next = Math.min(count, row + together);
      top = edge(next) ?? bottom;
    }
    let longest = row;
    for (let i = row + 1; i < next; i++) if (totalOf(i) > totalOf(longest)) longest = i;
    if (totalOf(longest) > 0) {
      const inside = longest >= area[0] && longest <= area[1];
      let from = base;
      for (const { volume, color } of piecesOf(longest, inside)) {
        const to = from + toward * volume * scale;
        if (volume > 0) {
          const [left, right] = toward === 1 ? [from, to] : [to, from];
          parts.pieces.push({ left, right, top, bottom, color });
        }
        from = to;
      }
      const [left, right] = toward === 1 ? [base, from] : [from, base];
      parts.rows.push({ left, right, top, bottom });
      if (written) {
        const text = sides(up[longest] as number, down[longest] as number);
        parts.texts.push({ x: textX, y: bottom - (bottom - top) * TEXT_LIFT, text });
      }
    }
    bottom = top;
    row = next;
  }
  if (!written) return;
  parts.font = {
    size: textSize,
    align: toward === 1 ? 'left' : 'right',
    color: settings.valuesColor,
  };
  // The whole volume under the rows, a row's height on average further down; a Delta has none.
  if (settings.volume !== 'delta') {
    const text = sides(
      up.reduce((a, b) => a + b, 0),
      down.reduce((a, b) => a + b, 0),
    );
    const each = (foot - head) / count;
    parts.texts.push({ x: textX, y: foot + each * (1 - TEXT_LIFT), text });
  }

  function piecesOf(row: number, inside: boolean): { volume: number; color: string }[] {
    const rising = up[row] as number;
    const falling = down[row] as number;
    const upColor = inside ? settings.areaUp : settings.up;
    const downColor = inside ? settings.areaDown : settings.down;
    if (settings.volume === 'total') return [{ volume: rising + falling, color: upColor }];
    if (settings.volume === 'updown') {
      return [
        { volume: rising, color: upColor },
        { volume: falling, color: downColor },
      ];
    }
    const color = rising >= falling ? upColor : downColor;
    const matched = Math.min(rising, falling);
    return [Math.abs(rising - falling), matched, matched].map((volume, i) => ({
      volume,
      color: dimmed(color, DELTA_DIM[i] as number),
    }));
  }
}

/** The lowest row that passes, where every row over it does too: a search by halves. */
function firstRow(count: number, passes: (row: number) => boolean): number {
  let low = 0;
  let high = count;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (passes(middle)) high = middle;
    else low = middle + 1;
  }
  return Math.min(low, count - 1);
}

/** A color at so much of its own opacity. */
function dimmed(color: string, times: number): string {
  const own = color.length === 9 ? Number.parseInt(color.slice(7), 16) : 255;
  const alpha = Math.round(own * times);
  return `${color.slice(0, 7)}${alpha.toString(16).padStart(2, '0').toUpperCase()}`;
}

/** The lines as they were at each bar: level to the next bar's middle, then there. */
function layDeveloping(parts: ProfileParts, layout: ProfileLayout, right: number): void {
  const { developing, settings, view, xOf, yOf, ringBars } = layout;
  if (!developing) return;
  const { lines, from } = developing;
  const to = from + lines.poc.length - 1;
  const first = Math.max(from, view[0]);
  const last = Math.min(to, view[1]);
  const marked = last >= first ? ringBars(first, last) : [];
  const { developingArea: area, developingPoc: poc } = settings;
  for (const [values, { visible, ...look }] of [
    [lines.high, area],
    [lines.low, area],
    [lines.poc, poc],
  ] as const) {
    if (!visible) continue;
    const at = (bar: number): Pt | null => {
      const price = values[bar - from] ?? Number.NaN;
      const x = Number.isFinite(price) ? xOf(bar) : null;
      const y = x === null ? null : yOf(price);
      return x === null || y === null ? null : { x, y };
    };
    const chains: Pt[][] = [];
    let chain: Pt[] = [];
    for (let bar = first; bar <= last; bar++) {
      const point = at(bar);
      if (!point) {
        chain = [];
        continue;
      }
      if (chain.length === 0) chains.push(chain);
      else chain.push({ x: point.x, y: (chain.at(-1) as Pt).y });
      chain.push(point);
      // The last bar's runs on to the profile's edge.
      if (bar === to) chain.push({ x: right, y: point.y });
    }
    if (chains.length > 0) parts.developing.push({ chains, look });
    for (const bar of marked) {
      const ring = at(bar);
      if (ring) parts.rings.push(ring);
    }
  }
}
