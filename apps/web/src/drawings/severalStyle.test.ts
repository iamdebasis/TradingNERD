import {
  CYCLE_TOOLS,
  type Drawing,
  type DrawingLevel,
  type DrawingTool,
  ELLIOTT_TOOLS,
  FIB_ROUND_TOOLS,
  GEOMETRIC_TOOLS,
  newDrawing,
  POSITION_TOOLS,
  TOOL_POINTS,
  VOLUME_TOOLS,
} from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import {
  anchoredAs,
  displaceDrawings,
  fillsOf,
  hasFill,
  hasLine,
  hasLineStyle,
  hasText,
  hasTextColor,
  hasWidth,
  lineColors,
  severalStyle,
  sizedText,
  withFill,
  withLine,
  withLineColor,
  withPositionColor,
  withSectorColor,
  withTextColor,
} from './severalStyle';

const make = (id: string, tool: DrawingTool, color = '#2962FF'): Drawing => {
  const points = Array.from({ length: tool === 'parallel-channel' ? 3 : 2 }, (_, i) => ({
    time: 600 + i * 60,
    price: 10 + i,
  }));
  const drawing = newDrawing(id, tool, points);
  return { ...drawing, style: { ...drawing.style, color } };
};

describe('several drawings’ style (D3c2)', () => {
  const line = make('a', 'trend-line', '#2962FF');
  const channel = make('b', 'parallel-channel', '#F23645');
  const pitchfork = make('c', 'pitchfork', '#2962FF');

  it('offers Line, and Background and Text when any drawing has one', () => {
    const look = severalStyle([line, pitchfork]);
    expect(look.line?.color).toEqual({ value: '#2962FF', mixed: false });
    // The pitchfork has a background and no text; the trend line text and no background.
    expect(look.fill?.on.value).toBe(pitchfork.style.fill.on);
    expect(look.text).toEqual({ value: line.style.text.color, mixed: false });
  });

  it('says where they differ, the first’s value shown', () => {
    const look = severalStyle([line, channel]);
    expect(look.line?.color).toEqual({ value: '#2962FF', mixed: true });
    expect(look.fill?.color.mixed).toBe(false);
  });

  it('sets each drawing that has the value, leaving the others', () => {
    const set = withLineColor([line, channel], '#089981');
    expect(set.map((d) => d.style.color)).toEqual(['#089981', '#089981']);
    expect(withLine([line, channel], { width: 3 }).map((d) => d.style.width)).toEqual([3, 3]);
    const filled = withFill([line, channel], { on: false, color: '#FFEB3B33' });
    expect(filled[0]).toBe(line);
    expect(filled[1]?.style.fill).toEqual({ on: false, color: '#FFEB3B33' });
    const texted = withTextColor([line, pitchfork], '#FF9800');
    expect(texted[0]?.style.text.color).toBe('#FF9800');
    expect(texted[1]).toBe(pitchfork);
  });
});

