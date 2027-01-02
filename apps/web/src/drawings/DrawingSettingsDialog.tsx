import { type ChartController, gannRatio, gannRatioText } from '@tradingnerd/chart';
import {
  applyDrawingStyle,
  type DisplacementAxis,
  type Drawing,
  type DrawingFill,
  type DrawingLevel,
  type DrawingLine,
  type DrawingLineStyle,
  type DrawingPoint,
  type DrawingStyle,
  type DrawingText,
  type DrawingTool,
  defaultDrawingStyle,
  displayName,
  drawingName,
  ELLIOTT_DEGREE_NAMES,
  ELLIOTT_DEGREES,
  type ElliottDegree,
  type FibSettings,
  FORECAST_COLOR_NAMES,
  FORECAST_COLORS,
  GANN_ARCS,
  GANN_FANS,
  type GannLine,
  type GannSettings,
  type GhostSettings,
  gannName,
  groupPath,
  H_ALIGNS,
  type HAlign,
  isCycleTool,
  isElliottTool,
  isFibPriceTool,
  isFibRoundTool,
  isFibTimeTool,
  isFibTool,
  isGannSquareTool,
  isGeometricTool,
  isLineTool,
  isMeasurerTool,
  isNoteTool,
  isPatternTool,
  isPitchforkTool,
  isPositionTool,
  isProfileTool,
  isVolumeTool,
  type LineEnd,
  levelName,
  MAX_DEVIATION,
  MAX_DRAWING_NAME,
  MAX_DRAWING_TEXT,
  MAX_GHOST_AVERAGE,
  MAX_GHOST_VARIANCE,
  MAX_LEVEL_COEFF,
  MAX_ROW_SIZE,
  MAX_VWAP_MULTIPLIER,
  MIN_GHOST_AVERAGE,
  MIN_ROW_SIZE,
  PATTERN_MODE_NAMES,
  PATTERN_MODES,
  type PatternMode,
  type PatternSettings,
  PITCHFORK_KIND_NAMES,
  PITCHFORK_TOOLS,
  POSITION_STAT_NAMES,
  POSITION_STATS,
  type PositionSettings,
  PRICE_SOURCES,
  PROFILE_PLACEMENT_NAMES,
  PROFILE_PLACEMENTS,
  PROFILE_VOLUME_NAMES,
  PROFILE_VOLUMES,
  type PriceSource,
  type ProfilePlacement,
  type ProfileSettings,
  type ProfileTool,
  type ProfileVolume,
  parseDisplacement,
  type RegressionSettings,
  ROWS_LAYOUT_NAMES,
  ROWS_LAYOUTS,
  type RowsLayout,
  recolorDrawing,
  renameGroup,
  SIGNPOST_POSITION,
  settledPoints,
  TEXT_ORIENTATIONS,
  type TextOrientation,
  TOOL_OPTIONS,
  V_ALIGNS,
  type VAlign,
  VISIBILITY_LIMITS,
  VISIBILITY_UNITS,
  type VisibilityUnit,
  VWAP_BAND_MODE_NAMES,
  VWAP_BAND_MODES,
  VWAP_MULTIPLIER_STEP,
  type VwapBand,
  type VwapBandMode,
  type VwapSettings,
  withDrawingStyle,
} from '@tradingnerd/core';
import { Fragment, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useChartSettings } from '../chart/chartSettings';
import { Dropdown } from '../chart/Dropdown';
import frame from '../indicators/IndicatorSettingsDialog.module.css';
import { CloseIcon } from '../toolbar/icons';
import { PopupMenu } from '../watchlist/PopupMenu';
import { ColorField } from './ColorEditor';
import { joinColor, splitColor } from './color';
import styles from './Drawings.module.css';
import { drawingStore, useDrawings } from './drawingStore';
import { EmojiField } from './IconsPanel';
import { ImageStyle, TransparencySlider } from './ImageDialog';
import { RenameIcon } from './icons';
import {
  LevelsLineField,
  LineEndField,
  MEASURER_STATS,
  STATS,
  StatsField,
  ThicknessField,
} from './LineFields';
import { groupLabel } from './objectTreeModel';
import { PositionInputs } from './PositionInputs';
import {
  displaceDrawings,
  lineColors,
  severalStyle,
  withFill,
  withLine,
  withLineColor,
  withTextColor,
} from './severalStyle';
import { APPLY_DEFAULTS, templateDialogs, templateEntries } from './TemplateMenu';
import { useTemplates } from './templateStore';
import { FIB_SIZES, textSizeChoices } from './textSizes';

type Tab = 'inputs' | 'style' | 'text' | 'coordinates' | 'visibility';

const ALIGN_H_NAMES: Record<HAlign, string> = { left: 'Left', center: 'Center', right: 'Right' };
const ALIGN_V_NAMES: Record<VAlign, string> = { top: 'Top', middle: 'Middle', bottom: 'Bottom' };
/**
 * A vertical line's Text orientation, as TradingView names it: Horizontal, then Vertical (its
 * blog's GIF of 16 April 2020; its image of 19 September 2025 shows Vertical chosen).
 */
const ORIENTATION_NAMES: Record<TextOrientation, string> = {
  horizontal: 'Horizontal',
  vertical: 'Vertical',
};
/** A channel's text sits over it, inside it or under it (TradingView's blog, 21 August 2023). */
const CHANNEL_V_NAMES: Record<VAlign, string> = { top: 'Top', middle: 'Inside', bottom: 'Bottom' };
/**
 * A line's text alignment as TradingView names it: "Top" puts the text above the line, as a line
 * keeps it with its text's bottom on the line ('bottom'), "Bottom" below it ('top'; its images of
 * a trend line's and a horizontal line's Text tabs, September 2025, and of typing on them: a new
 * trend line's text above it, "Top"; D4c). Only the names: a drawing's text stays where it is.
 */
const LINE_V_NAMES: Record<VAlign, string> = { bottom: 'Top', middle: 'Middle', top: 'Bottom' };
/** The order a line's vertical alignments are listed in: Top, Middle, Bottom as named. */
const LINE_V_ORDER: readonly VAlign[] = ['bottom', 'middle', 'top'];
/** The Extend drop-down: the line tools', Flat top/bottom's and Disjoint channel's, a shape's. */
const EXTENDS = ['none', 'left', 'right', 'both'] as const;
const EXTEND_NAMES: Record<(typeof EXTENDS)[number], string> = {
  none: "Don't extend",
  left: 'Extend left',
  right: 'Extend right',
  both: 'Extend both',
};
/** The pitchforks' Style drop-down, switching one into another (Help Center, each pitchfork). */
const PITCHFORK_NAMES = PITCHFORK_KIND_NAMES;

/**
 * The Text tabs with "Text" before the text's look: a Note's and a Comment's (TradingView's
 * images of them, 2025 and 2024; D5b).
 */
const TEXT_NAMED: ReadonlySet<DrawingTool> = new Set<DrawingTool>(['note', 'comment']);
/**
 * The Text tabs whose text area is the tall one, the dialog's main field: a Text's (172 px in
 * TradingView's image of it, 2025, measured at 2.5 device px a CSS px; D5a), a Note's and a
 * Callout's (170 px in theirs, 2025, at 2.5 and 1.25), a Pin's and a Signpost's (their Text
 * tabs aren't seen: as the Text's, provisional §11; D5c); 8 rows of 20 px here, 174 px. The
 * others' are 4 rows, 94 px (a Comment's 99 px in its image of 2024, at 1.25).
 */
const TALL_TEXT: ReadonlySet<DrawingTool> = new Set<DrawingTool>([
  'text',
  'note',
  'pin',
  'callout',
  'signpost',
]);

const UNIT_NAMES: Record<VisibilityUnit, string> = {
  ticks: 'Ticks',
  seconds: 'Seconds',
  minutes: 'Minutes',
  hours: 'Hours',
  days: 'Days',
  weeks: 'Weeks',
  months: 'Months',
  ranges: 'Ranges',
};

/**
 * A drawing's settings (TradingView's dialog: Style, Text, Coordinates, Visibility; Help Center,
 * Trendline drawing tool). Changes show on the chart at once; Ok keeps them as one undo step,
 * Cancel, Escape and ✕ put the drawing back. Template, at the bottom left (D3b), saves the style
 * shown as a template, or shows a template or the tool's defaults, kept on Ok as the rest is. The
 * rows each tool has, and the look, are provisional until measured from screenshots
 * (docs/SPEC.md §11).
 */
