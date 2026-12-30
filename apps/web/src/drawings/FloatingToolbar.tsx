import type { ChartController } from '@tradingnerd/chart';
import {
  type Drawing,
  type DrawingLineStyle,
  recolorDrawing,
  type SectorColors,
} from '@tradingnerd/core';
import {
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { alertOn } from '../alerts/alertModel';
import { alertStore, useAlerts } from '../alerts/alertStore';
import { isEditable } from '../lib/dom';
import { readJson, writeJson } from '../lib/storage';
import { PopupMenu } from '../watchlist/PopupMenu';
import { ColorEditor, LineStyles, LineWidths } from './ColorEditor';
import styles from './Drawings.module.css';
import { drawingStore, useDrawings } from './drawingStore';
import {
  AddAlertIcon,
  AddColumnIcon,
  AddRowIcon,
  AlertSetIcon,
  AnchorIcon,
  FillColorIcon,
  GripIcon,
  LineColorIcon,
  LineStyleIcon,
  MoreIcon,
  PadlockIcon,
  SettingsIcon,
  TemplatesIcon,
  TextColorIcon,
  TrashIcon,
} from './icons';
import {
  anchoredAs,
  type LineChange,
  lined,
  type PositionColor,
  type Shared,
  sizedText,
  withFill,
  withPositionColor,
  withSectorColor,
  withTextColor,
} from './severalStyle';
import { templateEntries } from './TemplateMenu';
import { useTemplates } from './templateStore';
import { textSizeChoices } from './textSizes';
import { toolbarButtons } from './toolbarButtons';

/** Where the floating toolbar was dragged to, kept in this browser. */
export const FLOATING_TOOLBAR_KEY = 'tn.drawings.floatingToolbar';
/** Its first place: centred, below the legend's first rows (provisional, §11). */
const DEFAULT_TOP = 52;

type Popup = 'color' | 'fill' | 'text' | PositionColor | keyof SectorColors | 'width' | 'style';

interface Place {
  x: number;
  y: number;
}

function readPlace(): Place | null {
  const value = readJson(FLOATING_TOOLBAR_KEY) as Partial<Place> | null;
  return value && Number.isFinite(value.x) && Number.isFinite(value.y)
    ? { x: value.x as number, y: value.y as number }
    : null;
}

/**
 * TradingView's floating toolbar for the drawings selected (docs/SPEC.md §5.27, §7.8): moved by
 * its grip and left where it's put. After the grip, in TradingView's order (toolbarButtons):
 * Templates (D3b), while they're all of one tool (Help Center, How to apply a template to several
 * tools of the same type at once?), its menu without "Save…" for several; a Table's Add column
 * and Add row, right of its cell picked or below it, at the end with none (its Help Center,
 * Table drawing tool; D5c); the line's color; a
 * filled shape's Background; the Text color (T), a Text's always, a circle's and an ellipse's once
 * it has text or while it's typed in; a Text's size; the line's thickness, "— 2px", its line as
 * thick as the drawing's; the Line style, for the tools whose line has one (a rectangle's and a
 * rotated rectangle's, not a circle's, ellipse's, triangle's, arc's or brush's; a highlighter's
 * color alone, D4b); a position's two buckets, its target's color and its stop's, after the Text
 * color (D9a); a Bars pattern's bucket, its color, and a Sector's two, its background's (D9b); then
 * the settings, Add Alert for a line, a channel, a rectangle or a Fib tool
 * alone (its Help Center image of 7 November 2025; D6b), dark on bright without its plus while an
 * alert on the drawing is active (its video of a Fib alert, 27 May 2026; D7b), when it opens that
 * alert (ours, provisional §11: what a click does then isn't shown), Lock, a Text's anchor,
 * pressed while it's anchored (TradingView's images of a Pin's and a Table's toolbars, 2025 and
 * 2026; D5a), Remove and More (⋯), the drawings' menu (D3a). No separators, the buttons 38 px
 * apart (TradingView's GIFs of November 2024 and the user's screenshots of 30 November 2026,
 * measured: §7.8). With several selected each button sets every one of them that has it
 * (TradingView's blog, Change the color of multiple tools at once), showing the first's; Remove
 * leaves the locked ones, as the Delete key does. Drawings of different tools get the
 * background's and the text's colors too, a rainbow where they differ, as TradingView's blog GIF
 * of December 2021 shows (D3c2). Its bar, grip and icons are TradingView's, fitted to the user's
 * screenshots of 30 November 2026 and TradingView's image of a table's toolbar (§7.8, item 293).
 */
export function FloatingToolbar({
  drawings,
  typing,
  chart,
  lockAll,
  onSettings,
  onMore,
}: {
  /** The drawings selected, in drawing order: one at least. */
  drawings: readonly Drawing[];
  /** The drawing whose text is being typed on the chart, if any (D5a). */
  typing: string | null;
  /**
   * Places a drawing anchored, or back on the bars and prices (the anchor); a Table's cell
   * picked, which its rows and columns go after (D5c). None yet, no anchor.
   */
  chart: ChartController | null;
  /** Lock all drawings is on: none can be removed. */
  lockAll: boolean;
  onSettings(): void;
  /** More (⋯): the drawings' menu, opening at this place in the window. */
  onMore(at: { x: number; y: number }): void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place | null>(readPlace);
  const [popup, setPopup] = useState<Popup | null>(null);
  /** The Templates menu, open at this place in the window. */
  const [templatesAt, setTemplatesAt] = useState<Place | null>(null);
  const templatesButton = useRef<HTMLButtonElement>(null);
  /** A Text's size list, open at this place in the window (D5a). */
  const [sizesAt, setSizesAt] = useState<Place | null>(null);
  const sizeButton = useRef<HTMLButtonElement>(null);
  const templates = useTemplates();
  const { alerts } = useAlerts();
  const { symbol } = useDrawings();
  /** The drawings before the color editor opened: its changes are one undo step. */
  const before = useRef<readonly Drawing[] | null>(null);
  const drawing = drawings[0] as Drawing;
  const ids = drawings.map((item) => item.id);
  const { style, tool } = drawing;
  const allLocked = drawings.every((item) => item.locked);
  // An icon's color is its whole look, no line (D5d1; TradingView's toolbar for one isn't seen:
  // provisional §11), as a Bars pattern's is, "Color" on its Style tab (D9b).
  const colorName = ['icon', 'bars-pattern'].some((own) =>
    drawings.every((item) => item.tool === own),
  )
    ? 'Color'
    : 'Line color';
  const removable = !lockAll && !allLocked;
  const alertSet = symbol ? alertOn(alerts, symbol, drawing.id) : null;
  const {
    templates: oneTool,
    table,
    lineColor,
    fill,
    text,
    position,
    pattern,
    sector,
    size,
    width,
    lineStyle,
    anchor,
    alert,
  } = toolbarButtons(drawings, typing);

  // Gone while its color was being changed (deselected, removed): what was chosen stays.
  useEffect(
    () => () => {
      if (before.current) drawingStore.finishPreview(before.current, true);
      before.current = null;
    },
    [],
  );

  // Kept inside the chart when it gets smaller.
  useLayoutEffect(() => {
    const element = box.current;
    const parent = element?.parentElement;
    if (!element || !parent) return;
    const maxX = Math.max(0, parent.clientWidth - element.offsetWidth);
    const maxY = Math.max(0, parent.clientHeight - element.offsetHeight);
    const at = place ?? { x: Math.round(maxX / 2), y: DEFAULT_TOP };
    const kept = { x: Math.min(maxX, Math.max(0, at.x)), y: Math.min(maxY, Math.max(0, at.y)) };
    if (!place || kept.x !== place.x || kept.y !== place.y) setPlace(kept);
  }, [place]);

  const grab = (event: ReactPointerEvent<HTMLSpanElement>) => {
    const element = box.current;
    const parent = element?.parentElement;
    if (!element || !parent || !place) return;
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const start = { x: event.clientX, y: event.clientY, place };
    let last = place;
    const move = (moveEvent: PointerEvent) => {
      const maxX = Math.max(0, parent.clientWidth - element.offsetWidth);
      const maxY = Math.max(0, parent.clientHeight - element.offsetHeight);
      last = {
        x: Math.min(maxX, Math.max(0, start.place.x + moveEvent.clientX - start.x)),
        y: Math.min(maxY, Math.max(0, start.place.y + moveEvent.clientY - start.y)),
      };
      setPlace(last);
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      writeJson(FLOATING_TOOLBAR_KEY, last);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  };

  // The buckets for colors of a tool's own. A position's zones, named as its Style tab names them
  // (its toolbar's own words aren't seen: provisional §11 item 603); a Sector's background, at its
  // centre, then at its arc (its two swatches have no names there; ours, provisional §11; D9b).
  const buckets: {
    which: PositionColor | keyof SectorColors;
    name: string;
    color: Shared<string>;
    paint(color: string): Drawing[];
  }[] = [];
  if (position) {
    buckets.push(
      {
        which: 'profitColor',
        name: 'Target color',
        color: position.profit,
        paint: (color) => withPositionColor(drawings, 'profitColor', color),
      },
      {
        which: 'stopColor',
        name: 'Stop color',
        color: position.stop,
        paint: (color) => withPositionColor(drawings, 'stopColor', color),
      },
    );
  }
  if (sector) {
    buckets.push(
      {
        which: 'from',
        name: 'Background color 1',
        color: sector.from,
        paint: (color) => withSectorColor(drawings, 'from', color),
      },
      {
        which: 'to',
        name: 'Background color 2',
        color: sector.to,
        paint: (color) => withSectorColor(drawings, 'to', color),
      },
    );
  }

  // The thickness on each whose line has one; the style on each whose line has a style.
  const change = (next: LineChange) =>
    drawingStore.updateMany(ids, (current) => lined(current, next));

  const openColor = (which: Exclude<Popup, 'width' | 'style'> = 'color') => {
    if (popup === which) {
      closeColor();
      return;
    }
    if (before.current) drawingStore.finishPreview(before.current, true);
    before.current = drawingStore.get().drawings;
    setPopup(which);
  };
  const closeColor = () => {
    if (before.current) drawingStore.finishPreview(before.current, true);
    before.current = null;
    setPopup(null);
  };

  return (
    <div
      ref={box}
      className={styles.floating}
      role="toolbar"
      aria-label="Drawing toolbar"
      style={place ? { left: place.x, top: place.y } : { visibility: 'hidden' }}
      // It works on a drawing whose text is typed on the chart without ending the typing, and its
      // buttons leave the focus in the field typed in (D5a).
      data-keeps-typing
      onMouseDown={(event) => {
        if (drawingStore.get().typing !== null && !isEditable(event.target)) event.preventDefault();
      }}
    >
      <span className={styles.grip} title="Drag" onPointerDown={grab}>
        <GripIcon />
      </span>
      {oneTool && (
        <button
          ref={templatesButton}
          type="button"
          className={styles.tool}
          aria-label="Templates"
          title="Templates"
          aria-haspopup="menu"
          aria-expanded={templatesAt !== null}
          onClick={(event) => {
            if (templatesAt) {
              setTemplatesAt(null);
              return;
            }
            const at = event.currentTarget.getBoundingClientRect();
            setTemplatesAt({ x: Math.round(at.left), y: Math.round(at.bottom + 4) });
          }}
        >
          <TemplatesIcon />
        </button>
      )}
      {table && (
        <>
          {/* The menu's words (TradingView's toolbar's own aren't seen; provisional §11). */}
          <button
            type="button"
            className={styles.tool}
            aria-label="Add column to right"
            title="Add column to right"
            disabled={!table.column}
            onClick={() =>
              drawingStore.addTableLine(
                drawing.id,
                'column',
                chart?.drawingPickedCell(drawing.id) ?? null,
              )
            }
          >
            <AddColumnIcon />
          </button>
          <button
            type="button"
            className={styles.tool}
            aria-label="Add row below"
            title="Add row below"
            disabled={!table.row}
            onClick={() =>
              drawingStore.addTableLine(
                drawing.id,
                'row',
                chart?.drawingPickedCell(drawing.id) ?? null,
              )
            }
          >
            <AddRowIcon />
          </button>
        </>
      )}
      {lineColor && (
        <button
          type="button"
          className={styles.tool}
          data-color-opener
          aria-label={colorName}
          title={colorName}
          aria-expanded={popup === 'color'}
          onClick={() => openColor('color')}
        >
          <LineColorIcon color={lineColor.value} mixed={lineColor.mixed} />
        </button>
      )}
      {pattern && (
        <button
          type="button"
          className={styles.tool}
          data-color-opener
          aria-label={colorName}
          title={colorName}
          aria-expanded={popup === 'color'}
          onClick={() => openColor('color')}
        >
          <FillColorIcon color={pattern.value} mixed={pattern.mixed} />
        </button>
      )}
      {fill && (
        <button
          type="button"
          className={styles.tool}
          data-color-opener
          aria-label="Background color"
          title="Background color"
          aria-expanded={popup === 'fill'}
          onClick={() => openColor('fill')}
        >
          <FillColorIcon color={fill.color.value} mixed={fill.color.mixed} />
        </button>
      )}
      {text && (
        <button
          type="button"
          className={styles.tool}
          data-color-opener
          aria-label="Text color"
          title="Text color"
          aria-expanded={popup === 'text'}
          onClick={() => openColor('text')}
        >
          <TextColorIcon color={text.value} mixed={text.mixed} />
        </button>
      )}
      {buckets.map(({ which, name, color }) => (
        <button
          key={which}
          type="button"
          className={styles.tool}
          data-color-opener
          aria-label={name}
          title={name}
          aria-expanded={popup === which}
          onClick={() => openColor(which)}
        >
          <FillColorIcon color={color.value} mixed={color.mixed} />
        </button>
      ))}
      {size !== null && (
        <button
          ref={sizeButton}
          type="button"
          className={styles.tool}
          aria-label="Font size"
          title="Font size"
          aria-haspopup="menu"
          aria-expanded={sizesAt !== null}
          onClick={(event) => {
            if (sizesAt) {
              setSizesAt(null);
              return;
            }
            const at = event.currentTarget.getBoundingClientRect();
            setSizesAt({ x: Math.round(at.left), y: Math.round(at.bottom + 4) });
          }}
        >
          {size}
        </button>
      )}
      {width && (
        <button
          type="button"
          className={`${styles.tool} ${styles.widthTool}`}
          aria-label="Line thickness"
          title="Line thickness"
          aria-expanded={popup === 'width'}
          onClick={() => setPopup(popup === 'width' ? null : 'width')}
        >
          {/* "— 2px": the line as thick as the drawing's (TradingView's, §7.8). */}
          <span className={styles.widthLine} style={{ height: width.value }} />
          <span className={styles.widthValue}>{width.value}px</span>
        </button>
      )}
      {lineStyle && (
        <button
          type="button"
          className={styles.tool}
          aria-label="Line style"
          title="Line style"
          aria-expanded={popup === 'style'}
          onClick={() => setPopup(popup === 'style' ? null : 'style')}
        >
          <LineStyleIcon style={lineStyle.value} />
        </button>
      )}
      <button
        type="button"
        className={styles.tool}
        aria-label="Settings"
        title="Settings"
        onClick={onSettings}
      >
        <SettingsIcon />
      </button>
      {alert && (
        <button
          type="button"
          className={`${styles.tool} ${styles.invertedTool}`}
          aria-label={alertSet ? 'Edit alert' : 'Add alert'}
          title={alertSet ? 'Edit alert' : 'Add alert'}
          data-set={alertSet ? '' : undefined}
          onClick={() =>
            alertSet ? alertStore.openDialog(alertSet.id) : alertStore.openDialog(null, drawing.id)
          }
        >
          {alertSet ? <AlertSetIcon /> : <AddAlertIcon />}
        </button>
      )}
      <button
        type="button"
        className={styles.tool}
        aria-label={allLocked ? 'Unlock' : 'Lock'}
        title={allLocked ? 'Unlock' : 'Lock'}
        aria-pressed={allLocked}
        onClick={() =>
          drawingStore.updateMany(ids, (current) =>
            current.locked === !allLocked ? current : { ...current, locked: !allLocked },
          )
        }
      >
        <PadlockIcon locked={allLocked} />
      </button>
      {anchor && (
        <button
          type="button"
          className={`${styles.tool} ${styles.invertedTool}`}
          aria-label="Anchor"
          title="Anchor"
          aria-pressed={anchor.pressed}
          disabled={!chart}
          onClick={() =>
            drawingStore.updateMany(ids, (current) => anchoredAs(current, !anchor.pressed, chart))
          }
        >
          <AnchorIcon />
        </button>
      )}
      <button
        type="button"
        className={styles.tool}
        aria-label="Remove"
        title="Remove"
        disabled={!removable}
        onClick={() => drawingStore.removeUnlocked(ids)}
      >
        <TrashIcon />
      </button>
      <button
        type="button"
        className={styles.tool}
        aria-label="More"
        title="More"
        aria-haspopup="menu"
        onClick={(event) => {
          const at = event.currentTarget.getBoundingClientRect();
          onMore({ x: Math.round(at.left), y: Math.round(at.bottom + 4) });
        }}
      >
        <MoreIcon />
      </button>
      {templatesAt && oneTool && (
        <PopupMenu
          x={templatesAt.x}
          y={templatesAt.y}
          label="Templates"
          anchor={templatesButton.current}
          items={templateEntries({
            tool,
            state: templates,
            style: () => drawing.style,
            onApply: (style) => drawingStore.applyStyle(ids, tool, style),
            several: drawings.length > 1,
          })}
          onClose={() => setTemplatesAt(null)}
        />
      )}
      {sizesAt && size !== null && (
        <PopupMenu
          x={sizesAt.x}
          y={sizesAt.y}
          label="Font size"
          anchor={sizeButton.current}
          items={textSizeChoices(size).map((choice) => ({
            label: String(choice),
            checked: choice === size,
            onSelect: () => drawingStore.updateMany(ids, (current) => sizedText(current, choice)),
          }))}
          onClose={() => setSizesAt(null)}
        />
      )}
      {popup === 'color' && (
        <ColorEditor
          label={colorName}
          color={style.color}
          // Each drawing takes the color whole: a channel's levels and background, a
          // pitchfork's levels, a regression's bands too (core's recolorDrawing; §11).
          onChange={(color) =>
            drawingStore.previewMany(drawings.map((item) => recolorDrawing(item, color)))
          }
          onClose={closeColor}
          style={{ top: 42, left: 0 }}
        />
      )}
      {popup === 'fill' && fill && (
        <ColorEditor
          label="Background color"
          color={fill.color.value}
          onChange={(color) => drawingStore.previewMany(withFill(drawings, { color }))}
          onClose={closeColor}
          style={{ top: 42, left: 0 }}
        />
      )}
      {popup === 'text' && text && (
        <ColorEditor
          label="Text color"
          color={text.value}
          onChange={(color) => drawingStore.previewMany(withTextColor(drawings, color))}
          onClose={closeColor}
          style={{ top: 42, left: 0 }}
        />
      )}
      {buckets.map(
        ({ which, name, color, paint }) =>
          popup === which && (
            <ColorEditor
              key={which}
              label={name}
              color={color.value}
              onChange={(next) => drawingStore.previewMany(paint(next))}
              onClose={closeColor}
              style={{ top: 42, left: 0 }}
            />
          ),
      )}
      {popup === 'width' && width && (
        <Choices onClose={() => setPopup(null)}>
          <LineWidths
            width={width.value}
            onWidth={(width) => {
              setPopup(null);
              change({ width });
            }}
          />
        </Choices>
      )}
      {popup === 'style' && lineStyle && (
        <Choices onClose={() => setPopup(null)}>
          <LineStyles
            lineStyle={lineStyle.value}
            onStyle={(lineStyle: DrawingLineStyle) => {
              setPopup(null);
              change({ lineStyle });
            }}
          />
        </Choices>
      )}
    </div>
  );
}

/** A small list under the toolbar (thickness, style). */
function Choices({ onClose, children }: { onClose(): void; children: ReactNode }) {
  return (
    <ColorlessPopup onClose={onClose}>
      <div className={styles.editorRow}>{children}</div>
    </ColorlessPopup>
  );
}

function ColorlessPopup({ onClose, children }: { onClose(): void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useLayoutEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (box.current?.contains(target) || box.current?.parentElement?.contains(target)) return;
      closeRef.current();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      closeRef.current();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);
  return (
    <div ref={box} className={styles.editor} style={{ top: 42, left: 0, width: 'auto' }}>
      {children}
    </div>
  );
}
