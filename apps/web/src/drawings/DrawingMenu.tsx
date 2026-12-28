import type { ChartController } from '@tradingnerd/chart';
import {
  availableMoves,
  canAdd,
  canRemove,
  type Drawing,
  type DrawingTable,
  type GroupItem,
  groupState,
  INTERVAL_PRESET_NAMES,
  INTERVAL_PRESETS,
  isPitchforkTool,
  isPositionTool,
  PITCHFORK_KIND_NAMES,
  PITCHFORK_TOOLS,
  type Resolution,
  reversedPosition,
  sameParent,
  type TableCell,
  TOOL_OPTIONS,
  VISUAL_ORDER_MOVES,
  VISUAL_ORDER_NAMES,
} from '@tradingnerd/core';
import { drawingWord, takesAlert } from '../alerts/alertModel';
import { alertStore } from '../alerts/alertStore';
import { altShortcut, commandShortcut, dragShortcut, isMac } from '../lib/platform';
import { PopupMenu, type PopupMenuEntry } from '../watchlist/PopupMenu';
import { drawingStore, type ToolbarPrefs, useDrawings } from './drawingStore';
import {
  AddAlertIcon,
  AddColumnIcon,
  AddRowIcon,
  CloneIcon,
  FolderPlusIcon,
  HideIcon,
  MenuCheckIcon,
  MenuPadlockIcon,
  RenameIcon,
  SettingsIcon,
  ShowIcon,
  TrashIcon,
  VisualOrderIcon,
} from './icons';
import { objectTreeStore } from './objectTreeStore';
import { anchoredAs } from './severalStyle';
import { templateEntries } from './TemplateMenu';
import { type TemplatesState, useTemplates } from './templateStore';

/** A Mac's delete key, else Delete, as TradingView's menus write Remove's shortcut. */
export const removeShortcut = () => (isMac() ? '⌫' : 'Del');

/**
 * The items of the menu of some drawings (docs/SPEC.md §5.27, D3a, D3c, D3c2), as TradingView's
 * Help Center images show them (43000686263 image 1, 2022; 43000484410's GIF, 2024; 43000660419's
 * GIFs; 43000795451 image 2). On the chart, for one drawing: Template ›, Visual order ›,
 * Visibility on intervals ›, Object Tree… | Clone, Copy | a pitchfork's kinds | Lock, Hide,
 * Remove | Settings…; for several "Object Tree…" first. The Object tree's: Create a group of
 * drawings before Clone, and Rename for one. Template › shows while they're all of one tool (D3b),
 * Visual order › while they're all in the same group or in none (TradingView's menus leave it out
 * otherwise: its GIFs of December 2021 and November 2024), its moves that can't change anything
 * greyed out. Each acts on every drawing given; Remove leaves the locked ones, as the Delete key
 * does. The chart's menu of Texts has Anchor, checked while they're anchored, in its own section
 * before Lock (TradingView's image of a table's menu, 2025: "Anchor" ✓; D5a). The chart's menu of
 * a Table opens with its rows and columns (`tableEntries`; D5c). One line, parallel channel or
 * rectangle opens with "Add alert on trendline…" and ⌥A, then a line (D6b), on the chart and in
 * the Object tree alike: TradingView's Help Center images of October 2026 ("Add alert on
 * trendline…") and May 2026 ("Add alert on Fib retracement…", ⌥ A, first).
 */