export function DrawingSettingsDialog({
  id,
  chart,
  onClose,
}: {
  id: string;
  chart: ChartController | null;
  onClose(): void;
}) {
  const titleId = useId();
  const { drawings } = useDrawings();
  const { logScale } = useChartSettings();
  const drawing = drawings.find((item) => item.id === id);
  const [before] = useState(() => drawingStore.get().drawings);
  // It opens on its first tab: a regression trend on its Inputs, as TradingView's studies do
  // (provisional, §11), and a position (its images of February 2026; D9a), a Ghost feed (D9b), an
  // Anchored VWAP and a volume profile (D9c) on their own; a Text on its Text tab, having no Style
  // (TradingView's image of it, 2025; D5a); an emoji on its Coordinates, having neither (D5d1).
  const [tab, setTab] = useState<Tab>(() =>
    drawing ? (tabsOf(drawing.tool)[0]?.tab ?? 'visibility') : 'style',
  );
  const dialog = useRef<HTMLDivElement>(null);
  const templates = useTemplates();
  /** The Template menu, open at this place in the window. */
  const [templateAt, setTemplateAt] = useState<{ x: number; y: number } | null>(null);
  const templateButton = useRef<HTMLButtonElement>(null);
  /** Escape is the Template menu's, or its question's, while either is open. */
  const templateOpen = useRef(false);
  templateOpen.current = templateAt !== null;

  const cancel = () => {
    drawingStore.finishPreview(before, false);
    onClose();
  };
  const ok = () => {
    drawingStore.finishPreview(before, true);
    onClose();
  };
  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;

  useEffect(() => {
    // Opened on its Text tab, the text is ready to type over, selected (TradingView's image of a
    // Text's dialog, 2025, and its GIF of a circle's, November 2024; D5a), as a position's
    // Account size is (its image of February 2026; D9a); else the tab.
    const area = dialog.current?.querySelector<HTMLTextAreaElement | HTMLInputElement>(
      '[role="tabpanel"] textarea, [role="tabpanel"] input[data-first]',
    );
    if (area) {
      area.focus();
      area.select();
    } else {
      dialog.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (templateOpen.current || templateDialogs.get() !== null) return;
      event.preventDefault();
      cancelRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  // Removed meanwhile (undo, another tab): nothing left to set.
  useEffect(() => {
    if (!drawing) onClose();
  }, [drawing, onClose]);

  if (!drawing) return null;
  const options = TOOL_OPTIONS[drawing.tool];
  const set = (next: Drawing) => drawingStore.preview(next);
  // A Bars pattern's second point goes with its Mode, Mirrored and Flipped (D9b).
  const setStyle = (change: Partial<DrawingStyle>) =>
    set(withDrawingStyle(drawing, { ...drawing.style, ...change }, logScale));
  const tabs = tabsOf(drawing.tool);

  return createPortal(
    <div className={frame.backdrop}>
      <div
        ref={dialog}
        className={frame.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className={frame.header}>
          {isProfileTool(drawing.tool) ? (
            <h2 id={titleId} className={frame.title}>
              {PROFILE_TITLES[drawing.tool]}
            </h2>
          ) : (
            <DrawingTitle
              id={titleId}
              name={displayName(drawing)}
              onRename={(name) => set({ ...drawing, name: drawingName(name) })}
            />
          )}
          <button type="button" className={frame.close} aria-label="Close" onClick={cancel}>
            <CloseIcon />
          </button>
        </header>
        <div className={frame.tabs} role="tablist" aria-label="Settings">
          {tabs.map((item) => (
            <button
              key={item.tab}
              type="button"
              role="tab"
              className={frame.tab}
              aria-selected={tab === item.tab}
              onClick={() => setTab(item.tab)}
            >
              {item.name}
            </button>
          ))}
        </div>
        <div className={frame.content} role="tabpanel">
          {tab === 'inputs' && isPositionTool(drawing.tool) && (
            <PositionInputs drawing={drawing} chart={chart} onDrawing={set} />
          )}
          {tab === 'inputs' && drawing.tool === 'ghost-feed' && (
            <GhostInputs
              ghost={drawing.style.ghost}
              onGhost={(change) => setStyle({ ghost: { ...drawing.style.ghost, ...change } })}
            />
          )}
          {tab === 'inputs' && drawing.style.vwap && (
            <VwapInputs vwap={drawing.style.vwap} onVwap={(vwap) => setStyle({ vwap })} />
          )}
          {tab === 'inputs' && drawing.style.profile && (
            <ProfileInputs
              tool={drawing.tool}
              profile={drawing.style.profile}
              onProfile={(profile) => setStyle({ profile })}
            />
          )}
          {tab === 'inputs' && options.regression && (
            <InputsTab
              settings={drawing.style.regression}
              onSettings={(change) =>
                setStyle({ regression: { ...drawing.style.regression, ...change } })
              }
            />
          )}
          {tab === 'style' && (
            <StyleTab drawing={drawing} chart={chart} onStyle={setStyle} onDrawing={set} />
          )}
          {tab === 'text' && (
            <TextTab
              text={drawing.style.text}
              names={verticalNamesOf(drawing)}
              label={TEXT_NAMED.has(drawing.tool) ? 'Text' : undefined}
              emphasis={drawing.tool !== 'comment'}
              rows={TALL_TEXT.has(drawing.tool) ? 8 : 4}
              orientation={drawing.tool === 'vertical-line'}
              colored={options.textColor}
              onText={(text) => setStyle({ text: { ...drawing.style.text, ...text } })}
            >
              <TextBoxRows drawing={drawing} onStyle={setStyle} />
            </TextTab>
          )}
          {tab === 'coordinates' && <CoordinatesTab drawing={drawing} chart={chart} onSet={set} />}
          {tab === 'visibility' && (
            <VisibilityTab
              drawing={drawing}
              onSet={(visibility) => set({ ...drawing, visibility })}
            />
          )}
        </div>
        <footer className={frame.footer}>
          <button
            ref={templateButton}
            type="button"
            className={frame.secondary}
            aria-haspopup="menu"
            aria-expanded={templateAt !== null}
            onClick={(event) => {
              if (templateAt) {
                setTemplateAt(null);
                return;
              }
              const at = event.currentTarget.getBoundingClientRect();
              setTemplateAt({ x: Math.round(at.left), y: Math.round(at.bottom + 4) });
            }}
          >
            Template
          </button>
          <span style={{ marginRight: 'auto' }} />
          <button type="button" className={frame.secondary} onClick={cancel}>
            Cancel
          </button>
          <button type="button" className={frame.primary} onClick={ok}>
            Ok
          </button>
        </footer>
        {templateAt && (
          <PopupMenu
            x={templateAt.x}
            y={templateAt.y}
            label="Template"
            anchor={templateButton.current}
            layer={TEMPLATE_MENU_LAYER}
            items={templateEntries({
              tool: drawing.tool,
              state: templates,
              style: () => drawing.style,
              onApply: (style) => set(applyDrawingStyle(drawing, style, logScale)),
              dialog: true,
            })}
            onClose={() => setTemplateAt(null)}
          />
        )}
      </div>
    </div>,
    document.body,
  );
}

/** A tool's tabs in its dialog, in TradingView's order. */
function tabsOf(tool: DrawingTool): { tab: Tab; name: string }[] {
  const options = TOOL_OPTIONS[tool];
  return [
    ...(options.regression || isPositionTool(tool) || tool === 'ghost-feed' || isVolumeTool(tool)
      ? [{ tab: 'inputs' as const, name: 'Inputs' }]
      : []),
    // A Text's whole look is on its Text tab (TradingView's image of its dialog, 2025; D5a); an
    // emoji has none to set (D5d1).
    ...(options.styleTab ? [{ tab: 'style' as const, name: 'Style' }] : []),
    ...(options.text ? [{ tab: 'text' as const, name: 'Text' }] : []),
    // A rotated rectangle's, an ellipse's and an arc's dialogs have none (TradingView's, D4a).
    ...(options.coordinates ? [{ tab: 'coordinates' as const, name: 'Coordinates' }] : []),
    { tab: 'visibility', name: 'Visibility' },
  ];
}

/**
 * A volume profile's dialog is headed by its indicator's short name, with no pencil beside it (its
 * Help Center's images of 2025, a video's still of 2026; D9c).
 */
const PROFILE_TITLES: Record<ProfileTool, string> = {
  'fixed-range-profile': 'FRVP',
  'anchored-profile': 'AVP',
};

/** The Template menu over the dialogs (their z-index is 200). */
const TEMPLATE_MENU_LAYER = 210;

/**
 * The dialog's title: the drawing's name, its tool's until it's given one, and a pencil that
 * edits it in place (TradingView's blog, 5 February 2020: "the new name will be displayed in the
 * drawing settings dialog"; its Help Center's image of a group's settings shows the pencil). Enter
 * or leaving the field keeps the name for Ok, as the dialog's other changes are; Escape doesn't.
 */
function DrawingTitle({
  id,
  name,
  onRename,
}: {
  id: string;
  name: string;
  onRename(name: string): void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const editing = draft !== null;
  useEffect(() => {
    if (!editing) return;
    field.current?.focus();
    field.current?.select();
  }, [editing]);
  const keep = () => {
    if (draft === null) return;
    setDraft(null);
    onRename(draft);
  };
  return (
    <div className={styles.titleRow}>
      <h2 id={id} className={frame.title}>
        {draft === null ? (
          name
        ) : (
          <input
            ref={field}
            className={styles.titleField}
            aria-label="Name"
            value={draft}
            maxLength={MAX_DRAWING_NAME}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                keep();
              } else if (event.key === 'Escape') {
                // The field's, not the dialog's Cancel.
                event.preventDefault();
                setDraft(null);
              }
            }}
            onBlur={keep}
          />
        )}
      </h2>
      {draft === null && (
        <button
          type="button"
          className={styles.titleRename}
          aria-label="Rename"
          title="Rename"
          onClick={() => setDraft(name)}
        >
          <RenameIcon />
        </button>
      )}
    </div>
  );
}

/**
 * Settings with several drawings selected, or a group's (docs/SPEC.md §5.27, D3a, D3c2), as
 * TradingView's Help Center and blog images show them (43000660419's GIFs, November 2024;
 * 43000682552's image, 2022): titled "Selected Drawings", or the group's name with the pencil that
 * renames it; tabs Style (Line, Background, Text, a rainbow where they differ), Displacement
 * (price and bar expressions) and Visibility (set for every one, starting from the first's); the
 * Template button's menu without "Save…" (one tool's templates, or "Apply defaults" alone for
 * several tools: provisional §11). Changes show at once; Ok keeps them as one undo step, Cancel,
 * Escape and ✕ put them back.
 */
export function SelectedDrawingsDialog({
  ids,
  group,
  chart,
  onClose,
}: {
  ids: readonly string[];
  /** A group's settings: its id. */
  group: string | null;
  chart: ChartController | null;
  onClose(): void;
}) {
  const titleId = useId();
  const { drawings } = useDrawings();
  const { logScale } = useChartSettings();
  const chosen = drawings.filter((item) => ids.includes(item.id));
  const [before] = useState(() => drawingStore.get().drawings);
  const [tab, setTab] = useState<'style' | 'displacement' | 'visibility'>('style');
  const [shift, setShift] = useState<Record<DisplacementAxis, Expression>>({
    price: { text: '', applied: true },
    bar: { text: '', applied: true },
  });
  const dialog = useRef<HTMLDivElement>(null);
  const templates = useTemplates();
  const [templateAt, setTemplateAt] = useState<{ x: number; y: number } | null>(null);
  const templateButton = useRef<HTMLButtonElement>(null);
  const templateOpen = useRef(false);
  templateOpen.current = templateAt !== null;

  const set = (next: readonly Drawing[]) => drawingStore.previewMany(next);
  /** An expression typed in Displacement, on every drawing: true when it was one. */
  const displaceBy = (axis: DisplacementAxis, text: string): boolean => {
    const by = parseDisplacement(text, axis);
    if (!by) return false;
    const current = drawingStore.get().drawings.filter((item) => ids.includes(item.id));
    set(displaceDrawings(current, axis, by, chart));
    return true;
  };

  const cancel = () => {
    drawingStore.finishPreview(before, false);
    onClose();
  };
  const ok = () => {
    // An expression typed and not yet applied with Enter is applied as Ok keeps the rest.
    for (const axis of ['price', 'bar'] as const) {
      if (!shift[axis].applied) displaceBy(axis, shift[axis].text);
    }
    drawingStore.finishPreview(before, true);
    onClose();
  };
  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;

  useEffect(() => {
    dialog.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (templateOpen.current) return;
      event.preventDefault();
      cancelRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  // Every one removed meanwhile (undo, another tab): nothing left to set.
  useEffect(() => {
    if (chosen.length === 0) onClose();
  }, [chosen.length, onClose]);

  const first = chosen[0];
  if (!first) return null;
  const groupName = group ? (groupPath(chosen, group)?.at(-1)?.name ?? '') : null;
  const oneTool = chosen.every((item) => item.tool === first.tool);
  const templateItems = oneTool
    ? templateEntries({
        tool: first.tool,
        state: templates,
        style: () => first.style,
        onApply: (style) => set(chosen.map((item) => applyDrawingStyle(item, style, logScale))),
        several: chosen.length > 1,
        dialog: true,
      })
    : [
        {
          label: APPLY_DEFAULTS,
          onSelect: () =>
            set(
              chosen.map((item) =>
                applyDrawingStyle(item, defaultDrawingStyle(item.tool), logScale),
              ),
            ),
        },
      ];
  const tabs = [
    { tab: 'style', name: 'Style' },
    { tab: 'displacement', name: 'Displacement' },
    { tab: 'visibility', name: 'Visibility' },
  ] as const;
  return createPortal(
    <div className={frame.backdrop}>
      <div
        ref={dialog}
        className={frame.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className={frame.header}>
          {group && groupName !== null ? (
            <DrawingTitle
              id={titleId}
              name={groupLabel(groupName)}
              onRename={(name) => {
                const renamed = renameGroup(drawingStore.get().drawings, group, name);
                set(renamed.filter((item) => item.groups.some((g) => g.id === group)));
              }}
            />
          ) : (
            <h2 id={titleId} className={frame.title}>
              Selected Drawings
            </h2>
          )}
          <button type="button" className={frame.close} aria-label="Close" onClick={cancel}>
            <CloseIcon />
          </button>
        </header>
        <div className={frame.tabs} role="tablist" aria-label="Settings">
          {tabs.map((item) => (
            <button
              key={item.tab}
              type="button"
              role="tab"
              className={frame.tab}
              aria-selected={tab === item.tab}
              onClick={() => setTab(item.tab)}
            >
              {item.name}
            </button>
          ))}
        </div>
        <div className={frame.content} role="tabpanel">
          {tab === 'style' && <SeveralStyleTab chosen={chosen} onChange={set} />}
          {tab === 'displacement' && (
            <DisplacementTab
              shift={shift}
              onShift={(axis, text) =>
                setShift((now) => ({ ...now, [axis]: { text, applied: text.trim() === '' } }))
              }
              onApply={(axis) => {
                if (!displaceBy(axis, shift[axis].text)) return false;
                setShift((now) => ({ ...now, [axis]: { ...now[axis], applied: true } }));
                return true;
              }}
            />
          )}
          {tab === 'visibility' && (
            <VisibilityTab
              drawing={first}
              onSet={(visibility) => set(chosen.map((item) => ({ ...item, visibility })))}
            />
          )}
        </div>
        <footer className={frame.footer}>
          <button
            ref={templateButton}
            type="button"
            className={frame.secondary}
            aria-haspopup="menu"
            aria-expanded={templateAt !== null}
            onClick={(event) => {
              if (templateAt) {
                setTemplateAt(null);
                return;
              }
              const at = event.currentTarget.getBoundingClientRect();
              setTemplateAt({ x: Math.round(at.left), y: Math.round(at.bottom + 4) });
            }}
          >
            Template
          </button>
          <span style={{ marginRight: 'auto' }} />
          <button type="button" className={frame.secondary} onClick={cancel}>
            Cancel
          </button>
          <button type="button" className={frame.primary} onClick={ok}>
            Ok
          </button>
        </footer>
        {templateAt && (
          <PopupMenu
            x={templateAt.x}
            y={templateAt.y}
            label="Template"
            anchor={templateButton.current}
            layer={TEMPLATE_MENU_LAYER}
            items={templateItems}
            onClose={() => setTemplateAt(null)}
          />
        )}
      </div>
    </div>,
    document.body,
  );
}

/** An expression typed in Displacement, and whether it's been applied since it was typed. */
interface Expression {
  text: string;
  applied: boolean;
}

/**
 * Several drawings' Style: Line, Background and Text, each when any of them has one, a value they
 * differ in shown as a rainbow (see severalStyle.ts).
 */
function SeveralStyleTab({
  chosen,
  onChange,
}: {
  chosen: readonly Drawing[];
  onChange(drawings: readonly Drawing[]): void;
}) {
  const look = severalStyle(chosen);
  return (
    <>
      {look.line && (
        <div className={frame.row}>
          <span className={frame.label}>Line</span>
          <ColorField
            label="Line"
            color={look.line.color.value}
            mixed={look.line.color.mixed}
            onChange={(color) => onChange(withLineColor(chosen, color))}
            line={
              look.line.width
                ? {
                    width: look.line.width.value,
                    lineStyle: look.line.lineStyle?.value ?? 'solid',
                    onWidth: (width) => onChange(withLine(chosen, { width })),
                    // The style of those whose line has one; none for circles alone (item 292).
                    ...(look.line.lineStyle
                      ? {
                          onStyle: (lineStyle: DrawingLineStyle) =>
                            onChange(withLine(chosen, { lineStyle })),
                        }
                      : {}),
                  }
                : undefined
            }
          />
        </div>
      )}
      {look.fill && (
        <CheckRow
          label="Background"
          checked={look.fill.on.value || look.fill.on.mixed}
          mixed={look.fill.on.mixed}
          onChecked={(on) => onChange(withFill(chosen, { on }))}
        >
          <ColorField
            label="Background"
            color={look.fill.color.value}
            mixed={look.fill.color.mixed}
            onChange={(color) => onChange(withFill(chosen, { color }))}
          />
        </CheckRow>
      )}
      {look.text && (
        <Row label="Text">
          <ColorField
            label="Text"
            color={look.text.value}
            mixed={look.text.mixed}
            onChange={(color) => onChange(withTextColor(chosen, color))}
          />
        </Row>
      )}
    </>
  );
}

/**
 * Displacement (TradingView's Help Center image, How to move multiple drawing objects at the same
 * time?): "Displacement (price, bar)", a price field ("e.g. /2") and a bar field ("e.g. +1"), and
 * its hint. Enter applies an expression to every drawing; Ok applies one typed and not applied
 * (ours, provisional §11).
 */
function DisplacementTab({
  shift,
  onShift,
  onApply,
}: {
  shift: Record<DisplacementAxis, Expression>;
  onShift(axis: DisplacementAxis, text: string): void;
  onApply(axis: DisplacementAxis): boolean;
}) {
  const field = (axis: DisplacementAxis, label: string, placeholder: string) => {
    const { text } = shift[axis];
    return (
      <input
        className={styles.displacementField}
        aria-label={label}
        placeholder={placeholder}
        value={text}
        aria-invalid={text.trim() !== '' && parseDisplacement(text, axis) === null}
        onChange={(event) => onShift(axis, event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          // Applied, the text stays chosen: Enter again moves them as far again.
          if (onApply(axis)) event.currentTarget.select();
        }}
      />
    );
  };
  return (
    <>
      <div className={frame.row}>
        <span className={frame.label}>Displacement (price, bar)</span>
        <div className={styles.displacement}>
          {field('price', 'Price displacement', 'e.g. /2')}
          {field('bar', 'Bar displacement', 'e.g. +1')}
        </div>
      </div>
      <p className={styles.hint}>
        Use special math signs to displace selected drawings: +,-,/,* for price and +,- for bar
        index.
      </p>
    </>
  );
}

function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange(checked: boolean): void;
}) {
  return (
    <label className={frame.row}>
      <span className={frame.checkLabel}>
        <input
          type="checkbox"
          className={frame.checkbox}
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        {label}
      </span>
    </label>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={frame.row}>
      <span className={frame.label}>{label}</span>
      <div className={frame.control}>{children}</div>
    </div>
  );
}

function StyleTab({
  drawing,
  chart,
  onStyle,
  onDrawing,
}: {
  drawing: Drawing;
  chart: ChartController | null;
  onStyle(change: Partial<DrawingStyle>): void;
  onDrawing(drawing: Drawing): void;
}) {
  const { style } = drawing;
  const options = TOOL_OPTIONS[drawing.tool];
  if (isNoteTool(drawing.tool)) return <NoteStyle drawing={drawing} onStyle={onStyle} />;
  if (drawing.tool === 'table') return <TableStyle drawing={drawing} onStyle={onStyle} />;
  if (options.regression) return <RegressionStyle style={style} onStyle={onStyle} />;
  if (isPitchforkTool(drawing.tool)) {
    return <PitchforkStyle drawing={drawing} onStyle={onStyle} onDrawing={onDrawing} />;
  }
  if (drawing.tool === 'parallel-channel') {
    return <ParallelChannelStyle style={style} onStyle={onStyle} />;
  }
  if (drawing.tool === 'signpost') return <SignpostStyle drawing={drawing} onStyle={onStyle} />;
  if (isMeasurerTool(drawing.tool)) return <MeasurerStyle drawing={drawing} onStyle={onStyle} />;
  if (isPositionTool(drawing.tool)) return <PositionStyle style={style} onStyle={onStyle} />;
  if (drawing.tool === 'position-forecast') {
    return <ForecastStyle style={style} onStyle={onStyle} />;
  }
  if (drawing.tool === 'bars-pattern') return <BarsPatternStyle style={style} onStyle={onStyle} />;
  if (drawing.tool === 'ghost-feed') return <GhostStyle style={style} onStyle={onStyle} />;
  if (drawing.tool === 'sector') return <SectorStyle style={style} onStyle={onStyle} />;
  if (style.vwap) return <VwapStyle style={style} vwap={style.vwap} onStyle={onStyle} />;
  if (style.profile) {
    return (
      <ProfileStyle
        tool={drawing.tool}
        profile={style.profile}
        onProfile={(profile) => onStyle({ profile })}
      />
    );
  }
  if (isPatternTool(drawing.tool)) return <PatternStyle drawing={drawing} onStyle={onStyle} />;
  if (isElliottTool(drawing.tool)) return <WaveStyle style={style} onStyle={onStyle} />;
  // The cycles' (D8c): Lines, or a Time cycles' Line and Background, as a shape's rows.
  if (isCycleTool(drawing.tool)) return <ShapeStyle drawing={drawing} onStyle={onStyle} />;
  // An Image's picture, which a click replaces, and its Transparency (D5d2).
  if (drawing.tool === 'image') {
    return <ImageStyle drawing={drawing} onStyle={onStyle} onDrawing={onDrawing} />;
  }
  // An icon's color (the Charting Library's Icon tool has a color; TradingView's dialog for one
  // isn't seen: provisional §11; D5d1).
  if (drawing.tool === 'icon') {
    return (
      <div className={frame.row}>
        <span className={frame.label}>Color</span>
        <ColorField label="Color" color={style.color} onChange={(color) => onStyle({ color })} />
      </div>
    );
  }
  if (isFibPriceTool(drawing.tool)) {
    return <FibStyle drawing={drawing} onStyle={onStyle} onDrawing={onDrawing} />;
  }
  if (drawing.tool === 'fib-speed-resistance-fan') {
    return <FibFanStyle drawing={drawing} onStyle={onStyle} onDrawing={onDrawing} />;
  }
  if (drawing.tool === 'fib-spiral') return <FibSpiralStyle style={style} onStyle={onStyle} />;
  if (drawing.tool === 'gann-box') {
    return <GannBoxStyle drawing={drawing} onStyle={onStyle} onDrawing={onDrawing} />;
  }
  if (isGannSquareTool(drawing.tool)) {
    return (
      <GannSquareStyle drawing={drawing} chart={chart} onStyle={onStyle} onDrawing={onDrawing} />
    );
  }
  if (drawing.tool === 'gann-fan') {
    return <GannFanStyle drawing={drawing} onStyle={onStyle} onDrawing={onDrawing} />;
  }
  if (isFibTool(drawing.tool)) {
    return <FibLinesStyle drawing={drawing} onStyle={onStyle} onDrawing={onDrawing} />;
  }
  // The Arrow's Style is the trend line's, below (D4c).
  if (isGeometricTool(drawing.tool) && !isLineTool(drawing.tool)) {
    return <ShapeStyle drawing={drawing} onStyle={onStyle} />;
  }
  if (options.extendMenu) return <AngledChannelStyle style={style} onStyle={onStyle} />;
  // The line tools' and the Arrow's, as TradingView's trend line and Arrow dialogs show them (its
  // images, September 2025; D4c): Line with its ends beside it, Extend as one drop-down, Middle
  // point, Price labels; then INFO, the stats as one drop-down, their position, Always show.
  return (
    <>
      <LineRow
        name="Line"
        style={style}
        onStyle={onStyle}
        ends={options.ends}
        styled={options.styledLine}
      />
      {options.extendPanes && (
        <Check
          label="Extend"
          checked={style.extendPanes}
          onChange={(extendPanes) => onStyle({ extendPanes })}
        />
      )}
      {options.extend && <ExtendRow style={style} onStyle={onStyle} />}
      {options.middlePoint && (
        <Check
          label="Middle point"
          checked={style.showMiddlePoint}
          onChange={(showMiddlePoint) => onStyle({ showMiddlePoint })}
        />
      )}
      {options.priceLabels && (
        <Check
          label="Price labels"
          checked={style.showPriceLabels}
          onChange={(showPriceLabels) => onStyle({ showPriceLabels })}
        />
      )}
      {options.showPrice && (
        <Check
          label="Price label"
          checked={style.showPrice}
          onChange={(showPrice) => onStyle({ showPrice })}
        />
      )}
      {options.showTime && (
        <Check
          label="Time label"
          checked={style.showTime}
          onChange={(showTime) => onStyle({ showTime })}
        />
      )}
      {options.stats && (
        <>
          <h3 className={frame.section}>Info</h3>
          <Row label="Stats">
            <StatsField
              stats={style.stats}
              choices={STATS}
              onChange={(stats) => onStyle({ stats })}
            />
          </Row>
          <Row label="Stats position">
            <Dropdown
              label="Stats position"
              value={style.statsPosition}
              options={H_ALIGNS.map((align) => ({ value: align, label: ALIGN_H_NAMES[align] }))}
              onChange={(value) => onStyle({ statsPosition: value as HAlign })}
            />
          </Row>
          <Check
            label="Always show stats"
            checked={style.alwaysShowStats}
            onChange={(alwaysShowStats) => onStyle({ alwaysShowStats })}
          />
        </>
      )}
    </>
  );
}

/**
 * A measurer's Style tab (D6a), as TradingView's Help Center has it (Price range, Date range
 * and Date and price range drawing tools: its text, and its image of a Date and price range's
 * dialog, 18 August 2026): Line, its color and thickness ("the tool's primary boundary line");
 * a Date and price range's Border, off at first, with its color, thickness and style;
 * Background; a Price range's Extend left and right, a Date range's Extend top and bottom
 * ("these checkboxes": their names aren't seen, provisional §11); then INFO: Stats, the tool's
 * own in one drop-down, Label, its color and size, and Label background.
 */
function MeasurerStyle({
  drawing,
  onStyle,
}: {
  drawing: Drawing;
  onStyle(change: Partial<DrawingStyle>): void;
}) {
  const { style } = drawing;
  const { border, label } = style;
  const measures = TOOL_OPTIONS[drawing.tool].measures ?? 'both';
  return (
    <>
      <LineRow name="Line" style={style} onStyle={onStyle} ends={false} styled={false} />
      {measures === 'both' && (
        <CheckRow
          label="Border"
          checked={border.visible}
          onChecked={(visible) => onStyle({ border: { ...border, visible } })}
        >
          <LineSwatch
            label="Border"
            look={border}
            onLook={(look) => onStyle({ border: { ...border, ...look } })}
          />
        </CheckRow>
      )}
      <BackgroundRow fill={style.fill} opacityOnly={false} onFill={(fill) => onStyle({ fill })} />
      {measures === 'price' && (
        <>
          <Check
            label="Extend left"
            checked={style.extendLeft}
            onChange={(extendLeft) => onStyle({ extendLeft })}
          />
          <Check
            label="Extend right"
            checked={style.extendRight}
            onChange={(extendRight) => onStyle({ extendRight })}
          />
        </>
      )}
      {measures === 'time' && (
        <>
          <Check
            label="Extend top"
            checked={style.extendTop}
            onChange={(extendTop) => onStyle({ extendTop })}
          />
          <Check
            label="Extend bottom"
            checked={style.extendBottom}
            onChange={(extendBottom) => onStyle({ extendBottom })}
          />
        </>
      )}
      <h3 className={frame.section}>Info</h3>
      <Row label="Stats">
        <StatsField
          stats={style.stats}
          choices={MEASURER_STATS[measures]}
          onChange={(stats) => onStyle({ stats })}
        />
      </Row>
      <SwatchRow label="Label">
        <TextLook
          look={label}
          label="Label"
          emphasis={false}
          onLook={(change) => onStyle({ label: { ...label, ...change } })}
        />
      </SwatchRow>
      <CheckRow
        label="Label background"
        checked={label.filled}
        onChecked={(filled) => onStyle({ label: { ...label, filled } })}
      >
        <ColorField
          label="Label background"
          color={label.background}
          onChange={(background) => onStyle({ label: { ...label, background } })}
        />
      </CheckRow>
    </>
  );
}

/**
 * A Signpost's Style tab: its Emoji pin, ticked to show it, then its emoji and its plate's color,
 * 8 px apart (TradingView's image of it, 2025, at 1.2 image px a CSS px: both boxes 34 px; its
 * Help Center, How to chart with emojis: "the emoji pin checkbox"; D5d1). The emoji's list is
 * the Icons panel's Emojis tab, sharing its Recently used.
 */
function SignpostStyle({
  drawing,
  onStyle,
}: {
  drawing: Drawing;
  onStyle(change: Partial<DrawingStyle>): void;
}) {
  const { pin } = drawing.style;
  return (
    <CheckRow
      label="Emoji pin"
      checked={pin.on}
      onChecked={(on) => onStyle({ pin: { ...pin, on } })}
    >
      <div className={styles.lineRow}>
        <EmojiField
          label="Emoji"
          emoji={pin.emoji}
          onChange={(emoji) => onStyle({ pin: { ...pin, emoji } })}
        />
        <ColorField
          label="Plate color"
          color={pin.plate}
          onChange={(plate) => onStyle({ pin: { ...pin, plate } })}
        />
      </div>
    </CheckRow>
  );
}

/**
 * A line's row: its name, its swatch, and its left and right ends beside it where it has them,
 * as TradingView's Line rows show them (its images of a trend line's, an Arrow's and a brush's
 * dialogs, September 2025; D4c). Its swatch has a style to choose unless `styled` is false (a
 * circle's, ellipse's, triangle's, arc's and brush's: TOOL_OPTIONS' styledLine).
 */
function LineRow({
  name,
  style,
  onStyle,
  ends,
  styled = true,
}: {
  name: string;
  style: DrawingStyle;
  onStyle(change: Partial<DrawingStyle>): void;
  ends: boolean;
  styled?: boolean;
}) {
  return (
    <div className={frame.row}>
      <span className={frame.label}>{name}</span>
      <div className={styles.lineRow}>
        <LineSwatch label={name} look={style} onLook={onStyle} styled={styled} />
        {ends && (
          <>
            <LineEndField
              side="left"
              end={style.leftEnd}
              onChange={(leftEnd: LineEnd) => onStyle({ leftEnd })}
            />
            <LineEndField
              side="right"
              end={style.rightEnd}
              onChange={(rightEnd: LineEnd) => onStyle({ rightEnd })}
            />
          </>
        )}
      </div>
    </div>
  );
}

interface LineLook {
  color: string;
  width: number;
  lineStyle: DrawingLineStyle;
}

/**
 * A line's color, thickness and style in one swatch, as TradingView's rows have them; its color
 * and thickness alone when it isn't `styled`; greyed while it's `disabled`. `editorAt`: the side its
 * editor opens on, in a grid of two columns.
 */
function LineSwatch({
  label,
  look,
  onLook,
  styled = true,
  disabled = false,
  editorAt,
}: {
  label: string;
  look: LineLook;
  onLook(change: Partial<LineLook>): void;
  styled?: boolean;
  disabled?: boolean;
  editorAt?: 'left' | 'right';
}) {
  return (
    <ColorField
      label={label}
      color={look.color}
      disabled={disabled}
      {...(editorAt ? { editorAt } : {})}
      onChange={(color) => onLook({ color })}
      line={{
        width: look.width,
        lineStyle: look.lineStyle,
        onWidth: (width) => onLook({ width }),
        ...(styled ? { onStyle: (lineStyle: DrawingLineStyle) => onLook({ lineStyle }) } : {}),
      }}
    />
  );
}

/** A row whose name has a checkbox before it, its controls on the right. */
function CheckRow({
  label,
  checked,
  mixed = false,
  onChecked,
  children,
}: {
  label: string;
  checked: boolean;
  /** Several drawings, some on and some off: the box half checked. */
  mixed?: boolean;
  onChecked(checked: boolean): void;
  children?: ReactNode;
}) {
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (box.current) box.current.indeterminate = mixed;
  }, [mixed]);
  return (
    <div className={frame.row}>
      <label className={frame.checkLabel}>
        <input
          ref={box}
          type="checkbox"
          className={frame.checkbox}
          checked={checked}
          onChange={(event) => onChecked(event.target.checked)}
        />
        {label}
      </label>
      {children}
    </div>
  );
}

/**
 * A tool's levels: each on or off, its coefficient, and its line (TradingView's blog, Parallel
 * channel gets more levels: "coefficient, color, thickness, and line style"; Help Center, each
 * pitchfork's Levels).
 */
function LevelRows({
  levels,
  onLevels,
}: {
  levels: readonly DrawingLevel[];
  onLevels(levels: DrawingLevel[]): void;
}) {
  const set = (index: number, change: Partial<DrawingLevel>) =>
    onLevels(levels.map((level, i) => (i === index ? { ...level, ...change } : level)));
  return (
    <>
      <h3 className={frame.section}>Levels</h3>
      {levels
        .map((level, index) => ({ level, index, key: `level-${index + 1}` }))
        .map(({ level, index, key }) => (
          <div key={key} className={frame.row}>
            <span className={frame.checkLabel}>
              <input
                type="checkbox"
                className={frame.checkbox}
                aria-label={`Level ${index + 1}`}
                checked={level.visible}
                onChange={(event) => set(index, { visible: event.target.checked })}
              />
              <span className={styles.levelCoeff}>
                <NumberField
                  label={`Level ${index + 1} coefficient`}
                  value={level.coeff}
                  min={-MAX_LEVEL_COEFF}
                  max={MAX_LEVEL_COEFF}
                  onChange={(coeff) => set(index, { coeff })}
                />
              </span>
            </span>
            <LineSwatch
              label={`Level ${index + 1}`}
              look={level}
              onLook={(change) => set(index, change)}
            />
          </div>
        ))}
    </>
  );
}

/**
 * The Background row: on or off, and a color with its opacity (the channels), or an opacity
 * over the lines' own colors (the pitchforks: Help Center, "the slider beside adjusts its
 * opacity"). `name` begins its slider's name where a dialog has two of them (a Gann box's, D7e).
 */
function BackgroundRow({
  fill,
  opacityOnly,
  name = 'Background',
  onFill,
}: {
  fill: DrawingFill;
  opacityOnly: boolean;
  name?: string;
  onFill(fill: DrawingFill): void;
}) {
  const { hex, opacity } = splitColor(fill.color);
  const percent = Math.round(opacity * 100);
  return (
    <CheckRow label="Background" checked={fill.on} onChecked={(on) => onFill({ ...fill, on })}>
      {opacityOnly ? (
        <span className={styles.opacityControl}>
          <input
            type="range"
            className={styles.range}
            min={0}
            max={100}
            value={percent}
            aria-label={`${name} opacity`}
            onChange={(event) =>
              onFill({ ...fill, color: joinColor(hex, Number(event.target.value) / 100) })
            }
          />
          <output className={styles.percent}>{percent}%</output>
        </span>
      ) : (
        <ColorField
          label="Background"
          color={fill.color}
          onChange={(color) => onFill({ ...fill, color })}
        />
      )}
    </CheckRow>
  );
}

/** The Extend drop-down: none, left, right or both, from a style's two sides. */
function ExtendRow({
  style,
  onStyle,
}: {
  style: DrawingStyle;
  onStyle(change: Partial<DrawingStyle>): void;
}) {
  const extend =
    style.extendLeft && style.extendRight
      ? 'both'
      : style.extendLeft
        ? 'left'
        : style.extendRight
          ? 'right'
          : 'none';
  return (
    <Row label="Extend">
      <Dropdown
        label="Extend"
        value={extend}
        options={EXTENDS.map((item) => ({ value: item, label: EXTEND_NAMES[item] }))}
        onChange={(value) =>
          onStyle({
            extendLeft: value === 'left' || value === 'both',
            extendRight: value === 'right' || value === 'both',
          })
        }
      />
    </Row>
  );
}

/**
 * A geometric shape's Style (D4a to D4c), as TradingView's dialogs show them (its Help Center
 * images, 2025 and 2026): a rectangle's Extend (one drop-down), Border, Middle line and
 * Background; a rotated rectangle's, a circle's, an ellipse's, a triangle's, an arc's and a
 * polyline's Border and Background; a curve's Line with its ends, Extend and Background ("Line",
 * "Extend", "Background": its Help Center, Curve and double curve drawing tools); a path's Line
 * with its ends; a brush's Line with its ends and Background, its ends beside its swatch as
 * TradingView's image of it shows; a highlighter's color alone ("color and transparency":
 * TradingView's blog, 11 December 2020); an Arrow mark's "Arrow", a color (its image, September
 * 2025); an Arrow marker's color, "Background" (provisional §11). A cycle's too (D8c): Cyclic
 * lines' and a Sine line's Lines; Time cycles' Line and Background (its Help Center images).
 */
function ShapeStyle({
  drawing,
  onStyle,
}: {
  drawing: Drawing;
  onStyle(change: Partial<DrawingStyle>): void;
}) {
  const { style } = drawing;
  const options = TOOL_OPTIONS[drawing.tool];
  const name = options.lineName;
  return (
    <>
      {drawing.tool === 'rectangle' && <ExtendRow style={style} onStyle={onStyle} />}
      {options.colorOnly ? (
        <div className={frame.row}>
          <span className={frame.label}>{name}</span>
          <ColorField label={name} color={style.color} onChange={(color) => onStyle({ color })} />
        </div>
      ) : (
        <LineRow
          name={name}
          style={style}
          onStyle={onStyle}
          ends={options.ends}
          styled={options.styledLine}
        />
      )}
      {options.extendMenu && drawing.tool !== 'rectangle' && (
        <ExtendRow style={style} onStyle={onStyle} />
      )}
      {options.middleLine && (
        <CheckRow
          label="Middle line"
          checked={style.middleLine.visible}
          onChecked={(visible) => onStyle({ middleLine: { ...style.middleLine, visible } })}
        >
          <LineSwatch
            label="Middle line"
            look={style.middleLine}
            onLook={(look) => onStyle({ middleLine: { ...style.middleLine, ...look } })}
          />
        </CheckRow>
      )}
      {options.fill !== 'none' && (
        <BackgroundRow fill={style.fill} opacityOnly={false} onFill={(fill) => onStyle({ fill })} />
      )}
    </>
  );
}

/** A Parallel channel's Style: its lines, its levels, Extend, Background (Help Center). */
function ParallelChannelStyle({
  style,
  onStyle,
}: {
  style: DrawingStyle;
  onStyle(change: Partial<DrawingStyle>): void;
}) {
  return (
    <>
      <div className={frame.row}>
        <span className={frame.label}>Channel</span>
        <LineSwatch label="Channel" look={style} onLook={onStyle} />
      </div>
      <LevelRows levels={style.levels} onLevels={(levels) => onStyle({ levels })} />
      <h3 className={frame.section}>Extend</h3>
      <Check
        label="Extend left line"
        checked={style.extendLeft}
        onChange={(extendLeft) => onStyle({ extendLeft })}
      />
      <Check
        label="Extend right line"
        checked={style.extendRight}
        onChange={(extendRight) => onStyle({ extendRight })}
      />
      <BackgroundRow fill={style.fill} opacityOnly={false} onFill={(fill) => onStyle({ fill })} />
    </>
  );
}

/** Flat top/bottom's and Disjoint channel's Style: Line, its ends, Extend, Prices, Background. */
function AngledChannelStyle({
  style,
  onStyle,
}: {
  style: DrawingStyle;
  onStyle(change: Partial<DrawingStyle>): void;
}) {
  return (
    <>
      <LineRow name="Line" style={style} onStyle={onStyle} ends />
      <ExtendRow style={style} onStyle={onStyle} />
      <Check
        label="Prices"
        checked={style.showPriceLabels}
        onChange={(showPriceLabels) => onStyle({ showPriceLabels })}
      />
      <BackgroundRow fill={style.fill} opacityOnly={false} onFill={(fill) => onStyle({ fill })} />
    </>
  );
}

/**
 * A pitchfork's Style (Help Center, each pitchfork): the Style drop-down switching it into
 * another kind on the same points, Extend lines, the Median, its Levels, Use one color, and the
 * Background's opacity.
 */
function PitchforkStyle({
  drawing,
  onStyle,
  onDrawing,
}: {
  drawing: Drawing;
  onStyle(change: Partial<DrawingStyle>): void;
  onDrawing(drawing: Drawing): void;
}) {
  const { style } = drawing;
  return (
    <>
      <Row label="Style">
        <Dropdown
          label="Pitchfork style"
          value={drawing.tool}
          options={PITCHFORK_TOOLS.map((tool) => ({ value: tool, label: PITCHFORK_NAMES[tool] }))}
          onChange={(value) => {
            if (isPitchforkTool(value)) onDrawing({ ...drawing, tool: value });
          }}
        />
      </Row>
      <Check
        label="Extend lines"
        checked={style.extendLines}
        onChange={(extendLines) => onStyle({ extendLines })}
      />
      <CheckRow
        label="Median"
        checked={style.lineVisible}
        onChecked={(lineVisible) => onStyle({ lineVisible })}
      >
        <LineSwatch label="Median" look={style} onLook={onStyle} />
      </CheckRow>
      <LevelRows levels={style.levels} onLevels={(levels) => onStyle({ levels })} />
      <div className={frame.row}>
        <span className={frame.label}>Use one color</span>
        <ColorField
          label="Use one color"
          color={style.color}
          onChange={(color) =>
            onStyle({ color, levels: style.levels.map((level) => ({ ...level, color })) })
          }
        />
      </div>
      <BackgroundRow fill={style.fill} opacityOnly onFill={(fill) => onStyle({ fill })} />
    </>
  );
}

/** What a Fib tool's labels write for its levels (its Help Center: "absolute or percent value"). */
const LEVEL_NAMES = { values: 'Values', percents: 'Percents' } as const;

/**
 * A Fib retracement's, extension's and channel's Style (D7a), as TradingView's Help Center has
 * them (each tool's page: its text, and its images of 2024 to 2026): the Trend line; the Levels
 * line, one thickness and style for every level; Extend; the levels, 24 in two columns; Use one
 * color; Background, its opacity; Reverse; Prices; Levels, as values or percents; Labels and
 * Text, where they're written; Font size, the labels' and the text's; "Fib levels based on log
 * scale", greyed while the price scale isn't logarithmic, as its images of 2024 and 2025 have it
 * (D7f). A channel's has no Trend line, Reverse, Text or log scale.
 */
function FibStyle({
  drawing,
  onStyle,
  onDrawing,
}: {
  drawing: Drawing;
  onStyle(change: Partial<DrawingStyle>): void;
  onDrawing(drawing: Drawing): void;
}) {
  const { style } = drawing;
  const { fib, levels } = style;
  const options = TOOL_OPTIONS[drawing.tool];
  const setFib = (change: Partial<FibSettings>) => onStyle({ fib: { ...fib, ...change } });
  const { logScale } = useChartSettings();
  const [first] = levels;
  return (
    <>
      {options.hideLine && (
        <CheckRow
          label="Trend line"
          checked={style.lineVisible}
          onChecked={(lineVisible) => onStyle({ lineVisible })}
        >
          <LineSwatch label="Trend line" look={style} onLook={onStyle} />
        </CheckRow>
      )}
      {first && (
        <div className={frame.row}>
          <span className={frame.label}>Levels line</span>
          <LevelsLineField
            width={first.width}
            lineStyle={first.lineStyle}
            onChange={(change) =>
              onStyle({ levels: levels.map((level) => ({ ...level, ...change })) })
            }
          />
        </div>
      )}
      <ExtendRow style={style} onStyle={onStyle} />
      <FibLevelGrid name="Level" levels={levels} onLevels={(next) => onStyle({ levels: next })} />
      <OneColorRow drawing={drawing} onDrawing={onDrawing} />
      <BackgroundRow fill={style.fill} opacityOnly onFill={(fill) => onStyle({ fill })} />
      {options.reverse && (
        <Check label="Reverse" checked={fib.reverse} onChange={(reverse) => setFib({ reverse })} />
      )}
      <Check
        label="Prices"
        checked={fib.showPrices}
        onChange={(showPrices) => setFib({ showPrices })}
      />
      <CheckRow
        label="Levels"
        checked={fib.showLevels}
        onChecked={(showLevels) => setFib({ showLevels })}
      >
        <div className={styles.fibPair}>
          <Dropdown
            label="Levels as"
            value={fib.percents ? 'percents' : 'values'}
            options={Object.entries(LEVEL_NAMES).map(([value, label]) => ({ value, label }))}
            onChange={(value) => setFib({ percents: value === 'percents' })}
          />
          <span />
        </div>
      </CheckRow>
      <div className={frame.row}>
        <span className={frame.label}>Labels</span>
        <FibPlace
          name="Labels"
          h={fib.labelH}
          v={fib.labelV}
          onChange={({ h: labelH = fib.labelH, v: labelV = fib.labelV }) =>
            setFib({ labelH, labelV })
          }
        />
      </div>
      {options.levelText && (
        <CheckRow
          label="Text"
          checked={fib.showText}
          onChecked={(showText) => setFib({ showText })}
        >
          <FibPlace
            name="Text"
            h={fib.textH}
            v={fib.textV}
            onChange={({ h: textH = fib.textH, v: textV = fib.textV }) => setFib({ textH, textV })}
          />
        </CheckRow>
      )}
      <div className={frame.row}>
        <span className={frame.label}>Font size</span>
        <div className={styles.fibPair}>
          <Dropdown
            label="Font size"
            value={String(fib.size)}
            options={textSizeChoices(fib.size, FIB_SIZES).map((size) => ({
              value: String(size),
              label: String(size),
            }))}
            onChange={(value) => setFib({ size: Number(value) })}
          />
          <span />
        </div>
      </div>
      {options.reverse && (
        <div className={frame.row} data-disabled={logScale ? undefined : ''}>
          <label className={frame.checkLabel}>
            <input
              type="checkbox"
              className={frame.checkbox}
              checked={fib.logScale}
              disabled={!logScale}
              onChange={(event) => setFib({ logScale: event.target.checked })}
            />
            Fib levels based on log scale
          </label>
        </div>
      )}
    </>
  );
}

/** Levels with one of them changed. */
const levelSet = (
  levels: readonly DrawingLevel[],
  index: number,
  change: Partial<DrawingLevel>,
): DrawingLevel[] => levels.map((level, i) => (i === index ? { ...level, ...change } : level));

/**
 * A Fib tool's levels in two columns, read across (D7a, a speed resistance fan's two lists too,
 * D7c, and a Gann box's, D7e): each a checkbox, its coefficient and its color, greyed while it's
 * off. `name` begins their controls' names ("Price level 2 coefficient").
 */
function FibLevelGrid({
  name: list,
  levels,
  onLevels,
}: {
  name: string;
  levels: readonly DrawingLevel[];
  onLevels(levels: DrawingLevel[]): void;
}) {
  return (
    <div className={styles.fibLevels}>
      {levels
        .map((level, index) => ({ level, index, name: `${list} ${index + 1}` }))
        .map(({ level, index, name }) => (
          <div key={name} className={styles.fibLevel} data-off={level.visible ? undefined : ''}>
            <input
              type="checkbox"
              className={frame.checkbox}
              aria-label={name}
              checked={level.visible}
              onChange={(event) =>
                onLevels(levelSet(levels, index, { visible: event.target.checked }))
              }
            />
            <NumberField
              label={`${name} coefficient`}
              value={level.coeff}
              min={-MAX_LEVEL_COEFF}
              max={MAX_LEVEL_COEFF}
              disabled={!level.visible}
              onChange={(coeff) => onLevels(levelSet(levels, index, { coeff }))}
            />
            <ColorField
              label={`${name} color`}
              color={level.color}
              disabled={!level.visible}
              editorAt={index % 2 === 0 ? 'left' : 'right'}
              onChange={(color) => onLevels(levelSet(levels, index, { color }))}
            />
          </div>
        ))}
    </div>
  );
}

/**
 * A Fib or Gann tool's Use one color (D7a, D7c, D7e): half red, half green while its lines' colors
 * differ.
 */
function OneColorRow({
  drawing,
  onDrawing,
}: {
  drawing: Drawing;
  onDrawing(drawing: Drawing): void;
}) {
  const colors = lineColors(drawing);
  const [color = drawing.style.color] = colors;
  return (
    <div className={frame.row}>
      <span className={frame.label}>Use one color</span>
      <ColorField
        label="Use one color"
        color={color}
        many={colors.some((other) => other !== color)}
        onChange={(next) => onDrawing(recolorDrawing(drawing, next))}
      />
    </div>
  );
}

/**
 * A Fib spiral's Style (D7d), as TradingView's Help Center has it (its page of August 2026): Line,
 * its color, thickness and style, the ray's with it; Counterclockwise, the way it turns.
 */
function FibSpiralStyle({
  style,
  onStyle,
}: {
  style: DrawingStyle;
  onStyle(change: Partial<DrawingStyle>): void;
}) {
  const { fib } = style;
  return (
    <>
      <LineRow name="Line" style={style} onStyle={onStyle} ends={false} styled />
      <Check
        label="Counterclockwise"
        checked={fib.counterclockwise}
        onChange={(counterclockwise) => onStyle({ fib: { ...fib, counterclockwise } })}
      />
    </>
  );
}

/**
 * A Fib time zone's, a Trend-based fib time's and a Pitchfan's Style (D7c), as TradingView's Help
 * Center has them (each tool's page: its text, and its images of 2025): the Trend line, a
 * Pitchfan's Median (a time zone's dialog has neither); the levels, one in each row, each with
 * its own line, greyed while it's off; Use one color; Background, its opacity; and the time tools'
 * Labels, on or off, left, center or right of their line, at the top, middle or bottom of the pane.
 *
 * The Fib circles', speed resistance arcs' and wedge's too (D7d; their pages, images of 2025):
 * Background, then Levels, the numbers beside them, and the arcs' Full circles. The circles' page
 * lists Levels and Coeffs as percents before Background (in its text's order; no image shows the
 * dialog's foot: provisional, §11).
 */
function FibLinesStyle({
  drawing,
  onStyle,
  onDrawing,
}: {
  drawing: Drawing;
  onStyle(change: Partial<DrawingStyle>): void;
  onDrawing(drawing: Drawing): void;
}) {
  const { style } = drawing;
  const { fib, levels } = style;
  const setFib = (change: Partial<FibSettings>) => onStyle({ fib: { ...fib, ...change } });
  const setLevel = (index: number, change: Partial<DrawingLevel>) =>
    onStyle({ levels: levelSet(levels, index, change) });
  const { tool } = drawing;
  const line = tool === 'pitchfan' ? 'Median' : 'Trend line';
  const background = (
    <BackgroundRow fill={style.fill} opacityOnly onFill={(fill) => onStyle({ fill })} />
  );
  return (
    <>
      {TOOL_OPTIONS[tool].hideLine && (
        <CheckRow
          label={line}
          checked={style.lineVisible}
          onChecked={(lineVisible) => onStyle({ lineVisible })}
        >
          <LineSwatch label={line} look={style} onLook={onStyle} />
        </CheckRow>
      )}
      {levels
        .map((level, index) => ({ level, index, name: `Level ${index + 1}` }))
        .map(({ level, index, name }) => (
          <div key={name} className={frame.row}>
            <span className={frame.checkLabel}>
              <input
                type="checkbox"
                className={frame.checkbox}
                aria-label={name}
                checked={level.visible}
                onChange={(event) => setLevel(index, { visible: event.target.checked })}
              />
              <span className={styles.levelCoeff}>
                <NumberField
                  label={`${name} coefficient`}
                  value={level.coeff}
                  min={-MAX_LEVEL_COEFF}
                  max={MAX_LEVEL_COEFF}
                  disabled={!level.visible}
                  onChange={(coeff) => setLevel(index, { coeff })}
                />
              </span>
            </span>
            <LineSwatch
              label={name}
              look={level}
              disabled={!level.visible}
              onLook={(change) => setLevel(index, change)}
            />
          </div>
        ))}
      <OneColorRow drawing={drawing} onDrawing={onDrawing} />
      {tool !== 'fib-circles' && background}
      {isFibRoundTool(tool) && (
        <Check
          label="Levels"
          checked={fib.showLevels}
          onChange={(showLevels) => setFib({ showLevels })}
        />
      )}
      {tool === 'fib-circles' && (
        <>
          <Check
            label="Coeffs as percents"
            checked={fib.percents}
            onChange={(percents) => setFib({ percents })}
          />
          {background}
        </>
      )}
      {tool === 'fib-speed-resistance-arcs' && (
        <Check
          label="Full circles"
          checked={fib.fullCircles}
          onChange={(fullCircles) => setFib({ fullCircles })}
        />
      )}
      {isFibTimeTool(tool) && (
        <CheckRow
          label="Labels"
          checked={fib.showLevels}
          onChecked={(showLevels) => setFib({ showLevels })}
        >
          <FibPlace
            name="Labels"
            h={fib.labelH}
            v={fib.labelV}
            places="pane"
            onChange={({ h: labelH = fib.labelH, v: labelV = fib.labelV }) =>
              setFib({ labelH, labelV })
            }
          />
        </CheckRow>
      )}
    </>
  );
}

/**
 * A speed resistance fan's and a Gann box's label checkboxes, under the levels they're for (their
 * dialogs, 2025).
 */
const LABEL_SIDES = {
  price: [
    ['left', 'Left labels'],
    ['right', 'Right labels'],
  ],
  time: [
    ['top', 'Top labels'],
    ['bottom', 'Bottom labels'],
  ],
} as const;

function LabelSideRows({
  of,
  style,
  onStyle,
}: {
  of: keyof typeof LABEL_SIDES;
  style: DrawingStyle;
  onStyle(change: Partial<DrawingStyle>): void;
}) {
  const { labelSides } = style;
  return LABEL_SIDES[of].map(([side, label]) => (
    <Check
      key={side}
      label={label}
      checked={labelSides[side]}
      onChange={(on) => onStyle({ labelSides: { ...labelSides, [side]: on } })}
    />
  ));
}

/**
 * A Fib speed resistance fan's Style (D7c), as TradingView's Help Center has it (its page: its
 * text, and its image of 2025): Price levels, with Left and Right labels; Time levels, with Top
 * and Bottom labels; Use one color; Background, its opacity; Grid, its own line; Reverse. Its
 * lines' one thickness and style are on its floating toolbar alone.
 */
function FibFanStyle({
  drawing,
  onStyle,
  onDrawing,
}: {
  drawing: Drawing;
  onStyle(change: Partial<DrawingStyle>): void;
  onDrawing(drawing: Drawing): void;
}) {
  const { style } = drawing;
  const { fib, grid } = style;
  return (
    <>
      <h3 className={frame.section}>Price levels</h3>
      <FibLevelGrid
        name="Price level"
        levels={style.levels}
        onLevels={(levels) => onStyle({ levels })}
      />
      <LabelSideRows of="price" style={style} onStyle={onStyle} />
      <h3 className={frame.section}>Time levels</h3>
      <FibLevelGrid
        name="Time level"
        levels={style.timeLevels}
        onLevels={(timeLevels) => onStyle({ timeLevels })}
      />
      <LabelSideRows of="time" style={style} onStyle={onStyle} />
      <OneColorRow drawing={drawing} onDrawing={onDrawing} />
      <BackgroundRow fill={style.fill} opacityOnly onFill={(fill) => onStyle({ fill })} />
      <CheckRow
        label="Grid"
        checked={grid.visible}
        onChecked={(visible) => onStyle({ grid: { ...grid, visible } })}
      >
        <LineSwatch
          label="Grid"
          look={grid}
          onLook={(look) => onStyle({ grid: { ...grid, ...look } })}
        />
      </CheckRow>
      <Check
        label="Reverse"
        checked={fib.reverse}
        onChange={(reverse) => onStyle({ fib: { ...fib, reverse } })}
      />
    </>
  );
}

/**
 * A Gann box's Style (D7e), as TradingView's Help Center has it (its page: its text, and its image
 * of 2025): Price levels, with Left and Right labels and their Background's opacity; Time levels,
 * with Top and Bottom labels and theirs; Use one color; Angles, off at first, and their color;
 * Reverse. Its lines' one thickness and style are on its floating toolbar alone.
 */
function GannBoxStyle({
  drawing,
  onStyle,
  onDrawing,
}: {
  drawing: Drawing;
  onStyle(change: Partial<DrawingStyle>): void;
  onDrawing(drawing: Drawing): void;
}) {
  const { style } = drawing;
  const { fib, gann } = style;
  const { angles, timeFill } = gann;
  const setGann = (change: Partial<GannSettings>) => onStyle({ gann: { ...gann, ...change } });
  return (
    <>
      <h3 className={frame.section}>Price levels</h3>
      <FibLevelGrid
        name="Price level"
        levels={style.levels}
        onLevels={(levels) => onStyle({ levels })}
      />
      <LabelSideRows of="price" style={style} onStyle={onStyle} />
      <BackgroundRow
        name="Price background"
        fill={style.fill}
        opacityOnly
        onFill={(fill) => onStyle({ fill })}
      />
      <h3 className={frame.section}>Time levels</h3>
      <FibLevelGrid
        name="Time level"
        levels={style.timeLevels}
        onLevels={(timeLevels) => onStyle({ timeLevels })}
      />
      <LabelSideRows of="time" style={style} onStyle={onStyle} />
      <BackgroundRow
        name="Time background"
        fill={timeFill}
        opacityOnly
        onFill={(fill) => setGann({ timeFill: fill })}
      />
      <OneColorRow drawing={drawing} onDrawing={onDrawing} />
      <CheckRow
        label="Angles"
        checked={angles.on}
        onChecked={(on) => setGann({ angles: { ...angles, on } })}
      >
        <ColorField
          label="Angles"
          color={angles.color}
          onChange={(color) => setGann({ angles: { ...angles, color } })}
        />
      </CheckRow>
      <Check
        label="Reverse"
        checked={fib.reverse}
        onChange={(reverse) => onStyle({ fib: { ...fib, reverse } })}
      />
    </>
  );
}

/**
 * One of a Gann square's three lists (D7e), in two columns read across: each line a checkbox, its
 * name ("2", "1.5x0"), which doesn't change, and its color and thickness, greyed while it's off.
 * `name` begins their controls' names ("Fan 2x1").
 */
function GannLineGrid<T extends GannLine>({
  name: list,
  names,
  lines,
  onLines,
}: {
  name: string;
  names: readonly string[];
  lines: readonly T[];
  onLines(lines: T[]): void;
}) {
  const set = (index: number, change: Partial<GannLine>) =>
    onLines(lines.map((line, i) => (i === index ? { ...line, ...change } : line)));
  return (
    <div className={styles.fibLevels}>
      {lines
        .map((line, index) => ({ line, index, called: names[index] ?? '' }))
        .map(({ line, index, called }) => (
          <div key={called} className={styles.gannLine}>
            <label className={frame.checkLabel}>
              <input
                type="checkbox"
                className={frame.checkbox}
                aria-label={`${list} ${called}`}
                checked={line.visible}
                onChange={(event) => set(index, { visible: event.target.checked })}
              />
              {called}
            </label>
            <LineSwatch
              label={`${list} ${called}`}
              look={{ ...line, lineStyle: 'solid' }}
              styled={false}
              disabled={!line.visible}
              editorAt={index % 2 === 0 ? 'left' : 'right'}
              onLook={({ color = line.color, width = line.width }) => set(index, { color, width })}
            />
          </div>
        ))}
    </div>
  );
}

const FAN_NAMES = GANN_FANS.map(gannName);
const ARC_NAMES = GANN_ARCS.map(gannName);

/**
 * A Gann square's and a Gann square fixed's Style (D7e), as TradingView's Help Center has them
 * (their pages: their text, and their images of 2025 and 2026): Levels, Fans and Arcs, each line
 * its own; Use one color; Background, its opacity; Reverse; and the Gann square's alone, Price/bar
 * ratio, and Ranges and ratio, on or off, their size, Bold and Italic.
 */
function GannSquareStyle({
  drawing,
  chart,
  onStyle,
  onDrawing,
}: {
  drawing: Drawing;
  chart: ChartController | null;
  onStyle(change: Partial<DrawingStyle>): void;
  onDrawing(drawing: Drawing): void;
}) {
  const { tool, style } = drawing;
  const { fib, gann, levels } = style;
  const { metrics } = gann;
  const setGann = (change: Partial<GannSettings>) => onStyle({ gann: { ...gann, ...change } });
  return (
    <>
      <h3 className={frame.section}>Levels</h3>
      <GannLineGrid
        name="Level"
        names={levels.map((_, index) => levelName(tool, index) ?? '')}
        lines={levels}
        onLines={(next) => onStyle({ levels: next })}
      />
      <h3 className={frame.section}>Fans</h3>
      <GannLineGrid
        name="Fan"
        names={FAN_NAMES}
        lines={gann.fans}
        onLines={(fans) => setGann({ fans })}
      />
      <h3 className={frame.section}>Arcs</h3>
      <GannLineGrid
        name="Arc"
        names={ARC_NAMES}
        lines={gann.arcs}
        onLines={(arcs) => setGann({ arcs })}
      />
      <OneColorRow drawing={drawing} onDrawing={onDrawing} />
      <BackgroundRow fill={style.fill} opacityOnly onFill={(fill) => onStyle({ fill })} />
      <Check
        label="Reverse"
        checked={fib.reverse}
        onChange={(reverse) => onStyle({ fib: { ...fib, reverse } })}
      />
      {tool === 'gann-square' && (
        <>
          {chart && <GannRatioRow drawing={drawing} chart={chart} onDrawing={onDrawing} />}
          <CheckRow
            label="Ranges and ratio"
            checked={metrics.on}
            onChecked={(on) => setGann({ metrics: { ...metrics, on } })}
          >
            <TextLook
              look={{ ...metrics, color: '' }}
              label="Ranges and ratio"
              colored={false}
              onLook={({ size, bold, italic }) =>
                setGann({
                  metrics: {
                    ...metrics,
                    size: size ?? metrics.size,
                    bold: bold ?? metrics.bold,
                    italic: italic ?? metrics.italic,
                  },
                })
              }
            />
          </CheckRow>
        </>
      )}
    </>
  );
}

/**
 * A Gann square's Price/bar ratio (D7e): its price range over its bars, to the 7 decimals its own
 * label has. One typed keeps its bars and moves its second point's price, to the side of the first
 * it's on (up for a flat one); greyed with both points on one bar, which has no ratio. No source
 * says which point moves: provisional (docs/SPEC.md §11).
 */
function GannRatioRow({
  drawing,
  chart,
  onDrawing,
}: {
  drawing: Drawing;
  chart: ChartController;
  onDrawing(drawing: Drawing): void;
}) {
  const [typed, setTyped] = useState<number | null>(null);
  const [first, second] = drawing.points;
  if (!first || !second) return null;
  const bars = [first, second].map((point) => chart.drawingBarOf(point.time));
  const [from = 0, to = 0] = bars;
  const ratio = gannRatio([first.price, second.price], bars);
  // What was typed stays as it was typed, whatever its digits, for as long as it's the ratio.
  const kept = typed !== null && ratio !== null && Math.abs(ratio - typed) <= typed * 1e-9;
  return (
    <div className={frame.row}>
      <span className={frame.label}>Price/bar ratio</span>
      <div className={frame.control}>
        <NumberField
          label="Price/bar ratio"
          value={kept ? typed : Number(gannRatioText(ratio ?? 0))}
          min={1e-15}
          disabled={ratio === null}
          onChange={(next) => {
            setTyped(next);
            const range = next * Math.abs(to - from) * (second.price < first.price ? -1 : 1);
            onDrawing({
              ...drawing,
              points: [first, { ...second, price: first.price + range }],
            });
          }}
        />
      </div>
    </div>
  );
}

/**
 * A Gann fan's Style (D7e), as TradingView's Help Center has it (its page: its text, and its image
 * of 2025): its nine lines, "1/8" to "8/1", one in each row, each with its own color, thickness and
 * style, greyed while it's off; Use one color; Background, its opacity; Labels.
 */
function GannFanStyle({
  drawing,
  onStyle,
  onDrawing,
}: {
  drawing: Drawing;
  onStyle(change: Partial<DrawingStyle>): void;
  onDrawing(drawing: Drawing): void;
}) {
  const { style } = drawing;
  const { fib, levels } = style;
  const set = (index: number, change: Partial<DrawingLevel>) =>
    onStyle({ levels: levelSet(levels, index, change) });
  return (
    <>
      {levels
        .map((level, index) => ({ level, index, name: levelName(drawing.tool, index) ?? '' }))
        .map(({ level, index, name }) => (
          <CheckRow
            key={name}
            label={name}
            checked={level.visible}
            onChecked={(visible) => set(index, { visible })}
          >
            <LineSwatch
              label={name}
              look={level}
              disabled={!level.visible}
              onLook={(change) => set(index, change)}
            />
          </CheckRow>
        ))}
      <OneColorRow drawing={drawing} onDrawing={onDrawing} />
      <BackgroundRow fill={style.fill} opacityOnly onFill={(fill) => onStyle({ fill })} />
      <Check
        label="Labels"
        checked={fib.showLevels}
        onChange={(showLevels) => onStyle({ fib: { ...fib, showLevels } })}
      />
    </>
  );
}

/**
 * Where a Fib tool's labels, or its text, are written on each level: left, center or right of it,
 * then over it ("Top"), on it or under it, as a line's text is named (LINE_V_NAMES; D7a); or a
 * time tool's, at the top, middle or bottom of its pane, the places they name (D7c).
 */
function FibPlace({
  name,
  h,
  v,
  places = 'line',
  onChange,
}: {
  name: string;
  h: HAlign;
  v: VAlign;
  places?: 'line' | 'pane';
  onChange(change: { h?: HAlign; v?: VAlign }): void;
}) {
  const order = places === 'line' ? LINE_V_ORDER : V_ALIGNS;
  const names = places === 'line' ? LINE_V_NAMES : ALIGN_V_NAMES;
  return (
    <div className={styles.fibPair}>
      <Dropdown
        label={`${name} horizontal`}
        value={h}
        options={H_ALIGNS.map((value) => ({ value, label: ALIGN_H_NAMES[value] }))}
        onChange={(value) => onChange({ h: value as HAlign })}
      />
      <Dropdown
        label={`${name} vertical`}
        value={v}
        options={order.map((value) => ({ value, label: names[value] }))}
        onChange={(value) => onChange({ v: value as VAlign })}
      />
    </div>
  );
}

/** A Regression trend's Style (Help Center): Base, Up, Down, Extend lines, Pearson's R. */
function RegressionStyle({
  style,
  onStyle,
}: {
  style: DrawingStyle;
  onStyle(change: Partial<DrawingStyle>): void;
}) {
  const { regression } = style;
  const setLine = (which: 'up' | 'down', change: Partial<RegressionSettings['up']>) =>
    onStyle({ regression: { ...regression, [which]: { ...regression[which], ...change } } });
  return (
    <>
      <CheckRow
        label="Base"
        checked={style.lineVisible}
        onChecked={(lineVisible) => onStyle({ lineVisible })}
      >
        <LineSwatch label="Base" look={style} onLook={onStyle} />
      </CheckRow>
      <CheckRow
        label="Up"
        checked={regression.up.visible}
        onChecked={(visible) => setLine('up', { visible })}
      >
        <LineSwatch label="Up" look={regression.up} onLook={(change) => setLine('up', change)} />
      </CheckRow>
      <CheckRow
        label="Down"
        checked={regression.down.visible}
        onChecked={(visible) => setLine('down', { visible })}
      >
        <LineSwatch
          label="Down"
          look={regression.down}
          onLook={(change) => setLine('down', change)}
        />
      </CheckRow>
      <Check
        label="Extend lines"
        checked={style.extendLines}
        onChange={(extendLines) => onStyle({ extendLines })}
      />
      <Check
        label="Pearson's R"
        checked={regression.showPearsons}
        onChange={(showPearsons) => onStyle({ regression: { ...regression, showPearsons } })}
      />
    </>
  );
}

/**
 * A Regression trend's Inputs (Help Center): its deviations, each used or not, and its source.
 */
function InputsTab({
  settings,
  onSettings,
}: {
  settings: RegressionSettings;
  onSettings(change: Partial<RegressionSettings>): void;
}) {
  return (
    <>
      <CheckRow
        label="Upper deviation"
        checked={settings.useUpperDeviation}
        onChecked={(useUpperDeviation) => onSettings({ useUpperDeviation })}
      >
        <div className={frame.control}>
          <NumberField
            label="Upper deviation"
            value={settings.upperDeviation}
            min={-MAX_DEVIATION}
            max={MAX_DEVIATION}
            onChange={(upperDeviation) => onSettings({ upperDeviation })}
          />
        </div>
      </CheckRow>
      <CheckRow
        label="Lower deviation"
        checked={settings.useLowerDeviation}
        onChecked={(useLowerDeviation) => onSettings({ useLowerDeviation })}
      >
        <div className={frame.control}>
          <NumberField
            label="Lower deviation"
            value={settings.lowerDeviation}
            min={-MAX_DEVIATION}
            max={MAX_DEVIATION}
            onChange={(lowerDeviation) => onSettings({ lowerDeviation })}
          />
        </div>
      </CheckRow>
      <Row label="Source">
        <Dropdown
          label="Source"
          value={settings.source}
          options={PRICE_SOURCES.map((source) => ({ value: source, label: source }))}
          onChange={(value) => onSettings({ source: value as PriceSource })}
        />
      </Row>
    </>
  );
}

/**
 * The names and order of a drawing's vertical text alignments, or null where it has none to
 * choose: a line's TradingView's own ("Top" above it; D4c), a vertical line's along it as they
 * say, a channel's over it, inside it or under it, a rectangle's over it, inside it or under it;
 * a circle's, an ellipse's, an Arrow marker's and an Arrow mark's text goes where its shape puts
 * it (D4a, D4c).
 */
function verticalNamesOf(
  drawing: Drawing,
): { names: Record<VAlign, string>; order: readonly VAlign[] } | null {
  const options = TOOL_OPTIONS[drawing.tool];
  // A measurer's text sits in its box's middle, its Text tab with no alignment (TradingView's
  // image of a Date and price range's, 18 August 2026; D6a).
  if (isMeasurerTool(drawing.tool)) return null;
  // The channels' text frames first (D2): over the channel, inside it or under it.
  if (options.fill === 'color' && !isGeometricTool(drawing.tool)) {
    return { names: CHANNEL_V_NAMES, order: V_ALIGNS };
  }
  if (options.textPlace === 'line') {
    return drawing.tool === 'vertical-line'
      ? { names: ALIGN_V_NAMES, order: V_ALIGNS }
      : { names: LINE_V_NAMES, order: LINE_V_ORDER };
  }
  if (options.textPlace === 'box') return { names: ALIGN_V_NAMES, order: V_ALIGNS };
  return null;
}

/**
 * A drawing's Text tab, as TradingView's shows it (its images of a trend line's, a rectangle's
 * and an Arrow mark's, September 2025; D4c): the text's color, size, Bold and Italic on one row,
 * the text under them, then one "Text alignment" row, vertical then horizontal, where the
 * drawing has one. A Text's has its box's rows instead: Background and Border, each on or off
 * with its color, and Text wrap (TradingView's image of its dialog, 2025; D5a); a Pin's, a
 * Callout's and a Comment's their own (`TextBoxRows`; D5b). A Note's and a Comment's look has
 * "Text" before it, a Comment's no Bold or Italic (their images, 2025 and 2024; D5b). A vertical
 * line's has a "Text orientation" row under its alignment's, one drop-down as wide as the
 * alignment's first, under it (TradingView's image of 19 September 2025; typing on lines). A
 * Signpost's has no color: its size, Bold and Italic ("Allows you to change the text font size.
 * You can also apply bold and/or italic formatting": its Help Center; D5c).
 */
function TextTab({
  text,
  names,
  label,
  emphasis = true,
  rows = 4,
  orientation = false,
  colored = true,
  onText,
  children,
}: {
  text: DrawingText;
  /** The vertical alignments' names and order, or none to choose. */
  names: { names: Record<VAlign, string>; order: readonly VAlign[] } | null;
  /** A name before the text's look ("Text": a Note's, a Comment's). */
  label?: string | undefined;
  /** Bold and Italic (not a Comment's). */
  emphasis?: boolean;
  /** The text area's rows: 8 where it's the dialog's main field (`TALL_TEXT`), else 4. */
  rows?: number;
  /** The Text orientation row (a vertical line's). */
  orientation?: boolean;
  /** The text's color (not a Signpost's: TOOL_OPTIONS' textColor). */
  colored?: boolean;
  onText(change: Partial<DrawingText>): void;
  /** The rows of the box round the text, under the text (`TextBoxRows`). */
  children?: ReactNode;
}) {
  return (
    <>
      <div className={styles.textStyleRow}>
        {label && <span className={styles.textStyleName}>{label}</span>}
        <TextLook look={text} emphasis={emphasis} colored={colored} onLook={onText} />
      </div>
      <textarea
        className={frame.textArea}
        aria-label="Text"
        placeholder="Add text"
        rows={rows}
        maxLength={MAX_DRAWING_TEXT}
        value={text.value}
        onChange={(event) => onText({ value: event.target.value })}
      />
      {children}
      {names && (
        <div className={frame.row}>
          <span className={frame.label}>Text alignment</span>
          <div className={styles.alignControls}>
            <Dropdown
              label="Vertical alignment"
              value={text.alignV}
              options={names.order.map((align) => ({ value: align, label: names.names[align] }))}
              onChange={(value) => onText({ alignV: value as VAlign })}
            />
            <Dropdown
              label="Horizontal alignment"
              value={text.alignH}
              options={H_ALIGNS.map((align) => ({ value: align, label: ALIGN_H_NAMES[align] }))}
              onChange={(value) => onText({ alignH: value as HAlign })}
            />
          </div>
        </div>
      )}
      {orientation && (
        <div className={frame.row}>
          <span className={frame.label}>Text orientation</span>
          <div className={styles.alignControls} data-single="">
            <Dropdown
              label="Text orientation"
              value={text.orientation}
              options={TEXT_ORIENTATIONS.map((value) => ({
                value,
                label: ORIENTATION_NAMES[value],
              }))}
              onChange={(value) => onText({ orientation: value as TextOrientation })}
            />
          </div>
        </div>
      )}
    </>
  );
}

/** A text's look: a drawing's text's, a Price note's label's (`DrawingLabel`). */
interface TextLookValue {
  color: string;
  size: number;
  bold: boolean;
  italic: boolean;
}

/**
 * A text's color, its size, and Bold and Italic where it has them, side by side: a Text tab's
 * first row, a Price note's "Label text" and a Price label's "Text" on their Style tabs
 * (TradingView's images of them, 2026 and 2025; D5b). `label` names their controls: "Label text
 * color", "Label font size", "Label bold", "Label italic" for a Price note's label.
 */
function TextLook({
  look,
  label = '',
  emphasis = true,
  colored = true,
  onLook,
}: {
  look: TextLookValue;
  label?: string;
  emphasis?: boolean;
  /** Its color's swatch first (not a Signpost's, D5c). */
  colored?: boolean;
  onLook(change: Partial<TextLookValue>): void;
}) {
  const named = (name: string) => (label ? `${label} ${name.toLowerCase()}` : name);
  return (
    <div className={styles.textLook}>
      {colored && (
        <ColorField
          label={named('Text color')}
          color={look.color}
          onChange={(color) => onLook({ color })}
        />
      )}
      <div className={styles.textSize}>
        <Dropdown
          label={named('Font size')}
          value={String(look.size)}
          options={textSizeChoices(look.size).map((size) => ({
            value: String(size),
            label: String(size),
          }))}
          onChange={(value) => onLook({ size: Number(value) })}
        />
      </div>
      {emphasis && (
        <>
          <button
            type="button"
            className={styles.toggle}
            aria-label={named('Bold')}
            aria-pressed={look.bold}
            title="Bold"
            onClick={() => onLook({ bold: !look.bold })}
          >
            <strong>B</strong>
          </button>
          <button
            type="button"
            className={styles.toggle}
            aria-label={named('Italic')}
            aria-pressed={look.italic}
            title="Italic"
            onClick={() => onLook({ italic: !look.italic })}
          >
            <em>I</em>
          </button>
        </>
      )}
    </div>
  );
}

/** A row with its name and a swatch (or a swatch and its line) on the right. */
function SwatchRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={frame.row}>
      <span className={frame.label}>{label}</span>
      {children}
    </div>
  );
}

