import {
  type ChartController,
  fieldBaseline,
  PLACEHOLDER_ALPHA,
  type TextField,
  turned,
} from '@tradingnerd/chart';
import {
  cellText,
  levelText,
  MAX_DRAWING_TEXT,
  MAX_LEVEL_TEXT,
  nextCell,
  type TableCell,
} from '@tradingnerd/core';
import { useLayoutEffect, useRef } from 'react';
import { isEditable } from '../lib/dom';
import styles from './Drawings.module.css';
import { drawingStore } from './drawingStore';

/**
 * The caret's color while a drawing's text is typed on the chart (D5a). TradingView's is black in
 * its light theme, a text field's own (its GIFs of November 2024, measured #000000); no image of
 * its dark theme shows one, so ours is a dark text field's own, white (provisional, §11).
 */
export const TYPING_CARET = '#FFFFFF';

/** The text the field shows while it's empty: TradingView's, without the "+" (its GIF, 2024). */
const PLACEHOLDER = 'Add text';

/**
 * A press here doesn't end the typing: the field itself, the floating toolbar and the menus it
 * opens (its color, size and template choices, More's menu), which change the drawing typed in.
 */
const KEEPS_TYPING = '[data-keeps-typing], [role="menu"]';
/** Where the focus is given back to the field from: the floating toolbar, not a menu still open. */
const GIVES_FOCUS_BACK = '[data-keeps-typing]';

/**
 * The field a drawing's text is typed in on the chart (docs/SPEC.md §5.27, §6.24; D5a): a text
 * area over the drawing's text, in its font, line height and color, where the chart would paint
 * it (the chart leaves that text out meanwhile, `textField`), so the text typed shows where it
 * stays, the caret after it. It follows the drawing every frame, as the chart scrolls and as its
 * text grows. Esc, a
 * press anywhere but on it, the floating toolbar or their menus, or the focus going elsewhere in
 * the page end the typing, and the text typed is kept (drawingStore.endTyping); so do the drawing
 * going, locked or off the chart, and the chart going (ChartPane). A Table's is its `cell`'s
 * (D5c), with no placeholder; Tab and Shift+Tab take the typing to the next cell and back, along
 * its rows, round from the last to the first (ChartPane gives each cell a field of its own). A Fib
 * tool's is its `level`'s (D7a): "text is limited to one line with a maximum of 50 characters,
 * including spaces" (TradingView's blog, Introducing text for Fibonacci tools, 23 May 2024), so
 * Enter ends the typing instead of breaking the line (ours, provisional §11).
 */
