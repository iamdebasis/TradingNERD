import { describe, expect, it } from 'vitest';
import {
  ALERT_MARK_OFFSET,
  alertMarkPlace,
  LEVEL_MARK_GAP,
  LEVEL_MARK_INSET,
  levelMarkGap,
  levelMarkPlace,
  type MarkShape,
  markColor,
  STOPPED_MARK_COLOR,
  visiblePart,
  vwapMarkPlace,
} from './alertMark';

const size = { width: 400, height: 300 };
const shape = (tool: string, lines: MarkShape['lines'], paths: MarkShape['paths'] = []) => ({
  tool,
  lines,
  paths,
  size,
});
const near = (actual: { x: number; y: number } | null, x: number, y: number) => {
  expect(actual).not.toBeNull();
  expect(actual?.x).toBeCloseTo(x, 6);
  expect(actual?.y).toBeCloseTo(y, 6);
};

describe('a segment’s part inside the pane', () => {
  it('is the segment cut at the pane’s edges, or null when it’s all outside', () => {
    expect(visiblePart({ x: -100, y: 50 }, { x: 500, y: 50 }, size)).toEqual([
      { x: 0, y: 50 },
      { x: 400, y: 50 },
    ]);
    expect(visiblePart({ x: 100, y: 100 }, { x: 200, y: 200 }, size)).toEqual([
      { x: 100, y: 100 },
      { x: 200, y: 200 },
    ]);
    expect(visiblePart({ x: -10, y: -10 }, { x: 410, y: -10 }, size)).toBeNull();
    expect(visiblePart({ x: 500, y: 0 }, { x: 600, y: 300 }, size)).toBeNull();
  });
});

