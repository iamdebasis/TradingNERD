import { describe, expect, it } from 'vitest';
import {
  ALERT_MARK_OFFSET,
  alertMarkPlace,
  type MarkShape,
  markColor,
  STOPPED_MARK_COLOR,
  visiblePart,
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

  it('is above a rectangle’s top edge, or just inside it where the top is off the pane', () => {
    const box = (top: number, bottom: number) =>
      shape(
        'rectangle',
        [],
        [
          {
            points: [
              { x: 100, y: top },
              { x: 300, y: top },
              { x: 300, y: bottom },
              { x: 100, y: bottom },
            ],
          },
        ],
      );
    near(alertMarkPlace(box(100, 200)), 200, 100 - ALERT_MARK_OFFSET);
    near(alertMarkPlace(box(-50, 200)), 200, ALERT_MARK_OFFSET);
    expect(alertMarkPlace(box(-200, -50))).toBeNull();
    expect(alertMarkPlace(box(350, 400))).toBeNull();
  });
});

describe('an alert mark’s color', () => {
  it('is its drawing’s while active, opaque, and grey while stopped', () => {
    expect(markColor('#2962FF', 'active')).toBe('#2962FF');
    expect(markColor('#2962FF80', 'active')).toBe('#2962FF');
    expect(markColor('#2962FF', 'stopped')).toBe(STOPPED_MARK_COLOR);
  });
});
