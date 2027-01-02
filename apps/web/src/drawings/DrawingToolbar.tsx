import type { CursorMode } from '@tradingnerd/chart';
import {
  ANNOTATION_TOOLS,
  ARROW_TOOLS,
  BRUSH_TOOLS,
  CHANNEL_TOOLS,
  CONTENT_TOOLS,
  CYCLE_TOOLS,
  type DrawingTool,
  ELLIOTT_TOOLS,
  FIB_TOOLS,
  FORECASTING_TOOLS,
  GANN_TOOLS,
  isAnnotationTool,
  isFibOrGannTool,
  isForecastGroupTool,
  isGeometricTool,
  isIconTool,
  isPatternGroupTool,
  LINE_TOOLS,
  MEASURER_TOOLS,
  PATTERN_TOOLS,
  PITCHFORK_TOOLS,
  SHAPE_TOOLS,
  TOOL_NAMES,
  TREND_LINE_TOOLS,
  VOLUME_TOOLS,
} from '@tradingnerd/core';
import {
  type CSSProperties,
  Fragment,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { indicatorStore, useIndicators } from '../indicators/indicatorStore';
import { altShiftShortcut, altShortcut, commandShortcut, isMac } from '../lib/platform';
import { StarIcon } from '../toolbar/icons';
import styles from './DrawingToolbar.module.css';
import {
  drawingStore,
  HIDE_MODES,
  type HideMode,
  type ToolbarPrefs,
  useDrawings,
} from './drawingStore';
import { IconsPanel } from './IconsPanel';
import {
  CURSOR_ICONS,
  GroupArrowIcon,
  HideButtonIcon,
  IconsGroupIcon,
  KeepDrawingIcon,
  LockAllIcon,
  MagnetIcon,
  MeasureIcon,
  TOOL_ICONS,
  TrashIcon,
  ZoomIcon,
} from './icons';

/** The cursors' names (TradingView's Help Center: Cross, Dot, Arrow, Eraser). */
export const CURSOR_NAMES: Record<CursorMode, string> = {
  cross: 'Cross',
  dot: 'Dot',
  arrow: 'Arrow',
  eraser: 'Eraser',
};

const CURSOR_ORDER: readonly CursorMode[] = ['cross', 'dot', 'arrow', 'eraser'];

/**
 * The Lines tools' shortcuts, and the Fib retracement's (D7a), as the user's screenshots of
 * TradingView's menus list them.
 */
export const TOOL_KEYS: Partial<Record<DrawingTool, string>> = {
  'trend-line': 'T',
  'horizontal-line': 'H',
  'horizontal-ray': 'J',
  'vertical-line': 'V',
  'cross-line': 'C',
  'fib-retracement': 'F',
};

/**
 * The tools' Alt + Shift (⌥⇧) shortcuts: the Rectangle's, as TradingView's menu shows it ("⌥ ⇧ R"
 * on a Mac, "Alt + Shift + R" elsewhere: its Help Center images, 2024 to 2026; D4a).
 */
export const SHIFT_TOOL_KEYS: Partial<Record<DrawingTool, string>> = { rectangle: 'R' };

/** A tool's shortcut as its menu row and tooltip write it, if it has one. */
export function toolShortcut(tool: DrawingTool): string | undefined {
  const alt = TOOL_KEYS[tool];
  if (alt) return altShortcut(alt);
  const shifted = SHIFT_TOOL_KEYS[tool];
  return shifted ? altShiftShortcut(shifted) : undefined;
}

/** A tool's name with its shortcut, for its tooltip. */
export function toolTitle(tool: DrawingTool): string {
  const key = toolShortcut(tool);
  return key ? `${TOOL_NAMES[tool]} (${key})` : TOOL_NAMES[tool];
}

/**
 * The Hide button's shortcut, TradingView's Ctrl+Alt+H (⌘⌥H on a Mac): "Hide all drawings" in
 * its Charting Library's list; it toggles the button, whatever its mode (its Masterclass lists it
 * with the button's options; D3c3).
 */
export function hideShortcut(mac = isMac()): string {
  return mac ? '⌘⌥H' : 'Ctrl+Alt+H';
}

/** The Hide menu's items, TradingView's words (its Help Center GIF, November 2024). */
export const HIDE_NAMES: Record<HideMode, string> = {
  drawings: 'Hide drawings',
  indicators: 'Hide indicators',
  all: 'Hide all',
};

/** The Hide button's name: what a click does now, and its shortcut ("Show drawings (⌘⌥H)"). */
export function hideTitle(prefs: Pick<ToolbarPrefs, 'hideMode' | 'hideOn'>): string {
  const what = HIDE_NAMES[prefs.hideMode].replace(/^Hide /, '');
  return `${prefs.hideOn ? 'Show' : 'Hide'} ${what} (${hideShortcut()})`;
}

type MenuName =
  | 'cursors'
  | 'lines'
  | 'fibs'
  | 'patterns'
  | 'measurers'
  | 'shapes'
  | 'annotation'
  | 'icons'
  | 'magnet'
  | 'hide'
  | 'remove';

/** A tool menu's section: its heading and its tools, in order. */
type ToolSection = { name: string; tools: readonly DrawingTool[] };

/** The trend line tools' menu: Lines, Channels and Pitchforks (the user's screenshot). */
const TREND_SECTIONS: readonly ToolSection[] = [
  { name: 'Lines', tools: LINE_TOOLS },
  { name: 'Channels', tools: CHANNEL_TOOLS },
  { name: 'Pitchforks', tools: PITCHFORK_TOOLS },
];

/**
 * The Gann and Fibonacci tools' menu: its Fibonacci section, in TradingView's order (the user's
 * screenshot of 24 December 2026): the retracement, the extension and the channel (D7a), the time
 * zone, the speed resistance fan and the Trend-based time (D7c), the circles, the spiral, the
 * speed resistance arcs and the wedge (D7d), and the Pitchfan (D7c); then its Gann section (D7e):
 * the box, the square fixed, the square and the fan.
 */
const FIB_SECTIONS: readonly ToolSection[] = [
  { name: 'Fibonacci', tools: FIB_TOOLS },
  { name: 'Gann', tools: GANN_TOOLS },
];

/**
 * The Patterns' menu: its Chart patterns (D8a), Elliott waves (D8b) and Cycles (D8c) sections, in
 * TradingView's order (the user's screenshot of 27 December 2026).
 */
const PATTERN_SECTIONS: readonly ToolSection[] = [
  { name: 'Chart patterns', tools: PATTERN_TOOLS },
  { name: 'Elliott waves', tools: ELLIOTT_TOOLS },
  { name: 'Cycles', tools: CYCLE_TOOLS },
];

/**
 * The Forecasting and measurement tools' menu, in TradingView's order (the user's screenshot of
 * 28 December 2026): its Forecasting section, the Long and Short position (D9a), the Position
 * forecast, Bars pattern, Ghost feed and Sector (D9b); its Volume-based one, the Anchored VWAP and
 * the two volume profiles (D9c); and its Measurers (D6a: "With measurers, you can gauge time and
 * date": Price range, Date range, Date and price range; its Help Center, Drawing tools available on
 * TradingView).
 */
const FORECAST_SECTIONS: readonly ToolSection[] = [
  { name: 'Forecasting', tools: FORECASTING_TOOLS },
  { name: 'Volume-based', tools: VOLUME_TOOLS },
  { name: 'Measurers', tools: MEASURER_TOOLS },
];

/**
 * The geometric shapes' menu: its Brushes (D4b), Arrows (D4c) and Shapes (D4a, the Path and
 * Polyline D4b's) sections, in TradingView's order (its Help Center images of 2025 and 2026).
 */
const SHAPE_SECTIONS: readonly ToolSection[] = [
  { name: 'Brushes', tools: BRUSH_TOOLS },
  { name: 'Arrows', tools: ARROW_TOOLS },
  { name: 'Shapes', tools: SHAPE_TOOLS },
];

/**
 * The Annotation tools' menu: its Text and notes section, in TradingView's order (its image of
 * spring 2026, the last seen: "TEXT AND NOTES", sentence case): the Text (D5a), Note, Price note,
 * Pin, Table (D5c), Callout, Comment, Price label, Signpost (D5c), Flag mark (D5b); then its
 * Content section ("CONTENT": Image, Post, Idea), the Image alone here (D5d2): its Post and Idea
 * show posts fetched from X and TradingView, left out (docs/SPEC.md §3).
 */
const ANNOTATION_SECTIONS: readonly ToolSection[] = [
  { name: 'Text and notes', tools: ANNOTATION_TOOLS },
  { name: 'Content', tools: CONTENT_TOOLS },
];

/**
 * TradingView's left drawing toolbar (docs/SPEC.md §5.27): the cursors, the trend line tools
 * (Lines, D1; Channels and Pitchforks, D2), the Gann and Fibonacci tools (its Fibonacci section's
 * eleven, D7a, D7c and D7d; its Gann section's four, D7e), the patterns (the chart patterns, D8a;
 * the Elliott waves, D8b; the cycles, D8c), the forecasting and measurement tools (the Long and
 * Short position, D9a; the four after them, D9b; the Volume-based tools, D9c; the Measurers, D6a),
 * the geometric shapes (Brushes, Arrows and Shapes, D4a to D4c) and the annotation tools (the Text,
 * D5a; the notes, D5b; the Table and Signpost, D5c), each group's button holding its last choice and a tab opening its menu; the Icons group (D5d1),
 * its button placing the emoji or icon last picked and its tab opening its panel; Measure, Zoom
 * in, and Zoom out while there's a view to go back to (D6a); then the magnet (weak or strong), Keep
 * drawing, Lock all drawings, the Hide button with its menu (Hide drawings, Hide indicators, Hide
 * all: D3c3) and Remove objects.
 * Each drawing tool's row has a star that makes it a favorite, on the favorites toolbar (D3b).
 */
export function DrawingToolbar() {
  const { tool, prefs, mode, measure, zoomSteps } = useDrawings();
  const indicatorCount = useIndicators().list.length;
  const [menu, setMenu] = useState<MenuName | null>(null);
  const toolbar = useRef<HTMLElement>(null);
  const anchors = {
    cursors: useRef<HTMLDivElement>(null),
    lines: useRef<HTMLDivElement>(null),
    fibs: useRef<HTMLDivElement>(null),
    patterns: useRef<HTMLDivElement>(null),
    measurers: useRef<HTMLDivElement>(null),
    shapes: useRef<HTMLDivElement>(null),
    annotation: useRef<HTMLDivElement>(null),
    icons: useRef<HTMLDivElement>(null),
    magnet: useRef<HTMLDivElement>(null),
    hide: useRef<HTMLDivElement>(null),
    remove: useRef<HTMLDivElement>(null),
  };
  const toggle = (name: MenuName) => setMenu((open) => (open === name ? null : name));
  const lineTool = prefs.lineTool;
  const drawingLine = tool !== null && (TREND_LINE_TOOLS as readonly string[]).includes(tool);
  const CursorIcon = CURSOR_ICONS[prefs.cursor];
  const LineIcon = TOOL_ICONS[lineTool];
  const fibTool = prefs.fibTool;
  const drawingFib = isFibOrGannTool(tool);
  const FibIcon = TOOL_ICONS[fibTool];
  const patternTool = prefs.patternTool;
  const drawingPattern = isPatternGroupTool(tool);
  const PatternIcon = TOOL_ICONS[patternTool];
  const measurerTool = prefs.measurerTool;
  const drawingMeasurer = isForecastGroupTool(tool);
  const MeasurerIcon = TOOL_ICONS[measurerTool];
  const shapeTool = prefs.shapeTool;
  const drawingShape = isGeometricTool(tool);
  const ShapeIcon = TOOL_ICONS[shapeTool];
  const annotationTool = prefs.annotationTool;
  const drawingAnnotation = isAnnotationTool(tool);
  const AnnotationIcon = TOOL_ICONS[annotationTool];
  const iconTool = prefs.iconTool;
  const drawingIcon = isIconTool(tool);
  const close = () => setMenu(null);
  /** A tool menu's sections, each tool's row with its shortcut and star; a row takes its tool. */
  const sections = (list: readonly ToolSection[]) =>
    list.map(({ name, tools }, i) => (
      <Fragment key={name}>
        {i > 0 && <hr className={styles.divider} />}
        <h3 className={styles.section}>{name}</h3>
        {tools.map((item) => {
          const Icon = TOOL_ICONS[item];
          return (
            <MenuItem
              key={item}
              icon={<Icon />}
              name={TOOL_NAMES[item]}
              shortcut={toolShortcut(item)}
              checked={tool === item}
              favorite={prefs.favorites.includes(item)}
              onFavorite={() => drawingStore.toggleFavorite(item)}
              onSelect={() => {
                close();
                drawingStore.setTool(item);
              }}
            />
          );
        })}
      </Fragment>
    ));

  // Hidden: a tab at the chart's left edge brings it back; it takes no room, as TradingView's
  // chart with the toolbar off has none (the user's October screenshots).
  if (!prefs.toolbarShown) {
    return (
      <button
        type="button"
        className={styles.showTab}
        aria-label="Show drawings toolbar"
        title="Show drawings toolbar"
        onClick={() => drawingStore.setPrefs({ toolbarShown: true })}
      >
        <GroupArrowIcon open={false} />
      </button>
    );
  }

  return (
    <nav ref={toolbar} className={styles.toolbar} aria-label="Drawing tools">
      <Group
        anchor={anchors.cursors}
        label={CURSOR_NAMES[prefs.cursor]}
        menuLabel="Cursors"
        pressed={tool === null}
        menuOpen={menu === 'cursors'}
        onClick={() => drawingStore.setTool(null)}
        onMenu={() => toggle('cursors')}
      >
        <CursorIcon />
      </Group>
      <Group
        anchor={anchors.lines}
        label={toolTitle(lineTool)}
        menuLabel="Trend line tools"
        pressed={drawingLine}
        menuOpen={menu === 'lines'}
        onClick={() => drawingStore.setTool(drawingLine ? null : lineTool)}
        onMenu={() => toggle('lines')}
      >
        <LineIcon />
      </Group>
      <Group
        anchor={anchors.fibs}
        label={toolTitle(fibTool)}
        menuLabel="Gann and Fibonacci tools"
        pressed={drawingFib}
        menuOpen={menu === 'fibs'}
        onClick={() => drawingStore.setTool(drawingFib ? null : fibTool)}
        onMenu={() => toggle('fibs')}
      >
        <FibIcon />
      </Group>
      <Group
        anchor={anchors.patterns}
        label={toolTitle(patternTool)}
        menuLabel="Patterns"
        pressed={drawingPattern}
        menuOpen={menu === 'patterns'}
        onClick={() => drawingStore.setTool(drawingPattern ? null : patternTool)}
        onMenu={() => toggle('patterns')}
      >
        <PatternIcon />
      </Group>
      <Group
        anchor={anchors.measurers}
        label={toolTitle(measurerTool)}
        menuLabel="Forecasting and measurement tools"
        pressed={drawingMeasurer}
        menuOpen={menu === 'measurers'}
        onClick={() => drawingStore.setTool(drawingMeasurer ? null : measurerTool)}
        onMenu={() => toggle('measurers')}
      >
        <MeasurerIcon />
      </Group>
      <Group
        anchor={anchors.shapes}
        label={toolTitle(shapeTool)}
        menuLabel="Geometric shapes"
        pressed={drawingShape}
        menuOpen={menu === 'shapes'}
        onClick={() => drawingStore.setTool(drawingShape ? null : shapeTool)}
        onMenu={() => toggle('shapes')}
      >
        <ShapeIcon />
      </Group>
      <Group
        anchor={anchors.annotation}
        label={toolTitle(annotationTool)}
        menuLabel="Annotation tools"
        pressed={drawingAnnotation}
        menuOpen={menu === 'annotation'}
        onClick={() => drawingStore.setTool(drawingAnnotation ? null : annotationTool)}
        onMenu={() => toggle('annotation')}
      >
        <AnnotationIcon />
      </Group>
      {/*
       * The Icons group: a smiley whatever was picked (TradingView's images of 2022 and 2025),
       * its button placing the last emoji or icon again, its tab opening the panel (D5d1).
       */}
      <Group
        anchor={anchors.icons}
        label={TOOL_NAMES[iconTool]}
        menuLabel="Icons"
        popup="dialog"
        pressed={drawingIcon}
        menuOpen={menu === 'icons'}
        onClick={() => drawingStore.setTool(drawingIcon ? null : iconTool)}
        onMenu={() => toggle('icons')}
      >
        <IconsGroupIcon />
      </Group>
      <span className={styles.separator} />
      {/*
       * Measure: its ruler lit while it's on and while measuring, a Shift+click's measurement
       * too, as TradingView's GIF of January 2025 shows it; clicked while lit, it lets the
       * measurement or itself go (D6a).
       */}
      <ToggleButton
        label="Measure"
        pressed={mode === 'measure' || measure === 'measuring'}
        lit
        onClick={() => {
          if (mode === 'measure') drawingStore.setMode(null);
          else if (measure === 'measuring') drawingStore.endMeasure();
          else drawingStore.setMode('measure');
        }}
      >
        <MeasureIcon />
      </ToggleButton>
      <ToggleButton
        label="Zoom In"
        pressed={mode === 'zoom'}
        lit
        onClick={() => drawingStore.setMode(mode === 'zoom' ? null : 'zoom')}
      >
        <ZoomIcon />
      </ToggleButton>
      {zoomSteps > 0 && (
        <ToggleButton label="Zoom Out" onClick={() => drawingStore.zoomOut()}>
          <ZoomIcon out />
        </ToggleButton>
      )}
      <span className={styles.separator} />
      <Group
        anchor={anchors.magnet}
        label={prefs.magnet === 'strong' ? 'Strong magnet' : 'Weak magnet'}
        menuLabel="Magnet"
        pressed={prefs.magnetOn}
        menuOpen={menu === 'magnet'}
        onClick={() => drawingStore.setPrefs({ magnetOn: !prefs.magnetOn })}
        onMenu={() => toggle('magnet')}
      >
        <MagnetIcon strong={prefs.magnet === 'strong'} />
      </Group>
      <ToggleButton
        label="Keep drawing"
        pressed={prefs.keepDrawing}
        onClick={() => drawingStore.setPrefs({ keepDrawing: !prefs.keepDrawing })}
      >
        <KeepDrawingIcon on={prefs.keepDrawing} />
      </ToggleButton>
      <ToggleButton
        label={prefs.lockAll ? 'Unlock all drawings' : 'Lock all drawings'}
        pressed={prefs.lockAll}
        onClick={() => drawingStore.setPrefs({ lockAll: !prefs.lockAll })}
      >
        <LockAllIcon locked={prefs.lockAll} />
      </ToggleButton>
      {/* Lit blue while on, as TradingView's (its Help Center GIF, November 2024). */}
      <Group
        anchor={anchors.hide}
        label={hideTitle(prefs)}
        menuLabel="Hide options"
        pressed={prefs.hideOn}
        lit
        menuOpen={menu === 'hide'}
        onClick={() => drawingStore.toggleHide()}
        onMenu={() => toggle('hide')}
      >
        <HideButtonIcon mode={prefs.hideMode} hidden={prefs.hideOn} />
      </Group>
      <span className={styles.separator} />
      <div ref={anchors.remove} className={styles.group}>
        <button
          type="button"
          className={styles.button}
          aria-label="Remove objects"
          title="Remove objects"
          aria-haspopup="menu"
          aria-expanded={menu === 'remove'}
          onClick={() => toggle('remove')}
        >
          <TrashIcon />
        </button>
      </div>
      <button
        type="button"
        className={styles.hide}
        aria-label="Hide drawings toolbar"
        title="Hide drawings toolbar"
        onClick={() => {
          close();
          drawingStore.setPrefs({ toolbarShown: false });
        }}
      >
        <GroupArrowIcon open />
      </button>
      {menu === 'cursors' && (
        <ToolMenu anchor={anchors.cursors} toolbar={toolbar} label="Cursors" onClose={close}>
          {CURSOR_ORDER.map((cursor) => {
            const Icon = CURSOR_ICONS[cursor];
            return (
              <MenuItem
                key={cursor}
                icon={<Icon />}
                name={CURSOR_NAMES[cursor]}
                checked={prefs.cursor === cursor}
                onSelect={() => {
                  close();
                  drawingStore.setPrefs({ cursor });
                }}
              />
            );
          })}
        </ToolMenu>
      )}
      {menu === 'lines' && (
        <ToolMenu anchor={anchors.lines} toolbar={toolbar} label="Trend line tools" onClose={close}>
          {sections(TREND_SECTIONS)}
        </ToolMenu>
      )}
      {menu === 'fibs' && (
        <ToolMenu
          anchor={anchors.fibs}
          toolbar={toolbar}
          label="Gann and Fibonacci tools"
          width="fibs"
          onClose={close}
        >
          {sections(FIB_SECTIONS)}
        </ToolMenu>
      )}
      {menu === 'patterns' && (
        <ToolMenu
          anchor={anchors.patterns}
          toolbar={toolbar}
          label="Patterns"
          width="patterns"
          onClose={close}
        >
          {sections(PATTERN_SECTIONS)}
        </ToolMenu>
      )}
      {menu === 'measurers' && (
        <ToolMenu
          anchor={anchors.measurers}
          toolbar={toolbar}
          label="Forecasting and measurement tools"
          width="forecasting"
          onClose={close}
        >
          {sections(FORECAST_SECTIONS)}
        </ToolMenu>
      )}
      {menu === 'shapes' && (
        <ToolMenu
          anchor={anchors.shapes}
          toolbar={toolbar}
          label="Geometric shapes"
          width="shapes"
          onClose={close}
        >
          {sections(SHAPE_SECTIONS)}
        </ToolMenu>
      )}
      {menu === 'annotation' && (
        <ToolMenu
          anchor={anchors.annotation}
          toolbar={toolbar}
          label="Annotation tools"
          width="annotation"
          onClose={close}
        >
          {sections(ANNOTATION_SECTIONS)}
        </ToolMenu>
      )}
      {menu === 'icons' && (
        <ToolMenu
          anchor={anchors.icons}
          toolbar={toolbar}
          label="Icons"
          role="dialog"
          width="icons"
          focusOnShow={'[data-index][tabindex="0"]'}
          onClose={close}
        >
          <IconsPanel onClose={close} />
        </ToolMenu>
      )}
      {menu === 'magnet' && (
        <ToolMenu anchor={anchors.magnet} toolbar={toolbar} label="Magnet" onClose={close}>
          {(['weak', 'strong'] as const).map((magnet) => (
            <MenuItem
              key={magnet}
              icon={<MagnetIcon strong={magnet === 'strong'} />}
              name={magnet === 'strong' ? 'Strong magnet' : 'Weak magnet'}
              checked={prefs.magnetOn && prefs.magnet === magnet}
              onSelect={() => {
                close();
                drawingStore.setPrefs({ magnet, magnetOn: true });
              }}
            />
          ))}
        </ToolMenu>
      )}
      {menu === 'hide' && (
        <ToolMenu
          anchor={anchors.hide}
          toolbar={toolbar}
          label="Hide options"
          width="narrow"
          onClose={close}
        >
          {HIDE_MODES.map((mode) => (
            <button
              key={mode}
              type="button"
              role="menuitem"
              className={`${styles.item} ${styles.plain}`}
              onClick={() => {
                close();
                drawingStore.hide(mode);
              }}
            >
              <span className={styles.itemName}>{HIDE_NAMES[mode]}</span>
            </button>
          ))}
        </ToolMenu>
      )}
      {menu === 'remove' && (
        <RemoveMenu
          anchor={anchors.remove}
          toolbar={toolbar}
          drawings={drawingStore.removable().length}
          indicators={indicatorCount}
          removeLocked={prefs.removeLocked}
          onClose={close}
        />
      )}
    </nav>
  );
}

/** "1 drawing", "2 drawings": a count as the Remove menu writes it. */
const counted = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

/**
 * Remove objects' menu, as TradingView's (its Help Center, How can I remove all drawings &
 * indicators from the chart?, and its image): "Remove N drawings", "Remove N indicators", "Remove
 * N drawings & N indicators", then the "Always remove locked drawings" switch, off at first. The
 * drawings counted are those that would go: locked ones only with the switch on, none while Lock
 * all is on (D3c). What's removed comes back with undo, the indicators too (§4.52).
 */
function RemoveMenu({
  anchor,
  toolbar,
  drawings,
  indicators,
  removeLocked,
  onClose,
}: {
  anchor: RefObject<HTMLDivElement | null>;
  toolbar: RefObject<HTMLElement | null>;
  drawings: number;
  indicators: number;
  removeLocked: boolean;
  onClose(): void;
}) {
  const item = (name: string, disabled: boolean, remove: () => void) => (
    <button
      type="button"
      role="menuitem"
      className={`${styles.item} ${styles.plain}`}
      disabled={disabled}
      onClick={() => {
        onClose();
        remove();
      }}
    >
      <span className={styles.itemName}>{name}</span>
    </button>
  );
  return (
    <ToolMenu
      anchor={anchor}
      toolbar={toolbar}
      label="Remove objects"
      width="wide"
      onClose={onClose}
    >
      {item(`Remove ${counted(drawings, 'drawing')}`, drawings === 0, () =>
        drawingStore.removeAll(),
      )}
      {item(`Remove ${counted(indicators, 'indicator')}`, indicators === 0, () =>
        drawingStore.removeIndicators(indicatorStore.get().list.map(({ id }) => id)),
      )}
      {item(
        `Remove ${counted(drawings, 'drawing')} & ${counted(indicators, 'indicator')}`,
        drawings === 0 && indicators === 0,
        () => drawingStore.removeEverything(),
      )}
      <hr className={styles.divider} />
      <button
        type="button"
        role="menuitemcheckbox"
        aria-checked={removeLocked}
        className={`${styles.item} ${styles.plain}`}
        // A switch: the menu stays open (ours, provisional §11).
        onClick={() => drawingStore.setPrefs({ removeLocked: !removeLocked })}
      >
        <span className={styles.itemName}>Always remove locked drawings</span>
        <span className={styles.switch} data-on={removeLocked || undefined} aria-hidden />
      </button>
    </ToolMenu>
  );
}

/** A group's button, with the tab that opens its menu. */
function Group({
  anchor,
  label,
  menuLabel,
  pressed,
  lit = false,
  popup = 'menu',
  menuOpen,
  onClick,
  onMenu,
  children,
}: {
  anchor: RefObject<HTMLDivElement | null>;
  label: string;
  menuLabel: string;
  pressed: boolean;
  /** Pressed, it lights up in the accent blue rather than gray (the Hide button). */
  lit?: boolean;
  /** What its tab opens: a menu, or the Icons panel, a dialog (D5d1). */
  popup?: 'menu' | 'dialog';
  menuOpen: boolean;
  onClick(): void;
  onMenu(): void;
  children: ReactNode;
}) {
  return (
    <div ref={anchor} className={styles.group}>
      <button
        type="button"
        className={styles.button}
        aria-label={label}
        title={label}
        aria-pressed={pressed}
        data-lit={lit || undefined}
        onClick={onClick}
      >
        {children}
      </button>
      <button
        type="button"
        className={styles.tab}
        aria-label={menuLabel}
        title={menuLabel}
        aria-haspopup={popup}
        aria-expanded={menuOpen}
        onClick={onMenu}
      >
        <GroupArrowIcon open={menuOpen} />
      </button>
    </div>
  );
}

function ToggleButton({
  label,
  pressed,
  lit,
  onClick,
  children,
}: {
  label: string;
  /** On or off; a button that's neither (Zoom Out) leaves it out. */
  pressed?: boolean;
  /** On, its icon in TradingView's blue rather than on the chosen tool's grey (D6a). */
  lit?: boolean;
  onClick(): void;
  children: ReactNode;
}) {
  return (
    <div className={styles.group}>
      <button
        type="button"
        className={styles.button}
        aria-label={label}
        title={label}
        aria-pressed={pressed}
        data-blue={lit || undefined}
        onClick={onClick}
      >
        {children}
      </button>
    </div>
  );
}

/**
 * A toolbar menu beside the column, its top 8 px above its button's (the screenshot's), kept on
 * screen; a press outside it or Escape closes it.
 */
function ToolMenu({
  anchor,
  toolbar,
  label,
  role = 'menu',
  width,
  focusOnShow,
  onClose,
  children,
}: {
  anchor: RefObject<HTMLDivElement | null>;
  toolbar: RefObject<HTMLElement | null>;
  label: string;
  /** A menu, or the Icons panel, whose tabs and lists make it a dialog that doesn't block. */
  role?: 'menu' | 'dialog';
  /**
   * Remove objects' menu is wider, for its switch's row; the Hide menu narrower, its words
   * alone (TradingView's, measured); the Icons panel its own (D5d1). The trend line tools'
   * menu has none.
   */
  width?:
    | 'wide'
    | 'narrow'
    | 'fibs'
    | 'patterns'
    | 'forecasting'
    | 'shapes'
    | 'annotation'
    | 'icons';
  /**
   * What takes the keys once it's shown: the Icons panel's first emoji or icon (D5d1). A menu's
   * own focus, below, runs while it's still hidden and doesn't take (docs/SPEC.md §11).
   */
  focusOnShow?: string;
  onClose(): void;
  children: ReactNode;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    const button = anchor.current?.getBoundingClientRect();
    const column = toolbar.current?.getBoundingClientRect();
    const height = menu.current?.offsetHeight ?? 0;
    if (!button || !column) return;
    const top = Math.max(4, Math.min(button.top - 8, window.innerHeight - height - 4));
    setPosition({ left: column.right + 1.5, top });
  }, [anchor, toolbar]);

  useEffect(() => {
    menu.current?.querySelector<HTMLElement>('[aria-checked="true"], button')?.focus();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menu.current?.contains(target) || anchor.current?.contains(target)) return;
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
  }, [anchor]);

  useEffect(() => {
    if (position && focusOnShow) menu.current?.querySelector<HTMLElement>(focusOnShow)?.focus();
  }, [position, focusOnShow]);

  const style = position ? { left: position.left, top: position.top } : { visibility: 'hidden' };
  return createPortal(
    role === 'dialog' ? (
      <div
        ref={menu}
        className={styles.menu}
        role="dialog"
        aria-label={label}
        data-width={width}
        style={style as CSSProperties}
      >
        {children}
      </div>
    ) : (
      <div
        ref={menu}
        className={styles.menu}
        role="menu"
        aria-label={label}
        data-width={width}
        style={style as CSSProperties}
      >
        {children}
      </div>
    ),
    document.body,
  );
}