/**
 * The box round a drawing's text, on its Text tab under the text, as TradingView's dialogs show
 * it: a Text's Background and Border, each on or off with its color, and Text wrap (its image of
 * 2025; D5a); a Pin's Background and Border the same, without Text wrap (its Help Center: its
 * dialog isn't seen, provisional §11); a Callout's Background, its Border's color and thickness
 * (the drawing's line), and Text wrap; a Comment's Background and Border, colors alone (their
 * images, 2025 and 2024: no checkboxes, both always shown; D5b). A Note's are on its Style tab.
 */
function TextBoxRows({
  drawing,
  onStyle,
}: {
  drawing: Drawing;
  onStyle(change: Partial<DrawingStyle>): void;
}) {
  const { style } = drawing;
  const { text } = style;
  const setText = (change: Partial<DrawingText>) => onStyle({ text: { ...text, ...change } });
  const background = (
    <ColorField
      label="Background"
      color={text.background.color}
      onChange={(color) => setText({ background: { ...text.background, color } })}
    />
  );
  switch (drawing.tool) {
    case 'text':
    case 'pin':
      return (
        <>
          <CheckRow
            label="Background"
            checked={text.background.on}
            onChecked={(on) => setText({ background: { ...text.background, on } })}
          >
            {background}
          </CheckRow>
          <CheckRow
            label="Border"
            checked={text.border.on}
            onChecked={(on) => setText({ border: { ...text.border, on } })}
          >
            <ColorField
              label="Border"
              color={text.border.color}
              onChange={(color) => setText({ border: { ...text.border, color } })}
            />
          </CheckRow>
          {drawing.tool === 'text' && (
            <Check label="Text wrap" checked={text.wrap} onChange={(wrap) => setText({ wrap })} />
          )}
        </>
      );
    case 'callout':
      return (
        <>
          <SwatchRow label="Background">{background}</SwatchRow>
          <SwatchRow label="Border">
            <ColorField
              label="Border"
              color={style.color}
              onChange={(color) => onStyle({ color })}
              line={{
                width: style.width,
                lineStyle: 'solid',
                onWidth: (width) => onStyle({ width }),
              }}
            />
          </SwatchRow>
          <Check label="Text wrap" checked={text.wrap} onChange={(wrap) => setText({ wrap })} />
        </>
      );
    case 'comment':
      return (
        <>
          <SwatchRow label="Background">{background}</SwatchRow>
          <SwatchRow label="Border">
            <ColorField
              label="Border"
              color={style.color}
              onChange={(color) => onStyle({ color })}
            />
          </SwatchRow>
        </>
      );
    default:
      return null;
  }
}