export function DrawingTextEditor({
  chart,
  id,
  cell = null,
  level = null,
}: {
  chart: ChartController;
  id: string;
  cell?: TableCell | null;
  level?: number | null;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  const initial = useRef(textOf(id, cell, level));
  /** Ends the typing; set while the field is open. */
  const close = useRef<() => void>(() => {});

  useLayoutEffect(() => {
    const field = area.current;
    if (!field) return;
    let frame = 0;
    let open = true;
    let shown = '';
    const end = () => {
      if (!open) return;
      open = false;
      cancelAnimationFrame(frame);
      drawingStore.endTyping();
      chart.stopDrawingTyping();
    };
    close.current = end;
    // Where the field goes now; false once the typing has ended elsewhere (the drawing removed,
    // locked, another symbol).
    const place = (): boolean => {
      const drawing = drawingStore.get().drawings.find((item) => item.id === id);
      if (chart.drawingTypingId() !== id || !drawing || drawing.locked) {
        end();
        return false;
      }
      const at = chart.drawingTextField(id);
      const look = at ? fieldStyle(at, typingShift(at)) : 'visibility: hidden';
      if (look !== shown) {
        field.style.cssText = look;
        shown = look;
      }
      // The field never scrolls: it's as big as its text.
      if (field.scrollTop !== 0) field.scrollTop = 0;
      if (field.scrollLeft !== 0) field.scrollLeft = 0;
      return true;
    };
    const follow = () => {
      if (!place()) return;
      // Focus back once the floating toolbar is done with it (a popup closed, a choice made), so
      // the keys type again; a menu keeps it while it's open (its arrow keys, Enter).
      const active = document.activeElement;
      const toolbar =
        active instanceof Element &&
        active.closest(GIVES_FOCUS_BACK) !== null &&
        active.closest('[role="menu"]') === null &&
        !isEditable(active);
      if ((active === document.body || toolbar) && document.hasFocus()) {
        field.focus({ preventScroll: true });
      }
      frame = requestAnimationFrame(follow);
    };
    if (!place()) return;
    field.focus({ preventScroll: true });
    // The caret after the text, wherever the click that started the typing was: TradingView's GIF
    // of November 2024 shows "leap|" after a click on its "l"; a click in the field then puts it
    // where it was, as in any text field.
    field.setSelectionRange(field.value.length, field.value.length);
    frame = requestAnimationFrame(follow);
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest(KEEPS_TYPING)) return;
      end();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      // The field goes once the typing has ended, or for a moment in development, where React's
      // StrictMode runs this again at once: the typing itself isn't ended here, or StrictMode
      // would end it as it starts (the chart's going ends it: ChartPane).
      open = false;
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', onPointerDown, true);
      // Ended in the store (its settings opened, undo): the chart paints its text again.
      if (drawingStore.get().typing !== id && chart.drawingTypingId() === id) {
        chart.stopDrawingTyping();
      }
    };
  }, [chart, id]);

  return (
    <textarea
      ref={area}
      className={styles.typingField}
      aria-label="Text"
      defaultValue={initial.current}
      placeholder={cell ? '' : PLACEHOLDER}
      maxLength={level === null ? MAX_DRAWING_TEXT : MAX_LEVEL_TEXT}
      spellCheck={false}
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="off"
      wrap="soft"
      data-keeps-typing
      onInput={(event) => {
        const field = event.currentTarget;
        // A level's text is one line: a line break pasted is a space, the caret where it was.
        const line = level === null ? field.value : levelText(field.value);
        if (line !== field.value) {
          const caret = field.selectionEnd;
          field.value = line;
          field.setSelectionRange(caret, caret);
        }
        drawingStore.typed(id, field.value);
        // The chart lays the text out again at once, and the field follows it in this frame.
        chart.setDrawings(drawingStore.get().drawings);
        const at = chart.drawingTextField(id);
        if (at) field.style.cssText = fieldStyle(at, typingShift(at));
      }}
      onKeyDown={(event) => {
        if (event.key === 'Tab' && cell) {
          // The next cell along its rows, or the one before (D5c; provisional §11).
          event.preventDefault();
          event.stopPropagation();
          const table = drawingStore.get().drawings.find((drawing) => drawing.id === id)?.table;
          if (!table) return;
          const next = nextCell(table, cell, event.shiftKey);
          chart.pickDrawingCell(id, next);
          drawingStore.typeInCell(next);
          return;
        }
        const ends = event.key === 'Escape' || (event.key === 'Enter' && level !== null);
        // Enter while a word is being composed (Japanese, Chinese) is that word's.
        if (!ends || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        close.current();
      }}
      onBlur={(event) => {
        // Another window or tab: the typing goes on when the page comes back.
        if (!document.hasFocus()) return;
        const next = event.relatedTarget;
        if (next instanceof Element && next.closest(KEEPS_TYPING)) return;
        // Focus gone to nothing (a popup closed): the field takes it back next frame.
        if (next === null) return;
        close.current();
      }}
    />
  );
}

/**
 * The text a drawing's field starts with: a Table's cell's (D5c), a Fib tool's level's (D7a), any
 * other's own.
 */
function textOf(id: string, cell: TableCell | null, level: number | null): string {
  const drawing = drawingStore.get().drawings.find((item) => item.id === id);
  if (!drawing) return '';
  if (drawing.table) return cell ? cellText(drawing.table, cell) : '';
  if (level !== null) return drawing.style.levels[level]?.text ?? '';
  return drawing.style.text.value;
}

/**
 * The field's place and look on the chart: over a Text's box, padded to put its lines where the
 * chart draws them, or over a shape's or a line's lines, with room round them; as wide as its
 * lines, or its wrap width, with room for the caret after them; in their font, line height and
 * color, the placeholder at half that; its lines at their left, in the middle or at their right,
 * as the chart writes them (a Table's cells, a Signpost's label: D5c); a line's turned with it
 * round the same point as the chart turns its text (typing on lines), so the caret runs along
 * the line. Its lines go `shift` CSS px down in it (up when it's negative), from the page's
 * baseline onto the chart's (`typingShift`), its box where it is.
 */