describe('every shape’s line on the floating toolbar (D4b)', () => {
  it('gives every geometric shape its line, the highlighter and the arrow marks their color alone', () => {
    // The rotated rectangle, circle, ellipse, triangle and arc had none before D4b (the user asked
    // for the thickness in px on every shape, the arc's too, on 30 November 2026). The Arrow
    // marker and the Arrow marks are a color, of a fixed size or filled (D4c); the Arrow a line.
    for (const tool of GEOMETRIC_TOOLS) expect(hasLine(tool), tool).toBe(true);
    const colorOnly = ['highlighter', 'arrow-marker', 'arrow-mark-up', 'arrow-mark-down'];
    for (const tool of GEOMETRIC_TOOLS) {
      expect(hasWidth(tool), tool).toBe(!colorOnly.includes(tool));
    }
  });

  it('shows no thickness or style for highlighters alone, and leaves theirs as they are', () => {
    const marker = make('h', 'highlighter', '#F2364533');
    const arc = make('r', 'arc', '#E91E63');
    expect(severalStyle([marker]).line).toEqual({
      color: { value: '#F2364533', mixed: false },
      width: null,
      lineStyle: null,
    });
    // With an arc: the arc's thickness, not the highlighter's 20 px.
    expect(severalStyle([marker, arc]).line?.width).toEqual({ value: 2, mixed: false });
    const set = withLine([marker, arc], { width: 4, lineStyle: 'dashed' });
    expect(set[0]).toBe(marker);
    // The arc's thickness, and no style: TradingView's arc has none (docs/SPEC.md §11 item 292).
    expect(set[1]?.style).toMatchObject({ width: 4, lineStyle: 'solid' });
  });

  it('gives a style to the lines that have one, not to a circle’s, ellipse’s, triangle’s, arc’s or brush’s, as TradingView', () => {
    // Their Help Center articles give those lines a color and a thickness alone (read 6 December
    // 2026); the Charting Library's properties for the five have no style (item 292).
    for (const tool of ['circle', 'ellipse', 'triangle', 'arc', 'brush'] as const) {
      expect(hasLineStyle(tool), tool).toBe(false);
      expect(hasWidth(tool), tool).toBe(true);
    }
    for (const tool of ['rectangle', 'rotated-rectangle', 'polyline', 'path', 'curve'] as const) {
      expect(hasLineStyle(tool), tool).toBe(true);
    }
    expect(hasLineStyle('trend-line')).toBe(true);
    expect(hasLineStyle('highlighter')).toBe(false);
    const box = make('b', 'rectangle');
    const circle = make('c', 'circle', '#FF9800');
    // Circles alone: their thickness, no style.
    expect(severalStyle([circle]).line?.width).not.toBeNull();
    expect(severalStyle([circle]).line?.lineStyle).toBeNull();
    // With a rectangle: the rectangle's style, given to it alone.
    expect(severalStyle([circle, box]).line?.lineStyle).toEqual({ value: 'solid', mixed: false });
    const set = withLine([box, circle], { lineStyle: 'dotted' });
    expect(set.map((drawing) => drawing.style.lineStyle)).toEqual(['dotted', 'solid']);
    expect(set[1]).toEqual(circle);
  });
});

describe('a Fib tool’s lines on the floating toolbar (D7a)', () => {
  const fib = make('f', 'fib-retracement', '#808080');
  const widths = (drawing: Drawing | undefined) => [
    ...new Set(drawing?.style.levels.map((level) => level.width)),
  ];

  it('have a rainbow for a color while they differ, one color once it’s set', () => {
    expect(severalStyle([fib]).line?.color.mixed).toBe(true);
    const [set] = withLineColor([fib], '#2962FF');
    if (!set) throw new Error('Not set');
    expect([...new Set(lineColors(set))]).toEqual(['#2962FF']);
    expect(severalStyle([set]).line?.color).toEqual({ value: '#2962FF', mixed: false });
  });

  it('leave out a channel’s main line, which it doesn’t draw', () => {
    const channel = make('c', 'fib-channel', '#123456');
    expect(lineColors(channel)).toHaveLength(channel.style.levels.length);
    expect(lineColors(channel)).not.toContain('#123456');
    expect(lineColors(fib)).toHaveLength(fib.style.levels.length + 1);
    // Any other tool's is its main line's, a pitchfork's levels' own.
    expect(lineColors(make('p', 'pitchfork', '#F23645'))).toEqual(['#F23645']);
  });

  it('take a thickness together, the trend line’s style and a channel’s left as they are', () => {
    const channel = make('c', 'fib-channel');
    const set = withLine([fib, channel], { width: 4, lineStyle: 'dotted' });
    expect(set[0]?.style).toMatchObject({ width: 4, lineStyle: 'dashed' });
    expect(widths(set[0])).toEqual([4]);
    expect(set[1]).toBe(channel);
    expect(hasLineStyle('fib-retracement')).toBe(false);
    expect(hasWidth('fib-channel')).toBe(false);
    // A pitchfork's levels keep theirs.
    const pitchfork = make('p', 'pitchfork');
    const [wide] = withLine([pitchfork], { width: 4 });
    expect(wide?.style.width).toBe(4);
    expect(wide?.style.levels).toEqual(pitchfork.style.levels);
  });
});