/**
 * A Table's Style tab, as TradingView's image shows it (its Help Center, Table drawing tool,
 * September 2025; D5c): Background, its color with its opacity ("Allows you to change the color
 * and opacity level for the table background"), Border, its color, Text, its color and size, and
 * Text alignment across the cells, one drop-down (the image's is hidden under a color list: as a
 * vertical line's Text orientation, provisional §11). No checkboxes: its background is always
 * shown, none being 0% opacity.
 */
function TableStyle({
  drawing,
  onStyle,
}: {
  drawing: Drawing;
  onStyle(change: Partial<DrawingStyle>): void;
}) {
  const { style } = drawing;
  const { text } = style;
  const setText = (change: Partial<DrawingText>) => onStyle({ text: { ...text, ...change } });
  return (
    <>
      <SwatchRow label="Background">
        <ColorField
          label="Background"
          color={style.fill.color}
          onChange={(color) => onStyle({ fill: { on: true, color } })}
        />
      </SwatchRow>
      <SwatchRow label="Border">
        <ColorField label="Border" color={style.color} onChange={(color) => onStyle({ color })} />
      </SwatchRow>
      <SwatchRow label="Text">
        <TextLook look={text} emphasis={false} onLook={setText} />
      </SwatchRow>
      <div className={frame.row}>
        <span className={frame.label}>Text alignment</span>
        <div className={styles.alignControls} data-single="">
          <Dropdown
            label="Text alignment"
            value={text.alignH}
            options={H_ALIGNS.map((align) => ({ value: align, label: ALIGN_H_NAMES[align] }))}
            onChange={(value) => setText({ alignH: value as HAlign })}
          />
        </div>
      </div>
    </>
  );
}

