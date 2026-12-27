import {
  type DrawingStyle,
  ELLIOTT_DEGREES,
  type ElliottDegree,
  type ElliottTool,
} from '@tradingnerd/core';
import type { Pt } from './geometry';
import { fontOf } from './paint';
import type { MarkStep, PaintStep, PartHandle, ShapeParts, ShapePath } from './parts';
import { labelAbove } from './patterns';
import { type Measure, plainField } from './textBox';

/**
 * TradingView's five Elliott waves on a pane (docs/SPEC.md §6.33, D8b): the impulse, correction,
 * triangle, double combo and triple combo waves. Each is one line through its points, with a
 * number or a letter at every point but the first, over a point higher than the one before it and
 * under a lower one, written the way its degree writes them.
 *
 * Its first point is its start, "0", shown only with its handles: "For your convenience the zero
 * wave is displayed only when you select/configure drawings" (TradingView's blog). Its sizes were
 * measured on TradingView's own pictures of all 15 degrees and on published charts (§4.55).
 */

/** What a wave is worked out from. */
export interface WavePlace {
  /** Its points so far, CSS px from the pane's top left, and their prices. */
  points: readonly Pt[];
  prices: readonly number[];
  style: DrawingStyle;
  family: string;
  measure: Measure;
}

/** What each of its waves is called, in order. */
const NAMES: Record<ElliottTool, readonly string[]> = {
  'elliott-impulse-wave': ['1', '2', '3', '4', '5'],
  'elliott-correction-wave': ['A', 'B', 'C'],
  'elliott-triangle-wave': ['A', 'B', 'C', 'D', 'E'],
  'elliott-double-combo-wave': ['W', 'X', 'Y'],
  'elliott-triple-combo-wave': ['W', 'X', 'Y', 'X', 'Z'],
};

/** Its start's. */
const START = '0';

const ROMAN: Record<string, string> = { '1': 'I', '2': 'II', '3': 'III', '4': 'IV', '5': 'V' };

/** How a degree writes its labels. */
export interface DegreeLook {
  /** The text's size, CSS px. */
  size: number;
  bold: boolean;
  /** A label's height, CSS px: its circle's, edge to edge, whether it has one or not. */
  box: number;
  /** In a circle, in parentheses, or alone. */
  mark: 'circle' | 'parentheses' | 'none';
  /** Its numbers in Roman numerals. */
  roman: boolean;
  /** Its letters, its Roman numerals too, small ones: "iv", "a". */
  lower: { numbers: boolean; letters: boolean };
}

/**
 * The 15 degrees' looks, three by three from the largest: the three of a row differ in their mark
 * alone (TradingView's pictures: circled, in parentheses, then bare). Five sizes: 24 px bold with
 * circles 36 px across, 20 (28), 18 (22), 16 (22) and 11 (14); numbers 1 to 5, I to V, 1 to 5, i to
 * v, 1 to 5; letters A, a, A, a, A.
 */
const ROWS: readonly Omit<DegreeLook, 'mark'>[] = [
  { size: 24, bold: true, box: 36, roman: false, lower: { numbers: false, letters: false } },
  { size: 20, bold: false, box: 28, roman: true, lower: { numbers: false, letters: true } },
  { size: 18, bold: false, box: 22, roman: false, lower: { numbers: false, letters: false } },
  { size: 16, bold: false, box: 22, roman: true, lower: { numbers: true, letters: true } },
  { size: 11, bold: false, box: 14, roman: false, lower: { numbers: false, letters: false } },
];
const MARKS = ['circle', 'parentheses', 'none'] as const;

/** How a degree writes its labels. */
export function degreeLook(degree: ElliottDegree): DegreeLook {
  const index = ELLIOTT_DEGREES.indexOf(degree);
  const row = ROWS[Math.floor(index / MARKS.length)] as (typeof ROWS)[number];
  return { ...row, mark: MARKS[index % MARKS.length] as DegreeLook['mark'] };
}

/** A wave's number or letter as its degree writes it: "3", "iii", "(C)", "x"; a 0 is a 0. */
export function waveText(name: string, look: DegreeLook): string {
  const roman = ROMAN[name];
  const number = roman !== undefined;
  const plain = number && look.roman ? roman : name;
  const lower = number ? look.lower.numbers : look.lower.letters;
  const text = lower ? plain.toLowerCase() : plain;
  return look.mark === 'parentheses' ? `(${text})` : text;
}

/** A label's near edge, its circle's or where its circle would be, this far from its point. */
const GAP = 10;

/** An Elliott wave as drawn, from the points it has so far; null with none. */
export function waveParts(tool: ElliottTool, place: WavePlace): ShapeParts | null {
  const { points, prices, style, family, measure } = place;
  if (points.length === 0 || prices.length !== points.length) return null;
  const { color, width } = style;
  const look = degreeLook(style.degree);
  const font = fontOf(look.size, family, look.bold);
  const away = GAP + look.box / 2;

  /** The label at a point: its middle straight over or under it. */
  const markAt = (name: string, index: number, at: Pt): MarkStep => {
    const text = waveText(name, look);
    const middle = { x: at.x, y: labelAbove(prices, index) ? at.y - away : at.y + away };
    const wide = Math.ceil(measure(text, font));
    const inside = { left: middle.x - wide / 2, top: middle.y - look.size / 2, width: wide };
    const half = look.box / 2;
    const box =
      look.mark === 'circle'
        ? {
            left: middle.x - half,
            top: middle.y - half,
            right: middle.x + half,
            bottom: middle.y + half,
          }
        : null;
    const field = plainField(text, inside, font, look.size, color);
    return { field: { ...field, align: 'center', box }, start: index === 0 };
  };
  const marks = points.flatMap((at, index) => {
    const name = index === 0 ? START : NAMES[tool][index - 1];
    return name === undefined ? [] : [markAt(name, index, at)];
  });

  // With Wave unticked its lines go and its labels stay (a guide's words and a published chart's
  // picture, §4.55).
  const path: ShapePath | null = style.lineVisible ? { points: [...points], closed: false } : null;
  const handles: PartHandle[] = points.map((at, point) => ({ ...at, point, square: false }));
  return {
    lines: [],
    looks: [],
    fills: [],
    fillsTakeClicks: false,
    handles,
    frame: null,
    paths: path ? [path] : [],
    steps: [
      ...(path ? [{ path: { ...path, color, width } }] : []),
      ...marks.map((mark): PaintStep => ({ mark })),
    ],
    labels: marks.filter((mark) => !mark.start).map((mark) => mark.field),
    startLabel: marks.find((mark) => mark.start)?.field ?? null,
  };
}
