import { type Drawing, type DrawingStyle, newDrawing } from '@tradingnerd/core';
import { describe, expect, it, vi } from 'vitest';
import { DrawingEngine, type DrawingHost } from './DrawingEngine';
import { DrawingLayer, type DrawingLayerHost } from './DrawingLayer';

/**
 * Where a pane's drawings are painted among the library's layers (docs/SPEC.md §6.24): its
 * 'bottom' layer goes under the grid, its 'normal' layer after it, every source's background
 * before every source's own drawing, and its 'top' layer over everything (lightweight-charts
 * 5.2.1, PaneWidget's paint).
 */
describe('the drawing layer among the chart’s layers', () => {
  it('paints the drawings under the bars over the grid and under every series, the rest over them', () => {
    const layer = new DrawingLayer({} as DrawingLayerHost);
    const paint = vi
      .spyOn(layer as unknown as { drawPane(target: unknown, under: boolean): void }, 'drawPane')
      .mockImplementation(() => {});
    const [under, over] = layer.paneViews();
    const target = {} as never;
    // Under the bars: the 'normal' layer's background pass, as TradingView's picture hides the
    // grid with the candles over it (its blog, June 2022; D5d2).
    expect(under?.zOrder?.()).toBe('normal');
    under?.renderer()?.draw(target);
    expect(paint).not.toHaveBeenCalled();
    under?.renderer()?.drawBackground?.(target);
    expect(paint).toHaveBeenCalledWith(target, true);
    // Over the bars, with every handle and the selecting box.
    expect(over?.zOrder?.()).toBe('top');
    expect(over?.renderer()?.drawBackground).toBeUndefined();
    over?.renderer()?.draw(target);
    expect(paint).toHaveBeenLastCalledWith(target, false);
    expect(paint).toHaveBeenCalledTimes(2);
  });
});