describe('the time tools’, the fan’s and the Pitchfan’s lines on the toolbar (D7c)', () => {
  const zone = make('z', 'fib-time-zone');
  const fan = make('s', 'fib-speed-resistance-fan');
  const time = make('t', 'trend-based-fib-time');
  const pitchfan = make('p', 'pitchfan');
  const each = <T>(drawing: Drawing | undefined, read: (level: DrawingLevel) => T) => [
    ...new Set(drawing?.style.levels.map(read)),
  ];

  it('are its levels and, where its dialog has one, its trend line or median', () => {
    const counts = [zone, fan, time, pitchfan].map((drawing) => lineColors(drawing).length);
    // The fan's two lists; the trend-based time's and the Pitchfan's line of their own.
    expect(counts).toEqual([11, 14, 12, 10]);
    for (const drawing of [zone, fan, time, pitchfan]) {
      expect(severalStyle([drawing]).line?.color.mixed, drawing.tool).toBe(true);
      const [one] = withLineColor([drawing], '#2962FF');
      expect([...new Set(one ? lineColors(one) : [])], drawing.tool).toEqual(['#2962FF']);
    }
  });

  it('show and set a time zone’s levels’ own thickness and style, its thin dashes left', () => {
    // "2px" and a solid line, though the line between its points is 1 px and dashed.
    expect(severalStyle([zone]).line).toMatchObject({
      width: { value: 2, mixed: false },
      lineStyle: { value: 'solid', mixed: false },
    });
    const [set] = withLine([zone], { width: 4, lineStyle: 'dotted' });
    expect(each(set, ({ width, lineStyle }) => `${width} ${lineStyle}`)).toEqual(['4 dotted']);
    expect(set?.style).toMatchObject({ width: 1, lineStyle: 'dashed' });
    // Levels of its own that differ say so.
    const mixed = structuredClone(zone);
    (mixed.style.levels[3] as DrawingLevel).width = 1;
    expect(severalStyle([mixed]).line?.width?.mixed).toBe(true);
  });

  it('take the fan’s one thickness and style, the other two’s thickness alone', () => {
    const set = withLine([fan, time, pitchfan], { width: 3, lineStyle: 'dotted' });
    expect(set.map(({ style }) => [style.width, style.lineStyle])).toEqual([
      [3, 'dotted'],
      [3, 'dashed'],
      [3, 'solid'],
    ]);
    expect(set.map((drawing) => each(drawing, (level) => level.width))[1]).toEqual([3]);
  });
});

describe('the round Fib tools’ and the spiral’s lines on the toolbar (D7d)', () => {
  it('are a round tool’s levels and trend line, a spiral’s one line', () => {
    for (const tool of FIB_ROUND_TOOLS.filter((round) => round !== 'fib-spiral')) {
      const drawing = make('a', tool);
      expect(lineColors(drawing), tool).toHaveLength(12);
      const [one] = withLineColor([drawing], '#2962FF');
      expect([...new Set(one ? lineColors(one) : [])], tool).toEqual(['#2962FF']);
      const [thick] = withLine([one ?? drawing], { width: 4 });
      expect(new Set(thick?.style.levels.map((level) => level.width)), tool).toEqual(new Set([4]));
    }
    const spiral = make('s', 'fib-spiral', '#00BCD4');
    expect(lineColors(spiral)).toEqual(['#00BCD4']);
    const [set] = withLine(withLineColor([spiral], '#FF9800'), { width: 4 });
    expect(set?.style).toMatchObject({ color: '#FF9800', width: 4 });
  });
});

