import {
  BARS_ID,
  BARS_PLACE,
  type Drawing,
  displayName,
  type GroupItem,
  isDrawing,
  parseResolution,
  parseSymbolId,
  resolutionLabel,
  type StackItem,
  type StackThing,
  stackOf,
  symbolName,
  type TreeTarget,
} from '@tradingnerd/core';

/**
 * The Object tree's rows (docs/SPEC.md §5.27, D3c, D3c2, §4.46), in paint order with the top row
 * in front, as TradingView lists them (its own images of 2019, 2020, 2025 and 2026, measured):
 * each pane's things in one stack, the price pane first (the symbol's bars, the indicators drawn
 * on it and its drawings), then each indicator's pane (its own plots and drawings). A group's row
 * comes before its drawings and the groups inside it, each level indented (TradingView's nested
 * groups, October 2026); a folded group's are left out.
 */

export type TreeRow =
  | { kind: 'symbol'; key: string; label: string; pane: null; depth: 0 }
  | {
      kind: 'indicator';
      key: string;
      id: string;
      label: string;
      hidden: boolean;
      /** Null for one drawn on the price pane, else its own pane's key: its id. */
      pane: string | null;
      depth: 0;
    }
  | {
      kind: 'group';
      key: string;
      id: string;
      label: string;
      pane: string | null;
      depth: number;
      /** The groups it's in and then itself, the outermost first: their ids. */
      path: readonly string[];
      folded: boolean;
      /** Its drawings at every level, in drawing order. */
      members: readonly Drawing[];
    }
  | {
      kind: 'drawing';
      key: string;
      id: string;
      drawing: Drawing;
      label: string;
      pane: string | null;
      depth: number;
      /** The groups it's in, the outermost first: their ids. */
      path: readonly string[];
    };

export type GroupRow = Extract<TreeRow, { kind: 'group' }>;
export type DrawingRow = Extract<TreeRow, { kind: 'drawing' }>;
/** A row that can be picked, dragged and dropped among: a drawing's or a group's. */
export type ItemRow = GroupRow | DrawingRow;

/** An indicator as the tree shows it. */
export interface TreeIndicator {
  id: string;
  label: string;
  hidden: boolean;
  /** Drawn on the price pane (Volume, a moving average), not in a pane of its own. */
  overlay: boolean;
  /** Its place in the paint order. */
  z: number;
}

/** A group's name as the tree writes it ("Group" for one a file left without a name). */
export const groupLabel = (name: string) => name || 'Group';

export const isItemRow = (row: TreeRow | undefined): row is ItemRow =>
  row !== undefined && (row.kind === 'drawing' || row.kind === 'group');

/** The item a row stands for. */
export const itemOf = (row: ItemRow): GroupItem => ({
  kind: row.kind === 'group' ? 'group' : 'drawing',
  id: row.id,
});

/** The group a row is directly in, or null. */
export const parentOfRow = (row: ItemRow): string | null =>
  (row.kind === 'group' ? row.path.at(-2) : row.path.at(-1)) ?? null;

export function treeRows(
  drawings: readonly Drawing[],
  indicators: readonly TreeIndicator[],
  symbolLabel: string,
  folded: ReadonlySet<string> = new Set(),
  /** The candles' place in the paint order (§4.47). */
  bars: number = BARS_PLACE,
): TreeRow[] {
  const members = new Map<string, Drawing[]>();
  for (const drawing of drawings) {
    for (const group of drawing.groups) {
      const list = members.get(group.id);
      if (list) list.push(drawing);
      else members.set(group.id, [drawing]);
    }
  }
  const byId = new Map(indicators.map((indicator) => [indicator.id, indicator]));
  /** A pane's rows, its frontmost thing's first. */
  const paneRows = (pane: string | null, things: readonly StackThing[]): TreeRow[] => {
    const rows: TreeRow[] = [];
    // The groups open around the drawing before: a drawing's groups sit together (D3c2).
    let open: string[] = [];
    for (const thing of things.toReversed()) {
      if (!isDrawing(thing)) {
        const indicator = byId.get(thing.id);
        rows.push(
          indicator
            ? {
                kind: 'indicator',
                key: `i:${indicator.id}`,
                id: indicator.id,
                label: indicator.label,
                hidden: indicator.hidden,
                pane,
                depth: 0,
              }
            : { kind: 'symbol', key: 'symbol', label: symbolLabel, pane: null, depth: 0 },
        );
        continue;
      }
      const drawing = thing;
      const path = drawing.groups.map((group) => group.id);
      let same = 0;
      while (same < open.length && open[same] === path[same]) same++;
      open = open.slice(0, same);
      for (let depth = same; depth < drawing.groups.length; depth++) {
        const group = drawing.groups[depth];
        if (!group) break;
        open.push(group.id);
        if (open.slice(0, depth).some((id) => folded.has(id))) continue;
        rows.push({
          kind: 'group',
          key: `g:${group.id}`,
          id: group.id,
          label: groupLabel(group.name),
          pane,
          depth,
          path: open.slice(),
          folded: folded.has(group.id),
          members: members.get(group.id) ?? [],
        });
      }
      if (path.some((id) => folded.has(id))) continue;
      rows.push({
        kind: 'drawing',
        key: `d:${drawing.id}`,
        id: drawing.id,
        drawing,
        label: displayName(drawing),
        pane,
        depth: path.length,
        path,
      });
    }
    return rows;
  };
  const stack = (pane: string | null) =>
    stackOf(
      drawings.filter((drawing) => drawing.pane === pane),
      [
        ...(pane === null ? [{ id: BARS_ID, pane, z: bars }] : []),
        ...indicators
          .filter((indicator) => (indicator.overlay ? null : indicator.id) === pane)
          .map(({ id, z }) => ({ id, pane, z })),
      ],
    );
  const own = indicators.filter((indicator) => !indicator.overlay).map(({ id }) => id);
  return [null, ...own].flatMap((pane) => paneRows(pane, stack(pane)));
}

