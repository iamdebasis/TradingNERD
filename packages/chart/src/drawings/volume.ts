import {
  distanceToSegment,
  LINE_HIT,
  type Pt,
  type Rect,
  type Size,
  segmentTouchesRect,
} from './geometry';
import type { ProfileParts } from './profileRows';
import type { VwapParts } from './vwapLines';

/**
 * What TradingView's Anchored VWAP and volume profiles are on a pane (docs/SPEC.md §6.38, D9c), and
 * what of them the pointer takes.
 */
export type VolumeParts = VwapParts | ProfileParts | WaitingParts;

/**
 * One that can't be worked out: while it's placed, while its bars load, past the last bar, or for
 * good on a symbol with no volume. A line down the pane at each of its points' bars, and one
 * between the two places (TradingView's videos' stills of 2025 and 2026: §4.60).
 */
export interface WaitingParts {
  tool: 'waiting';
  points: Pt[];
  height: number;
}

export function waitingParts(points: readonly Pt[], size: Size): WaitingParts {
  return { tool: 'waiting', points: [...points], height: size.height };
}

/** The lines of one that's waiting. */
export function waitingLines({ points, height }: WaitingParts): [Pt, Pt][] {
  const [a, b] = points;
  const lines = points.map(({ x }): [Pt, Pt] => [
    { x, y: 0 },
    { x, y: height },
  ]);
  if (a && b && (a.x !== b.x || a.y !== b.y)) lines.push([a, b]);
  return lines;
}

/**
 * Whether a point is on one's lines or rows; never on a VWAP's background or a profile's box, which
 * the chart under them is still dragged through (ours, provisional §11: an Anchored profile's goes
 * from the top of the chart to its foot).
 */
export function onVolume(parts: VolumeParts, at: Pt): boolean {
  switch (parts.tool) {
    case 'waiting':
      return waitingLines(parts).some(([a, b]) => distanceToSegment(at, a, b) <= LINE_HIT);
    case 'anchored-vwap':
      return parts.lines.some(({ chains, look }) => nearChain(chains, at, look.width));
    case 'profile':
      return (
        parts.rows.some(
          ({ left, right, top, bottom }) =>
            at.x >= left && at.x <= right && at.y >= top && at.y <= bottom,
        ) ||
        parts.lines.some(
          ({ y, left, right, look }) =>
            at.x >= left && at.x <= right && Math.abs(at.y - y) <= LINE_HIT + look.width / 2,
        ) ||
        parts.developing.some(({ chains, look }) => nearChain(chains, at, look.width))
      );
  }
}

function nearChain(chains: readonly Pt[][], at: Pt, width: number): boolean {
  const reach = LINE_HIT + width / 2;
  return chains.some((chain) =>
    chain.some((point, i) => {
      const next = chain[i + 1];
      // Its points go from left to right: only those beside the pointer are measured.
      return (
        next !== undefined &&
        next.x >= at.x - reach &&
        point.x <= at.x + reach &&
        distanceToSegment(at, point, next) <= reach
      );
    }),
  );
}

/** Whether a box drawn to select touches one's lines or rows. */
export function volumeTouches(parts: VolumeParts, rect: Rect): boolean {
  const touches = (chains: readonly Pt[][]) =>
    chains.some((chain) =>
      chain.some((point, i) => {
        const next = chain[i + 1];
        return next !== undefined && segmentTouchesRect(point, next, rect);
      }),
    );
  switch (parts.tool) {
    case 'waiting':
      return touches(waitingLines(parts));
    case 'anchored-vwap':
      return parts.lines.some(({ chains }) => touches(chains));
    case 'profile':
      return (
        parts.rows.some(
          ({ left, right, top, bottom }) =>
            left <= rect.right && right >= rect.left && top <= rect.bottom && bottom >= rect.top,
        ) ||
        parts.lines.some(({ y, left, right }) =>
          segmentTouchesRect({ x: left, y }, { x: right, y }, rect),
        ) ||
        parts.developing.some(({ chains }) => touches(chains))
      );
  }
}

/** One as painted now, in the chart's own px, for the browser tests (D9c). */
export type VolumeView =
  | { tool: 'waiting'; lines: Pt[][] }
  | {
      tool: 'anchored-vwap';
      lines: { color: string; points: Pt[] }[];
      background: string | null;
      anchor: Pt;
      last: { price: number; y: number } | null;
      rings: number;
    }
  | {
      tool: 'profile';
      box: Rect;
      lines: { price: number; y: number; left: number; right: number; color: string }[];
      pieces: { left: number; right: number; top: number; bottom: number; color: string }[];
      texts: { x: number; y: number; text: string }[];
      font: ProfileParts['font'];
      developing: { color: string; points: Pt[] }[];
      rings: number;
    };

/** `down`: how far down the chart its pane is. */
export function volumeView(parts: VolumeParts, down: number): VolumeView {
  const move = ({ x, y }: Pt): Pt => ({ x, y: y + down });
  const frame = <T extends Rect>(rect: T): T => ({
    ...rect,
    top: rect.top + down,
    bottom: rect.bottom + down,
  });
  const line = ({ chains, look }: VwapParts['lines'][number]) => ({
    color: look.color,
    points: chains.flat().map(move),
  });
  switch (parts.tool) {
    case 'waiting':
      return { tool: parts.tool, lines: waitingLines(parts).map((item) => item.map(move)) };
    case 'anchored-vwap': {
      const { lines, background, anchor, last, rings } = parts;
      return {
        tool: parts.tool,
        lines: lines.map(line),
        background: background?.color ?? null,
        anchor: move(anchor),
        last: last && { ...last, y: last.y + down },
        rings: rings.length,
      };
    }
    case 'profile':
      return {
        tool: parts.tool,
        box: frame(parts.box),
        lines: parts.lines.map(({ price, y, left, right, look }) => ({
          price,
          y: y + down,
          left,
          right,
          color: look.color,
        })),
        pieces: parts.pieces.map(frame),
        texts: parts.texts.map((item) => ({ ...item, y: item.y + down })),
        font: parts.font,
        developing: parts.developing.map(line),
        rings: parts.rings.length,
      };
  }
}
