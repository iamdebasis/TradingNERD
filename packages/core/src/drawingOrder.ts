import {
  crossesPanes,
  type GroupItem,
  groupMembers,
  groupPath,
  isDrawing,
  itemLevels,
  normalizeGroups,
  parentOf,
  type StackThing,
  sameArrangement,
  settled,
  stackOf,
  topItems,
} from './drawingGroups.ts';
import { type Drawing, type DrawingGroup, MAX_GROUP_DEPTH } from './drawings.ts';
import type { StackSeries } from './paintOrder.ts';

/**
 * Visual order (docs/SPEC.md §5.27, D3a, D3c2, §4.46): a drawing's place in its pane's paint
 * order, which the indicators and the candles share, as TradingView's right-click menu sets it
 * (Help Center, How can I change the visual order/layer of indicators, drawings & candles?), in
 * its submenu's order (its Help Center GIFs, November 2024, and blog GIF, December 2021): Bring
 * to front, Send to back, Bring forward, Send backward ("one level up in the Z-order", its
 * Charting Library says of forward: past an indicator or the candles too). A group moves as one,
 * and a drawing in a group moves among the group's own items (the Charting Library's group
 * moves).
 */
export const VISUAL_ORDER_MOVES = [
  'bring-to-front',
  'send-to-back',
  'bring-forward',
  'send-backward',
] as const;
export type VisualOrderMove = (typeof VISUAL_ORDER_MOVES)[number];

/** Their words in TradingView's submenu (its Help Center's GIF 43000660419-5, November 2024). */
export const VISUAL_ORDER_NAMES: Record<VisualOrderMove, string> = {
  'bring-to-front': 'Bring to front',
  'send-to-back': 'Send to back',
  'bring-forward': 'Bring forward',
  'send-backward': 'Send backward',
};

/** A drawing, or a group's drawings, moving as one. */
interface Unit {
  members: Drawing[];
  picked: boolean;
  pane: string | null;
  crosses: boolean;
}
/** What the paint order holds, as it moves: drawings and groups, the candles, indicators. */
type Token = Unit | StackSeries;

const isUnit = (token: Token | undefined): token is Unit =>
  token !== undefined && 'members' in token;

/**
 * What a unit stepping forward or backward can pass: its pane's things, and a drawing that
 * crosses every pane.
 */
const meets = (token: Token, unit: Unit) =>
  token.pane === unit.pane || (isUnit(token) && (token.crosses || unit.crosses));

/**
 * The tokens of a run of the stack: each drawing directly at `depth`, each group at that depth
 * (its drawings together, as the group rules keep them), and each series.
 */
function tokensOf(things: readonly StackThing[], depth: number, picked: Set<string>): Token[] {
  const tokens: Token[] = [];
  let last: string | null = null;
  for (const thing of things) {
    if (!isDrawing(thing)) {
      tokens.push(thing);
      continue;
    }
    const group = thing.groups[depth];
    const key = group ? `g:${group.id}` : `d:${thing.id}`;
    const unit = tokens.at(-1);
    if (isUnit(unit) && key === last && group) {
      unit.members.push(thing);
      unit.crosses ||= crossesPanes(thing);
      continue;
    }
    last = key;
    tokens.push({
      members: [thing],
      picked: picked.has(key),
      pane: thing.pane,
      crosses: crossesPanes(thing),
    });
  }
  return tokens;
}

/** The tokens after a move of the picked ones (see reorderItems); `meet` says who steps past whom. */
function moved(tokens: readonly Token[], move: VisualOrderMove): Token[] {
  const picked = (token: Token | undefined): token is Unit => isUnit(token) && token.picked;
  let next = tokens.slice();
  switch (move) {
    case 'bring-to-front':
      next = [...next.filter((token) => !picked(token)), ...next.filter(picked)];
      break;
    case 'send-to-back':
      next = [...next.filter(picked), ...next.filter((token) => !picked(token))];
      break;
    case 'bring-forward':
      // From the top down, each past the nearest one above it that it meets.
      for (let i = next.length - 2; i >= 0; i--) {
        const token = next[i];
        if (!picked(token)) continue;
        const j = next.findIndex((other, k) => k > i && !picked(other) && meets(other, token));
        if (j < 0) continue;
        next.splice(i, 1);
        next.splice(j, 0, token);
      }
      break;
    case 'send-backward':
      // From the bottom up, each past the nearest one under it that it meets.
      for (let i = 1; i < next.length; i++) {
        const token = next[i];
        if (!picked(token)) continue;
        let j = -1;
        for (let k = i - 1; k >= 0; k--) {
          const other = next[k] as Token;
          if (!picked(other) && meets(other, token)) {
            j = k;
            break;
          }
        }
        if (j < 0) continue;
        next.splice(i, 1);
        next.splice(j, 0, token);
      }
      break;
  }
  return next;
}