/** What's being dragged: its pane, and the items (with the groups among them) that move. */
export interface TreeDrag {
  pane: string | null;
  /** The items' keys, "d:" or "g:" and their ids. */
  items: ReadonlySet<string>;
  groups: ReadonlySet<string>;
  /** The candles or an indicator dragged instead, alone: it goes above or below a group (§4.47). */
  series?: boolean;
}

/** The id the paint order knows the symbol's row or an indicator's by; null for the others. */
export const seriesOf = (row: TreeRow): string | null =>
  row.kind === 'symbol' ? BARS_ID : row.kind === 'indicator' ? row.id : null;

/** A drop between rows: the line before row `gap`, indented to `depth`. */
export interface GapDrop {
  kind: 'gap';
  gap: number;
  depth: number;
  target: TreeTarget;
}

/** A drop onto a group's row: into it, first (TradingView: "directly below the header"). */
export interface HeaderDrop {
  kind: 'header';
  row: string;
  target: TreeTarget;
}

export type TreeDrop = GapDrop | HeaderDrop;

const keyOf = (item: StackItem) => `${item.kind === 'group' ? 'g' : 'd'}:${item.id}`;

/** What items dropped at `depth` right under a row go just behind: null for a group's front. */
function behindRow(row: TreeRow, depth: number): StackItem | null {
  if (row.kind === 'symbol') return { kind: 'series', id: BARS_ID };
  if (row.kind === 'indicator') return { kind: 'series', id: row.id };
  if (depth > row.depth) return null;
  // Out after the groups it's in: behind the outermost one left.
  const outer = row.path[depth];
  return depth < row.depth && outer !== undefined ? { kind: 'group', id: outer } : itemOf(row);
}

/**
 * Where items of a pane dragged to the gap before row `gap` (the rows' length for after the
 * last) would go: just behind what the row above stands for, or at the pane's front. Null where
 * they can't: another pane's rows, or into what's dragged. After a group's last row the gap is
 * ambiguous: `wanted`, the depth the pointer is at, says how far in (inside the group, at its
 * back, or out after it: ours, provisional §11). The candles and the indicators go between the
 * groups, never into one; their line shows at their own place too, as TradingView's does (its
 * Help Center GIF of October 2025, 43000474299).
 */
export function gapDrop(
  rows: readonly TreeRow[],
  gap: number,
  wanted: number,
  drag: TreeDrag,
): GapDrop | null {
  const { pane } = drag;
  const prev = rows[gap - 1]?.pane === pane ? rows[gap - 1] : undefined;
  const next = rows[gap]?.pane === pane ? rows[gap] : undefined;
  if (!prev && !next) return null;
  const low = next?.depth ?? 0;
  if (drag.series) {
    const behind = low === 0 && prev ? behindRow(prev, 0) : null;
    return low === 0
      ? { kind: 'gap', gap, depth: 0, target: { pane, parent: null, behind } }
      : null;
  }
  const high = prev?.kind === 'group' && !prev.folded ? prev.depth + 1 : (prev?.depth ?? 0);
  const depth = Math.max(low, Math.min(high, wanted));
  const path = isItemRow(prev) ? prev.path.slice(0, depth) : [];
  const behind = prev ? behindRow(prev, depth) : null;
  // Not into one of them, nor just behind one.
  if (path.some((id) => drag.groups.has(id))) return null;
  if (behind && behind.kind !== 'series' && drag.items.has(keyOf(behind))) return null;
  return { kind: 'gap', gap, depth, target: { pane, parent: path.at(-1) ?? null, behind } };
}

/**
 * Items dropped onto a group's row go into it, first, directly below its row (TradingView's
 * Help Center, nested groups: "a drop onto a group's header puts it first inside"): its front. A
 * folded group stays folded. Null for another pane's group, one being dragged or inside one, and
 * for the candles or an indicator dragged.
 */
export function headerDrop(row: GroupRow, drag: TreeDrag): HeaderDrop | null {
  if (row.pane !== drag.pane || drag.series) return null;
  if (row.path.some((id) => drag.groups.has(id))) return null;
  return {
    kind: 'header',
    row: row.key,
    target: { pane: row.pane, parent: row.id, behind: null },
  };
}

/**
 * The symbol's row, as TradingView writes it: "AAPL · NASDAQ, 1D" (its Help Center images); a
 * formula's without an exchange.
 */
export function treeSymbolLabel(symbol: string, interval: string): string {
  const parsed = parseResolution(interval);
  const label = parsed ? resolutionLabel(parsed) : interval;
  const exchange = parseSymbolId(symbol)?.exchange;
  return exchange
    ? `${symbolName(symbol)} · ${exchange}, ${label}`
    : `${symbolName(symbol)}, ${label}`;
}
