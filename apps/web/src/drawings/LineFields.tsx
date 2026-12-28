import {
  type DrawingLineStyle,
  type DrawingStats,
  LINE_ENDS,
  type LineEnd,
} from '@tradingnerd/core';
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import dropdown from '../chart/Dropdown.module.css';
import frame from '../indicators/IndicatorSettingsDialog.module.css';
import { ChevronDownIcon } from '../toolbar/icons';
import { LineStyles, LineWidths, STYLE_NAMES } from './ColorEditor';
import styles from './Drawings.module.css';

/**
 * The settings dialog's fields for a line's ends and its stats, as TradingView's Style tab shows
 * them (its Help Center images of a trend line's and an Arrow's dialogs, September 2025; D4c):
 * each end a square button beside the line's swatch, showing the end; the stats one drop-down of
 * checkboxes under INFO.
 */

const END_NAMES: Record<LineEnd, string> = { normal: 'Normal', arrow: 'Arrow' };

/**
 * A line's end as its button shows it: a small ring at the end for a plain one, as TradingView's
 * (its images: "○—" and "—○"), an arrowhead for an arrow; drawn for the left end, turned for the
 * right.
 */
export function EndIcon({ side, end }: { side: 'left' | 'right'; end: LineEnd }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 22 22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <g transform={side === 'right' ? 'matrix(-1 0 0 1 22 0)' : undefined}>
        {end === 'normal' ? (
          <>
            <circle cx="5" cy="11" r="2.25" />
            <path d="M7.25 11H19" />
          </>
        ) : (
          <path d="M3 11h16M8 6l-5 5 5 5" />
        )}
      </g>
    </svg>
  );
}

/**
 * A line's left or right end: a button showing it, opening the two ends a line can have under
 * it (TradingView's own list isn't seen: ours, provisional §11).
 */
export function LineEndField({
  side,
  end,
  onChange,
}: {
  side: 'left' | 'right';
  end: LineEnd;
  onChange(end: LineEnd): void;
}) {
  const name = side === 'left' ? 'Left end' : 'Right end';
  return (
    <ChoiceButton name={name} value={END_NAMES[end]} mark={<EndIcon side={side} end={end} />}>
      {(close) => (
        <fieldset className={styles.endEditor} aria-label={name}>
          {LINE_ENDS.map((choice) => (
            <button
              key={choice}
              type="button"
              className={styles.choice}
              aria-label={END_NAMES[choice]}
              title={END_NAMES[choice]}
              aria-pressed={choice === end}
              onClick={() => {
                close();
                if (choice !== end) onChange(choice);
              }}
            >
              <EndIcon side={side} end={choice} />
            </button>
          ))}
        </fieldset>
      )}
    </ChoiceButton>
  );
}

/**
 * A button showing what's chosen (`mark`), opening its choices under it. Escape and a press
 * outside it close them.
 */