const isPicked = (token: Token) => isUnit(token) && token.picked;

/**
 * The drawings after a visual order move of some items: "Bring to front" puts them over
 * everything, the candles too, "Send to back" under everything; "Bring forward" and "Send
 * backward" move each past the next thing on its pane, an indicator or the candles as well.
 * Several move together, keeping their order; a group moves as one. Items in different groups (or
 * some in a group and some not) can't move together: TradingView's menu then has no Visual order
 * (its GIFs of December 2021 and November 2024). Inside a group they move among its own items.
 * The same list comes back when nothing moves. `series`: the candles and the indicators.
 */
export function reorderItems(
  drawings: readonly Drawing[],
  items: readonly GroupItem[],
  move: VisualOrderMove,
  series: readonly StackSeries[] = [],
): readonly Drawing[] {
  const tops = topItems(drawings, items);
  const parents = new Set(tops.map((item) => parentOf(drawings, item)));
  if (tops.length === 0 || parents.size !== 1) return drawings;
  const parent = [...parents][0] ?? null;
  const picked = new Set(tops.map((item) => `${item.kind === 'group' ? 'g' : 'd'}:${item.id}`));
  let next: Drawing[];
  if (parent === null) {
    const stack = tokensOf(stackOf(drawings, series), 0, picked);
    const tokens = moved(stack, move);
    if (tokens.every((token, i) => token === stack[i])) return drawings;
    const loose = new Set(
      tokens.flatMap((token) => (isPicked(token) ? (token as Unit).members : [])).map((d) => d.id),
    );
    next = settled(
      tokens.flatMap((token): StackThing[] => (isUnit(token) ? token.members : [token])),
      loose,
    );
  } else {
    // Inside the group, whose drawings sit together: its own items, on the places they have.
    const depth = groupPath(drawings, parent)?.length ?? 0;
    const first = drawings.findIndex((drawing) => drawing.groups[depth - 1]?.id === parent);
    const last = drawings.findLastIndex((drawing) => drawing.groups[depth - 1]?.id === parent);
    if (first < 0) return drawings;
    const block = drawings.slice(first, last + 1);
    const units = tokensOf(block, depth, picked);
    const tokens = moved(units, move);
    if (tokens.every((token, i) => token === units[i])) return drawings;
    const inside = tokens
      .flatMap((token) => (isUnit(token) ? token.members : []))
      .map((drawing, i) => {
        const z = block[i]?.z ?? drawing.z;
        return drawing.z === z ? drawing : { ...drawing, z };
      });
    next = [...drawings.slice(0, first), ...inside, ...drawings.slice(last + 1)];
  }
  const normal = normalizeGroups(next, series);
  return sameArrangement(normal, drawings, series) ? drawings : normal;
}

/** Visual order for drawings picked on the chart (see reorderItems). */
export function reorderDrawings(
  drawings: readonly Drawing[],
  ids: readonly string[],
  move: VisualOrderMove,
  series: readonly StackSeries[] = [],
): readonly Drawing[] {
  return reorderItems(
    drawings,
    ids.map((id) => ({ kind: 'drawing', id })),
    move,
    series,
  );
}

/**
 * Which moves would change anything: TradingView greys out the others (the Charting Library's
 * AvailableZOrderOperations; its GIF of the main series' menu, October 2025).
 */
