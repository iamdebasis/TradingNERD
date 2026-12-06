import { type ChartController, PLACEHOLDER_ALPHA, type TextField } from '@tradingnerd/chart';
import { MAX_DRAWING_TEXT } from '@tradingnerd/core';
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
 * going, locked or off the chart, and the chart going (ChartPane).
 */
export function DrawingTextEditor({ chart, id }: { chart: ChartController; id: string }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const initial = useRef(
    drawingStore.get().drawings.find((drawing) => drawing.id === id)?.style.text.value ?? '',
  );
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
      const look = at ? fieldStyle(at) : 'visibility: hidden';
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
      placeholder={PLACEHOLDER}
      maxLength={MAX_DRAWING_TEXT}
      spellCheck={false}
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="off"
      wrap="soft"
      data-keeps-typing
      onInput={(event) => {
        drawingStore.typed(id, event.currentTarget.value);
        // The chart lays the text out again at once, and the field follows it in this frame.
        chart.setDrawings(drawingStore.get().drawings);
        const at = chart.drawingTextField(id);
        if (at) event.currentTarget.style.cssText = fieldStyle(at);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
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
 * The field's place and look on the chart: over a Text's box, padded to put its lines where the
 * chart draws them, or over a shape's lines; as wide as its lines, or its wrap width, with room
 * for the caret after them; in their font, line height and color, the placeholder at half that.
 */
export function fieldStyle(field: TextField): string {
  const { box, wrapWidth } = field;
  const left = box?.left ?? field.left;
  const top = box?.top ?? field.top;
  const padLeft = field.left - left;
  const padTop = field.top - top;
  // Room for the caret after the longest line, and for the page measuring it a hair wider.
  const room = Math.ceil(field.size);
  const width = wrapWidth ?? field.width;
  return [
    `left: ${left}px`,
    `top: ${top}px`,
    `width: ${width}px`,
    `height: ${field.height}px`,
    `padding: ${padTop}px ${padLeft + (wrapWidth === null ? room : 0)}px ${padTop}px ${padLeft}px`,
    `font: ${field.font}`,
    `line-height: ${field.lineHeight}px`,
    `color: ${field.color}`,
    `caret-color: ${TYPING_CARET}`,
    `--placeholder: ${placeholderColor(field.color)}`,
    `white-space: ${wrapWidth === null ? 'pre' : 'pre-wrap'}`,
    `overflow-wrap: ${field.breakWords ? 'break-word' : 'normal'}`,
  ].join('; ');
}

/** A text color at half its opacity, as the chart draws a placeholder (PLACEHOLDER_ALPHA). */
function placeholderColor(color: string): string {
  const value = Number.parseInt(color.slice(1, 7), 16);
  const own = color.length === 9 ? Number.parseInt(color.slice(7, 9), 16) / 255 : 1;
  const alpha = Math.round(own * PLACEHOLDER_ALPHA * 1000) / 1000;
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}