export function drawingEntries({
  chosen,
  items,
  prefs,
  templates,
  resolution,
  chart,
  onSelect,
  onSettings,
  onObjectTree,
  onRename,
  onGroup,
}: {
  /** The drawings it acts on, in drawing order (a group's every one). */
  chosen: readonly Drawing[];
  /** What was picked, groups among them (D3c2): the drawings' own, when not given. */
  items?: readonly GroupItem[] | undefined;
  prefs: Pick<ToolbarPrefs, 'lockAll'>;
  templates: TemplatesState;
  /** The chart's interval, which Visibility on intervals' quick choices start from. */
  resolution: Resolution | null;
  /**
   * The chart's menu: Anchor places the drawings anchored, or back on the bars and prices; a
   * Table's rows and columns go after its cell picked (D5c).
   */
  chart?: Pick<ChartController, 'drawingAnchored' | 'drawingPickedCell'> | null | undefined;
  /** Selects drawings just added (Clone). */
  onSelect(ids: readonly string[]): void;
  onSettings(): void;
  /** The chart's menu: "Object Tree…" opens the panel. */
  onObjectTree?: (() => void) | undefined;
  /** The Object tree's menu, for one item: "Rename". */
  onRename?: (() => void) | undefined;
  /** The Object tree's menu: "Create a group of drawings". */
  onGroup?: (() => void) | undefined;
}): PopupMenuEntry[] {
  const first = chosen[0];
  if (!first) return [];
  const all = drawingStore.get().drawings;
  const picked = items ?? chosen.map((drawing): GroupItem => ({ kind: 'drawing', id: drawing.id }));
  const { tool } = first;
  const oneTool = chosen.every((drawing) => drawing.tool === tool);
  const ids = chosen.map((drawing) => drawing.id);
  const allLocked = chosen.every((drawing) => drawing.locked);
  const allHidden = chosen.every((drawing) => drawing.hidden);
  const removable = !prefs.lockAll && chosen.some((drawing) => !drawing.locked);
  const oneDrawing = picked.length === 1 && picked[0]?.kind === 'drawing';
  const groups = picked.some((item) => item.kind === 'group');
  const moves = sameParent(all, picked) ? availableMoves(all, picked, drawingStore.series()) : null;
  const template: PopupMenuEntry[] = oneTool
    ? [
        {
          label: 'Template',
          items: templateEntries({
            tool,
            state: templates,
            style: () => first.style,
            onApply: (style) => drawingStore.applyStyle(ids, tool, style),
            several: chosen.length > 1,
          }),
        },
      ]
    : [];
  const visualOrder: PopupMenuEntry[] = moves
    ? [
        {
          label: 'Visual order',
          icon: <VisualOrderIcon />,
          items: VISUAL_ORDER_MOVES.map((move) => ({
            label: VISUAL_ORDER_NAMES[move],
            disabled: !moves[move],
            onSelect: () => drawingStore.reorderItems(picked, move),
          })),
        },
      ]
    : [];
  const intervals: PopupMenuEntry = {
    // TradingView's words since 2024 (its Help Center's images; "Intervals visibility" before).
    label: 'Visibility on intervals',
    disabled: resolution === null,
    items: INTERVAL_PRESETS.map((preset) => ({
      label: INTERVAL_PRESET_NAMES[preset],
      onSelect: () => {
        if (resolution) drawingStore.setIntervals(ids, preset, resolution);
      },
    })),
  };
  const objectTree: PopupMenuEntry[] = onObjectTree
    ? [{ label: 'Object Tree…', onSelect: onObjectTree }]
    : [];
  const kinds: PopupMenuEntry[] =
    oneDrawing && isPitchforkTool(tool)
      ? [
          'separator',
          ...PITCHFORK_TOOLS.map((kind) => ({
            label: PITCHFORK_KIND_NAMES[kind],
            icon: kind === tool ? <MenuCheckIcon /> : undefined,
            onSelect: () =>
              drawingStore.update(first.id, (drawing) =>
                drawing.tool === kind ? drawing : { ...drawing, tool: kind },
              ),
          })),
        ]
      : [];
  const allAnchored = chosen.every((drawing) => drawing.anchored !== null);
  const anchor: PopupMenuEntry[] =
    chart && !groups && oneTool && TOOL_OPTIONS[tool].anchor
      ? [
          'separator',
          {
            label: 'Anchor',
            icon: allAnchored ? <MenuCheckIcon /> : undefined,
            onSelect: () =>
              drawingStore.updateMany(ids, (drawing) => anchoredAs(drawing, !allAnchored, chart)),
          },
        ]
      : [];
  // A position's Reverse, with no icon, in a section of its own before Lock (TradingView's blog,
  // Reversing long and short positions, 29 November 2024: its GIF of the toolbar's menu, and its
  // Help Center's of the right-click one; D9a). Locked ones stay as they are (provisional §11 item
  // 603).
  const reverse: PopupMenuEntry[] =
    !groups && chosen.every((drawing) => isPositionTool(drawing.tool))
      ? [
          'separator',
          {
            label: 'Reverse',
            disabled: allLocked,
            onSelect: () =>
              drawingStore.updateMany(ids, (drawing) =>
                drawing.locked ? drawing : reversedPosition(drawing),
              ),
          },
        ]
      : [];
  const table: PopupMenuEntry[] =
    chart && oneDrawing && first.table
      ? tableEntries(first, first.table, chart.drawingPickedCell(first.id))
      : [];
  const alert: PopupMenuEntry[] =
    oneDrawing && takesAlert(first)
      ? [
          {
            label: `Add alert on ${drawingWord(first)}…`,
            icon: <AddAlertIcon />,
            shortcut: altShortcut('A'),
            onSelect: () => alertStore.openDialog(null, first.id),
          },
          'separator',
        ]
      : [];
  return [
    ...alert,
    ...table,
    ...(oneDrawing || !onObjectTree
      ? [...template, ...visualOrder, intervals, ...objectTree]
      : [...objectTree, ...template, ...visualOrder, intervals]),
    'separator',
    ...(onGroup
      ? [{ label: 'Create a group of drawings', icon: <FolderPlusIcon />, onSelect: onGroup }]
      : []),
    {
      label: 'Clone',
      icon: <CloneIcon />,
      shortcut: dragShortcut(),
      // A group isn't cloned (TradingView's tree greys Clone out with one picked: its blog images).
      disabled: groups,
      onSelect: () => onSelect(drawingStore.clone(ids)),
    },
    { label: 'Copy', shortcut: commandShortcut('C'), onSelect: () => drawingStore.copy(ids) },
    ...(onRename && picked.length === 1
      ? [{ label: 'Rename', icon: <RenameIcon />, onSelect: onRename }]
      : []),
    ...kinds,
    ...anchor,
    ...reverse,
    'separator',
    {
      label: allLocked ? 'Unlock' : 'Lock',
      icon: <MenuPadlockIcon locked={allLocked} />,
      onSelect: () =>
        drawingStore.updateMany(ids, (drawing) =>
          drawing.locked === !allLocked ? drawing : { ...drawing, locked: !allLocked },
        ),
    },
    {
      // Hidden ones (the Object tree's) show again; TradingView's Hide shows no shortcut.
      label: allHidden ? 'Show' : 'Hide',
      icon: allHidden ? <ShowIcon /> : <HideIcon />,
      onSelect: () => drawingStore.setHidden(ids, !allHidden),
    },
    {
      label: 'Remove',
      icon: <TrashIcon />,
      shortcut: removeShortcut(),
      disabled: !removable,
      onSelect: () => drawingStore.removeUnlocked(ids),
    },
    'separator',
    { label: 'Settings…', icon: <SettingsIcon />, onSelect: onSettings },
  ];
}

