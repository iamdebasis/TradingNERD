import {
  type DrawingStyle,
  defaultDrawingStyle,
  ELLIOTT_DEGREES,
  ELLIOTT_TOOLS,
  type ElliottDegree,
  type ElliottTool,
} from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import type { Pt } from './geometry';
import type { MarkStep, ShapeParts } from './parts';
import { degreeLook, waveParts, waveText } from './waves';

/** Six points, a zigzag up: a low, a high, a low, a high, a low, a high. */
const POINTS: Pt[] = [
  { x: 100, y: 400 },
  { x: 200, y: 200 },
  { x: 300, y: 300 },
  { x: 400, y: 100 },
  { x: 500, y: 200 },
  { x: 600, y: 50 },
];
const COUNT: Record<ElliottTool, number> = {
  'elliott-impulse-wave': 6,
  'elliott-correction-wave': 4,
  'elliott-triangle-wave': 6,
  'elliott-double-combo-wave': 4,
  'elliott-triple-combo-wave': 6,
};

const draw = (
  tool: ElliottTool,
  change: (style: DrawingStyle) => void = () => {},
  points = POINTS.slice(0, COUNT[tool]),
  prices = points.map((point) => -point.y),
) => {
  const style = defaultDrawingStyle(tool);
  change(style);
  const measure = (text: string) => text.length * 6 + 0.4;
  const parts = waveParts(tool, { points, prices, style, family: 'sans', measure });
  if (!parts) throw new Error('nothing drawn');
  return parts;
};
const at = (degree: ElliottDegree) => (style: DrawingStyle) => {
  style.degree = degree;
};
const marks = (parts: ShapeParts): MarkStep[] =>
  (parts.steps ?? []).flatMap((step) => ('mark' in step ? [step.mark] : []));
const written = (parts: ShapeParts) => marks(parts).map((mark) => mark.field.lines[0]);
const middles = (parts: ShapeParts) =>
  marks(parts).map(({ field }) => [field.left + field.width / 2, field.top + field.height / 2]);

describe('an Elliott wave’s labels', () => {
  it('are its waves’ numbers or letters from the second point on, its start a 0', () => {
    const plain = ELLIOTT_TOOLS.map((tool) => written(draw(tool, at('minor'))).join(' '));
    expect(plain).toEqual(['0 1 2 3 4 5', '0 A B C', '0 A B C D E', '0 W X Y', '0 W X Y X Z']);
    // Intermediate, the degree a new one has: in parentheses, the 0 too.
    expect(written(draw('elliott-impulse-wave')).join(' ')).toBe('(0) (1) (2) (3) (4) (5)');
    expect(written(draw('elliott-correction-wave')).join(' ')).toBe('(0) (A) (B) (C)');
  });

  it('are written as each of the 15 degrees writes them', () => {
    // TradingView's pictures of all 15 (docs/SPEC.md §4.55): numbers, letters, the font, a circle.
    const rows = ELLIOTT_DEGREES.map((degree) => {
      const numbers = draw('elliott-impulse-wave', at(degree));
      const letters = draw('elliott-triple-combo-wave', at(degree));
      const mark = marks(numbers)[1]?.field;
      const box = mark?.box;
      const circle = box ? `${box.right - box.left} × ${box.bottom - box.top}` : 'none';
      const said = [numbers, letters].map((parts) => written(parts).slice(1).join(' '));
      return `${degree}: ${said.join(' | ')} | ${mark?.font} | ${circle}`;
    });
    expect(rows).toEqual([
      'supermillennium: 1 2 3 4 5 | W X Y X Z | bold 24px sans | 36 × 36',
      'millennium: (1) (2) (3) (4) (5) | (W) (X) (Y) (X) (Z) | bold 24px sans | none',
      'submillennium: 1 2 3 4 5 | W X Y X Z | bold 24px sans | none',
      'grand-supercycle: I II III IV V | w x y x z | 20px sans | 28 × 28',
      'supercycle: (I) (II) (III) (IV) (V) | (w) (x) (y) (x) (z) | 20px sans | none',
      'cycle: I II III IV V | w x y x z | 20px sans | none',
      'primary: 1 2 3 4 5 | W X Y X Z | 18px sans | 22 × 22',
      'intermediate: (1) (2) (3) (4) (5) | (W) (X) (Y) (X) (Z) | 18px sans | none',
      'minor: 1 2 3 4 5 | W X Y X Z | 18px sans | none',
      'minute: i ii iii iv v | w x y x z | 16px sans | 22 × 22',
      'minuette: (i) (ii) (iii) (iv) (v) | (w) (x) (y) (x) (z) | 16px sans | none',
      'subminuette: i ii iii iv v | w x y x z | 16px sans | none',
      'micro: 1 2 3 4 5 | W X Y X Z | 11px sans | 14 × 14',
      'submicro: (1) (2) (3) (4) (5) | (W) (X) (Y) (X) (Z) | 11px sans | none',
      'miniscule: 1 2 3 4 5 | W X Y X Z | 11px sans | none',
    ]);
  });

  it('write a start’s 0 as a 0 where the numbers are Roman', () => {
    expect(waveText('0', degreeLook('supercycle'))).toBe('(0)');
    expect(waveText('0', degreeLook('subminuette'))).toBe('0');
    expect(waveText('4', degreeLook('subminuette'))).toBe('iv');
    expect(waveText('B', degreeLook('minuette'))).toBe('(b)');
  });

  it('stand over a point higher than the one before it and under a lower one, 10 px off', () => {
    // 22 px high at Intermediate: their middles 10 + 11 px from their points.
    const parts = draw('elliott-impulse-wave');
    const up = [421, 179, 321, 79, 221, 29];
    expect(middles(parts)).toEqual(POINTS.map(({ x }, i) => [x, up[i]]));
    // Falling: 1 under, 2 over, the start over (a published chart of a falling wave, §4.55).
    const falling = POINTS.map(({ x, y }) => ({ x, y: 500 - y }));
    const down = draw('elliott-impulse-wave', undefined, falling);
    expect(middles(down).map(([, y]) => y)).toEqual([79, 321, 179, 421, 279, 471]);
  });

  it('stand as far off at every size: 10 px from the point to the label’s near edge', () => {
    const offs = (['millennium', 'cycle', 'primary', 'minuette', 'miniscule'] as const).map(
      (degree) => {
        const [start, first] = middles(draw('elliott-correction-wave', at(degree)));
        return [(start?.[1] ?? 0) - 400, 200 - (first?.[1] ?? 0)];
      },
    );
    expect(offs).toEqual([
      [28, 28],
      [24, 24],
      [21, 21],
      [21, 21],
      [17, 17],
    ]);
  });

  it('go by the prices, not the pixels: two waves rising in a row are both over', () => {
    const points = [0, 100, 200, 300].map((x) => ({ x, y: 300 - x }));
    const parts = draw('elliott-double-combo-wave', undefined, points, [1, 2, 3, 2.5]);
    expect(middles(parts).map(([, y], i) => (y ?? 0) - (points[i]?.y ?? 0))).toEqual([
      21, -21, -21, 21,
    ]);
  });

  it('are in its color, centred across on their points', () => {
    const parts = draw('elliott-triangle-wave', (style) => {
      style.color = '#112233';
      style.degree = 'primary';
    });
    for (const [i, { field }] of marks(parts).entries()) {
      const { box } = field;
      expect([field.color, field.align, field.width]).toEqual(['#112233', 'center', 7]);
      expect(((box?.left ?? 0) + (box?.right ?? 0)) / 2).toBe(POINTS[i]?.x);
    }
  });
});