function ChoiceButton({
  name,
  value,
  mark,
  wide = false,
  children,
}: {
  name: string;
  /** What's chosen, in words. */
  value: string;
  mark: ReactNode;
  /** As wide as a line's swatch, for a line drawn across it (`ThicknessField`). */
  wide?: boolean;
  children(close: () => void): ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // The list closes; the dialog under it stays.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);
  return (
    <div ref={box} className={styles.endBox}>
      <button
        type="button"
        className={styles.endButton}
        data-wide={wide || undefined}
        aria-label={`${name}: ${value}`}
        aria-expanded={open}
        title={name}
        onClick={() => setOpen(!open)}
      >
        {mark}
      </button>
      {open && children(() => setOpen(false))}
    </div>
  );
}

/**
 * A line's thickness: a button as wide as a line's swatch showing a line that thick, opening the
 * thicknesses under it (a Fib tool's Levels line, D7a; an Elliott wave's Wave, D8b).
 */
export function ThicknessField({
  name,
  width,
  onChange,
}: {
  name: string;
  width: number;
  onChange(width: number): void;
}) {
  return (
    <ChoiceButton
      name={name}
      value={`${width}px`}
      wide
      mark={
        <svg width="52" height="6" viewBox="0 0 52 6" aria-hidden>
          <path d="M0 3h52" stroke="currentColor" strokeWidth={width} />
        </svg>
      }
    >
      {(close) => (
        <div className={styles.endEditor}>
          <LineWidths
            width={width}
            onWidth={(next) => {
              close();
              if (next !== width) onChange(next);
            }}
          />
        </div>
      )}
    </ChoiceButton>
  );
}

/**
 * A Fib tool's Levels line (D7a): one thickness and one style for every level, each a button
 * showing it, as TradingView's image of a trend-based fib extension's dialog has them (2025): a
 * line as thick as the levels, then a short one in their style.
 */
export function LevelsLineField({
  width,
  lineStyle,
  onChange,
}: {
  width: number;
  lineStyle: DrawingLineStyle;
  onChange(change: { width: number } | { lineStyle: DrawingLineStyle }): void;
}) {
  const dash = lineStyle === 'dashed' ? '4 2' : lineStyle === 'dotted' ? '1 2' : undefined;
  return (
    <div className={styles.lineRow}>
      <ThicknessField
        name="Levels line thickness"
        width={width}
        onChange={(next) => onChange({ width: next })}
      />
      <ChoiceButton
        name="Levels line style"
        value={STYLE_NAMES[lineStyle]}
        mark={
          <svg width="20" height="4" viewBox="0 0 20 4" aria-hidden>
            <path d="M0 2h20" stroke="currentColor" strokeDasharray={dash} />
          </svg>
        }
      >
        {(close) => (
          <div className={styles.endEditor}>
            <LineStyles
              lineStyle={lineStyle}
              onStyle={(next) => {
                close();
                if (next !== lineStyle) onChange({ lineStyle: next });
              }}
            />
          </div>
        )}
      </ChoiceButton>
    </div>
  );
}

/** TradingView's stats, as its Stats drop-down names them (its image, September 2025). */
export const STATS: readonly StatChoice[] = [
  { key: 'priceRange', name: 'Price range' },
  { key: 'percentChange', name: 'Percent change' },
  { key: 'pips', name: 'Change in pips' },
  { key: 'barsRange', name: 'Bars range' },
  { key: 'dateTimeRange', name: 'Date/time range' },
  { key: 'distance', name: 'Distance' },
  { key: 'angle', name: 'Angle' },
];

/** A stat as the Stats drop-down lists it: its key and its name. */
export type StatChoice<Key extends string = keyof DrawingStats> = { key: Key; name: string };

/**
 * The measurers' stats (D6a), each tool its own (TradingView's Help Center, Price range, Date
 * range and Date and price range drawing tools: "Price range, Percent change, Change in pips,
 * Bars range, Date/time range, Volume"; its Charting Library's overrides give a Date range
 * the bars, time and volume alone): a Price range's price ones, a Date range's time ones and its
 * Volume, a Date and price range's every one.
 */
const PRICE_STATS = STATS.slice(0, 3);
const TIME_STATS: readonly StatChoice[] = [...STATS.slice(3, 5), { key: 'volume', name: 'Volume' }];
export const MEASURER_STATS: Record<'price' | 'time' | 'both', readonly StatChoice[]> = {
  price: PRICE_STATS,
  time: TIME_STATS,
  both: [...PRICE_STATS, ...TIME_STATS],
};

/**
 * What the Stats drop-down shows closed: the first stat chosen, and ", ..." after it when there
 * are more ("Price range, ...": TradingView's image of four chosen, September 2025); "None" when
 * there's none (ours: TradingView's isn't seen, provisional §11).
 */
export function statsSummary<Key extends string>(
  stats: Readonly<Record<Key, boolean>>,
  choices: readonly StatChoice<Key>[],
): string {
  const chosen = choices.filter(({ key }) => stats[key]);
  const [first] = chosen;
  if (!first) return 'None';
  return chosen.length > 1 ? `${first.name}, ...` : first.name;
}

/**
 * The stats a line shows: one drop-down whose list is a checkbox for each, staying open while
 * they're ticked (TradingView's image of it open, September 2025). Escape, Tab and a press
 * outside it close it.
 */
export function StatsField<Key extends string, Stats extends Record<Key, boolean>>({
  stats,
  choices,
  onChange,
}: {
  stats: Stats;
  /**
   * The stats it lists: a line's (`STATS`), a measurer's own (`MEASURER_STATS`; D6a) or a
   * position's thirteen (D9a).
   */
  choices: readonly StatChoice<Key>[];
  onChange(stats: Stats): void;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLFieldSetElement>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0, minWidth: 0, maxHeight: 0 });

  useLayoutEffect(() => {
    if (!open) return;
    const box = button.current?.getBoundingClientRect();
    if (!box) return;
    // A position's thirteen are taller than the room under or over the field in most windows:
    // the list then lies over it, whole while the window can hold it (ours).
    const height = Math.min(choices.length * 32 + 12, window.innerHeight - 16);
    const below = window.innerHeight - box.bottom - 8;
    const beside = below >= height || below >= box.top ? box.bottom + 4 : box.top - 4 - height;
    const top = Math.max(8, Math.min(beside, window.innerHeight - 8 - height));
    setPosition({
      left: Math.round(box.left),
      top: Math.round(top),
      // As wide as its longest name needs (a position's).
      minWidth: Math.round(box.width),
      maxHeight: height,
    });
    list.current?.querySelector<HTMLInputElement>('input')?.focus();
  }, [open, choices.length]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!list.current?.contains(target) && !button.current?.contains(target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open]);

  const onListKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      // The list closes; the dialog under it stays.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      button.current?.focus();
    } else if (event.key === 'Tab') setOpen(false);
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className={dropdown.field}
        aria-label="Stats"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        data-open={open || undefined}
        onClick={() => setOpen(!open)}
      >
        <span className={dropdown.value}>{statsSummary(stats, choices)}</span>
        <span className={dropdown.chevron}>
          <ChevronDownIcon />
        </span>
      </button>
      {open &&
        createPortal(
          <fieldset
            ref={list}
            id={`${id}-list`}
            className={`${dropdown.list} ${styles.statsList}`}
            aria-label="Stats"
            style={position}
            onKeyDown={onListKey}
          >
            {choices.map(({ key, name }) => (
              <label key={key} className={styles.statsOption}>
                <input
                  type="checkbox"
                  className={frame.checkbox}
                  checked={stats[key]}
                  onChange={(event) => onChange({ ...stats, [key]: event.target.checked })}
                />
                {name}
              </label>
            ))}
          </fieldset>,
          document.body,
        )}
    </>
  );
}
