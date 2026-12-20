import { EMOJI_CATEGORIES, ICON_CATEGORIES, iconName } from '@tradingnerd/core';
import {
  type KeyboardEvent,
  memo,
  type ReactNode,
  type Ref,
  type UIEvent,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal, flushSync } from 'react-dom';
import { drawingStore, ICONS_TABS, type IconsTab, useDrawings } from './drawingStore';
import styles from './IconsPanel.module.css';
import { EMOJI_TAB_ICONS, EmojiPicture, IconGlyph } from './icons';

/**
 * The Icons group's panel (docs/SPEC.md §5.27, D5d1), as TradingView's (its Help Center, How to
 * chart with emojis, and its image of September 2025, at 2.5×): 354 px wide, its tabs at its
 * foot (Emojis and Icons; its Stickers are TradingView's own artwork, left out). The Emojis tab
 * has a row of category tabs, 38 px apart, over a list that scrolls: each category's title in
 * capitals, then its emojis 24 px, 9 to a row, 37.5 px apart and rows 38 px apart. Picking one
 * takes up the Emoji or Icon tool to place it with a click on the chart, and closes the panel.
 * Its colors are our menus' (TradingView's image is of its light theme).
 */

/** A row of the list: 9 emojis or icons (TradingView's image). */
export const PER_ROW = 9;
/** A row's height and a section title's block (its 8 px gap and 22 px line), CSS px. */
export const ROW_HEIGHT = 38;
export const TITLE_HEIGHT = 30;
/** The emojis' size in the panel, CSS px (TradingView's image: 60 device px at 2.5×). */
export const EMOJI_SIZE = 24;
/** The icons' height there, CSS px (ours: TradingView's Icons tab isn't in its images). */
export const ICON_SIZE = 20;

/** A section's height in the list: its title and its rows. */
export const sectionHeight = (count: number): number =>
  TITLE_HEIGHT + Math.ceil(count / PER_ROW) * ROW_HEIGHT;

/** The words of the panel's foot (TradingView's: Emojis, Stickers, Icons). */
export const ICONS_TAB_NAMES: Record<IconsTab, string> = { emojis: 'Emojis', icons: 'Icons' };