/**
 * A note's Style tab, as TradingView's dialogs show it (D5b): a Note's Label background and Label
 * border, each on or off with its color, then its Line color (its image of 2025); a Price note's
 * Label text (its color, size, Bold, Italic), Label background, Label border and Line color, with
 * no checkboxes (its image of 2026); a Price label's Text (its color and size), Background and
 * Border (its image of 2025); a Flag mark's "Flag" (its image of January 2025); a Pin's marker,
 * "Marker" (the Charting Library's markerColor: its dialog isn't seen, provisional §11). A
 * Callout and a Comment have no Style tab.
 */
function NoteStyle({
  drawing,
  onStyle,
}: {
  drawing: Drawing;
  onStyle(change: Partial<DrawingStyle>): void;
}) {
  const { style } = drawing;
  const { text, label } = style;
  const setText = (change: Partial<DrawingText>) => onStyle({ text: { ...text, ...change } });
  const color = (name: string) => (
    <SwatchRow label={name}>
      <ColorField label={name} color={style.color} onChange={(next) => onStyle({ color: next })} />
    </SwatchRow>
  );
  switch (drawing.tool) {
    case 'note':
      return (
        <>
          <CheckRow
            label="Label background"
            checked={text.background.on}
            onChecked={(on) => setText({ background: { ...text.background, on } })}
          >
            <ColorField
              label="Label background"
              color={text.background.color}
              onChange={(next) => setText({ background: { ...text.background, color: next } })}
            />
          </CheckRow>
          <CheckRow
            label="Label border"
            checked={text.border.on}
            onChecked={(on) => setText({ border: { ...text.border, on } })}
          >
            <ColorField
              label="Label border"
              color={text.border.color}
              onChange={(next) => setText({ border: { ...text.border, color: next } })}
            />
          </CheckRow>
          {color('Line color')}
        </>
      );
    case 'price-note':
      return (
        <>
          <SwatchRow label="Label text">
            <TextLook
              look={label}
              label="Label"
              onLook={(change) => onStyle({ label: { ...label, ...change } })}
            />
          </SwatchRow>
          <SwatchRow label="Label background">
            <ColorField
              label="Label background"
              color={label.background}
              onChange={(background) => onStyle({ label: { ...label, background } })}
            />
          </SwatchRow>
          <SwatchRow label="Label border">
            <ColorField
              label="Label border"
              color={label.border}
              onChange={(border) => onStyle({ label: { ...label, border } })}
            />
          </SwatchRow>
          {color('Line color')}
        </>
      );
    case 'price-label':
      return (
        <>
          <SwatchRow label="Text">
            <TextLook look={text} emphasis={false} onLook={setText} />
          </SwatchRow>
          <SwatchRow label="Background">
            <ColorField
              label="Background"
              color={text.background.color}
              onChange={(next) => setText({ background: { ...text.background, color: next } })}
            />
          </SwatchRow>
          {color('Border')}
        </>
      );
    case 'pin':
      return color('Marker');
    default:
      return color('Flag');
  }
}