function MenuItem({
  icon,
  name,
  shortcut,
  checked,
  disabled = false,
  favorite = false,
  onFavorite,
  onSelect,
}: {
  icon: ReactNode;
  name: string;
  shortcut?: string | undefined;
  checked?: boolean;
  disabled?: boolean;
  /** A drawing tool's: starred, on the favorites toolbar (D3b). */
  favorite?: boolean;
  /** Its star: on or off (a drawing tool's row has one). */
  onFavorite?: () => void;
  onSelect(): void;
}) {
  const item = (
    <button
      type="button"
      className={styles.item}
      {...(checked === undefined
        ? { role: 'menuitem' }
        : { role: 'menuitemradio', 'aria-checked': checked })}
      disabled={disabled}
      onClick={onSelect}
    >
      <span className={styles.itemIcon}>{icon}</span>
      <span className={styles.itemName}>{name}</span>
      {shortcut && <span className={styles.itemKey}>{shortcut}</span>}
    </button>
  );
  if (!onFavorite) return item;
  const title = favorite ? 'Remove from favorites' : 'Add to favorites';
  return (
    <div className={styles.row} data-favorite={favorite}>
      {item}
      <button
        type="button"
        className={styles.star}
        aria-pressed={favorite}
        aria-label={favorite ? `Remove ${name} from favorites` : `Add ${name} to favorites`}
        title={title}
        onClick={onFavorite}
      >
        <StarIcon filled={favorite} />
      </button>
    </div>
  );
}

/** The undo and redo buttons' tooltips. */
export const undoTitle = () => `Undo (${commandShortcut('Z')})`;
export const redoTitle = () => `Redo (${isMac() ? commandShortcut('Z', true) : 'Ctrl+Y'})`;