describe('the Gann tools’ lines and backgrounds (D7e)', () => {
  const box = make('b', 'gann-box');
  const square = make('q', 'gann-square');
  const fixed = make('x', 'gann-square-fixed');
  const fan = make('f', 'gann-fan');

  it('are all their lines, a box’s Angles too, one color once it’s set', () => {
    // 7 price levels, 7 time levels and Angles; 6 levels, 11 fans and 11 arcs; 9 angles.
    expect([box, square, fixed, fan].map((drawing) => lineColors(drawing).length)).toEqual([
      15, 28, 28, 9,
    ]);
    for (const drawing of [box, square, fixed, fan]) {
      expect(severalStyle([drawing]).line?.color.mixed, drawing.tool).toBe(true);
      const [one] = withLineColor([drawing], '#2962FF');
      expect([...new Set(one ? lineColors(one) : [])], drawing.tool).toEqual(['#2962FF']);
    }
  });

  it('take a thickness together, and a box its one line style', () => {
    const [set] = withLine([box], { width: 3, lineStyle: 'dashed' });
    expect(set?.style).toMatchObject({ width: 3, lineStyle: 'dashed' });
    expect(severalStyle([box]).line?.lineStyle).toEqual({ value: 'solid', mixed: false });
    for (const drawing of [square, fixed]) {
      const [thick] = withLine([drawing], { width: 3, lineStyle: 'dashed' });
      const { levels, gann } = (thick ?? drawing).style;
      expect(new Set([...levels, ...gann.fans, ...gann.arcs].map((line) => line.width))).toEqual(
        new Set([3]),
      );
      expect(severalStyle([thick ?? drawing]).line?.width).toEqual({ value: 3, mixed: false });
      expect(thick?.style.lineStyle).toBe('solid');
    }
    // A square's one thicker arc shows as mixed, and so does a fan's one thicker line.
    const { gann } = square.style;
    const arcs = gann.arcs.map((arc, i) => (i === 4 ? { ...arc, width: 4 } : arc));
    const arced = { ...square, style: { ...square.style, gann: { ...gann, arcs } } };
    expect(severalStyle([arced]).line?.width?.mixed).toBe(true);
    const levels = fan.style.levels.map((level, i) => (i === 4 ? { ...level, width: 4 } : level));
    const lined = { ...fan, style: { ...fan.style, levels } };
    expect(severalStyle([lined]).line).toMatchObject({ width: { mixed: true }, lineStyle: null });
  });

  it('set a box’s two backgrounds together, half on while one is off', () => {
    const { gann } = box.style;
    const half = {
      ...box,
      style: { ...box.style, gann: { ...gann, timeFill: { ...gann.timeFill, on: false } } },
    };
    expect(fillsOf(half)).toEqual([box.style.fill, { ...gann.timeFill, on: false }]);
    expect(severalStyle([half]).fill?.on).toEqual({ value: true, mixed: true });
    const [off] = withFill([half], { on: false });
    expect([off?.style.fill.on, off?.style.gann.timeFill.on]).toEqual([false, false]);
    const [on] = withFill([half], { on: true });
    expect([on?.style.fill.on, on?.style.gann.timeFill.on]).toEqual([true, true]);
    const [plain] = withFill([square], { on: false });
    expect([plain?.style.fill.on, plain?.style.gann]).toEqual([false, square.style.gann]);
  });
});

describe('a chart pattern’s border, background and labels (D8a)', () => {
  const xabcd = make('x', 'xabcd-pattern');
  const abcd = make('a', 'abcd-pattern', '#089981');

  it('have a color and a thickness, no line style; the labels a color and a size', () => {
    expect([hasLine('xabcd-pattern'), hasWidth('xabcd-pattern')]).toEqual([true, true]);
    expect(hasLineStyle('xabcd-pattern')).toBe(false);
    expect([hasText('xabcd-pattern'), hasTextColor('xabcd-pattern')]).toEqual([true, true]);
    const style = severalStyle([xabcd, abcd]);
    expect(style.line?.color).toEqual({ value: '#2962FF', mixed: true });
    expect(style.line?.lineStyle).toBeNull();
    // The ABCD pattern has no background: the XABCD's alone.
    expect(style.fill?.color.mixed).toBe(false);
    expect(style.text).toEqual({ value: '#FFFFFF', mixed: false });
  });

  it('take each change on its own, a line style none of them', () => {
    const both = [xabcd, abcd];
    expect(withLine(both, { lineStyle: 'dashed' })).toEqual(both);
    expect(withLine(both, { width: 4 }).map(({ style }) => style.width)).toEqual([4, 4]);
    const filled = withFill(both, { on: false });
    expect(filled.map(({ style }) => style.fill.on)).toEqual([false, abcd.style.fill.on]);
    const written = withTextColor(both, '#131722');
    expect(written.map(({ style }) => [style.text.color, style.color])).toEqual([
      ['#131722', '#2962FF'],
      ['#131722', '#089981'],
    ]);
    // Line color is the border's and the labels' boxes'; the background keeps its own.
    const [red] = withLineColor([xabcd], '#F23645');
    expect([red?.style.color, red?.style.fill]).toEqual(['#F23645', xabcd.style.fill]);
    expect(sizedText(xabcd, 16).style.text.size).toBe(16);
  });
});

