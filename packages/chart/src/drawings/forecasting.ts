import { onPattern, type PatternParts } from './barsPattern';
import { partsWithin } from './ellipses';
import { type ForecastParts, forecastTouches, onForecast } from './forecast';
import { type Pt, type Rect, segmentTouchesRect } from './geometry';
import { type GhostParts, ghostTouches, onGhost } from './ghostFeed';
import { insideSector, onSector, type SectorParts } from './sector';

/**
 * What TradingView's Position forecast, Bars pattern, Ghost feed and Sector are on a pane
 * (docs/SPEC.md §6.37, D9b), each laid out by its own module, and what of them the pointer takes.
 */
export type ForecastingParts = ForecastParts | PatternParts | GhostParts | SectorParts;

/** Whether a point is on one's lines, bars, candles, curve or labels: `reach`, how near a line. */
export function onForecasting(parts: ForecastingParts, at: Pt, reach: number): boolean {
  switch (parts.tool) {
    case 'position-forecast':
      return onForecast(parts, at, reach);
    case 'bars-pattern':
      return onPattern(parts, at);
    case 'ghost-feed':
      return onGhost(parts, at);
    case 'sector':
      return onSector(parts, at, reach);
  }
}

/** Whether a point is on one's background: a Sector's, which takes a click as a shape's does. */
export function insideForecasting(parts: ForecastingParts, at: Pt): boolean {
  return parts.tool === 'sector' && insideSector(parts, at);
}

/** Whether a box drawn to select touches one. */
export function forecastingTouches(parts: ForecastingParts, rect: Rect): boolean {
  switch (parts.tool) {
    case 'position-forecast':
      return forecastTouches(parts, rect);
    case 'bars-pattern':
      return (
        parts.bars.some(
          ({ x, top, bottom }) =>
            x >= rect.left && x <= rect.right && top <= rect.bottom && bottom >= rect.top,
        ) || chainTouches(parts.line, rect)
      );
    case 'ghost-feed':
      return ghostTouches(parts, rect) || chainTouches(parts.line, rect);
    case 'sector': {
      const [p1, p2, p3] = parts.points;
      // Half a px round it, so a box with no height or width still has an inside for the arc.
      const round = [
        { x: rect.left - 0.5, y: rect.top - 0.5 },
        { x: rect.right + 0.5, y: rect.top - 0.5 },
        { x: rect.right + 0.5, y: rect.bottom + 0.5 },
        { x: rect.left - 0.5, y: rect.bottom + 0.5 },
      ];
      return (
        segmentTouchesRect(p1, p2, rect) ||
        segmentTouchesRect(p1, p3, rect) ||
        partsWithin(parts.arc, round).length > 0 ||
        insideSector(parts, { x: rect.left, y: rect.top })
      );
    }
  }
}

function chainTouches(line: readonly Pt[], rect: Rect): boolean {
  return line.some((point, i) => {
    const next = line[i + 1];
    return next !== undefined && segmentTouchesRect(point, next, rect);
  });
}

/** One of the four as painted now, in the chart's own px, for the browser tests (D9b). */
export type ForecastingView =
  | {
      tool: 'position-forecast';
      /** Its curve's ends, up to its arrow's back, and its arrow's three corners. */
      curve: Pt[][];
      head: Pt[];
      source: { box: Rect; tip: Pt; lines: string[] };
      target: { box: Rect; tip: Pt; lines: string[] };
      verdict: { result: 'success' | 'failure'; box: Rect; background: string } | null;
    }
  | {
      tool: 'bars-pattern';
      bars: { x: number; top: number; bottom: number }[];
      line: Pt[];
      guides: { xs: number[]; join: Pt[] | null } | null;
      color: string;
    }
  | {
      tool: 'ghost-feed';
      candles: { x: number; high: number; low: number; open: number; close: number }[];
      line: Pt[];
      opacity: number;
    }
  | {
      tool: 'sector';
      points: Pt[];
      radius: number;
      /** How far round it goes, in degrees. */
      turn: number;
      colors: { from: string; to: string };
    };

/** `down`: how far down the chart its pane is. */
export function forecastingView(parts: ForecastingParts, down: number): ForecastingView {
  const move = ({ x, y }: Pt): Pt => ({ x, y: y + down });
  const frame = ({ left, right, top, bottom }: Rect): Rect => ({
    left,
    right,
    top: top + down,
    bottom: bottom + down,
  });
  switch (parts.tool) {
    case 'position-forecast': {
      const { runs, head, source, target, verdict } = parts;
      const label = ({ box, pointer, texts }: typeof source) => ({
        box: frame(box),
        tip: move(pointer[1]),
        lines: texts.map(({ text }) => text),
      });
      return {
        tool: parts.tool,
        curve: runs.map(({ from, pieces }) => [from, pieces.at(-1)?.to ?? from].map(move)),
        head: head.map(move),
        source: label(source),
        target: label(target),
        verdict: verdict && {
          result: verdict.result,
          box: frame(verdict.box),
          background: verdict.background,
        },
      };
    }
    case 'bars-pattern': {
      const { bars, line, guides, color } = parts;
      return {
        tool: parts.tool,
        bars: bars.map(({ x, top, bottom }) => ({ x, top: top + down, bottom: bottom + down })),
        line: line.map(move),
        guides: guides && { xs: [...guides.xs], join: guides.join?.map(move) ?? null },
        color,
      };
    }
    case 'ghost-feed':
      return {
        tool: parts.tool,
        candles: parts.candles.map(({ x, high, low, open, close }) => ({
          x,
          high: high + down,
          low: low + down,
          open: open + down,
          close: close + down,
        })),
        line: parts.line.map(move),
        opacity: parts.opacity,
      };
    case 'sector': {
      const { points, arc, colors } = parts;
      return {
        tool: parts.tool,
        points: points.map(move),
        radius: arc.rx,
        turn: ((arc.to - arc.from) * 180) / Math.PI,
        colors: { ...colors },
      };
    }
  }
}
