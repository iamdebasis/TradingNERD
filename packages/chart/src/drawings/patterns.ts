import type { DrawingStyle, PatternTool } from '@tradingnerd/core';
import { cutToPane, lineSegment, type Pt, type Size } from './geometry';
import { fontOf } from './paint';
import type { FillArea, LookLine, PaintStep, PartHandle, ShapeParts, ShapePath } from './parts';
import { type Measure, plainField, type TextField } from './textBox';

/**
 * TradingView's six chart patterns on a pane (docs/SPEC.md §6.24, D8a): the XABCD, Cypher, Head
 * and shoulders, ABCD, Triangle and Three drives patterns. Each is a zigzag through its points in
 * its border's look, with dotted lines, filled areas and labels worked out from them: a point's
 * letter or name, and the ratio of two of its legs on the line that measures it.
 *
 * While one is placed, it shows what the points down so far and the pointer's make (TradingView's
 * videos of an XABCD pattern being placed), so every function here takes as many points as there
 * are. Its rules were measured on the images of its Help Center and on published charts (§4.54).
 */

/** What a pattern is worked out from. */
export interface PatternPlace {
  /** Its points so far, CSS px from the pane's top left, and their prices. */
  points: readonly Pt[];
  prices: readonly number[];
  style: DrawingStyle;
  size: Size;
  family: string;
  measure: Measure;
}

/** The letters its points are labeled with; a Head and shoulders names three of its seven. */
const LETTERS: Record<PatternTool, readonly (string | null)[]> = {
  'xabcd-pattern': ['X', 'A', 'B', 'C', 'D'],
  'cypher-pattern': ['X', 'A', 'B', 'C', 'D'],
  'head-and-shoulders': [null, 'Left shoulder', null, 'Head', null, 'Right shoulder', null],
  'abcd-pattern': ['A', 'B', 'C', 'D'],
  'triangle-pattern': ['A', 'B', 'C', 'D'],
  'three-drives-pattern': [],
};

/** A leg of a pattern, by its two points' places in its list. */
type Leg = readonly [number, number];

/** A dotted line between two of its points, and the two legs whose ratio is written on it. */
interface Measured {
  line: Leg;
  of: Leg;
  by: Leg;
}

const X = 0;
const A = 1;
const B = 2;
const C = 3;
const D = 4;

/**
 * What each dotted line's ratio is: a leg's price range by another's. Checked against the prices on
 * the axes of TradingView's own images: an XABCD's 0.629, 1.39, 1.089 and 0.707; a Cypher's 0.643,
 * 1.072, 1.426 and 0.95; an ABCD's 0.58 and 2.174; a Three drives' 1.27 and 1.28 (§4.54).
 */
const RATIOS: Partial<Record<PatternTool, readonly Measured[]>> = {
  'xabcd-pattern': [
    { line: [A, C], of: [B, C], by: [A, B] },
    { line: [X, B], of: [A, B], by: [X, A] },
    { line: [B, D], of: [C, D], by: [B, C] },
    { line: [X, D], of: [A, D], by: [X, A] },
  ],
  'cypher-pattern': [
    { line: [A, C], of: [X, C], by: [X, A] },
    { line: [X, B], of: [A, B], by: [X, A] },
    { line: [B, D], of: [C, D], by: [B, C] },
    { line: [X, D], of: [C, D], by: [X, C] },
  ],
  'abcd-pattern': [
    { line: [0, 2], of: [1, 2], by: [0, 1] },
    { line: [1, 3], of: [2, 3], by: [1, 2] },
  ],
  'three-drives-pattern': [
    { line: [1, 3], of: [2, 3], by: [1, 2] },
    { line: [3, 5], of: [4, 5], by: [3, 4] },
  ],
};

/** An XABCD's and a Cypher's dotted lines' width, CSS px, whatever their border's (measured). */
const THIN = 1;

/** A point's label stands this far from it, CSS px, whatever its text's size (measured). */
const GAP = 5;
/** A label's box is padded a third of its text's size all round (measured at 12 and 14 px). */
const PAD = 1 / 3;

/**
 * The ratio of two legs' price ranges as TradingView writes it: three decimals (a Three drives
 * pattern's two), the zeros at its end dropped. Null when the leg it's measured by has no range:
 * there's no ratio to write (ours, provisional §11).
 */