describe('an Elliott wave’s line (D8b)', () => {
  const impulse = make('i', 'elliott-impulse-wave', '#3D85C6');
  const triangle = make('t', 'elliott-triangle-wave', '#FF9800');

  it('has a color and a thickness; no line style, background or text', () => {
    for (const tool of ELLIOTT_TOOLS) {
      expect([hasLine(tool), hasWidth(tool), hasLineStyle(tool)], tool).toEqual([
        true,
        true,
        false,
      ]);
      expect([hasFill(tool), hasText(tool), hasTextColor(tool)], tool).toEqual([
        false,
        false,
        false,
      ]);
    }
    const style = severalStyle([impulse, triangle]);
    expect(style.line?.color).toEqual({ value: '#3D85C6', mixed: true });
    expect(style.line?.width).toEqual({ value: 2, mixed: false });
    expect([style.line?.lineStyle, style.fill, style.text]).toEqual([null, null, null]);
  });

  it('takes a color and a thickness with several, its degree and its Wave kept', () => {
    const minor = { ...impulse.style, degree: 'minor' as const, lineVisible: false };
    const both = [{ ...impulse, style: minor }, triangle];
    const [red, other] = withLineColor(both, '#F23645');
    expect([red?.style, other?.style.color]).toEqual([{ ...minor, color: '#F23645' }, '#F23645']);
    expect(withLine(both, { width: 4 }).map(({ style }) => style.width)).toEqual([4, 4]);
    expect(withLine(both, { lineStyle: 'dashed' })).toEqual(both);
    expect(withTextColor(both, '#131722')).toEqual(both);
  });
});

describe('a position’s looks (D9a)', () => {
  it('have no line, thickness or background of the toolbar’s, and a text color', () => {
    for (const tool of POSITION_TOOLS) {
      expect([hasLine(tool), hasWidth(tool), hasLineStyle(tool), hasFill(tool)], tool).toEqual([
        false,
        false,
        false,
        false,
      ]);
      expect([hasText(tool), hasTextColor(tool)], tool).toEqual([true, true]);
    }
  });

  it('take one zone’s color, the other’s and every other drawing as they were', () => {
    const long = make('p', 'long-position');
    const line = make('l', 'trend-line');
    const [next, same] = withPositionColor([long, line], 'profitColor', '#2962FF33');
    expect(next?.style.position).toEqual({ ...long.style.position, profitColor: '#2962FF33' });
    expect(same).toBe(line);
    const stop = withPositionColor([long], 'stopColor', '#2962FF33')[0];
    expect(stop?.style.position).toEqual({ ...long.style.position, stopColor: '#2962FF33' });
  });
});

describe('the looks of a Position forecast, a Bars pattern, a Ghost feed and a Sector (D9b)', () => {
  it('have the lines and thicknesses their dialogs have, no style, background or text', () => {
    const lines = {
      'position-forecast': [true, true],
      'bars-pattern': [true, false],
      'ghost-feed': [false, false],
      sector: [true, true],
    } as const;
    for (const [name, [line, width]] of Object.entries(lines)) {
      const tool = name as keyof typeof lines;
      expect([hasLine(tool), hasWidth(tool)], tool).toEqual([line, width]);
      const rest = [hasLineStyle(tool), hasFill(tool), hasText(tool), hasTextColor(tool)];
      expect(rest, tool).toEqual([false, false, false, false]);
    }
  });

  it('take a color with several on their lines, their other colors and a Ghost feed left', () => {
    const all = [make('f', 'position-forecast'), make('g', 'ghost-feed'), make('s', 'sector')];
    const [forecast, feed, sector] = withLineColor(all, '#FF0000');
    expect(forecast?.style).toEqual({ ...all[0]?.style, color: '#FF0000' });
    expect(feed).toBe(all[1]);
    expect(sector?.style).toEqual({ ...all[2]?.style, color: '#FF0000' });
    expect(withLine(all, { width: 4 }).map(({ style }) => style.width)).toEqual([4, 1, 4]);
  });

  it('take one of a Sector’s two background colors, every other drawing as it was', () => {
    const sector = make('s', 'sector');
    const line = make('l', 'trend-line');
    const [next, same] = withSectorColor([sector, line], 'from', '#FF000033');
    expect(next?.style.sector).toEqual({ from: '#FF000033', to: sector.style.sector.to });
    expect(same).toBe(line);
    const to = withSectorColor([sector], 'to', '#FF000033')[0];
    expect(to?.style.sector).toEqual({ from: sector.style.sector.from, to: '#FF000033' });
  });
});