/** The panel's content; a ToolMenu holds it beside the toolbar. */
export function IconsPanel({ onClose }: { onClose(): void }) {
  const { prefs } = useDrawings();
  const tab = prefs.iconsTab;
  return (
    <div className={styles.panel}>
      {tab === 'emojis' ? (
        <EmojiList
          recent={prefs.recentEmojis}
          onPick={(emoji) => {
            onClose();
            drawingStore.pickEmoji(emoji);
          }}
        />
      ) : (
        <IconList
          recent={prefs.recentIcons}
          onPick={(code) => {
            onClose();
            drawingStore.pickIcon(code);
          }}
        />
      )}
      <div className={styles.foot} role="tablist" aria-label="Icons panel">
        {ICONS_TABS.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            className={styles.footTab}
            aria-selected={tab === name}
            onClick={() => drawingStore.setPrefs({ iconsTab: name })}
          >
            <span className={styles.footWord}>{ICONS_TAB_NAMES[name]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** A section of the list: its id, its title, and its items' buttons. */
interface Section<T> {
  id: string;
  name: string;
  items: readonly T[];
}

/**
 * The Emojis tab: its category tabs over its list. A tab scrolls the list to its category, and
 * the list's scrolling picks the tab of the category at its top. Recently used shows once one
 * is picked (ours: TradingView's images always have some).
 */
export function EmojiList({
  recent,
  onPick,
}: {
  recent: readonly string[];
  onPick(emoji: string): void;
}) {
  const sections = useMemo<Section<string>[]>(
    () => [
      { id: 'recent', name: 'Recently used', items: recent },
      ...EMOJI_CATEGORIES.map(({ id, name, emojis }) => ({ id, name, items: emojis })),
    ],
    [recent],
  );
  const pick = useRef(onPick);
  pick.current = onPick;
  const cell = useCallback(
    (emoji: string): Cell => ({
      key: emoji,
      label: emoji,
      content: <EmojiPicture emoji={emoji} size={EMOJI_SIZE} />,
      onPick: () => pick.current(emoji),
    }),
    [],
  );
  const list = useRef<HTMLDivElement>(null);
  // The category at the list's top: Smiles & People until one's picked (no Recently used yet).
  const [current, setCurrent] = useState(() =>
    recent.length > 0 ? 'recent' : (EMOJI_CATEGORIES[0]?.id ?? 'recent'),
  );
  const show = (id: string) => {
    const box = list.current;
    if (!box) return;
    // An empty Recently used has no section: its tab is the list's top.
    const section = box.querySelector<HTMLElement>(`[data-section="${id}"]`);
    box.scrollTop = section ? section.offsetTop : 0;
    setCurrent(id);
  };
  const onScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    const box = event.currentTarget;
    let at = 'recent';
    for (const section of box.querySelectorAll<HTMLElement>('[data-section]')) {
      if (section.offsetTop > box.scrollTop + 1) break;
      at = section.dataset.section ?? at;
    }
    setCurrent(at);
  }, []);
  return (
    <>
      <div className={styles.head} role="tablist" aria-label="Emoji categories">
        {sections.map(({ id, name }) => {
          const Icon = EMOJI_TAB_ICONS[id];
          return (
            <button
              key={id}
              type="button"
              role="tab"
              className={styles.headTab}
              aria-selected={current === id}
              aria-label={name}
              title={name}
              onClick={() => show(id)}
            >
              {Icon && <Icon />}
            </button>
          );
        })}
      </div>
      <Grid ref={list} sections={sections} onScroll={onScroll} cell={cell} />
    </>
  );
}

/** The Icons tab: its categories' icons, in TradingView's order, Recently used first. */
export function IconList({
  recent,
  onPick,
}: {
  recent: readonly number[];
  onPick(code: number): void;
}) {
  const sections = useMemo<Section<number>[]>(
    () => [
      { id: 'recent', name: 'Recently used', items: recent },
      ...ICON_CATEGORIES.map(({ name, icons }) => ({
        id: name,
        name,
        items: icons.map(([code]) => code),
      })),
    ],
    [recent],
  );
  const pick = useRef(onPick);
  pick.current = onPick;
  const cell = useCallback(
    (code: number): Cell => ({
      key: String(code),
      label: iconName(code),
      content: <IconGlyph code={code} size={ICON_SIZE} />,
      onPick: () => pick.current(code),
    }),
    [],
  );
  return <Grid sections={sections} cell={cell} />;
}

/**
 * The Emoji pin's list, CSS px: 354 wide, 328 tall, 4 under its button (TradingView's image of a
 * Signpost's Style tab, 2025: 3 there, 4 as our drop-downs), and 4 from the window's edges.
 */
const PICKER = { width: 354, height: 328, gap: 4, edge: 4 } as const;

/**
 * A Signpost's Emoji pin emoji (D5d1): a button showing it that opens the Emojis tab under it,
 * as TradingView's Style tab has it (its image, 2025), above it when there's no room below.
 * Picking one sets it and closes the list; Escape, a press outside it and tabbing out of it close
 * it. Its picks go first in the Icons panel's Recently used, which the list shares.
 */
export function EmojiField({
  label,
  emoji,
  onChange,
}: {
  label: string;
  emoji: string;
  onChange(emoji: string): void;
}) {
  const { prefs } = useDrawings();
  const button = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const open = at !== null;

  const show = () => {
    const box = button.current?.getBoundingClientRect();
    if (!box) return;
    const below = window.innerHeight - box.bottom - PICKER.gap - PICKER.edge;
    const above = box.top - PICKER.gap - PICKER.edge;
    const top =
      below >= PICKER.height || below >= above
        ? box.bottom + PICKER.gap
        : box.top - PICKER.gap - PICKER.height;
    const left = Math.min(box.left, window.innerWidth - PICKER.edge - PICKER.width);
    setAt({
      left: Math.round(Math.max(PICKER.edge, left)),
      top: Math.round(Math.max(PICKER.edge, top)),
    });
  };
  const close = (focus: boolean) => {
    setAt(null);
    if (focus) button.current?.focus();
  };

  // Open, the keys are its list's, from its first emoji.
  useLayoutEffect(() => {
    if (open) popup.current?.querySelector<HTMLElement>('[data-index][tabindex="0"]')?.focus();
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!popup.current?.contains(target) && !button.current?.contains(target)) setAt(null);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      // The list closes; the dialog under it stays.
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    if (event.key !== 'Tab') return;
    // Tabbing out of it: on from its button, or back to it.
    const stops = [
      ...event.currentTarget.querySelectorAll<HTMLElement>('button:not([tabindex="-1"])'),
    ];
    const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
    if (document.activeElement !== edge) return;
    if (event.shiftKey) event.preventDefault();
    close(true);
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className={styles.emojiButton}
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? close(false) : show())}
      >
        <EmojiPicture emoji={emoji} size={EMOJI_SIZE} />
      </button>
      {at &&
        createPortal(
          <div
            ref={popup}
            className={styles.picker}
            role="dialog"
            aria-label={label}
            style={at}
            onKeyDown={onKeyDown}
          >
            <EmojiList
              recent={prefs.recentEmojis}
              onPick={(picked) => {
                close(true);
                drawingStore.rememberEmoji(picked);
                onChange(picked);
              }}
            />
          </div>,
          document.body,
        )}
    </>
  );
}