/**
 * A chart pattern's Style tab, as TradingView's dialogs show it (its Help Center's images of 2025
 * and 2026; D8a): Label, its labels' color, size, Bold and Italic; Border, its color and thickness;
 * and Background, which an ABCD and a Three drives pattern don't have. A Head and shoulders' dialog
 * isn't seen: it's the XABCD's here (provisional, §11).
 */
function PatternStyle({
  drawing,
  onStyle,
}: {
  drawing: Drawing;
  onStyle(change: Partial<DrawingStyle>): void;
}) {
  const { style } = drawing;
  const { text } = style;
  const options = TOOL_OPTIONS[drawing.tool];
  return (
    <>
      <SwatchRow label="Label">
        <TextLook
          look={text}
          label="Label"
          onLook={(change) => onStyle({ text: { ...text, ...change } })}
        />
      </SwatchRow>
      <LineRow
        name={options.lineName}
        style={style}
        onStyle={onStyle}
        ends={options.ends}
        styled={options.styledLine}
      />
      {options.fill !== 'none' && (
        <BackgroundRow fill={style.fill} opacityOnly={false} onFill={(fill) => onStyle({ fill })} />
      )}
    </>
  );
}

/** A position's Stats drop-down. */
const POSITION_CHOICES = POSITION_STATS.map((key) => ({ key, name: POSITION_STAT_NAMES[key] }));