describe('an Elliott wave as drawn', () => {
  it('is one line through its points, then its labels, a handle on each point', () => {
    for (const tool of ELLIOTT_TOOLS) {
      const parts = draw(tool, (style) => {
        style.width = 3;
      });
      const own = POINTS.slice(0, COUNT[tool]);
      const { color } = defaultDrawingStyle(tool);
      expect(parts.steps?.[0]).toEqual({ path: { points: own, closed: false, color, width: 3 } });
      expect(parts.steps).toHaveLength(1 + own.length);
      expect(parts.paths).toEqual([{ points: own, closed: false }]);
      expect(parts.handles).toEqual(own.map((p, point) => ({ ...p, point, square: false })));
      expect([parts.fills, parts.looks, parts.lines]).toEqual([[], [], []]);
    }
  });

  it('keeps its start’s label apart from the ones that always show', () => {
    const parts = draw('elliott-correction-wave');
    expect(parts.labels?.map((label) => label.lines[0])).toEqual(['(A)', '(B)', '(C)']);
    expect(parts.startLabel?.lines).toEqual(['(0)']);
    expect(marks(parts).map((mark) => mark.start)).toEqual([true, false, false, false]);
  });

  it('keeps its labels and its handles with Wave off, its lines gone', () => {
    const parts = draw('elliott-impulse-wave', (style) => {
      style.lineVisible = false;
    });
    expect(parts.paths).toEqual([]);
    expect(parts.steps?.map((step) => Object.keys(step)[0])).toEqual(Array(6).fill('mark'));
    expect(parts.handles).toHaveLength(6);
  });

  it('shows what the points it has so far make', () => {
    const some = (n: number) => draw('elliott-impulse-wave', undefined, POINTS.slice(0, n));
    expect(written(some(2))).toEqual(['(0)', '(1)']);
    expect(written(some(4))).toEqual(['(0)', '(1)', '(2)', '(3)']);
    expect(some(4).paths?.[0]?.points).toHaveLength(4);
    const style = defaultDrawingStyle('elliott-impulse-wave');
    const none = { points: [], prices: [], style, family: 'sans', measure: () => 0 };
    expect(waveParts('elliott-impulse-wave', none)).toBeNull();
  });
});