export function fieldStyle(field: TextField, shift = 0): string {
  const { box, wrapWidth } = field;
  // A field without a box of its own (a shape's, a line's) is only as tall as its lines, and a
  // font's glyphs reach past them (descenders, accents), so it has room round them, or the field
  // would cut them (measured 2026-12-07: a 20 px "Typed here" on a horizontal line lost the last
  // pixel of its descenders). A Text's box pads its lines already.
  const spare = box ? 0 : Math.ceil(field.size / 2);
  const left = (box?.left ?? field.left) - spare;
  const top = (box?.top ?? field.top) - spare;
  const padLeft = field.left - left;
  const padTop = field.top - top;
  // Room for the caret after the longest line, and for the page measuring it a hair wider.
  const room = Math.ceil(field.size);
  const width = wrapWidth ?? field.width;
  return [
    ...placeOf(field, left, top),
    `width: ${width}px`,
    `height: ${field.height}px`,
    `padding: ${Math.max(0, padTop + shift)}px ${padLeft + (wrapWidth === null ? room : 0)}px ${Math.max(0, padTop - shift)}px ${padLeft}px`,
    `font: ${field.font}`,
    `line-height: ${field.lineHeight}px`,
    `color: ${field.color}`,
    `text-align: ${field.align}`,
    `caret-color: ${TYPING_CARET}`,
    `--placeholder: ${placeholderColor(field.color)}`,
    `white-space: ${wrapWidth === null ? 'pre' : 'pre-wrap'}`,
    `overflow-wrap: ${field.breakWords ? 'break-word' : 'normal'}`,
  ].join('; ');
}

/**
 * Where the field's box goes, its top left at `left`, `top`: there, or for a turned field, at the
 * pane's top left, moved and turned by its transform alone, round the point the chart turns its
 * text round. The page puts a turned box's own place on a whole device px, which moved its lines
 * up to half a device px each way off the chart's (measured 2026-12-07 at 2×, a blank page and the
 * app's); it doesn't round a transform.
 */
function placeOf(field: TextField, left: number, top: number): string[] {
  if (field.angle === 0) return [`left: ${left}px`, `top: ${top}px`];
  const cos = Math.cos(field.angle);
  const sin = Math.sin(field.angle);
  const at = turned({ x: left, y: top }, field.pivot, field.angle);
  return [
    'left: 0px',
    'top: 0px',
    'transform-origin: 0px 0px',
    `transform: matrix(${cos}, ${sin}, ${-sin}, ${cos}, ${at.x}, ${at.y})`,
  ];
}

/** The shifts measured, by font, line height and pixel ratio. */
const shifts = new Map<string, number>();

/**
 * How far the field's lines go down to sit on the chart's (up when it's negative), CSS px. The
 * chart draws a line of text on a baseline worked out from its font at its size (fieldBaseline);
 * the page lays the field out at its pixel ratio, rounding the font's ascent and descent, and the
 * room over them, to whole device px there, so the two baselines can be a device px or more apart
 * (measured 2026-12-07 at 2×, Inter: 14 px text 1 CSS px lower in the field, 16 px half a px
 * higher, 18 px 1.5 px lower, 11, 12 and 20 px the same). The page's own baseline is measured, so
 * the field follows whatever the browser does: once per font, line height and pixel ratio.
 */
function typingShift(field: TextField): number {
  const key = `${field.font}|${field.lineHeight}|${window.devicePixelRatio}`;
  let shift = shifts.get(key);
  if (shift === undefined) {
    const drawn = drawnBaseline(field);
    shift = drawn === null ? 0 : drawn - pageBaseline(field);
    shifts.set(key, shift);
  }
  return shift;
}

/** A canvas of the page's own, to measure fonts as the chart's canvas does; null without one. */
let measuring: CanvasRenderingContext2D | null | undefined;

/** Where the chart draws a line's baseline in a field, down from the line's top, CSS px. */
function drawnBaseline(field: TextField): number | null {
  if (measuring === undefined) measuring = document.createElement('canvas').getContext('2d');
  if (!measuring) return null;
  measuring.font = field.font;
  measuring.textBaseline = 'alphabetic';
  return fieldBaseline(measuring, field.lineHeight, field.size);
}

/**
 * Where the page puts a line's baseline in a field, down from the line's top, CSS px: measured on
 * a hidden line in the field's font and line height, at an empty box sitting on its baseline.
 */
function pageBaseline(field: TextField): number {
  const line = document.createElement('div');
  line.style.cssText = [
    'position: absolute',
    'left: 0',
    'top: 0',
    'visibility: hidden',
    'pointer-events: none',
    'margin: 0',
    'border: 0',
    'padding: 0',
    'white-space: pre',
    `font: ${field.font}`,
    `line-height: ${field.lineHeight}px`,
  ].join('; ');
  const mark = document.createElement('span');
  mark.style.cssText = 'display: inline-block; width: 0; height: 0; vertical-align: baseline';
  line.append('x', mark);
  document.body.append(line);
  const at = mark.getBoundingClientRect().top - line.getBoundingClientRect().top;
  line.remove();
  return at;
}

/** A text color at half its opacity, as the chart draws a placeholder (PLACEHOLDER_ALPHA). */
function placeholderColor(color: string): string {
  const value = Number.parseInt(color.slice(1, 7), 16);
  const own = color.length === 9 ? Number.parseInt(color.slice(7, 9), 16) / 255 : 1;
  const alpha = Math.round(own * PLACEHOLDER_ALPHA * 1000) / 1000;
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}
