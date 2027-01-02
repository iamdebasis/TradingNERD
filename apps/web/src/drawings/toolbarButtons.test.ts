import {
  CYCLE_TOOLS,
  type Drawing,
  type DrawingTool,
  ELLIOTT_TOOLS,
  FIB_ROUND_TOOLS,
  FIB_TOOLS,
  GANN_TOOLS,
  MAX_TABLE_ROWS,
  newDrawing,
  newImageDrawing,
  PATTERN_TOOLS,
  POSITION_TOOLS,
  TABLE_COLUMN_WIDTH,
  TOOL_POINTS,
} from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { hasLineStyle } from './severalStyle';
import { toolbarButtons } from './toolbarButtons';

const make = (id: string, tool: DrawingTool, text = ''): Drawing => {
  const points = Array.from({ length: TOOL_POINTS[tool] }, (_, i) => ({
    time: 600 + i * 60,
    price: 10 + i,
  }));
  const drawing = newDrawing(id, tool, points);
  return { ...drawing, style: { ...drawing.style, text: { ...drawing.style.text, value: text } } };
};

/** The buttons shown, by TradingView's names, in the toolbar's order. */
const shown = (drawings: readonly Drawing[], typing: string | null = null) => {
  const buttons = toolbarButtons(drawings, typing);
  return [
    buttons.templates && 'Templates',
    buttons.table && 'Add column to right',
    buttons.table && 'Add row below',
    buttons.lineColor && 'Line color',
    buttons.pattern && 'Color',
    buttons.fill && 'Background color',
    buttons.text && 'Text color',
    buttons.position && 'Target color',
    buttons.position && 'Stop color',
    buttons.sector && 'Background color 1',
    buttons.sector && 'Background color 2',
    buttons.size !== null && 'Font size',
    buttons.width && 'Line thickness',
    buttons.lineStyle && 'Line style',
    buttons.anchor && 'Anchor',
  ].filter(Boolean);
};