interface Cell {
  key: string;
  label: string;
  content: ReactNode;
  onPick(): void;
}

/** A section of the list as laid out: where its items start in the list's order, its top, rows. */
export interface PlacedSection {
  count: number;
  /** Its first item's index in the list's order. */
  start: number;
  /** Its top in the list, CSS px. */
  top: number;
  rows: number;
}

/**
 * The list's sections laid out, one under the other: those with items alone (an empty Recently
 * used has no title), each its title's block and its rows; and the list's height.
 */
export function placeSections(sections: readonly { items: readonly unknown[] }[]): {
  placed: PlacedSection[];
  height: number;
} {
  const placed: PlacedSection[] = [];
  let start = 0;
  let top = 0;
  for (const { items } of sections) {
    if (items.length === 0) continue;
    const rows = Math.ceil(items.length / PER_ROW);
    placed.push({ count: items.length, start, top, rows });
    start += items.length;
    top += sectionHeight(items.length);
  }
  return { placed, height: top };
}

/**
 * A section's rows to draw, in order: those from `from` to `to` (CSS px down the list) and the one
 * with the item `keep`, the one with the keys, wherever it is.
 */
export function rowsShown(
  section: PlacedSection,
  from: number,
  to: number,
  keep: number,
): number[] {
  const grid = section.top + TITLE_HEIGHT;
  const first = Math.max(0, Math.floor((from - grid) / ROW_HEIGHT));
  const last = Math.min(section.rows - 1, Math.ceil((to - grid) / ROW_HEIGHT) - 1);
  const rows: number[] = [];
  for (let row = first; row <= last; row++) rows.push(row);
  const kept = keep - section.start;
  if (kept >= 0 && kept < section.count) {
    const row = Math.floor(kept / PER_ROW);
    if (row < first || row > last) {
      rows.push(row);
      rows.sort((a, b) => a - b);
    }
  }
  return rows;
}

/** Rows drawn past the list's view, above and below it, so a scroll shows them at once (ours). */
export const OVERSCAN = 4 * ROW_HEIGHT;

/**
 * The scrolling list: each section with items, its title and its rows. Only the rows in view, 4
 * more above and below, and the row with the keys are drawn: each emoji's picture is a document of
 * its own to the browser, and all 1,738 at once froze the page for seconds (measured 20 December
 * 2026: 5.3 s of the main thread to open the panel, the cloud's Chromium; docs/SPEC.md §11). Its
 * buttons are one tab stop, the last one focused, and the arrows move between them, up and down a
 * row at a time, the list scrolled to show each.
 */
