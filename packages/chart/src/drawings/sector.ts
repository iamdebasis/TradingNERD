import type { DrawingStyle } from '@tradingnerd/core';
import { type Arc, arcRuns, areaWithin, type Curve, distanceToArc, type Run } from './ellipses';
import { wedgeSides } from './fibRound';
import { distanceToSegment, lineSegment, type Pt, type Size } from './geometry';

/**
 * TradingView's Sector on a pane (docs/SPEC.md §4.59, §6.37, D9b): a slice of a true circle round
 * its first point, through its second, up to where its third says, whatever the scales; its color
 * goes over from one at the centre to another at the arc. Measured on TradingView's own images.
 * Pure, so each rule is tested on its own; `sectorPaint.ts` paints it.
 */

export interface SectorParts {
  tool: 'sector';
  /** Its points as they show: its centre, its second, and its third on the arc. */
  points: [Pt, Pt, Pt];
  arc: Arc;
  /** Its two sides and its arc, what shows of them. */
  sides: [Pt, Pt][];
  runs: Run[];
  /** Its background's edge on the pane, or null where none of it shows. */
  area: Curve | null;
  colors: { from: string; to: string };
  look: { color: string; width: number };
}

/** Its parts, from its three points and how far apart the bars are, CSS px. */
export function sectorParts(
  points: readonly [Pt, Pt, Pt],
  style: DrawingStyle,
  size: Size,
  barWidth: number,
): SectorParts {
  const [p1, p2, stored] = points;
  const { p3, arc, area } = wedgeSides(p1, p2, stored, size, barWidth);
  const sides = [p2, p3].flatMap((end) => {
    const side = lineSegment(p1, end, false, false, size);
    return side ? [side] : [];
  });
  return {
    tool: 'sector',
    points: [p1, p2, p3],
    arc,
    sides,
    runs: arcRuns(arc, size),
    area: areaWithin(arc, area),
    colors: { ...style.sector },
    look: { color: style.color, width: style.width },
  };
}

/** Whether a point is on its border, within `reach`. */
export function onSector({ points, arc }: SectorParts, at: Pt, reach: number): boolean {
  const [p1, p2, p3] = points;
  return (
    distanceToSegment(at, p1, p2) <= reach ||
    distanceToSegment(at, p1, p3) <= reach ||
    distanceToArc(at, arc) <= reach
  );
}

/** Whether a point is inside it: no further out than its arc, and between its sides. */
export function insideSector({ arc }: SectorParts, at: Pt): boolean {
  const { centre, rx, from, to } = arc;
  const dx = at.x - centre.x;
  const dy = at.y - centre.y;
  if (Math.hypot(dx, dy) > rx) return false;
  const turn = 2 * Math.PI;
  const past = Math.atan2(dy, dx) - from;
  return past - Math.floor(past / turn) * turn <= to - from;
}