describe('the floating toolbar’s buttons, as TradingView’s', () => {
  it('gives a rectangle and a rotated rectangle their color, background, thickness and style', () => {
    // TradingView's rectangle toolbar (its Help Center image of 7 November 2025); its border's
    // style (its blog, 5 February 2025) and the rotated rectangle's (its Help Center).
    for (const tool of ['rectangle', 'rotated-rectangle'] as const) {
      expect(shown([make('a', tool)]), tool).toEqual([
        'Templates',
        'Line color',
        'Background color',
        'Line thickness',
        'Line style',
      ]);
    }
  });

  it('gives a triangle and an arc their color, background and thickness, no style', () => {
    // Their Help Center articles and the Charting Library's properties: no line style.
    for (const tool of ['triangle', 'arc'] as const) {
      expect(shown([make('a', tool)]), tool).toEqual([
        'Templates',
        'Line color',
        'Background color',
        'Line thickness',
      ]);
    }
  });

  it('gives a circle and an ellipse their T once they have text, or while one is typed in', () => {
    for (const tool of ['circle', 'ellipse'] as const) {
      const empty = make('c', tool);
      // Just drawn: no T (TradingView's GIFs of a circle and an ellipse, November 2024).
      expect(shown([empty]), tool).toEqual([
        'Templates',
        'Line color',
        'Background color',
        'Line thickness',
      ]);
      // Typed in, even before a letter; with text; not with spaces and line breaks alone.
      const withT = ['Templates', 'Line color', 'Background color', 'Text color', 'Line thickness'];
      expect(shown([empty], 'c'), tool).toEqual(withT);
      expect(shown([empty], 'other'), tool).not.toContain('Text color');
      expect(shown([make('c', tool, 'Top')]), tool).toEqual(withT);
      expect(shown([make('c', tool, ' \n ')]), tool).not.toContain('Text color');
      // Several of them: the T while any has text.
      expect(shown([empty, make('d', tool, 'Top')]), tool).toContain('Text color');
    }
    const look = toolbarButtons([make('c', 'circle', 'Top')], null);
    expect(look.text).toEqual({ value: make('c', 'circle').style.text.color, mixed: false });
  });

  it('never gives a rectangle a T, typed in or not (its GIF of typing in one, November 2024)', () => {
    expect(shown([make('r', 'rectangle', 'Box')], 'r')).not.toContain('Text color');
  });

  it('gives the curves and the path their thickness and style, no background', () => {
    // The user's screenshots of TradingView's curve and double curve, 30 November 2026.
    for (const tool of ['curve', 'double-curve', 'path'] as const) {
      expect(shown([make('l', tool)]), tool).toEqual([
        'Templates',
        'Line color',
        'Line thickness',
        'Line style',
      ]);
    }
  });

  it('gives the lines their T between their color and thickness, with text or without', () => {
    // TradingView's images of 8 to 19 September 2025 (typing on lines; the info line's not seen).
    for (const tool of [
      'trend-line',
      'ray',
      'info-line',
      'extended-line',
      'horizontal-line',
      'horizontal-ray',
      'vertical-line',
      'arrow',
    ] as const) {
      for (const text of ['', 'Breakout']) {
        expect(shown([make('l', tool, text)]), `${tool} ${text}`).toEqual([
          'Templates',
          'Line color',
          'Text color',
          'Line thickness',
          'Line style',
        ]);
      }
    }
    // The trend angle and the crossline have no text to color.
    for (const tool of ['trend-angle', 'cross-line'] as const) {
      expect(shown([make('l', tool)]), tool).toEqual([
        'Templates',
        'Line color',
        'Line thickness',
        'Line style',
      ]);
    }
  });

  it('gives a Fib retracement and extension their color and thickness, a channel its color alone', () => {
    // TradingView's toolbars on them (its Help Center's images of 2024 and 2025): Templates, the
    // pencil, "— 2px" (a channel's has none), Settings…; no Background, T or Line style (D7a).
    for (const tool of ['fib-retracement', 'trend-based-fib-extension'] as const) {
      expect(shown([make('a', tool)]), tool).toEqual(['Templates', 'Line color', 'Line thickness']);
    }
    expect(shown([make('a', 'fib-channel')])).toEqual(['Templates', 'Line color']);
    // Its pencil shows a rainbow while its lines' colors differ, as they do when it's new.
    expect(toolbarButtons([make('a', 'fib-channel')], null).lineColor?.mixed).toBe(true);
    // Add alert on the two an alert can be on (D7b), while one of its levels shows.
    expect(toolbarButtons([make('a', 'fib-retracement')], null).alert).toBe(true);
    expect(toolbarButtons([make('a', 'trend-based-fib-extension')], null).alert).toBe(true);
    expect(toolbarButtons([make('a', 'fib-channel')], null).alert).toBe(false);
    const bare = make('a', 'fib-retracement');
    const hidden = bare.style.levels.map((level) => ({ ...level, visible: false }));
    expect(
      toolbarButtons([{ ...bare, style: { ...bare.style, levels: hidden } }], null).alert,
    ).toBe(false);
  });

  it('gives a Fib time zone and fan a line style too, a Trend-based time and a Pitchfan none', () => {
    // TradingView's toolbars on them: the time zone's in a video of May 2025, the fan's in its Help
    // Center's GIF, the Pitchfan's in a video of late 2025, the trend-based time's in one of 2022
    // (D7c). None has an alert.
    for (const tool of ['fib-time-zone', 'fib-speed-resistance-fan'] as const) {
      const look = ['Templates', 'Line color', 'Line thickness', 'Line style'];
      expect(shown([make('a', tool)]), tool).toEqual(look);
    }
    for (const tool of ['trend-based-fib-time', 'pitchfan'] as const) {
      expect(shown([make('a', tool)]), tool).toEqual(['Templates', 'Line color', 'Line thickness']);
    }
    // A spiral's one line is one color; every other's differ when it's new.
    for (const tool of FIB_TOOLS.slice(3)) {
      const { alert, lineColor } = toolbarButtons([make('a', tool)], null);
      expect([alert, lineColor?.mixed], tool).toEqual([false, tool !== 'fib-spiral']);
    }
  });

  it('gives the Fib circles, arcs, wedge and spiral their color and thickness, no line style', () => {
    // TradingView's toolbars on a wedge and a spiral (its Help Center's images of 2025 and 2026);
    // the circles' and arcs' of today as theirs (provisional, §11; D7d).
    for (const tool of FIB_ROUND_TOOLS) {
      expect(shown([make('a', tool)]), tool).toEqual(['Templates', 'Line color', 'Line thickness']);
    }
    expect(toolbarButtons([make('s', 'fib-spiral')], null).lineColor?.value).toBe('#00BCD4');
  });

  it('gives a Gann box its color, thickness and style, the other Gann tools no style', () => {
    // TradingView's toolbars on a box, a fixed square and a fan (its Help Center's image, videos'
    // stills of 2022 and 2023; D7e); the Gann square's as the fixed one's (provisional, §11).
    for (const tool of GANN_TOOLS) {
      const look = ['Templates', 'Line color', 'Line thickness'];
      const own = tool === 'gann-box' ? [...look, 'Line style'] : look;
      expect(shown([make('a', tool)]), tool).toEqual(own);
      const { alert, lineColor } = toolbarButtons([make('a', tool)], null);
      expect([alert, lineColor?.mixed], tool).toEqual([false, true]);
    }
  });

  it('gives a chart pattern its color, background, labels’ color and thickness, no line style', () => {
    // TradingView's toolbars on an XABCD, a Head and shoulders and a Triangle pattern (videos'
    // stills of 2024 to 2026; D8a); an ABCD's and a Three drives', with no background, without it
    // (provisional, §11). No alert on any (its Help Center's list of the drawings with alerts).
    for (const tool of PATTERN_TOOLS) {
      const filled = tool !== 'abcd-pattern' && tool !== 'three-drives-pattern';
      expect(shown([make('a', tool)]), tool).toEqual([
        'Templates',
        'Line color',
        ...(filled ? ['Background color'] : []),
        'Text color',
        'Line thickness',
      ]);
      const { alert, text, width } = toolbarButtons([make('a', tool)], null);
      expect([alert, text?.value, width?.value], tool).toEqual([false, '#FFFFFF', 2]);
    }
  });

  it('gives an Elliott wave its color and thickness alone', () => {
    // TradingView's toolbar on an Elliott Impulse Wave (a still of OANDA Japan's video: Templates,
    // the pencil, the thickness; D8b). No alert (its Help Center's list has none on a wave).
    for (const tool of ELLIOTT_TOOLS) {
      expect(shown([make('a', tool)]), tool).toEqual(['Templates', 'Line color', 'Line thickness']);
      const { alert, width } = toolbarButtons([make('a', tool)], null);
      expect([alert, width?.value], tool).toEqual([false, 2]);
    }
  });

  it('gives a cycle its color and thickness, a line style but Cyclic lines, no alert', () => {
    // TradingView's toolbars: Cyclic lines' and Time cycles' in stills of videos of 2023, a Sine
    // line's in its own of August 2026 (D8c, SPEC §4.56).
    const own = {
      'cyclic-lines': ['Line color', 'Line thickness'],
      'time-cycles': ['Line color', 'Background color', 'Line thickness', 'Line style'],
      'sine-line': ['Line color', 'Line thickness', 'Line style'],
    };
    for (const tool of CYCLE_TOOLS) {
      expect(shown([make('a', tool)]), tool).toEqual(['Templates', ...own[tool]]);
      const { alert, width } = toolbarButtons([make('a', tool)], null);
      expect([alert, width?.value], tool).toEqual([false, tool === 'cyclic-lines' ? 1 : 2]);
    }
  });

  it('gives a position its text’s color and its two zones’, no line (D9a)', () => {
    // TradingView's toolbar on one: its blog's GIF of 29 November 2024, its video of 28 August
    // 2026.
    const own = ['Templates', 'Text color', 'Target color', 'Stop color'];
    for (const tool of POSITION_TOOLS) {
      expect(shown([make('a', tool)]), tool).toEqual(own);
    }
    const [long, short] = [make('a', 'long-position'), make('b', 'short-position')];
    short.style.position.stopColor = '#2962FF33';
    // A long and a short one together: no template is for both.
    expect(shown([long, short])).toEqual(own.slice(1));
    const { position } = toolbarButtons([long, short], null);
    expect(position).toEqual({
      profit: { value: '#08998133', mixed: false },
      stop: { value: '#F2364533', mixed: true },
    });
    // With another tool among them, what the two share.
    expect(shown([long, make('c', 'rectangle')])).not.toContain('Target color');
    expect(toolbarButtons([make('c', 'rectangle')], null).position).toBeNull();
  });

  it('gives a Bars pattern its color, a Ghost feed nothing, a Sector two and its thickness (D9b)', () => {
    // Its Help Center's images of 2025, a video's still, and videos' stills of 2023 and 2025; a
    // Position forecast's isn't seen (provisional: SPEC §11).
    const own = {
      'position-forecast': ['Line color', 'Line thickness'],
      'bars-pattern': ['Color'],
      'ghost-feed': [],
      sector: ['Background color 1', 'Background color 2', 'Line thickness'],
    } as const;
    for (const [tool, buttons] of Object.entries(own)) {
      const names = shown([make('a', tool as DrawingTool)]);
      expect(names, tool).toEqual(['Templates', ...buttons]);
      expect(toolbarButtons([make('a', tool as DrawingTool)], null).alert, tool).toBe(false);
    }
  });

  it('gives an Anchored VWAP its color, its thickness and Add alert, a volume profile nothing (D9c)', () => {
    // Its blog's image of 2022 and videos' stills of 2025 and 2026; the profiles', its Help
    // Center's images of 2025 (SPEC §4.60).
    const vwap = make('a', 'anchored-vwap');
    expect(shown([vwap])).toEqual(['Templates', 'Line color', 'Line thickness']);
    expect(toolbarButtons([vwap], null).alert).toBe(true);
    for (const tool of ['fixed-range-profile', 'anchored-profile'] as const) {
      expect(shown([make('a', tool)]), tool).toEqual(['Templates']);
      expect(toolbarButtons([make('a', tool)], null).alert, tool).toBe(false);
    }
    // Its own color with a line's, not its bands'.
    const both = toolbarButtons([vwap, make('b', 'trend-line')], null);
    expect(both.lineColor).toEqual({ value: '#1E88E5', mixed: true });
  });

  it('shows Sectors’ and patterns’ colors of their own only with one another (D9b)', () => {
    const [a, b] = [make('a', 'sector'), make('b', 'sector')];
    b.style.sector.to = '#FF000033';
    expect(toolbarButtons([a, b], null).sector).toEqual({
      from: { value: '#2962FF33', mixed: false },
      to: { value: '#9C27B033', mixed: true },
    });
    // With a line among them, what they share: its border's color and thickness.
    const mixed = [a, make('p', 'bars-pattern'), make('l', 'trend-line')];
    expect(shown(mixed)).toEqual(['Line color', 'Text color', 'Line thickness', 'Line style']);
  });

  it('gives a polyline its background and its line style, a brush its thickness alone', () => {
    // The Charting Library: a Polyline's linestyle; a Brush's none, its background off at first.
    expect(shown([make('p', 'polyline')])).toEqual([
      'Templates',
      'Line color',
      'Background color',
      'Line thickness',
      'Line style',
    ]);
    expect(shown([make('b', 'brush')])).toEqual(['Templates', 'Line color', 'Line thickness']);
    expect(shown([make('h', 'highlighter')])).toEqual(['Templates', 'Line color']);
  });

  it('gives a Text its T, its size and its anchor, and no line', () => {
    const text = make('t', 'text', 'Note');
    expect(shown([text])).toEqual(['Templates', 'Text color', 'Font size', 'Anchor']);
    expect(shown([make('t', 'text')])).toContain('Text color');
    expect(toolbarButtons([text], null).size).toBe(text.style.text.size);
    expect(toolbarButtons([text], null).anchor).toEqual({ pressed: false });
    const anchored = { ...text, anchored: { x: 0.5, y: 0.5 } };
    expect(toolbarButtons([anchored], null).anchor).toEqual({ pressed: true });
    expect(toolbarButtons([anchored, text], null).anchor).toEqual({ pressed: false });
  });

  it('gives the notes their toolbars: a Note’s and a Pin’s as TradingView’s', () => {
    // A Note's: Templates, Line color, Background, Text color (its image of 2025, D5b).
    expect(shown([make('n', 'note', 'Hi')])).toEqual([
      'Templates',
      'Line color',
      'Background color',
      'Text color',
    ]);
    // A Pin's: Templates, its marker's color, Text color, its size, then its anchor (2026).
    expect(shown([make('p', 'pin', 'Hi')])).toEqual([
      'Templates',
      'Line color',
      'Text color',
      'Font size',
      'Anchor',
    ]);
    // The others' aren't seen (provisional §11): from their dialogs, with no thickness.
    expect(shown([make('q', 'price-note')])).toEqual(['Templates', 'Line color', 'Text color']);
    expect(shown([make('c', 'callout', 'Hi')])).toEqual([
      'Templates',
      'Line color',
      'Background color',
      'Text color',
      'Font size',
    ]);
    for (const tool of ['comment', 'price-label'] as const) {
      expect(shown([make('m', tool, 'Hi')]), tool).toEqual([
        'Templates',
        'Background color',
        'Text color',
        'Font size',
      ]);
    }
    expect(shown([make('f', 'flag-mark')])).toEqual(['Templates', 'Line color']);
  });

  it('gives a Table Add column and Add row after Templates, then its colors and its anchor', () => {
    // TradingView's image of a table's toolbar (its Help Center, September 2025): Templates, Add
    // column, Add row, the pencil, the bucket, the T, then Settings, Lock, Anchor (D5c).
    const table = make('g', 'table');
    expect(shown([table])).toEqual([
      'Templates',
      'Add column to right',
      'Add row below',
      'Line color',
      'Background color',
      'Text color',
      'Anchor',
    ]);
    expect(toolbarButtons([table], null).table).toEqual({ column: true, row: true });
    // Locked: greyed out; full: the one it can't take.
    expect(toolbarButtons([{ ...table, locked: true }], null).table).toEqual({
      column: false,
      row: false,
    });
    const tall = {
      ...table,
      table: {
        cells: Array.from({ length: MAX_TABLE_ROWS }, () => ['']),
        widths: [TABLE_COLUMN_WIDTH],
        heights: Array.from({ length: MAX_TABLE_ROWS }, () => 0),
      },
    };
    expect(toolbarButtons([tall], null).table).toEqual({ column: true, row: false });
    // Two tables: no Add column or Add row.
    expect(toolbarButtons([table, make('h', 'table')], null).table).toBeNull();
  });

  it('gives a Signpost Templates and its Font size: a Pin’s, less its colors and its Anchor', () => {
    // Its toolbar isn't seen (provisional §11); its text has no color to choose (D5c).
    const signpost = make('s', 'signpost', 'Buy the dip');
    expect(shown([signpost])).toEqual(['Templates', 'Font size']);
    expect(toolbarButtons([signpost], null).size).toBe(12);
    expect(shown([signpost], 's')).toEqual(['Templates', 'Font size']);
  });

  it('gives an Image Templates alone: it has no line, background or text (D5d2)', () => {
    // TradingView's toolbar for an Image isn't seen; an X post's, of the same Content section, is
    // Templates, then Settings, Lock, Remove and More (its image of spring 2026; provisional §11).
    const image = newImageDrawing(
      'i',
      { time: 600, price: 10 },
      { file: `${'a'.repeat(64)}.png`, fileWidth: 40, fileHeight: 30, width: 40, height: 30 },
    );
    expect(shown([image])).toEqual(['Templates']);
    expect(toolbarButtons([image], null)).toMatchObject({ table: null, size: null, anchor: null });
    expect(shown([image, { ...image, id: 'j' }])).toEqual(['Templates']);
    // With a line: the line's look alone, and no Templates.
    const line = make('l', 'trend-line');
    expect(shown([image, line])).toEqual(shown([line]).filter((name) => name !== 'Templates'));
  });

  it('shows a note’s text box’s background and its text’s size', () => {
    const note = make('n', 'note', 'Hi');
    const comment = make('m', 'comment', 'Hi');
    expect(toolbarButtons([note], null).fill).toEqual({
      on: { value: true, mixed: false },
      color: { value: note.style.text.background.color, mixed: false },
    });
    expect(toolbarButtons([comment], null).size).toBe(16);
    expect(toolbarButtons([make('l', 'price-label')], null).text).toEqual({
      value: '#FFFFFF',
      mixed: false,
    });
  });

  it('for drawings of different tools: no Templates, the style of those that have one', () => {
    const ellipse = make('e', 'ellipse');
    const line = make('l', 'trend-line');
    line.style.lineStyle = 'dashed';
    ellipse.style.lineStyle = 'dotted';
    const buttons = toolbarButtons([ellipse, line], null);
    expect(buttons.templates).toBe(false);
    // The trend line's style alone: the ellipse has none on the toolbar.
    expect(buttons.lineStyle).toEqual({ value: 'dashed', mixed: false });
    expect(buttons.width).toEqual({ value: 2, mixed: ellipse.style.width !== 2 });
    // Background and text: any of them with one (D3c2).
    expect(buttons.fill).not.toBeNull();
    expect(buttons.text).not.toBeNull();
    // With a rectangle, whose border has a style too: both styles, mixed.
    const rectangle = make('r', 'rectangle');
    rectangle.style.lineStyle = 'dotted';
    expect(toolbarButtons([rectangle, line], null).lineStyle).toEqual({
      value: 'dotted',
      mixed: true,
    });
    // Several of one tool keep Templates (D3b).
    expect(shown([ellipse, make('e2', 'ellipse')])).toEqual([
      'Templates',
      'Line color',
      'Background color',
      'Line thickness',
    ]);
  });

  it('offers the line style on a tool’s toolbar only with a thickness, and not for a circle, ellipse, triangle, arc or brush', () => {
    expect(hasLineStyle('trend-line')).toBe(true);
    expect(hasLineStyle('polyline')).toBe(true);
    expect(hasLineStyle('rectangle')).toBe(true);
    for (const tool of ['circle', 'ellipse', 'triangle', 'arc', 'brush'] as const) {
      expect(hasLineStyle(tool), tool).toBe(false);
    }
    expect(hasLineStyle('highlighter')).toBe(false);
    expect(hasLineStyle('arrow-mark-up')).toBe(false);
    expect(hasLineStyle('text')).toBe(false);
    expect(hasLineStyle('callout')).toBe(false);
    // A rectangle and a circle: the rectangle's style.
    const box = make('b', 'rectangle');
    const circle = make('c', 'circle');
    box.style.lineStyle = 'dashed';
    expect(toolbarButtons([circle, box], null).lineStyle).toEqual({
      value: 'dashed',
      mixed: false,
    });
    expect(toolbarButtons([circle], null).lineStyle).toBeNull();
  });
});

describe('the floating toolbar’s Add alert (D6b)', () => {
  it('is a line’s, a channel’s and a rectangle’s, selected alone', () => {
    // TradingView's rectangle toolbar has it between Settings and Lock (its Help Center image of
    // 7 November 2025); its lines' and channels' menus add alerts too.
    for (const tool of [
      'trend-line',
      'ray',
      'extended-line',
      'horizontal-line',
      'horizontal-ray',
      'vertical-line',
      'parallel-channel',
      'rectangle',
    ] as const) {
      expect(toolbarButtons([make('a', tool)], null).alert, tool).toBe(true);
    }
  });

  it('isn’t there for several, on an indicator’s pane, or for a tool alerts aren’t on', () => {
    expect(toolbarButtons([make('a', 'trend-line'), make('b', 'ray')], null).alert).toBe(false);
    expect(toolbarButtons([{ ...make('a', 'trend-line'), pane: 'rsi-2' }], null).alert).toBe(false);
    for (const tool of ['info-line', 'circle', 'text', 'regression-trend', 'pitchfork'] as const) {
      expect(toolbarButtons([make('a', tool)], null).alert, tool).toBe(false);
    }
  });
});