const Grid = memo(function Grid<T>({
  ref,
  sections,
  onScroll,
  cell,
}: {
  ref?: Ref<HTMLDivElement>;
  sections: readonly Section<T>[];
  onScroll?: (event: UIEvent<HTMLDivElement>) => void;
  cell(item: T): Cell;
}) {
  const list = useRef<HTMLDivElement | null>(null);
  const attach = useCallback(
    (node: HTMLDivElement | null) => {
      list.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );
  const shown = useMemo(() => sections.filter((section) => section.items.length > 0), [sections]);
  const { placed } = useMemo(() => placeSections(shown), [shown]);
  const total = placed.reduce((sum, section) => sum + section.count, 0);
  const [active, setActive] = useState(0);
  // The list's scroll and height, kept only when they change the rows drawn.
  const [view, setView] = useState({ top: 0, height: 0 });
  const look = useCallback((node: HTMLElement) => {
    const top = node.scrollTop;
    const height = node.clientHeight;
    setView((was) =>
      Math.floor(was.top / ROW_HEIGHT) === Math.floor(top / ROW_HEIGHT) && was.height === height
        ? was
        : { top, height },
    );
  }, []);
  useLayoutEffect(() => {
    const node = list.current;
    if (!node) return;
    look(node);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => look(node));
    observer.observe(node);
    return () => observer.disconnect();
  }, [look]);
  // An item the keys move to before its row is drawn takes them once it is.
  const pending = useRef<number | null>(null);
  useLayoutEffect(() => {
    const index = pending.current;
    if (index === null) return;
    pending.current = null;
    list.current
      ?.querySelector<HTMLElement>(`[data-index="${index}"]`)
      ?.focus({ preventScroll: true });
  });
  /** The keys moved to an item, the list scrolled to show its row (a section's first, its title). */
  const focusAt = (index: number) => {
    const node = list.current;
    const at = placed.findIndex((s) => index >= s.start && index < s.start + s.count);
    const section = placed[at];
    if (!node || !section) return;
    const row = Math.floor((index - section.start) / PER_ROW);
    const rowTop = section.top + TITLE_HEIGHT + row * ROW_HEIGHT;
    const top = row === 0 ? section.top : rowTop;
    const last = at === placed.length - 1 && row === section.rows - 1;
    const bottom = last ? node.scrollHeight : rowTop + ROW_HEIGHT;
    if (top < node.scrollTop) node.scrollTop = top;
    else if (bottom > node.scrollTop + node.clientHeight) {
      node.scrollTop = bottom - node.clientHeight;
    }
    look(node);
    const target = node.querySelector<HTMLElement>(`[data-index="${index}"]`);
    if (target) target.focus({ preventScroll: true });
    else pending.current = index;
    setActive(index);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = Number((event.target as HTMLElement).dataset.index);
    if (!Number.isInteger(index)) return;
    const step =
      event.key === 'ArrowLeft'
        ? -1
        : event.key === 'ArrowRight'
          ? 1
          : event.key === 'ArrowUp'
            ? -PER_ROW
            : event.key === 'ArrowDown'
              ? PER_ROW
              : event.key === 'Home'
                ? -index
                : event.key === 'End'
                  ? total - 1 - index
                  : 0;
    if (step === 0) return;
    event.preventDefault();
    focusAt(Math.min(total - 1, Math.max(0, index + step)));
  };
  const handleScroll = (event: UIEvent<HTMLDivElement>) => {
    // The rows drawn before the frame is painted, so a scroll or a category's tab shows no gap (a
    // scroll's update otherwise waits for a task of its own, after the paint).
    const node = event.currentTarget;
    flushSync(() => look(node));
    onScroll?.(event);
  };
  // The tab stop stays on a button there is.
  useLayoutEffect(() => {
    if (active >= total) setActive(0);
  }, [active, total]);
  const from = view.top - OVERSCAN;
  const to = view.top + view.height + OVERSCAN;
  return (
    // The buttons inside take the keys (the arrows move between them).
    // biome-ignore lint/a11y/noStaticElementInteractions: a list of buttons, not a control.
    <div ref={attach} className={styles.list} onScroll={handleScroll} onKeyDown={onKeyDown}>
      {shown.map((section, i) => {
        const place = placed[i] as PlacedSection;
        return (
          <section
            key={section.id}
            className={styles.section}
            data-section={section.id}
            style={{ height: sectionHeight(place.count) }}
            aria-label={section.name}
          >
            <h3 className={styles.title}>{section.name}</h3>
            <div className={styles.grid} style={{ height: place.rows * ROW_HEIGHT }}>
              {rowsShown(place, from, to, active).map((row) => (
                <div key={row} className={styles.row} style={{ top: row * ROW_HEIGHT }}>
                  {section.items.slice(row * PER_ROW, (row + 1) * PER_ROW).map((item, column) => {
                    const at = place.start + row * PER_ROW + column;
                    const { key, label, content, onPick } = cell(item);
                    return (
                      <button
                        key={key}
                        type="button"
                        className={styles.cell}
                        aria-label={label}
                        data-index={at}
                        tabIndex={at === active ? 0 : -1}
                        onFocus={() => setActive(at)}
                        onClick={onPick}
                      >
                        {content}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}) as <T>(props: {
  ref?: Ref<HTMLDivElement>;
  sections: readonly Section<T>[];
  onScroll?: (event: UIEvent<HTMLDivElement>) => void;
  cell(item: T): Cell;
}) => ReactNode;