export function availableMoves(
  drawings: readonly Drawing[],
  items: readonly GroupItem[],
  series: readonly StackSeries[] = [],
): Record<VisualOrderMove, boolean> {
  const moves = (move: VisualOrderMove) => reorderItems(drawings, items, move, series) !== drawings;
  return {
    'bring-to-front': moves('bring-to-front'),
    'send-to-back': moves('send-to-back'),
    'bring-forward': moves('bring-forward'),
    'send-backward': moves('send-backward'),
  };
}

/** A thing items can go just behind: another item, or one of the pane's series. */
export type StackItem = GroupItem | { kind: 'series'; id: string };

/**
 * Where the Object tree drops items (docs/SPEC.md §5.27, D3c, D3c2, §4.46): a pane, into a group
 * or not, just behind a thing there, or at the front.
 */
export interface TreeTarget {
  /** The pane's key: null for the price pane, else its indicator's id. */
  pane: string | null;
  /** The group they go into, directly; null for none. */
  parent: string | null;
  /**
   * What they go just behind: an item directly in that group, or, outside any, an item or a
   * series of the pane; null for the front of the group, or of the pane.
   */
  behind: StackItem | null;
}

/**
 * The drawings after a drag in the Object tree, which lists the paint order with its top row in
 * front (TradingView's own images of 2019 to 2026, measured: §4.46): the items of the target's
 * pane, keeping their order and their groups inside them, go into the target's group (or none)
 * just behind `behind`, or at the front of that group (or of the pane, over the candles). Not
 * into themselves. The same list back when nothing moves. `series`: the candles and the
 * indicators.
 */
export function moveItems(
  drawings: readonly Drawing[],
  items: readonly GroupItem[],
  target: TreeTarget,
  series: readonly StackSeries[] = [],
): readonly Drawing[] {
  const tops = topItems(drawings, items);
  const levels = itemLevels(drawings, tops);
  const moving = drawings.filter(
    (drawing) => levels.has(drawing.id) && drawing.pane === target.pane,
  );
  if (moving.length === 0) return drawings;
  const movingIds = new Set(moving.map((drawing) => drawing.id));
  const movingGroups = new Set(tops.filter((item) => item.kind === 'group').map((item) => item.id));
  let around: DrawingGroup[] = [];
  if (target.parent !== null) {
    const path = groupPath(drawings, target.parent);
    // Not into one of them, nor into a group inside one.
    if (!path || path.some((group) => movingGroups.has(group.id))) return drawings;
    around = path;
  }
  const { behind, parent } = target;
  if (behind && behind.kind !== 'series') {
    const there =
      behind.kind === 'drawing'
        ? drawings.filter((drawing) => drawing.id === behind.id)
        : groupMembers(drawings, behind.id);
    if (there.length === 0 || there.every((drawing) => movingIds.has(drawing.id))) return drawings;
  }
  const pathFor = (drawing: Drawing) => [
    ...around,
    ...drawing.groups.slice(levels.get(drawing.id)),
  ];
  if (moving.some((drawing) => pathFor(drawing).length > MAX_GROUP_DEPTH)) return drawings;
  const rest = stackOf(
    drawings.filter((drawing) => !movingIds.has(drawing.id)),
    series,
  );
  const inside = (thing: StackThing, id: string) =>
    isDrawing(thing) && thing.groups.some((group) => group.id === id);
  let at: number;
  if (behind) {
    at = rest.findIndex((thing) =>
      behind.kind === 'group'
        ? inside(thing, behind.id)
        : thing.id === behind.id && isDrawing(thing) === (behind.kind === 'drawing'),
    );
  } else if (parent !== null) {
    at = rest.findLastIndex((thing) => inside(thing, parent)) + 1;
    // A group they were all of stays where they were.
    if (at === 0) {
      const front = moving.at(-1)?.z ?? 0;
      at = rest.filter((thing) => thing.z < front).length;
    }
  } else {
    at = rest.findLastIndex((thing) => thing.pane === target.pane) + 1;
  }
  if (at < 0) return drawings;
  const placed = moving.map((drawing) => ({ ...drawing, groups: pathFor(drawing) }));
  const next = normalizeGroups(
    settled([...rest.slice(0, at), ...placed, ...rest.slice(at)], movingIds),
    series,
  );
  return sameArrangement(next, drawings, series) ? drawings : next;
}