describe('where a drawing’s alert mark sits', () => {
  it('is above a level’s middle, on the part of it that shows', () => {
    near(
      alertMarkPlace(
        shape('horizontal-line', [
          [
            { x: -4, y: 150 },
            { x: 404, y: 150 },
          ],
        ]),
      ),
      200,
      150 - ALERT_MARK_OFFSET,
    );
    // A horizontal ray from x 300: the middle of 300 to 400.
    near(
      alertMarkPlace(
        shape('horizontal-ray', [
          [
            { x: 300, y: 150 },
            { x: 404, y: 150 },
          ],
        ]),
      ),
      350,
      150 - ALERT_MARK_OFFSET,
    );
  });

  it('is off a sloped line along its upward normal, either way it’s drawn', () => {
    const up = alertMarkPlace(
      shape('trend-line', [
        [
          { x: 100, y: 200 },
          { x: 200, y: 100 },
        ],
      ]),
    );
    const down = alertMarkPlace(
      shape('trend-line', [
        [
          { x: 200, y: 100 },
          { x: 100, y: 200 },
        ],
      ]),
    );
    const step = ALERT_MARK_OFFSET / Math.SQRT2;
    near(up, 150 - step, 150 - step);
    near(down, 150 - step, 150 - step);
  });

  it('goes below a level too near the pane’s top, and is null for one off it', () => {
    near(
      alertMarkPlace(
        shape('horizontal-line', [
          [
            { x: -4, y: 10 },
            { x: 404, y: 10 },
          ],
        ]),
      ),
      200,
      10 + ALERT_MARK_OFFSET,
    );
    // At y 20 its disc would fit above it, but only 3 px from the pane's top.
    near(
      alertMarkPlace(
        shape('horizontal-line', [
          [
            { x: -4, y: 20 },
            { x: 404, y: 20 },
          ],
        ]),
      ),
      200,
      20 + ALERT_MARK_OFFSET,
    );
    expect(
      alertMarkPlace(
        shape('horizontal-line', [
          [
            { x: -4, y: -20 },
            { x: 404, y: -20 },
          ],
        ]),
      ),
    ).toBeNull();
    expect(alertMarkPlace(shape('trend-line', []))).toBeNull();
  });

  it('is left of a vertical line halfway down, right of one at the pane’s left edge', () => {
    const across = (x: number) =>
      shape('vertical-line', [
        [
          { x, y: -4 },
          { x, y: 304 },
        ],
      ]);
    near(alertMarkPlace(across(200)), 200 - ALERT_MARK_OFFSET, 150);
    near(alertMarkPlace(across(5)), 5 + ALERT_MARK_OFFSET, 150);
    expect(alertMarkPlace(across(-30))).toBeNull();
    // Just off the pane, either side, though its mark would fit on it.
    expect(alertMarkPlace(across(405))).toBeNull();
    expect(alertMarkPlace(across(-5))).toBeNull();
  });

  it('is left of a trend line standing on end, as a vertical line’s, either way it’s drawn', () => {
    const upright = (from: number, to: number) =>
      shape('trend-line', [
        [
          { x: 100, y: from },
          { x: 100, y: to },
        ],
      ]);
    near(alertMarkPlace(upright(50, 250)), 100 - ALERT_MARK_OFFSET, 150);
    near(alertMarkPlace(upright(250, 50)), 100 - ALERT_MARK_OFFSET, 150);
  });

  it('is null where its disc would stick out of the pane, above and below alike', () => {
    const level = (from: number, to: number, y: number, height = 300) => ({
      ...shape('trend-line', [
        [
          { x: from, y },
          { x: to, y },
        ],
      ]),
      size: { width: 400, height },
    });
    // The part that shows hugs the pane's left or right edge.
    expect(alertMarkPlace(level(-100, 6, 150))).toBeNull();
    expect(alertMarkPlace(level(394, 500, 150))).toBeNull();
    // A pane too low for the mark above or below: below, its disc would stick 3 px out.
    expect(alertMarkPlace(level(0, 400, 10, 30))).toBeNull();
  });

  it('is above a channel’s higher line, whichever of its two that is', () => {
    const low = [
      { x: 0, y: 200 },
      { x: 400, y: 200 },
    ] as const;
    const high = [
      { x: 0, y: 120 },
      { x: 400, y: 120 },
    ] as const;
    near(alertMarkPlace(shape('parallel-channel', [low, high])), 200, 120 - ALERT_MARK_OFFSET);
    near(alertMarkPlace(shape('parallel-channel', [high, low])), 200, 120 - ALERT_MARK_OFFSET);
  });

  it('is outside a rectangle’s top left corner, or as near it as the pane has room for', () => {
    const box = (top: number, bottom: number, left = 100, right = 300) =>
      shape(
        'rectangle',
        [],
        [
          {
            points: [
              { x: right, y: bottom },
              { x: left, y: bottom },
              { x: left, y: top },
              { x: right, y: top },
            ],
          },
        ],
      );
    // TradingView's video of 21 August 2026: 14 px left of the corner and 13 above it.
    near(alertMarkPlace(box(100, 200)), 86, 87);
    // The corner off the pane, above it, left of it or both: 9 px inside its edges.
    near(alertMarkPlace(box(-50, 200)), 86, 9);
    near(alertMarkPlace(box(100, 200, -40)), 9, 87);
    near(alertMarkPlace(box(5, 200, 5)), 9, 9);
    // Only its lowest strip shows at the pane's foot: still inside it.
    near(alertMarkPlace(box(300, 350, 395, 500)), 381, 287);
    // None of it shows: above, below, left or right of the pane.
    expect(alertMarkPlace(box(-200, -50))).toBeNull();
    expect(alertMarkPlace(box(350, 400))).toBeNull();
    expect(alertMarkPlace(box(100, 200, -300, -10))).toBeNull();
    expect(alertMarkPlace(box(100, 200, 410, 500))).toBeNull();
  });

  it('is left of a position’s entry, kept on the pane while any of its box shows (D9a)', () => {
    const position = (left: number, right: number, entry: number, target: number, stop: number) =>
      shape(
        'long-position',
        [entry, target, stop].map((y) => [
          { x: left, y },
          { x: right, y },
        ]),
      );
    near(alertMarkPlace(position(100, 200, 150, 100, 180)), 100 - ALERT_MARK_OFFSET, 150);
    near(alertMarkPlace(position(-50, 200, 150, 100, 180)), 9, 150);
    near(alertMarkPlace(position(100, 200, -20, -60, 40)), 83, 9);
    near(alertMarkPlace(position(100, 200, 340, 290, 360)), 83, 291);
    expect(alertMarkPlace(position(-90, -10, 150, 100, 180))).toBeNull();
    expect(alertMarkPlace(position(410, 500, 150, 100, 180))).toBeNull();
    expect(alertMarkPlace(position(100, 200, -40, -80, -10))).toBeNull();
    expect(alertMarkPlace(position(100, 200, 340, 310, 360))).toBeNull();
  });
});