export function ratioText(of: number, by: number, decimals: number): string | null {
  const ratio = Math.abs(of) / Math.abs(by);
  return Number.isFinite(ratio) ? String(Number(ratio.toFixed(decimals))) : null;
}

/**
 * Whether a point's label goes over it: when it's higher than the point before it, else under it;
 * the first point's on the other side from the second's (measured on TradingView's videos: an X
 * over its A, and a C over it when both of its legs rise). By the prices, so a log scale changes
 * nothing. At the same price as the one before it: under it (ours, provisional §11).
 */
export function labelAbove(prices: readonly number[], index: number): boolean {
  if (index === 0) return prices.length > 1 ? !labelAbove(prices, 1) : true;
  return (prices[index] as number) > (prices[index - 1] as number);
}

/** Where two lines cross, each through two points; null for parallel ones. */
function crossing(a: Pt, b: Pt, c: Pt, d: Pt): { at: Pt; t: number; s: number } | null {
  const ux = b.x - a.x;
  const uy = b.y - a.y;
  const vx = d.x - c.x;
  const vy = d.y - c.y;
  const cross = ux * vy - uy * vx;
  // Parallel within a billionth of their lengths: they'd meet farther than any chart goes.
  if (Math.abs(cross) <= 1e-9 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) return null;
  const t = ((c.x - a.x) * vy - (c.y - a.y) * vx) / cross;
  const s = ((c.x - a.x) * uy - (c.y - a.y) * ux) / cross;
  return { at: { x: a.x + ux * t, y: a.y + uy * t }, t, s };
}

/**
 * A Head and shoulders pattern's neckline: the line through its points 3 and 5, from where it
 * meets the first leg (points 1 to 2) to where it meets the last (6 to 7). One that doesn't meet
 * its leg runs on to the pane's edge (`left` or `right` null), as does one whose leg isn't placed
 * yet (TradingView's videos and published charts, §4.54).
 */
export function neckline(points: readonly Pt[]): { left: Pt | null; right: Pt | null } | null {
  const [p1, p2, p3, , p5, p6, p7] = points;
  if (!p1 || !p2 || !p3 || !p5 || (p3.x === p5.x && p3.y === p5.y)) return null;
  const first = crossing(p3, p5, p1, p2);
  const last = p6 && p7 ? crossing(p3, p5, p6, p7) : null;
  // A leg that starts or ends just on it meets it, whatever the last digit says.
  const slip = 1e-9;
  const onLeg = (s: number) => s >= -slip && s <= 1 + slip;
  return {
    left: first && onLeg(first.s) && first.t <= slip ? first.at : null,
    right: last && onLeg(last.s) && last.t >= 1 - slip ? last.at : null,
  };
}

/**
 * A Triangle pattern's two lines, through A and C and through B and D, and its outline: from the
 * point they meet at back to A's bar, where a vertical line closes it (TradingView's images and
 * videos). Lines that spread apart meet on the other side: the outline runs from there to D's bar.
 * Parallel ones have no outline, only the two lines from A's bar to D's. Both are ours: no source
 * shows either (provisional, §11).
 */
export function triangleOutline(points: readonly Pt[]): { lines: [Pt, Pt][]; area: Pt[] } | null {
  const [a, b, c, d] = points;
  if (!a || !b || !c || !d) return null;
  const at = (p: Pt, q: Pt, x: number): Pt => ({
    x,
    y: p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x),
  });
  const plain: [Pt, Pt][] = [
    [a, c],
    [b, d],
  ];
  // A line straight up and down has no height at another bar.
  if (a.x === c.x || b.x === d.x) return { lines: plain, area: [] };
  const met = crossing(a, c, b, d);
  if (!met) {
    return {
      lines: [
        [a, at(a, c, d.x)],
        [at(b, d, a.x), d],
      ],
      area: [],
    };
  }
  const apex = met.at;
  const onward = d.x >= a.x ? 1 : -1;
  const x = (apex.x - a.x) * onward > 0 ? a.x : d.x;
  const first = x === a.x ? a : at(a, c, x);
  const second = x === d.x ? d : at(b, d, x);
  return {
    lines: [
      [first, apex],
      [second, apex],
      [first, second],
    ],
    area: [first, apex, second],
  };
}

