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
import { placeBetween, type StackSeries, veryBack, veryFront } from './paintOrder.ts';

/**
 * Visual order (docs/SPEC.md §5.27, D3a, D3c2, §4.46, §4.47): a thing's place in its pane's paint
 * order, which the drawings, the indicators and the candles share, as TradingView's right-click
 * menu sets it (Help Center, How can I change the visual order/layer of indicators, drawings &
 * candles?), in its submenu's order (its Help Center GIFs, November 2024, and blog GIF, December
 * 2021): Bring to front, Send to back, Bring forward, Send backward ("one level up in the
 * Z-order", its Charting Library says of forward: past an indicator or the candles too). A group
 * moves as one, and a drawing in a group moves among the group's own items (the Charting
 * Library's group moves). The candles and the indicators move one at a time (`reorderSeries`).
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
 * What a thing stepping forward or backward can pass: its pane's things, and, for drawings, one
 * that crosses every pane.
 */
const meets = (token: Token, other: Token) =>
  token.pane === other.pane || (isUnit(token) && isUnit(other) && (token.crosses || other.crosses));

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

const isPicked = (token: Token) => isUnit(token) && token.picked;

/** The tokens after a move of the picked ones (see reorderItems, reorderSeries). */
function moved(
  tokens: readonly Token[],
  move: VisualOrderMove,
  picked: (token: Token) => boolean = isPicked,
): Token[] {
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
        const token = next[i] as Token;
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
        const token = next[i] as Token;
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
  return movesWhere((move) => reorderItems(drawings, items, move, series) !== drawings);
}

const movesWhere = (
  changes: (move: VisualOrderMove) => boolean,
): Record<VisualOrderMove, boolean> => ({
  'bring-to-front': changes('bring-to-front'),
  'send-to-back': changes('send-to-back'),
  'bring-forward': changes('bring-forward'),
  'send-backward': changes('send-backward'),
});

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

/** What a move of the candles or an indicator changes. */
export interface SeriesMove {
  /** The symbol's drawings: the same list, but where one had to make room. */
  drawings: readonly Drawing[];
  /** The new places of the series, by id: the one moved, and any that made room for it. */
  places: ReadonlyMap<string, number>;
}

/**
 * The stack after the candles or an indicator, `own`, moved in it, bottom first; null when its
 * pane then looks as it did.
 */
function changed(
  before: readonly StackThing[],
  after: readonly StackThing[],
  own: StackSeries,
): readonly StackThing[] | null {
  const here = (things: readonly StackThing[]) => things.filter((thing) => thing.pane === own.pane);
  const was = here(before);
  return here(after).some((thing, i) => thing !== was[i]) ? after : null;
}

/** The stack after a visual order move of `own`, or null when it changes nothing. */
function reordered(
  drawings: readonly Drawing[],
  own: StackSeries,
  move: VisualOrderMove,
  series: readonly StackSeries[],
): readonly StackThing[] | null {
  const stack = stackOf(drawings, series);
  const tokens = moved(tokensOf(stack, 0, new Set()), move, (token) => token === own);
  return changed(
    stack,
    tokens.flatMap((token): StackThing[] => (isUnit(token) ? token.members : [token])),
    own,
  );
}

/**
 * The places that give a stack this order, `own` having moved in it. At its pane's front or back
 * it goes over or under everything there is, on every symbol; else to the place nearest where it
 * came from. Everything else keeps its place, unless no number is left between `own`'s two
 * neighbours: those over it then go up, as few and as little as makes room.
 */
function seated(
  drawings: readonly Drawing[],
  order: readonly StackThing[],
  own: StackSeries,
): SeriesMove {
  const at = order.indexOf(own);
  const under = order.slice(0, at);
  const over = order.slice(at + 1);
  const here = (thing: StackThing) => thing.pane === own.pane;
  const places = new Map<string, number>();
  if (!over.some(here)) {
    places.set(own.id, veryFront(Math.max(0, ...[...under, ...over].map((thing) => thing.z))));
    return { drawings, places };
  }
  if (!under.some(here)) {
    places.set(own.id, veryBack(Math.min(0, ...[...under, ...over].map((thing) => thing.z))));
    return { drawings, places };
  }
  const low = under.at(-1)?.z ?? 0;
  const high = over[0]?.z ?? 0;
  const place = placeBetween(low, high, own.z <= low);
  if (place !== null) {
    places.set(own.id, place);
    return { drawings, places };
  }
  let last = Math.floor(low) + 1;
  places.set(own.id, last);
  const risen = new Map<string, number>();
  for (const thing of over) {
    if (thing.z > last) break;
    last = Math.floor(last) + 1;
    (isDrawing(thing) ? risen : places).set(thing.id, last);
  }
  return {
    drawings:
      risen.size === 0
        ? drawings
        : drawings.map((drawing) => {
            const z = risen.get(drawing.id);
            return z === undefined ? drawing : { ...drawing, z };
          }),
    places,
  };
}

/**
 * Visual order for the candles or an indicator (docs/SPEC.md §4.47; TradingView's menus of the
 * main symbol, its Help Center's image of October 2025, and of an indicator, its GIF of October
 * 2025): "Bring to front" and "Send to back" over and under everything on its pane, "Bring
 * forward" and "Send backward" past the next thing there, a group as one. Null when nothing
 * moves. `series`: the candles and the indicators.
 */
export function reorderSeries(
  drawings: readonly Drawing[],
  id: string,
  move: VisualOrderMove,
  series: readonly StackSeries[],
): SeriesMove | null {
  const own = series.find((item) => item.id === id);
  const order = own ? reordered(drawings, own, move, series) : null;
  return own && order ? seated(drawings, order, own) : null;
}

/** Which visual order moves would change anything for the candles or an indicator. */
export function availableSeriesMoves(
  drawings: readonly Drawing[],
  id: string,
  series: readonly StackSeries[],
): Record<VisualOrderMove, boolean> {
  const own = series.find((item) => item.id === id);
  return movesWhere((move) => own !== undefined && reordered(drawings, own, move, series) !== null);
}

/**
 * The candles' or an indicator's row dragged in the Object tree (docs/SPEC.md §4.47;
 * TradingView's Help Center GIF of October 2025 drags the symbol's under an average's): it goes
 * just behind `behind`, a thing of its own pane, or to its pane's front with null. Behind a
 * drawing in a group it goes behind the whole group, as nothing stands inside one. Null when
 * nothing moves.
 */
export function moveSeries(
  drawings: readonly Drawing[],
  id: string,
  behind: StackItem | null,
  series: readonly StackSeries[],
): SeriesMove | null {
  const own = series.find((item) => item.id === id);
  if (!own) return null;
  const rest = stackOf(
    drawings,
    series.filter((item) => item !== own),
  );
  let at = rest.length;
  if (behind) {
    const isIt = (thing: StackThing) =>
      behind.kind === 'group'
        ? isDrawing(thing) && thing.groups.some((group) => group.id === behind.id)
        : thing.id === behind.id && isDrawing(thing) === (behind.kind === 'drawing');
    const it = rest.find((thing) => thing.pane === own.pane && isIt(thing));
    if (!it) return null;
    const outer = isDrawing(it) ? it.groups[0]?.id : undefined;
    at =
      outer === undefined
        ? rest.indexOf(it)
        : rest.findIndex((thing) => isDrawing(thing) && thing.groups[0]?.id === outer);
  }
  const order = changed(
    stackOf(drawings, series),
    [...rest.slice(0, at), own, ...rest.slice(at)],
    own,
  );
  return order ? seated(drawings, order, own) : null;
}