/**
 * A Long or Short position's Style tab (D9a), as TradingView's Help Center has it (Long position:
 * its text, and its image of February 2026): Lines, a color and a thickness; Stop color, then
 * Target color; Text, its labels' color and size; Price labels; then INFO: Stats, thirteen in one
 * drop-down, Compact stats mode and Always show stats.
 */
function PositionStyle({
  style,
  onStyle,
}: {
  style: DrawingStyle;
  onStyle(change: Partial<DrawingStyle>): void;
}) {
  const { position, text } = style;
  const set = (change: Partial<PositionSettings>) =>
    onStyle({ position: { ...position, ...change } });
  return (
    <>
      <LineRow name="Lines" style={style} onStyle={onStyle} ends={false} styled={false} />
      <SwatchRow label="Stop color">
        <ColorField
          label="Stop color"
          color={position.stopColor}
          onChange={(stopColor) => set({ stopColor })}
        />
      </SwatchRow>
      <SwatchRow label="Target color">
        <ColorField
          label="Target color"
          color={position.profitColor}
          onChange={(profitColor) => set({ profitColor })}
        />
      </SwatchRow>
      <SwatchRow label="Text">
        <TextLook
          look={text}
          emphasis={false}
          onLook={(change) => onStyle({ text: { ...text, ...change } })}
        />
      </SwatchRow>
      <Check
        label="Price labels"
        checked={style.showPriceLabels}
        onChange={(showPriceLabels) => onStyle({ showPriceLabels })}
      />
      <h3 className={frame.section}>Info</h3>
      <Row label="Stats">
        <StatsField
          stats={position.stats}
          choices={POSITION_CHOICES}
          onChange={(stats) => set({ stats })}
        />
      </Row>
      <Check
        label="Compact stats mode"
        checked={position.compact}
        onChange={(compact) => set({ compact })}
      />
      <Check
        label="Always show stats"
        checked={style.alwaysShowStats}
        onChange={(alwaysShowStats) => onStyle({ alwaysShowStats })}
      />
    </>
  );
}

/**
 * A Position forecast's Style tab (D9b), as TradingView's Help Center's image of 2025 has it: Line, a
 * color and a thickness, then its labels' and its result's ten colors, a row each.
 */
function ForecastStyle({
  style,
  onStyle,
}: {
  style: DrawingStyle;
  onStyle(change: Partial<DrawingStyle>): void;
}) {
  const { forecast } = style;
  return (
    <>
      <LineRow name="Line" style={style} onStyle={onStyle} ends={false} styled={false} />
      {FORECAST_COLORS.map((key) => (
        <SwatchRow key={key} label={FORECAST_COLOR_NAMES[key]}>
          <ColorField
            label={FORECAST_COLOR_NAMES[key]}
            color={forecast[key]}
            onChange={(color) => onStyle({ forecast: { ...forecast, [key]: color } })}
          />
        </SwatchRow>
      ))}
    </>
  );
}

/** A Bars pattern's Mode drop-down. */
const PATTERN_CHOICES = PATTERN_MODES.map((mode) => ({
  value: mode,
  label: PATTERN_MODE_NAMES[mode],
}));

/**
 * A Bars pattern's Style tab (D9b), as its Help Center's images of 2025 have it: Color, Mode,
 * Mirrored and Flipped.
 */
function BarsPatternStyle({
  style,
  onStyle,
}: {
  style: DrawingStyle;
  onStyle(change: Partial<DrawingStyle>): void;
}) {
  const { pattern } = style;
  const set = (change: Partial<PatternSettings>) => onStyle({ pattern: { ...pattern, ...change } });
  return (
    <>
      <SwatchRow label="Color">
        <ColorField label="Color" color={style.color} onChange={(color) => onStyle({ color })} />
      </SwatchRow>
      <Row label="Mode">
        <Dropdown
          label="Mode"
          value={pattern.mode}
          options={PATTERN_CHOICES}
          onChange={(mode) => set({ mode: mode as PatternMode })}
        />
      </Row>
      <Check
        label="Mirrored"
        checked={pattern.mirrored}
        onChange={(mirrored) => set({ mirrored })}
      />
      <Check label="Flipped" checked={pattern.flipped} onChange={(flipped) => set({ flipped })} />
    </>
  );
}

/**
 * A Ghost feed's Inputs tab (D9b), as its Help Center's image of 2025 has it: how high its candles
 * are on average, in the symbol's smallest moves, and how far they stray from that.
 */
function GhostInputs({
  ghost,
  onGhost,
}: {
  ghost: GhostSettings;
  onGhost(change: Partial<GhostSettings>): void;
}) {
  return (
    <>
      <Row label="Avg HL in minticks">
        <NumberField
          label="Avg HL in minticks"
          value={ghost.averageHL}
          step={1}
          min={MIN_GHOST_AVERAGE}
          max={MAX_GHOST_AVERAGE}
          onChange={(averageHL) => onGhost({ averageHL })}
        />
      </Row>
      <Row label="Variance">
        <NumberField
          label="Variance"
          value={ghost.variance}
          step={1}
          min={0}
          max={MAX_GHOST_VARIANCE}
          onChange={(variance) => onGhost({ variance })}
        />
      </Row>
    </>
  );
}

/**
 * A Ghost feed's Style tab (D9b), as its Help Center's image of 2025 has it: Candles, a color for one
 * that rises and one for one that falls; Borders, on or off, with two of their own; Wick, on or off,
 * with one; and Transparency, all three's.
 */
function GhostStyle({
  style,
  onStyle,
}: {
  style: DrawingStyle;
  onStyle(change: Partial<DrawingStyle>): void;
}) {
  const { ghost } = style;
  const set = (change: Partial<GhostSettings>) => onStyle({ ghost: { ...ghost, ...change } });
  // The two swatches of a row have no names of their own there (ours, §11).
  const swatch = (label: string, key: 'up' | 'down' | 'borderUp' | 'borderDown' | 'wickColor') => (
    <ColorField label={label} color={ghost[key]} onChange={(color) => set({ [key]: color })} />
  );
  return (
    <>
      <SwatchRow label="Candles">
        <div className={styles.lineRow}>
          {swatch('Candles up', 'up')}
          {swatch('Candles down', 'down')}
        </div>
      </SwatchRow>
      <CheckRow label="Borders" checked={ghost.borders} onChecked={(borders) => set({ borders })}>
        <div className={styles.lineRow}>
          {swatch('Borders up', 'borderUp')}
          {swatch('Borders down', 'borderDown')}
        </div>
      </CheckRow>
      <CheckRow label="Wick" checked={ghost.wick} onChecked={(wick) => set({ wick })}>
        {swatch('Wick color', 'wickColor')}
      </CheckRow>
      <SwatchRow label="Transparency">
        <TransparencySlider
          value={style.transparency}
          narrow
          onChange={(transparency) => onStyle({ transparency })}
        />
      </SwatchRow>
    </>
  );
}

/**
 * A Sector's Style tab (D9b), as its Help Center's image of 2025 has it: Background, its color at the
 * centre and the one at the arc, always shown, and Border, a color and a thickness.
 */
function SectorStyle({
  style,
  onStyle,
}: {
  style: DrawingStyle;
  onStyle(change: Partial<DrawingStyle>): void;
}) {
  const { sector } = style;
  const { lineName } = TOOL_OPTIONS.sector;
  return (
    <>
      <SwatchRow label="Background">
        <div className={styles.lineRow}>
          <ColorField
            label="Background color 1"
            color={sector.from}
            onChange={(from) => onStyle({ sector: { ...sector, from } })}
          />
          <ColorField
            label="Background color 2"
            color={sector.to}
            onChange={(to) => onStyle({ sector: { ...sector, to } })}
          />
        </div>
      </SwatchRow>
      <LineRow name={lineName} style={style} onStyle={onStyle} ends={false} styled={false} />
    </>
  );
}

/** What the (i) beside an Anchored VWAP's Bands Calculation Mode says, in TradingView's words. */
const BANDS_HELP =
  "Determines the units used to calculate the distance of the bands. When 'Percentage' is selected, a multiplier of 1 means 1%.";

/**
 * An Anchored VWAP's Inputs tab (D9c), as a guide's pictures of TradingView's have it (2024,
 * docs/SPEC.md §4.60): how its bands are worked out, each pair of them on or off with its
 * multiplier, and its Source.
 */
function VwapInputs({ vwap, onVwap }: { vwap: VwapSettings; onVwap(vwap: VwapSettings): void }) {
  return (
    <>
      <h3 className={frame.section}>Bands settings</h3>
      <div className={frame.row}>
        <span className={frame.label}>
          Bands Calculation Mode
          <span className={frame.tooltip} role="img" title={BANDS_HELP} aria-label={BANDS_HELP}>
            ⓘ
          </span>
        </span>
        <div className={styles.wideControl}>
          <Dropdown
            label="Bands Calculation Mode"
            value={vwap.mode}
            options={namedOptions(VWAP_BAND_MODES, VWAP_BAND_MODE_NAMES)}
            onChange={(mode) => onVwap({ ...vwap, mode: mode as VwapBandMode })}
          />
        </div>
      </div>
      {vwap.bands.map((band, i) => {
        const name = `Bands Multiplier #${i + 1}`;
        const set = (change: Partial<VwapBand>) => onVwap(withBand(vwap, i, change));
        return (
          <CheckRow key={name} label={name} checked={band.on} onChecked={(on) => set({ on })}>
            <div className={frame.control}>
              <NumberField
                label={name}
                value={band.multiplier}
                step={VWAP_MULTIPLIER_STEP}
                min={0}
                max={MAX_VWAP_MULTIPLIER}
                onChange={(multiplier) => set({ multiplier })}
              />
            </div>
          </CheckRow>
        );
      })}
      <Row label="Source">
        <Dropdown
          label="Source"
          value={vwap.source}
          options={PRICE_SOURCES.map((source) => ({ value: source, label: source }))}
          onChange={(source) => onVwap({ ...vwap, source: source as PriceSource })}
        />
      </Row>
    </>
  );
}

const withBand = (vwap: VwapSettings, index: number, change: Partial<VwapBand>): VwapSettings => ({
  ...vwap,
  bands: vwap.bands.map((band, i) => (i === index ? { ...band, ...change } : band)),
});

/** A drop-down's choices, in order, from their names. */
const namedOptions = <T extends string>(values: readonly T[], names: Record<T, string>) =>
  values.map((value) => ({ value, label: names[value] }));

/**
 * An Anchored VWAP's Style tab (D9c), as its Help Center's image of 2025 has it: the VWAP's own
 * line, each pair of bands' lower and upper line, on or off, the first pair's Background after
 * them, and its Price label.
 */