/** A pattern as drawn, from the points it has so far; null with none. */
export function patternParts(tool: PatternTool, place: PatternPlace): ShapeParts | null {
  const { points, prices, style, size, family, measure } = place;
  if (points.length === 0 || prices.length !== points.length) return null;
  const { color, width } = style;
  const looks: LookLine[] = [];
  const fills: FillArea[] = [];
  const labels: TextField[] = [];
  const dots: PaintStep[] = [];

  const area = (corners: readonly (Pt | null | undefined)[]) => {
    if (!style.fill.on || corners.length < 3 || corners.some((corner) => !corner)) return;
    const shown = cutToPane(corners as Pt[], size);
    if (!shown) return;
    // Its color's own opacity is the background's.
    fills.push({ points: shown, color: style.fill.color, opacity: 1 });
  };
  /** A dotted line, its dots counted from `a`, so they stay put on it as the chart moves. */
  const dotted = (a: Pt, b: Pt, wide: number, onLeft = false, onRight = false) => {
    const ends = lineSegment(a, b, onLeft, onRight, size);
    if (!ends) return;
    const [p, q] = ends;
    const line: LookLine = { a: p, b: q, color, width: wide, lineStyle: 'dotted' };
    looks.push(line);
    // How far along it the part that shows starts: under 0 where it runs on past `a`.
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    const start = long === 0 ? 0 : ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / long;
    dots.push({ dots: { line, start } });
  };
  /** A label in a box of the border's color, its middle at `x`, its top where `topOf` puts it. */
  const font = fontOf(style.text.size, family, style.text.bold, style.text.italic);
  const pad = style.text.size * PAD;
  const tall = style.text.size + 2 * pad;
  const label = (text: string, x: number, topOf: number) => {
    const wide = Math.ceil(measure(text, font)) + 2 * pad;
    const box = { left: x - wide / 2, top: topOf, right: x + wide / 2, bottom: topOf + tall };
    const inside = { left: box.left + pad, top: topOf + pad, width: wide - 2 * pad };
    const field = plainField(text, inside, font, style.text.size, style.text.color);
    labels.push({ ...field, align: 'center', box });
  };

  if (tool === 'xabcd-pattern' || tool === 'cypher-pattern') {
    area([points[X], points[A], points[B]]);
    area([points[B], points[C], points[D]]);
  }
  const thin = tool === 'xabcd-pattern' || tool === 'cypher-pattern';
  const decimals = tool === 'three-drives-pattern' ? 2 : 3;
  const range = ([from, to]: Leg) => (prices[to] as number) - (prices[from] as number);
  for (const { line, of, by } of RATIOS[tool] ?? []) {
    const from = points[line[0]];
    const to = points[line[1]];
    if (!from || !to) continue;
    dotted(from, to, thin ? THIN : width);
    const text = ratioText(range(of), range(by), decimals);
    if (text !== null) label(text, (from.x + to.x) / 2, (from.y + to.y) / 2 - tall / 2);
  }
  if (tool === 'triangle-pattern') {
    const outline = triangleOutline(points);
    if (outline) {
      area(outline.area);
      for (const [a, b] of outline.lines) dotted(a, b, width);
    }
  }
  if (tool === 'head-and-shoulders') {
    const [, p2, p3, p4, p5, p6] = points;
    const neck = neckline(points);
    if (p3 && p5 && neck) {
      const { left, right } = neck;
      area([left, p2, p3]);
      area([p3, p4, p5]);
      area([p5, p6, right]);
      dotted(left ?? p3, right ?? p5, width, left === null, right === null);
    }
  }

  LETTERS[tool].forEach((letter, index) => {
    const at = points[index];
    if (!letter || !at) return;
    label(letter, at.x, labelAbove(prices, index) ? at.y - GAP - tall : at.y + GAP);
  });

  const path: ShapePath = { points: [...points], closed: false };
  const handles: PartHandle[] = points.map((at, point) => ({ ...at, point, square: false }));
  return {
    lines: [],
    looks,
    fills,
    // As a shape's background does (ours, provisional §11).
    fillsTakeClicks: true,
    handles,
    frame: null,
    paths: [path],
    // Its fills, its dotted lines over them, its zigzag over those, its labels over everything
    // (its Help Center's images).
    steps: [
      ...fills.map((fill): PaintStep => ({ fill })),
      ...dots,
      { path: { ...path, color, width } },
      ...labels.map((field): PaintStep => ({ label: { field, color } })),
    ],
    labels,
  };
}