/**
 * The first sections of a Table's menu on the chart (D5c), as TradingView's images show them (its
 * Help Center, Table drawing tool, September 2025): "Add column to right" and "Add row below",
 * then, while a cell is picked, "Remove row" and "Remove column" ("Select the cell in it to
 * delete a row or column and use the context menu"). Each is greyed out where it can't act: the
 * last row or column, a full table, a locked one (provisional §11).
 */
function tableEntries(
  drawing: Drawing,
  table: DrawingTable,
  cell: TableCell | null,
): PopupMenuEntry[] {
  const { id, locked } = drawing;
  const removing: PopupMenuEntry[] = cell
    ? [
        {
          label: 'Remove row',
          icon: <TrashIcon />,
          disabled: locked || !canRemove(table, 'row'),
          onSelect: () => drawingStore.removeTableLine(id, 'row', cell),
        },
        {
          label: 'Remove column',
          icon: <TrashIcon />,
          disabled: locked || !canRemove(table, 'column'),
          onSelect: () => drawingStore.removeTableLine(id, 'column', cell),
        },
        'separator',
      ]
    : [];
  return [
    {
      label: 'Add column to right',
      icon: <AddColumnIcon />,
      disabled: locked || !canAdd(table, 'column'),
      onSelect: () => drawingStore.addTableLine(id, 'column', cell),
    },
    {
      label: 'Add row below',
      icon: <AddRowIcon />,
      disabled: locked || !canAdd(table, 'row'),
      onSelect: () => drawingStore.addTableLine(id, 'row', cell),
    },
    'separator',
    ...removing,
  ];
}

