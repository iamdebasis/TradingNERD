import type { DrawingStyle, FibSettings, FibTimeTool } from '@tradingnerd/core';
import { coeffText, type FibLevel, type FibParts, LABEL_OFFSET, type LevelTexts } from './fibs';
import { FILL_REACH, lineSegment, opacityOf, type Pt, type Rect, type Size } from './geometry';
import { fontOf } from './paint';
import type { FillArea, LookLine, PartHandle } from './parts';
import type { Measure, TextField } from './textBox';

/**
 * TradingView's Fib time zone and Trend-based fib time on a pane (docs/SPEC.md §6.24, D7c): each
 * shown level a line down the whole pane, the bands between them, each level's label. Pure, so
 * each rule is tested on its own against TradingView's own images.
 *
 * Where a level is (its Help Center's images and two community charts, measured, SPEC §4.45):
 * - Time zone: from point 1 (level 0), the bars from it to point 2 at level 1.
 * - Trend-based time: from point 3 (level 0), the bars from point 1 to point 2 at level 1.
 * - Each on the nearest whole bar: 36 bars × 0.382 = 13.75 is drawn on the 14th, and a time
 *   zone's 0.382 and 0.618 of 326 weekly bars on the 125th and the 201st.
 *
 * The lines stay on the drawing's own pane, as its community chart with an RSI pane under it
 * shows (BLX, November 2024): a vertical line's Extend has no like here.
 */

/** Past the pane's top and foot a level's line runs this far, so its end never shows. */
const EDGE = 4;

/** Within what a canvas draws without losing pixels. */
const within = (x: number): number => Math.min(FILL_REACH, Math.max(-FILL_REACH, x));

/**
 * The bar a level is on, from the drawing's points' own bars; null where the tool has none yet
 * (its third point not down) and where points 1 and 2 of a Trend-based fib time are on the same
 * bar, which give it no length to measure with (the third-party port's rule, provisional §11).
 */
export function timeLevelBar(
  tool: FibTimeTool,
  bars: readonly number[],
  coeff: number,
): number | null {
  const [first, second, third] = bars;
  if (first === undefined || second === undefined) return null;
  const from = tool === 'fib-time-zone' ? first : third;
  if (from === undefined) return null;
  if (tool === 'trend-based-fib-time' && first === second) return null;
  return Math.round(from + coeff * (second - first));
}

/**
 * A time tool as drawn, from its points in CSS px and the bars they're on (as logical indexes),
 * `xOf` a bar's place on the pane. A Trend-based fib time with two points, its third not down
 * yet, is its trend line alone.
 *
 * Its bands go from each shown level to the next in the dialog's order, line centre to line
 * centre, in the later level's color at the background's opacity, all of them under every line
 * (its image: each line one pure color, the same on both sides). A click on a band goes through to
 * the chart, as the other Fib tools' do.
 */
export function fibTimeParts(
  tool: FibTimeTool,
  points: readonly Pt[],
  bars: readonly number[],
  style: DrawingStyle,
  size: Size,
  xOf: (bar: number) => number | null,
): FibParts | null {
  if (points.length < 2) return null;
  const handles: PartHandle[] = points.map((at, point) => ({ ...at, point, square: false }));
  const lines: [Pt, Pt][] = [];
  if (style.lineVisible) {
    points.slice(1).forEach((to, i) => {
      const leg = lineSegment(points[i] as Pt, to, false, false, size);
      if (leg) lines.push(leg);
    });
  }
  const top = -EDGE;
  const bottom = size.height + EDGE;
  const levels: FibLevel[] = [];
  const looks: LookLine[] = [];
  const fills: FillArea[] = [];
  const opacity = opacityOf(style.fill.color);
  let before: number | null = null;
  style.levels.forEach(({ coeff, visible, color, width, lineStyle }, index) => {
    if (!visible) return;
    const bar = timeLevelBar(tool, bars, coeff);
    const at = bar === null ? null : xOf(bar);
    if (at === null || !Number.isFinite(at)) return;
    const x = within(at);
    const ends: [Pt, Pt] = [
      { x, y: top },
      { x, y: bottom },
    ];
    levels.push({ index, coeff, price: null, color, ends, extendLeft: false, extendRight: false });
    looks.push({ a: ends[0], b: ends[1], color, width, lineStyle, coeff, level: index });
    if (style.fill.on && before !== null) {
      const from = before;
      fills.push({
        points: [{ x: from, y: top }, { x: from, y: bottom }, ends[1], ends[0]],
        color,
        opacity,
      });
    }
    before = x;
  });
  return { lines, looks, fills, fillsTakeClicks: false, handles, frame: null, levels };
}

/** Its labels' size, CSS px: the time tools' dialogs have none to choose. */
export const TIME_LABEL_SIZE = 12;

/**
 * A time tool's level's label, laid out by the dialog's two alignments: right of its line, left of
 * it or centred on it, at its pane's top, middle or bottom, in the level's color, no plate.
 *
 * Its text starts 4 px and the line's width from the line's centre (measured: a "0"'s ink 6.8 px
 * from a 2 px line's in the Help Center's image, 5.5 px from a 1 px line's in the community
 * charts), its line box 4 px in from the pane's end (their digits' foot 6 px over it, their tops
 * 5 px under its top). Centred, the line is left out round it (a guide's screenshot of September
 * 2025: the line ends 5 px over the digits, with nothing under them).
 */
export function timeLevelTexts(
  level: FibLevel,
  width: number,
  fib: Pick<FibSettings, 'showLevels' | 'labelH' | 'labelV'>,
  size: Size,
  family: string,
  measure: Measure,
): LevelTexts {
  const label = fib.showLevels ? coeffText(level.coeff, false) : '';
  if (label === '') return { label: null, text: null, gaps: [] };
  const font = fontOf(TIME_LABEL_SIZE, family);
  const height = TIME_LABEL_SIZE;
  const long = measure(label, font);
  const { x } = level.ends[0];
  const off = LABEL_OFFSET + width;
  const left =
    fib.labelH === 'right' ? x + off : fib.labelH === 'left' ? x - off - long : x - long / 2;
  const top =
    fib.labelV === 'top'
      ? LABEL_OFFSET
      : fib.labelV === 'bottom'
        ? size.height - LABEL_OFFSET - height
        : (size.height - height) / 2;
  const field: TextField = {
    left,
    top,
    width: long,
    height,
    lines: [label],
    lineHeight: height,
    font,
    size: TIME_LABEL_SIZE,
    color: level.color,
    wrapWidth: null,
    breakWords: false,
    align: 'left',
    placeholder: false,
    box: null,
    gap: null,
    angle: 0,
    pivot: { x: left, y: top },
  };
  const gaps: Rect[] =
    fib.labelH === 'center'
      ? [
          {
            left: left - LABEL_OFFSET,
            top: top - LABEL_OFFSET,
            right: left + long + LABEL_OFFSET,
            bottom: top + height + LABEL_OFFSET,
          },
        ]
      : [];
  return { label: field, text: null, gaps };
}