describe('where an Anchored VWAP’s alert mark sits (D9c)', () => {
  const line = (...points: [number, number][]) => [points.map(([x, y]) => ({ x, y }))];

  it('is 8 px left of its last bar and 19 under it', () => {
    near(vwapMarkPlace(line([100, 90], [200, 110], [300, 100]), size), 292, 119);
  });

  it('is at the end of the part that shows, and over it near the pane’s foot', () => {
    near(vwapMarkPlace(line([200, 110], [390, 120], [410, 130]), size), 382, 139);
    near(vwapMarkPlace(line([200, 110], [300, 285]), size), 292, 266);
    // In two stretches, a bar between them not placed: the second's end.
    near(vwapMarkPlace([...line([50, 50]), ...line([80, 60])], size), 72, 79);
  });

  it('is null with its line off the pane, and keeps inside the pane’s left edge', () => {
    expect(vwapMarkPlace([], size)).toBeNull();
    expect(vwapMarkPlace(line([-50, 50], [-10, 50]), size)).toBeNull();
    expect(vwapMarkPlace(line([100, 50], [200, -5]), size)).toBeNull();
    near(vwapMarkPlace(line([-10, 50], [4, 50]), size), 9, 69);
  });
});

describe('where a Fib level’s alert mark sits (D7b)', () => {
  const level = (from: number, to: number, y = 150, extend: 'left' | 'right' | 'both' | '' = '') =>
    ({
      ends: [
        { x: from, y },
        { x: to, y },
      ],
      extendLeft: extend === 'left' || extend === 'both',
      extendRight: extend === 'right' || extend === 'both',
    }) as Parameters<typeof levelMarkPlace>[0];
  const written = (left: number, right: number, top = 140, bottom = 160) => ({
    left,
    top,
    right,
    bottom,
  });

  it('is on the level, 14 px past its right end', () => {
    near(levelMarkPlace(level(100, 200), [], size), 200 + LEVEL_MARK_GAP, 150);
    expect(LEVEL_MARK_GAP).toBe(14);
    near(levelMarkPlace(level(100, 200, 150, 'left'), [], size), 214, 150);
  });

  it('is 18 px inside the pane’s edge where the level runs on to it, or ends too near it', () => {
    near(levelMarkPlace(level(100, 200, 150, 'right'), [], size), 400 - LEVEL_MARK_INSET, 150);
    expect(LEVEL_MARK_INSET).toBe(18);
    near(levelMarkPlace(level(100, 380), [], size), 382, 150);
    near(levelMarkPlace(level(100, 900), [], size), 382, 150);
    near(levelMarkPlace(level(100, 368), [], size), 382, 150);
    near(levelMarkPlace(level(100, 367), [], size), 381, 150);
  });

  it('is null while none of the level shows: above, below, left or right of the pane', () => {
    expect(levelMarkPlace(level(100, 200, -1), [], size)).toBeNull();
    expect(levelMarkPlace(level(100, 200, 301), [], size)).toBeNull();
    expect(levelMarkPlace(level(-300, -50), [], size)).toBeNull();
    expect(levelMarkPlace(level(500, 700), [], size)).toBeNull();
    // Extended across the pane, it shows, whichever side its ends are.
    near(levelMarkPlace(level(-300, -50, 150, 'right'), [], size), 382, 150);
    near(levelMarkPlace(level(500, 700, 150, 'left'), [], size), 382, 150);
  });

  it('goes past a label or a text written there, before it at the pane’s edge', () => {
    // A label right of the level's end: 8.5 px past the box, its bells clear of it by 1 px.
    near(levelMarkPlace(level(100, 200), [written(204, 260)], size), 268.5, 150);
    // One elsewhere, or on another height, leaves it where it is.
    near(levelMarkPlace(level(100, 200), [written(20, 96)], size), 214, 150);
    near(levelMarkPlace(level(100, 200), [written(204, 260, 100, 120)], size), 214, 150);
    // At the pane's edge: left of the text.
    near(levelMarkPlace(level(0, 200, 150, 'right'), [written(300, 396)], size), 291.5, 150);
  });

  it('leaves the level’s line out 14 px each side of it', () => {
    expect(levelMarkGap({ x: 100, y: 50 })).toEqual({ left: 86, top: 36, right: 114, bottom: 64 });
  });
});

describe('an alert mark’s color', () => {
  it('is its drawing’s while active, opaque, and grey while stopped', () => {
    expect(markColor('#2962FF', 'active')).toBe('#2962FF');
    expect(markColor('#2962FF80', 'active')).toBe('#2962FF');
    expect(markColor('#2962FF', 'stopped')).toBe(STOPPED_MARK_COLOR);
  });
});