describe('the looks of an Anchored VWAP and a volume profile (D9c)', () => {
  it('have a line and a thickness on the VWAP alone, and no style, background or text', () => {
    for (const tool of VOLUME_TOOLS) {
      const lined = tool === 'anchored-vwap';
      expect([hasLine(tool), hasWidth(tool)], tool).toEqual([lined, lined]);
      const rest = [hasLineStyle(tool), hasFill(tool), hasText(tool), hasTextColor(tool)];
      expect(rest, tool).toEqual([false, false, false, false]);
    }
  });

  it('take a color and a thickness on the VWAP’s own line, its bands as they were', () => {
    const all = [make('v', 'anchored-vwap'), make('p', 'anchored-profile')];
    const [vwap, profile] = withLineColor(all, '#FF0000');
    expect(vwap?.style).toEqual({ ...all[0]?.style, color: '#FF0000' });
    expect(profile).toBe(all[1]);
    const [thick, same] = withLine(all, { width: 4 });
    expect(thick?.style).toEqual({ ...all[0]?.style, width: 4 });
    expect(same).toBe(all[1]);
  });
});

describe('a cycle’s lines (D8c)', () => {
  const lines = make('l', 'cyclic-lines', '#80CCDB');
  const cycles = make('t', 'time-cycles', '#159980');
  const sine = make('s', 'sine-line', '#159980');

  it('have a color, a thickness and a style but Cyclic lines’; Time cycles a background', () => {
    const styled = { 'cyclic-lines': false, 'time-cycles': true, 'sine-line': true };
    for (const tool of CYCLE_TOOLS) {
      expect([hasLine(tool), hasWidth(tool), hasLineStyle(tool)], tool).toEqual([
        true,
        true,
        styled[tool],
      ]);
      expect([hasFill(tool), hasText(tool), hasTextColor(tool)], tool).toEqual([
        tool === 'time-cycles',
        false,
        false,
      ]);
    }
    const style = severalStyle([lines, cycles, sine]);
    expect(style.line?.color).toEqual({ value: '#80CCDB', mixed: true });
    expect(style.line?.width).toEqual({ value: 1, mixed: true });
    expect(style.line?.lineStyle).toEqual({ value: 'solid', mixed: false });
    expect(style.fill?.color).toEqual({ value: '#6AA84F80', mixed: false });
    expect(style.text).toBeNull();
  });

  it('take each change with several, the background keeping its own color', () => {
    const all = [lines, cycles, sine];
    const red = withLineColor(all, '#F23645');
    expect(red.map(({ style }) => style.color)).toEqual(['#F23645', '#F23645', '#F23645']);
    expect(red.map(({ style }) => style.fill)).toEqual(all.map(({ style }) => style.fill));
    const dotted = withLine(all, { lineStyle: 'dotted' }).map(({ style }) => style.lineStyle);
    expect(dotted).toEqual(['solid', 'dotted', 'dotted']);
    const bare = withFill(all, { on: false }).map(({ style }) => style.fill.on);
    expect(bare).toEqual([lines.style.fill.on, false, sine.style.fill.on]);
  });
});

describe('Displacement (D3c2)', () => {
  // A chart of minute bars: bar n at time 60 n.
  const chart = {
    drawingBarOf: (time: number) => Math.round(time / 60),
    drawingTimeOf: (bar: number) => bar * 60,
  };
  const line = make('a', 'trend-line');
  const locked = { ...make('b', 'trend-line'), locked: true };

  it('moves every point of every drawing by the price expression', () => {
    const [moved] = displaceDrawings([line], 'price', { op: '+', value: 5 }, chart);
    expect(moved?.points.map((p) => p.price)).toEqual([15, 16]);
    const [halved] = displaceDrawings([line], 'price', { op: '/', value: 2 }, chart);
    expect(halved?.points.map((p) => p.price)).toEqual([5, 5.5]);
    const [set] = displaceDrawings([line], 'price', { op: '=', value: 7 }, chart);
    expect(set?.points.map((p) => p.price)).toEqual([7, 7]);
  });

  it('moves them by bars through the chart’s bars', () => {
    const [moved] = displaceDrawings([line], 'bar', { op: '+', value: 2 }, chart);
    expect(moved?.points.map((p) => p.time)).toEqual([720, 780]);
    const [back] = displaceDrawings([line], 'bar', { op: '-', value: 1 }, chart);
    expect(back?.points.map((p) => p.time)).toEqual([540, 600]);
  });

  it('leaves a locked drawing where it is, and bars alone without a chart', () => {
    expect(displaceDrawings([locked], 'price', { op: '+', value: 5 }, chart)[0]).toBe(locked);
    expect(displaceDrawings([line], 'bar', { op: '+', value: 1 }, null)[0]).toBe(line);
  });
});