/**
 * A group's menu in the Object tree (D3c2), as TradingView's Help Center GIF shows it
 * (43000660419-1, November 2024; its sync items aren't ours): Rename | Lock, Hide, Remove |
 * Settings…. Lock and Hide act on every drawing in it; Remove leaves the locked ones, as Remove
 * does (provisional for a group, §11).
 */
export function groupEntries({
  members,
  prefs,
  onRename,
  onLock,
  onHide,
  onRemove,
  onSettings,
}: {
  /** The group's drawings, at every level. */
  members: readonly Drawing[];
  prefs: Pick<ToolbarPrefs, 'lockAll' | 'removeLocked'>;
  onRename(): void;
  onLock(locked: boolean): void;
  onHide(hidden: boolean): void;
  onRemove(): void;
  onSettings(): void;
}): PopupMenuEntry[] {
  const state = groupState(members);
  const locked = state.lock === 'locked';
  const hidden = state.visibility === 'invisible';
  const removable =
    (prefs.removeLocked || !prefs.lockAll) &&
    members.some((drawing) => prefs.removeLocked || !drawing.locked);
  return [
    { label: 'Rename', icon: <RenameIcon />, onSelect: onRename },
    'separator',
    {
      label: locked ? 'Unlock' : 'Lock',
      icon: <MenuPadlockIcon locked={locked} />,
      onSelect: () => onLock(!locked),
    },
    {
      label: hidden ? 'Show' : 'Hide',
      icon: hidden ? <ShowIcon /> : <HideIcon />,
      onSelect: () => onHide(!hidden),
    },
    {
      label: 'Remove',
      icon: <TrashIcon />,
      shortcut: removeShortcut(),
      disabled: !removable,
      onSelect: onRemove,
    },
    'separator',
    { label: 'Settings…', icon: <SettingsIcon />, onSelect: onSettings },
  ];
}

/**
 * The menu of the drawings selected on the chart: a drawing's right-click menu, and the floating
 * toolbar's More (⋯). With groups picked in the tree, they're what its Visual order moves.
 */
export function DrawingMenu({
  x,
  y,
  chart,
  resolution,
  onSettings,
  onClose,
}: {
  x: number;
  y: number;
  chart: ChartController | null;
  resolution: Resolution | null;
  onSettings(): void;
  onClose(): void;
}) {
  const { drawings, selection, prefs } = useDrawings();
  const templates = useTemplates();
  const chosen = drawings.filter((drawing) => selection.includes(drawing.id));
  if (chosen.length === 0) return null;
  const items = drawingStore.pickedItems();
  const entries = drawingEntries({
    chosen,
    items: items.some((item) => item.kind === 'group') ? items : undefined,
    prefs,
    templates,
    resolution,
    chart,
    onSelect: (copies) => selectAdded(chart, copies),
    onSettings,
    onObjectTree: () => objectTreeStore.show(),
  });
  return <PopupMenu x={x} y={y} label="Drawing" items={entries} onClose={onClose} />;
}

/**
 * Selects drawings just added (cloned, pasted): the chart is given the store's list first, as its
 * own copy follows only after React renders, and a selection names drawings it knows.
 */
export function selectAdded(chart: ChartController | null, ids: readonly string[]): void {
  if (!chart || ids.length === 0) return;
  chart.setDrawings(drawingStore.get().drawings);
  chart.selectDrawings(ids);
}
