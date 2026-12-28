import { type Drawing, type DrawingStyle, newDrawing } from '@tradingnerd/core';
import { describe, expect, it, vi } from 'vitest';
import { DrawingEngine, type DrawingHost } from './DrawingEngine';
import { DrawingLayer, type DrawingLayerHost } from './DrawingLayer';

/**
 * Where a pane's drawings are painted (docs/SPEC.md §4.46, §6.26): between its candles and
 * indicators, each at its place, by the clear series that ask for a gap's; the handles and the
 * selecting box over everything, on the library's 'top' layer.
 */
describe('the drawings’ places among a pane’s candles and indicators', () => {
  const at = (id: string, z: number, own = true) => ({ own, drawing: { id, z } });

  function gaps(
    shapes: ReturnType<typeof at>[],
    places: number[],
    { hovered = '', selected = [] as string[], bars = 0 } = {},
  ) {
    const layer = new DrawingLayer({
      engine: {
        shapes: () => shapes,
        activeIds: () => null,
        isHovered: (id: string) => id === hovered,
        isSelected: (id: string) => selected.includes(id),
      },
      barsPlace: () => bars,
    } as unknown as DrawingLayerHost);
    vi.spyOn(layer, 'paneIndex').mockReturnValue(0);
    const drawn: string[] = [];
    vi.spyOn(
      layer as unknown as { drawShape(ctx: unknown, shape: { drawing: { id: string } }): void },
      'drawShape',
    ).mockImplementation((_ctx, shape) => {
      drawn.push(shape.drawing.id);
    });
    layer.setPlaces(places);
    const target = {
      useMediaCoordinateSpace: (paint: (scope: unknown) => void) => paint({ context: {} }),
    };
    // Each gap's drawings, then those lifted over them all.
    return Array.from({ length: places.length + 2 }, (_, gap) => {
      drawn.length = 0;
      if (gap > places.length) layer.drawLifted(target as never);
      else layer.drawGap(target as never, gap);
      return drawn.join(' ');
    });
  }

  // An indicator at the back, another, the candles at 0.
  const places = [-30, -20, 0];

  it('paints each drawing over what it stands over, in the drawings’ own order', () => {
    const shapes = [at('a', -40), at('b', -25), at('c', -19), at('d', -18), at('e', 3)];
    expect(gaps(shapes, places)).toEqual(['a', 'b', 'c d', 'e', '']);
  });

  it('lifts the selected ones over the candles, and the one under the pointer over those', () => {
    const shapes = [at('a', -40), at('b', -25), at('c', -19), at('d', -18), at('e', 3)];
    expect(gaps(shapes, places, { hovered: 'b', selected: ['d', 'a'] })).toEqual([
      '',
      '',
      'c',
      'e',
      'a d b',
    ]);
    // One both selected and under the pointer is painted once.
    expect(gaps(shapes, places, { hovered: 'a', selected: ['a'] })).toEqual([
      '',
      'b',
      'c d',
      'e',
      'a',
    ]);
  });

  it('paints a line of another pane under this pane’s lines, or over them if over the candles', () => {
    const shapes = [at('cross', -10, false), at('front', 4, false)];
    expect(gaps(shapes, [-60])).toEqual(['cross', 'front', '']);
    // The candles moved: sent under both lines, then brought over both.
    expect(gaps(shapes, [-60], { bars: -20 })).toEqual(['', 'cross front', '']);
    expect(gaps(shapes, [-60], { bars: 9 })).toEqual(['cross front', '', '']);
    // At the candles' own place, behind them, as this pane's own drawings go.
    expect(gaps(shapes, [-60], { bars: 4 })).toEqual(['cross front', '', '']);
  });

  it('paints the rings of what’s selected under the lifted drawings, or over all if pointed at', () => {
    let pointed = false;
    const drawn: string[] = [];
    const layer = new DrawingLayer({
      engine: {
        shapes: () => [at('line', -40)],
        isHovered: () => true,
        isSelected: () => false,
        selectionBox: () => null,
        zoomBox: () => null,
        measured: () => null,
      },
      background: '#0F0F0F',
      rings: { at: (pane: number) => [{ x: 10 * pane + 5, y: 7 }], pointed: () => pointed },
    } as unknown as DrawingLayerHost);
    vi.spyOn(layer, 'paneIndex').mockReturnValue(1);
    const inner = layer as unknown as {
      drawShape(ctx: unknown, shape: { drawing: { id: string } }): void;
      drawOverlay(): void;
    };
    vi.spyOn(inner, 'drawShape').mockImplementation((_ctx, { drawing }) => drawn.push(drawing.id));
    vi.spyOn(inner, 'drawOverlay').mockImplementation(() => {});
    const context = {
      ...{ save() {}, restore() {}, setLineDash() {}, beginPath() {}, fill() {}, stroke() {} },
      arc: (x: number, y: number) => drawn.push(`ring ${x} ${y}`),
    };
    const target = {
      useMediaCoordinateSpace: (paint: (scope: unknown) => void) => paint({ context }),
    };
    const painted = (paint: () => void) => {
      drawn.length = 0;
      paint();
      return [...new Set(drawn)];
    };
    const lifted = () => painted(() => layer.drawLifted(target as never));
    const top = () =>
      painted(() =>
        layer
          .paneViews()[0]
          ?.renderer()
          ?.draw(target as never),
      );
    expect([lifted(), top()]).toEqual([['ring 15 7', 'line'], []]);
    pointed = true;
    expect([lifted(), top()]).toEqual([['line'], ['ring 15 7']]);
  });

  it('paints its handles and the selecting box over everything, on the top layer alone', () => {
    const layer = new DrawingLayer({} as DrawingLayerHost);
    const paint = vi
      .spyOn(layer as unknown as { drawTop(target: unknown): void }, 'drawTop')
      .mockImplementation(() => {});
    const [view, ...others] = layer.paneViews();
    expect(others).toEqual([]);
    expect(view?.zOrder?.()).toBe('top');
    const target = {} as never;
    view?.renderer()?.draw(target);
    expect(paint).toHaveBeenCalledWith(target);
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
      bezierCurveTo() {},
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

  it('paints a round tool’s bands and rings from the inside out, its trend line last (D7d)', () => {
    const points = [
      { time: 600, price: 100 },
      { time: 1200, price: 200 },
    ];
    // TradingView's images: a band over the ring before it and under its own.
    expect(painted(only(1, 1.618), undefined, newDrawing('c', 'fib-circles', points))).toEqual([
      'band rgba(128, 128, 128, 0.2)',
      'line #808080 200 350 []',
      'text 1 #808080',
      'band rgba(41, 98, 255, 0.2)',
      expect.stringMatching(/^line #2962FF 230\.9\d* 350 \[\]$/),
      'text 1.618 #2962FF',
      'line #808080 100 400 [10 12]',
    ]);
  });

  it('paints a wedge’s sides, every band, then its arcs with their labels (D7d)', () => {
    const wedge = newDrawing('w', 'fib-wedge', [
      { time: 600, price: 400 },
      { time: 1800, price: 400 },
      { time: 600, price: 200 },
    ]);
    const change = (style: DrawingStyle) => {
      only(0.5, 1)(style);
      for (const level of style.levels) if (level.coeff === 1) level.lineStyle = 'dashed';
    };
    expect(painted(change, undefined, wedge)).toEqual([
      'line #808080 100 100 []',
      'line #808080 100 100 []',
      'band rgba(76, 175, 80, 0.2)',
      'band rgba(128, 128, 128, 0.2)',
      'line #4CAF50 200 100 []',
      'text 0.5 #4CAF50',
      // An arc's dashes are the Fib tools' own.
      'line #808080 300 100 [10 12]',
      'text 1 #808080',
    ]);
  });

  it('paints a spiral’s ray and curve in its one look (D7d)', () => {
    const spiral = newDrawing('s', 'fib-spiral', [
      { time: 1800, price: 250 },
      { time: 2400, price: 250 },
    ]);
    const change = (style: DrawingStyle) => {
      style.color = '#FF9800';
    };
    const calls = painted(change, undefined, spiral);
    expect(calls[0]).toBe('line #FF9800 300 250 []');
    expect(calls.length).toBeGreaterThan(1);
    expect(calls.every((call) => call.startsWith('line #FF9800'))).toBe(true);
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

describe('a position’s painting (D9a)', () => {
  /** A pane where a price p is at y = 500 − p, and minute bar i at x = 10i. */
  const bars = Array.from({ length: 80 }, (_, i) => ({
    time: 60 * i,
    open: 200,
    high: 201,
    low: 199,
    close: i === 40 ? 210 : 200,
    volume: 1,
  }));
  const host = {
    logicalToX: (logical: number) => 10 * logical,
    xToLogical: (x: number) => x / 10,
    priceToY: (_pane: number, price: number) => 500 - price,
    yToPrice: (_pane: number, y: number) => 500 - y,
    paneKey: () => null,
    paneIndex: () => 0,
    paneSize: () => ({ width: 800, height: 500 }),
    bars: () => bars,
    resolution: () => ({ unit: 'minute', count: 1 }),
    requestUpdate: () => {},
    setPanning: () => {},
    setCursor: () => {},
    measureText: (text: string) => text.length * 6,
  } as unknown as DrawingHost;

  /** Bars 20 to 40, from 200 to 230 or 180. */
  const position = () =>
    newDrawing('p', 'long-position', [
      { time: 1200, price: 200 },
      { time: 2400, price: 200 },
      { time: 1200, price: 230 },
      { time: 1200, price: 180 },
    ]);

  const engineOf = (drawing: Drawing) => {
    const engine = new DrawingEngine(host);
    engine.setDrawings([drawing]);
    return engine;
  };

  /** A canvas that writes down its boxes and its texts. */
  function recorder() {
    const calls: string[] = [];
    let path = '';
    const ctx = {
      fillStyle: '',
      font: '',
      save() {},
      restore() {},
      setLineDash() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      stroke() {},
      fillRect: (x: number, y: number, w: number, h: number) =>
        calls.push(`${ctx.fillStyle} ${x} ${y} ${w} ${h}`),
      roundRect: (x: number, y: number, w: number, h: number) => {
        path = `${x} ${y} ${w} ${h}`;
      },
      fill: () => calls.push(`${ctx.fillStyle} ${path}`),
      fillText: (text: string) => calls.push(`text ${text}`),
      measureText: (text: string) => ({ width: text.length * 6 }),
      getTransform: () => ({ a: 1, d: 1 }),
    };
    return { calls, ctx };
  }

  const texts = (engine: DrawingEngine) => {
    const layer = new DrawingLayer({ engine, fontFamily: 'sans-serif' } as DrawingLayerHost);
    const { calls, ctx } = recorder();
    const inner = layer as unknown as { drawShape(ctx: unknown, shape: unknown): void };
    inner.drawShape(ctx, engine.shapes(0)[0]);
    return calls.filter((call) => call.startsWith('text')).length;
  };

  it('has its labels only while it’s selected, hovered or always shows them', () => {
    const engine = engineOf(position());
    expect(texts(engine)).toBe(0);
    engine.select(['p']);
    expect(texts(engine)).toBe(4);
    engine.select([]);
    engine.pointerMove({ pane: 0, x: 300, y: 290, shift: false, mod: false }, false);
    expect(texts(engine)).toBe(4);
    const always = position();
    always.style.alwaysShowStats = true;
    expect(texts(engineOf(always))).toBe(4);
  });

  const axis = (engine: DrawingEngine) => {
    const layer = new DrawingLayer({
      engine,
      fontFamily: 'sans-serif',
      fontSize: 12,
      formatPrice: (_pane: number, price: number) => String(price),
      tickYs: () => [],
      axisBackground: '#0F0F0F',
    } as unknown as DrawingLayerHost);
    vi.spyOn(layer, 'paneIndex').mockReturnValue(0);
    const { calls, ctx } = recorder();
    const target = {
      useMediaCoordinateSpace: (paint: (scope: unknown) => void) =>
        paint({ context: ctx, mediaSize: { width: 72, height: 500 } }),
    };
    (layer as unknown as { drawPriceAxis(target: unknown): void }).drawPriceAxis(target);
    return calls;
  };
  const labels = [
    '#808080 1 292 32 17',
    'text 200',
    '#089981 1 262 32 17',
    'text 230',
    '#F23645 1 312 32 17',
    'text 180',
  ];

  it('writes its three prices on the axis, each in its own color', () => {
    expect(axis(engineOf(position()))).toEqual(labels);
    const off = position();
    off.style.showPriceLabels = false;
    expect(axis(engineOf(off))).toEqual([]);
  });

  it('marks them at the axis’ far edge too while it’s selected, over the selection’s blue', () => {
    const shown = [
      'rgba(41, 98, 255, 0.25) 0 270 72 50',
      ...labels,
      '#808080 69 292 3 17',
      '#089981 69 262 3 17',
      '#F23645 69 312 3 17',
    ];
    const engine = engineOf(position());
    engine.select(['p']);
    expect(axis(engine)).toEqual(shown);
    // With Price labels off as well: TradingView's video of 28 August 2026.
    const off = position();
    off.style.showPriceLabels = false;
    const other = engineOf(off);
    other.select(['p']);
    expect(axis(other)).toEqual(shown);
  });
});