describe('a Fib tool’s painting (D7a)', () => {
  /** A pane where a price p is at y = 500 − p, and bar i at x = 10i. */
  const host = {
    logicalToX: (logical: number) => 10 * logical,
    xToLogical: (x: number) => x / 10,
    priceToY: (_pane: number, price: number) => 500 - price,
    yToPrice: (_pane: number, y: number) => 500 - y,
    paneKey: () => null,
    paneIndex: () => 0,
    paneSize: () => ({ width: 800, height: 500 }),
    bars: () => [{ time: 0 }, { time: 60 }],
    resolution: () => ({ unit: 'minute', count: 1 }),
    requestUpdate: () => {},
    setPanning: () => {},
    setCursor: () => {},
    measureText: (text: string) => text.length * 6,
  } as unknown as DrawingHost;

  /** A retracement from bar 10 at 100 to bar 30 at 300, its levels 0 and 0.5 on. */
  const retracement = () => {
    const drawing = newDrawing('f', 'fib-retracement', [
      { time: 600, price: 100 },
      { time: 1800, price: 300 },
    ]);
    for (const level of drawing.style.levels) level.visible = [0, 0.5].includes(level.coeff);
    return drawing;
  };

  /** What painting a drawing (that retracement unless another) calls, in order. */
  function painted(
    change: (style: DrawingStyle) => void,
    act = (_engine: DrawingEngine) => {},
    drawing: Drawing = retracement(),
  ) {
    const calls: string[] = [];
    const ctx = {
      strokeStyle: '',
      fillStyle: '',
      lineWidth: 0,
      dash: '',
      from: '',
      save() {},
      restore() {},
      beginPath() {},
      closePath() {},
      rect() {},
      clip: () => calls.push('cut'),
      setLineDash(dash: number[]) {
        ctx.dash = dash.join(' ');
      },
      moveTo(x: number, y: number) {
        ctx.from = `${x} ${y}`;
      },
      lineTo() {},
      fill: () => calls.push(`band ${ctx.fillStyle}`),
      stroke: () => calls.push(`line ${ctx.strokeStyle} ${ctx.from} [${ctx.dash}]`),
      fillText: (text: string) => calls.push(`text ${text} ${ctx.fillStyle}`),
      measureText: () => ({ fontBoundingBoxAscent: 9, fontBoundingBoxDescent: 3 }),
      getTransform: () => ({ a: 1, d: 1 }),
    };
    change(drawing.style);
    const engine = new DrawingEngine(host);
    engine.setDrawings([drawing]);
    act(engine);
    const layer = new DrawingLayer({ engine, fontFamily: 'sans-serif' } as DrawingLayerHost);
    const [shape] = engine.shapes(0);
    (
      layer as unknown as { drawShape(ctx: unknown, shape: unknown, under: boolean): void }
    ).drawShape(ctx, shape, false);
    return calls;
  }

  it('paints its bands, its levels, its trend line over them, then their labels', () => {
    // TradingView's images: the grey dashes cross over the levels, a label over the dashes.
    expect(painted(() => {})).toEqual([
      'band rgba(76, 175, 80, 0.2)',
      'line #808080 100 200 []',
      'line #4CAF50 100 300 []',
      'line #808080 100 400 [10 12]',
      'text 0 (300) #808080',
      'text 0.5 (200) #4CAF50',
    ]);
  });

  it('cuts a level round its text, and leaves the text typed in to the app’s field', () => {
    const hold = (style: DrawingStyle) => {
      style.fill.on = false;
      style.lineVisible = false;
      for (const level of style.levels) if (level.coeff === 0.5) level.text = 'Hold';
    };
    const still = [
      'line #808080 100 200 []',
      'cut',
      'line #4CAF50 100 300 []',
      'text 0 (300) #808080',
      'text 0.5 (200) #4CAF50',
    ];
    expect(painted(hold)).toEqual([...still, 'text Hold #4CAF50']);
    const type = (engine: DrawingEngine) => {
      engine.select(['f']);
      const at = { pane: 0, x: 200, y: 300, shift: false, mod: false };
      engine.pointerDown(at);
      engine.pointerUp(at);
      expect(engine.typingLevel('f')).not.toBeNull();
    };
    expect(painted(hold, type)).toEqual(still);
  });

  it('writes "+ Add text" on the level under the pointer in the level’s full color', () => {
    const calls = painted(
      () => {},
      (engine) => {
        engine.select(['f']);
        engine.pointerMove({ pane: 0, x: 120, y: 300, shift: false, mod: false }, false);
      },
    );
    expect(calls).toContain('text + Add text #4CAF50');
    expect(calls.filter((call) => call.startsWith('text'))).toHaveLength(3);
  });

  /** Only these levels on, in both of the style's lists. */
  const only =
    (...shown: number[]) =>
    (style: DrawingStyle) => {
      for (const level of [...style.levels, ...style.timeLevels]) {
        level.visible = shown.includes(level.coeff);
      }
    };

  it('paints a time tool’s bands, its levels, its trend line over them, then its labels (D7c)', () => {
    const time = newDrawing('t', 'trend-based-fib-time', [
      { time: 600, price: 100 },
      { time: 1200, price: 300 },
      { time: 1800, price: 200 },
    ]);
    // TradingView's images: the levels' lines pure over the bands, the grey dashes over them.
    expect(painted(only(0, 1), undefined, time)).toEqual([
      'band rgba(8, 153, 129, 0.2)',
      'line #808080 300 -4 []',
      'line #089981 400 -4 []',
      'line #808080 200 200 [10 12]',
      'text 0 #808080',
      'text 1 #089981',
    ]);
  });

  it('paints a fan’s grid and labels, then each side’s bands and rays by turns (D7c)', () => {
    const fan = newDrawing('s', 'fib-speed-resistance-fan', [
      { time: 600, price: 100 },
      { time: 1200, price: 300 },
    ]);
    const change = (style: DrawingStyle) => {
      only(0, 0.5)(style);
      style.lineStyle = 'dashed';
      style.labelSides.right = false;
      style.labelSides.bottom = false;
    };
    expect(painted(change, undefined, fan)).toEqual([
      'line #153899CC 100 200.5 []',
      'line #153899CC 100 300.5 []',
      'line #153899CC 200.5 200 []',
      'line #153899CC 150.5 200 []',
      'text 0 #808080',
      'text 0.5 #4CAF50',
      'text 0 #808080',
      'text 0.5 #4CAF50',
      // The price side, then the time side: its rays in TradingView's dash.
      'line #808080 100 400 [10 12]',
      'band rgba(76, 175, 80, 0.2)',
      'line #4CAF50 100 400 [10 12]',
      'line #808080 100 400 [10 12]',
      'band rgba(76, 175, 80, 0.2)',
      'line #4CAF50 100 400 [10 12]',
    ]);
  });

  it('paints a Pitchfan’s median and side, then a band before its own ray, each side (D7c)', () => {
    const pitchfan = newDrawing('p', 'pitchfan', [
      { time: 600, price: 250 },
      { time: 1800, price: 350 },
      { time: 1800, price: 150 },
    ]);
    const side = ['band rgba(41, 98, 255, 0.2)', 'line #2962FF 100 250 []'];
    expect(painted(only(1), undefined, pitchfan)).toEqual([
      'line #F23645 100 250 []',
      'line #F23645 300 150 []',
      ...side,
      ...side,
    ]);
  });

  it('is painted afresh among the still drawings when the level under the pointer changes', () => {
    const drawing = newDrawing('f', 'fib-retracement', [
      { time: 600, price: 100 },
      { time: 1800, price: 300 },
    ]);
    const engine = new DrawingEngine(host);
    engine.setDrawings([drawing]);
    engine.select(['f']);
    const layer = new DrawingLayer({ engine, fontFamily: 'sans-serif' } as DrawingLayerHost);
    const drawn = vi.spyOn(layer as unknown as { drawShape(): void }, 'drawShape');
    drawn.mockImplementation(() => {});
    vi.stubGlobal('document', {
      createElement: () => ({ getContext: () => ({ setTransform() {} }) }),
    });
    const shapes = engine.shapes(0);
    const paint = (y: number) => {
      engine.pointerMove({ pane: 0, x: 120, y, shift: false, mod: false }, false);
      const still = layer as unknown as { stillLayer(...of: unknown[]): unknown };
      still.stillLayer('top-over', shapes, { width: 800, height: 500 }, 1, 1);
      return drawn.mock.calls.length;
    };
    // On 0.5, on it again a pixel lower, then on 0: twice painted, not three times.
    expect([paint(300), paint(301), paint(200)]).toEqual([1, 1, 2]);
    vi.unstubAllGlobals();
  });
});