function VwapStyle({
  style,
  vwap,
  onStyle,
}: {
  style: DrawingStyle;
  vwap: VwapSettings;
  onStyle(change: Partial<DrawingStyle>): void;
}) {
  const set = (change: Partial<VwapSettings>) => onStyle({ vwap: { ...vwap, ...change } });
  const band = (i: number, which: 'lower' | 'upper', look: DrawingLine) => (
    <LineCheckRow
      label={`${which === 'lower' ? 'Lower' : 'Upper'} band #${i + 1}`}
      look={look}
      onLook={(next) => onStyle({ vwap: withBand(vwap, i, { [which]: next }) })}
    />
  );
  return (
    <>
      <LineRow name="VWAP" style={style} onStyle={onStyle} ends={false} />
      {vwap.bands.map((item, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: three pairs, always, in this order
        <Fragment key={i}>
          {band(i, 'lower', item.lower)}
          {band(i, 'upper', item.upper)}
          {i === 0 && (
            <CheckRow
              label="Background #1"
              checked={vwap.background.on}
              onChecked={(on) => set({ background: { ...vwap.background, on } })}
            >
              <ColorField
                label="Background #1"
                color={vwap.background.color}
                onChange={(color) => set({ background: { ...vwap.background, color } })}
              />
            </CheckRow>
          )}
        </Fragment>
      ))}
      <Check
        label="Price label"
        checked={vwap.priceLabel}
        onChange={(priceLabel) => set({ priceLabel })}
      />
    </>
  );
}

/** A line on or off, its color, thickness and style in its swatch. */
function LineCheckRow({
  label,
  look,
  onLook,
}: {
  label: string;
  look: DrawingLine;
  onLook(look: DrawingLine): void;
}) {
  return (
    <CheckRow
      label={label}
      checked={look.visible}
      onChecked={(visible) => onLook({ ...look, visible })}
    >
      <LineSwatch label={label} look={look} onLook={(change) => onLook({ ...look, ...change })} />
    </CheckRow>
  );
}

/**
 * A volume profile's Inputs tab (D9c), as its Help Center's images of 2025 have it: how its rows
 * are cut, what each shows, how much of the volume its value area holds, and for a Fixed range one
 * Extend Right.
 */
function ProfileInputs({
  tool,
  profile,
  onProfile,
}: {
  tool: DrawingTool;
  profile: ProfileSettings;
  onProfile(profile: ProfileSettings): void;
}) {
  const set = (change: Partial<ProfileSettings>) => onProfile({ ...profile, ...change });
  return (
    <>
      <Row label="Rows Layout">
        <Dropdown
          label="Rows Layout"
          value={profile.layout}
          options={namedOptions(ROWS_LAYOUTS, ROWS_LAYOUT_NAMES)}
          onChange={(layout) => set({ layout: layout as RowsLayout })}
        />
      </Row>
      <Row label="Row Size">
        <NumberField
          label="Row Size"
          value={profile.rowSize}
          step={1}
          min={MIN_ROW_SIZE}
          max={MAX_ROW_SIZE}
          onChange={(rowSize) => set({ rowSize: Math.round(rowSize) })}
        />
      </Row>
      <Row label="Volume">
        <Dropdown
          label="Volume"
          value={profile.volume}
          options={namedOptions(PROFILE_VOLUMES, PROFILE_VOLUME_NAMES)}
          onChange={(volume) => set({ volume: volume as ProfileVolume })}
        />
      </Row>
      <Row label="Value Area Volume">
        <NumberField
          label="Value Area Volume"
          value={profile.valueArea}
          step={1}
          min={0}
          max={100}
          onChange={(valueArea) => set({ valueArea })}
        />
      </Row>
      {tool === 'fixed-range-profile' && (
        <Check
          label="Extend Right"
          checked={profile.extendRight}
          onChange={(extendRight) => set({ extendRight })}
        />
      )}
    </>
  );
}

/** A profile's rows' four colors, as its dialog names them. */
const ROW_COLORS = [
  ['up', 'Up Volume'],
  ['down', 'Down Volume'],
  ['areaUp', 'Value Area Up'],
  ['areaDown', 'Value Area Down'],
] as const;
/** Its five lines, as its dialog names them. */
const PROFILE_LINES = [
  ['vah', 'VAH'],
  ['val', 'VAL'],
  ['poc', 'POC'],
  ['developingPoc', 'Developing POC'],
  ['developingArea', 'Developing VA'],
] as const;

/**
 * A volume profile's Style tab (D9c), as videos' stills of 2025 and 2026 have it: the Volume
 * profile, on or off, and under it, set in, its Values, its Width, its Placement and its rows'
 * colors; its lines, each on or off; the Histogram Box's color; and for an Anchored one Labels on
 * price scale (docs/SPEC.md §4.60).
 */
function ProfileStyle({
  tool,
  profile,
  onProfile,
}: {
  tool: DrawingTool;
  profile: ProfileSettings;
  onProfile(profile: ProfileSettings): void;
}) {
  const set = (change: Partial<ProfileSettings>) => onProfile({ ...profile, ...change });
  return (
    <>
      <Check
        label="Volume profile"
        checked={profile.histogram}
        onChange={(histogram) => set({ histogram })}
      />
      <div className={styles.setIn}>
        <CheckRow label="Values" checked={profile.values} onChecked={(values) => set({ values })}>
          <ColorField
            label="Values"
            color={profile.valuesColor}
            onChange={(valuesColor) => set({ valuesColor })}
          />
        </CheckRow>
        <Row label="Width (% of the box)">
          <NumberField
            label="Width (% of the box)"
            value={profile.width}
            step={1}
            min={0}
            max={100}
            onChange={(width) => set({ width })}
          />
        </Row>
        <Row label="Placement">
          <Dropdown
            label="Placement"
            value={profile.placement}
            options={namedOptions(PROFILE_PLACEMENTS, PROFILE_PLACEMENT_NAMES)}
            onChange={(placement) => set({ placement: placement as ProfilePlacement })}
          />
        </Row>
        {ROW_COLORS.map(([key, name]) => (
          <SwatchRow key={key} label={name}>
            <ColorField
              label={name}
              color={profile[key]}
              onChange={(color) => set({ [key]: color })}
            />
          </SwatchRow>
        ))}
      </div>
      {PROFILE_LINES.map(([key, name]) => (
        <LineCheckRow
          key={key}
          label={name}
          look={profile[key]}
          onLook={(look) => set({ [key]: look })}
        />
      ))}
      <SwatchRow label="Histogram Box">
        <ColorField label="Histogram Box" color={profile.box} onChange={(box) => set({ box })} />
      </SwatchRow>
      {tool === 'anchored-profile' && (
        <Check
          label="Labels on price scale"
          checked={profile.priceLabels}
          onChange={(priceLabels) => set({ priceLabels })}
        />
      )}
    </>
  );
}

/**
 * An Elliott wave's Style tab (D8b), as the one picture found of TradingView's has it (a Japanese
 * guide of 31 July 2020, SPEC §4.55; the English words are ours, provisional §11): Color, its lines'
 * and labels'; Wave, a tick that shows its lines or leaves its labels alone, with their thickness
 * beside it; and Degree.
 */
function WaveStyle({
  style,
  onStyle,
}: {
  style: DrawingStyle;
  onStyle(change: Partial<DrawingStyle>): void;
}) {
  return (
    <>
      <SwatchRow label="Color">
        <ColorField label="Color" color={style.color} onChange={(color) => onStyle({ color })} />
      </SwatchRow>
      <CheckRow
        label="Wave"
        checked={style.lineVisible}
        onChecked={(lineVisible) => onStyle({ lineVisible })}
      >
        <ThicknessField
          name="Wave thickness"
          width={style.width}
          onChange={(width) => onStyle({ width })}
        />
      </CheckRow>
      <Row label="Degree">
        <Dropdown
          label="Degree"
          value={style.degree}
          options={ELLIOTT_DEGREES.map((degree) => ({
            value: degree,
            label: ELLIOTT_DEGREE_NAMES[degree],
          }))}
          onChange={(degree) => onStyle({ degree: degree as ElliottDegree })}
        />
      </Row>
    </>
  );
}

/**
 * Each point's price and bar (TradingView's Coordinates tab: "price and bar number"); bars
 * counted from the first loaded. A horizontal line has only a price, a vertical line only a bar,
 * a regression trend only bars (its prices come from them). A parallel channel's third point is
 * its Price offset from the first (Help Center, Parallel channel); a flat top/bottom's and a
 * disjoint channel's third only a price, at the second point's bar. Time cycles' two points have
 * one price between them, which either row sets (D8c). A volume profile's rows are its bars alone,
 * "#1 (bar)" (a Japanese guide's pictures of both: docs/SPEC.md §4.60; D9c).
 */
function CoordinatesTab({
  drawing,
  chart,
  onSet,
}: {
  drawing: Drawing;
  chart: ChartController | null;
  onSet(drawing: Drawing): void;
}) {
  const { tool, points } = drawing;
  const parallel = tool === 'parallel-channel';
  const angled = tool === 'flat-top-bottom' || tool === 'disjoint-channel';
  const profile = isProfileTool(tool);
  const priced = tool !== 'vertical-line' && tool !== 'regression-trend' && !profile;
  const timed = (index: number) =>
    tool !== 'horizontal-line' && chart !== null && !(angled && index === 2);
  const setPoint = (index: number, change: { price?: number; bar?: number }) => {
    const next = points.map((point, i) => {
      if (i !== index) return point;
      return {
        price: change.price ?? point.price,
        time: change.bar !== undefined && chart ? chart.drawingTimeOf(change.bar) : point.time,
      };
    });
    onSet({ ...drawing, points: keptThird(tool, points, settledPoints(tool, next, index)) });
  };
  const [first, , third] = points;
  if (tool === 'signpost')
    return <SignpostCoordinates drawing={drawing} chart={chart} onSet={onSet} />;
  return (
    <>
      {(parallel ? points.slice(0, 2) : points)
        .map((point, index) => ({ point, index, key: `point-${index + 1}` }))
        .map(({ point, index, key }) => (
          <div key={key} className={frame.row}>
            <span className={frame.label}>
              {priced && timed(index)
                ? `#${index + 1} (price, bar)`
                : profile
                  ? `#${index + 1} (bar)`
                  : points.length > 1
                    ? `#${index + 1}`
                    : 'Point'}
            </span>
            <div className={styles.coordinate}>
              {priced && (
                <NumberField
                  label={`Price ${index + 1}`}
                  value={point.price}
                  onChange={(price) => setPoint(index, { price })}
                />
              )}
              {timed(index) && chart && (
                <NumberField
                  label={`Bar ${index + 1}`}
                  value={chart.drawingBarOf(point.time)}
                  step={1}
                  onChange={(bar) => setPoint(index, { bar: Math.round(bar) })}
                />
              )}
            </div>
          </div>
        ))}
      {parallel && first && third && (
        <Row label="Price offset">
          <NumberField
            label="Price offset"
            value={third.price - first.price}
            onChange={(offset) =>
              onSet({
                ...drawing,
                points: points.map((point, i) =>
                  i === 2 ? { time: first.time, price: first.price + offset } : point,
                ),
              })
            }
          />
        </Row>
      )}
    </>
  );
}

/**
 * A Signpost's Coordinates (D5c): its label's vertical position, in % of the way from its bar to
 * the pane's edge, below the bar when less than 0, and its bar ("Price 1: Allows for the precise
 * placement of the Signpost's anchor point using a vertical position % and bar": TradingView's
 * Help Center, Signpost drawing tool). The row's name is as the other tools' "#1 (price, bar)"
 * (its dialog isn't seen, provisional §11); the position shows to 2 decimals.
 */
function SignpostCoordinates({
  drawing,
  chart,
  onSet,
}: {
  drawing: Drawing;
  chart: ChartController | null;
  onSet(drawing: Drawing): void;
}) {
  const [point] = drawing.points;
  const position = drawing.position ?? SIGNPOST_POSITION;
  return (
    <div className={frame.row}>
      <span className={frame.label}>#1 (vertical position %, bar)</span>
      <div className={styles.coordinate}>
        <NumberField
          label="Vertical position 1"
          value={Math.round(position * 100) / 100}
          min={-100}
          max={100}
          onChange={(next) => onSet({ ...drawing, position: next })}
        />
        {chart && point && (
          <NumberField
            label="Bar 1"
            value={chart.drawingBarOf(point.time)}
            step={1}
            onChange={(bar) =>
              onSet({
                ...drawing,
                points: [{ ...point, time: chart.drawingTimeOf(Math.round(bar)) }],
              })
            }
          />
        )}
      </div>
    </div>
  );
}

/**
 * A channel's third point after its first two changed, as the chart keeps it: a parallel
 * channel's at its first point's bar, its price offset kept; a flat top/bottom's and disjoint
 * channel's at its second point's bar.
 */
function keptThird(
  tool: Drawing['tool'],
  before: readonly DrawingPoint[],
  after: DrawingPoint[],
): DrawingPoint[] {
  const [a, b, c] = after;
  const [a0, , c0] = before;
  if (!a || !b || !c) return after;
  if (tool === 'parallel-channel' && a0 && c0 && c === c0) {
    return [a, b, { time: a.time, price: a.price + (c0.price - a0.price) }];
  }
  if (tool === 'flat-top-bottom' || tool === 'disjoint-channel') {
    return [a, b, { time: b.time, price: c.price }];
  }
  return after;
}

/** A number field that takes what's typed once it's a number. */
function NumberField({
  label,
  value,
  step = 'any',
  min,
  max,
  disabled = false,
  onChange,
}: {
  label: string;
  value: number;
  step?: number | 'any';
  min?: number;
  max?: number;
  disabled?: boolean;
  onChange(value: number): void;
}) {
  const [text, setText] = useState(String(value));
  const shown = useRef(value);
  // Changed from outside (another field, undo): the field follows.
  if (shown.current !== value && Number(text) !== value) {
    shown.current = value;
    setText(String(value));
  }
  return (
    <input
      type="number"
      className={frame.number}
      aria-label={label}
      value={text}
      step={step}
      min={min}
      max={max}
      disabled={disabled}
      onChange={(event) => {
        setText(event.target.value);
        const number = Number(event.target.value);
        if (event.target.value.trim() === '' || !Number.isFinite(number)) return;
        if ((min !== undefined && number < min) || (max !== undefined && number > max)) return;
        shown.current = number;
        onChange(number);
      }}
    />
  );
}

/** Which intervals it shows on (Help Center, How to set drawing visibility on intervals). */
function VisibilityTab({
  drawing,
  onSet,
}: {
  drawing: Drawing;
  onSet(visibility: Drawing['visibility']): void;
}) {
  const { visibility } = drawing;
  return (
    <>
      {VISIBILITY_UNITS.map((unit) => {
        const row = visibility[unit];
        const limits = VISIBILITY_LIMITS[unit];
        const setRow = (change: Partial<typeof row>) =>
          onSet({ ...visibility, [unit]: { ...row, ...change } });
        return (
          <div key={unit} className={frame.row}>
            <label className={frame.checkLabel}>
              <input
                type="checkbox"
                className={frame.checkbox}
                checked={row.on}
                onChange={(event) => setRow({ on: event.target.checked })}
              />
              {UNIT_NAMES[unit]}
            </label>
            {limits && (
              <div className={styles.range2}>
                <NumberField
                  label={`${UNIT_NAMES[unit]} from`}
                  value={row.from}
                  step={1}
                  min={limits[0]}
                  max={limits[1]}
                  onChange={(from) => setRow({ from, to: Math.max(from, row.to) })}
                />
                <span aria-hidden>–</span>
                <NumberField
                  label={`${UNIT_NAMES[unit]} to`}
                  value={row.to}
                  step={1}
                  min={limits[0]}
                  max={limits[1]}
                  onChange={(to) => setRow({ to, from: Math.min(row.from, to) })}
                />
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