describe('a Text’s floating toolbar and menu (D5a)', () => {
  const text = newDrawing('t', 'text', [{ time: 600, price: 10 }]);
  const line = make('a', 'trend-line');
  const place = { x: 0.25, y: 0.5 };
  // The chart places a drawing anchored where it shows, or back on its bars and prices.
  const chart = {
    drawingAnchored: (drawing: Drawing, on: boolean): Drawing | null =>
      on ? { ...drawing, anchored: place } : { ...drawing, anchored: null },
  };

  it('sets a text’s size, the same drawing back when it has it or has no text', () => {
    const sized = sizedText(text, 24);
    expect(sized.style.text.size).toBe(24);
    expect(sizedText(sized, 24)).toBe(sized);
    expect(sizedText(make('b', 'brush'), 24).style.text.size).toBe(14);
  });

  it('anchors a Text where it shows and back, and leaves alone what can’t be or already is', () => {
    const anchored = anchoredAs(text, true, chart);
    expect(anchored.anchored).toEqual(place);
    expect(anchoredAs(anchored, true, chart)).toBe(anchored);
    expect(anchoredAs(anchored, false, chart).anchored).toBeNull();
    expect(anchoredAs(line, true, chart)).toBe(line);
    expect(anchoredAs(text, true, null)).toBe(text);
    expect(anchoredAs(text, true, { drawingAnchored: () => null })).toBe(text);
  });
});

describe('the notes on the floating toolbar and in Selected Drawings (D5b)', () => {
  const note = (id: string, tool: DrawingTool) =>
    newDrawing(
      id,
      tool,
      Array.from({ length: TOOL_POINTS[tool] }, (_, i) => ({ time: 600 + i * 60, price: 10 + i })),
    );

  it('gives the notes whose toolbar has Line color their line, with no thickness', () => {
    for (const tool of ['note', 'price-note', 'pin', 'callout', 'flag-mark'] as const) {
      expect(hasLine(tool), tool).toBe(true);
      expect(hasWidth(tool), tool).toBe(false);
    }
    for (const tool of ['comment', 'price-label', 'text'] as const) {
      expect(hasLine(tool), tool).toBe(false);
    }
  });

  it('colors a note’s text box, which only a Note’s turns off', () => {
    const [a, b, c] = [note('n', 'note'), note('c', 'callout'), note('p', 'pin')];
    const channel = make('d', 'parallel-channel', '#F23645');
    const set = withFill([a, b, c, channel], { color: '#FF980080' });
    expect(set[0]?.style.text.background).toEqual({ on: true, color: '#FF980080' });
    expect(set[0]?.style.fill).toEqual(a.style.fill);
    expect(set[1]?.style.text.background).toEqual({ on: true, color: '#FF980080' });
    // A Pin's box has no Background on its toolbar (TradingView's image of 2026).
    expect(set[2]).toBe(c);
    expect(set[3]?.style.fill.color).toBe('#FF980080');
    const off = withFill([a, b], { on: false });
    expect(off[0]?.style.text.background.on).toBe(false);
    // A Callout's is always shown: its dialog has a swatch alone (its image of 2025).
    expect(off[1]?.style.text.background).toEqual(b.style.text.background);
    expect(fillsOf(b)).toEqual([b.style.text.background]);
    expect(severalStyle([b, a]).fill?.color).toEqual({
      value: b.style.text.background.color,
      mixed: true,
    });
  });

  it('gives a Price label’s price the Text color and the size', () => {
    const label = note('l', 'price-label');
    expect(hasText('price-label')).toBe(true);
    expect(hasText('flag-mark')).toBe(false);
    // A Table's cells have a Text color; a Signpost's text has none to choose, but its size
    // can be chosen (D5c).
    expect(hasText('table')).toBe(true);
    expect(hasTextColor('table')).toBe(true);
    expect(hasText('signpost')).toBe(true);
    expect(hasTextColor('signpost')).toBe(false);
    expect(hasTextColor('note')).toBe(true);
    const signpost = note('s', 'signpost');
    expect(sizedText(signpost, 16).style.text.size).toBe(16);
    expect(withTextColor([signpost], '#FF9800')[0]).toBe(signpost);
    expect(severalStyle([signpost]).text).toBeNull();
    expect(severalStyle([signpost, label]).text?.value).toBe(label.style.text.color);
    expect(withTextColor([label], '#FF9800')[0]?.style.text.color).toBe('#FF9800');
    expect(sizedText(label, 20).style.text.size).toBe(20);
  });
});
