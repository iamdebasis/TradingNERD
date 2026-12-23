import { type DrawingStats, LINE_ENDS, type LineEnd } from '@tradingnerd/core';
import { type KeyboardEvent, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import dropdown from '../chart/Dropdown.module.css';
import frame from '../indicators/IndicatorSettingsDialog.module.css';
import { ChevronDownIcon } from '../toolbar/icons';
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
 * it (TradingView's own list isn't seen: ours, provisional §11). Escape and a press outside it
 * close it.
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
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const name = side === 'left' ? 'Left end' : 'Right end';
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
        aria-label={`${name}: ${END_NAMES[end]}`}
        aria-expanded={open}
        title={name}
        onClick={() => setOpen(!open)}
      >
        <EndIcon side={side} end={end} />
      </button>
      {open && (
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
                setOpen(false);
                if (choice !== end) onChange(choice);
              }}
            >
              <EndIcon side={side} end={choice} />
            </button>
          ))}
        </fieldset>
      )}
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
export type StatChoice = { key: keyof DrawingStats; name: string };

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
export function statsSummary(stats: DrawingStats, choices: readonly StatChoice[] = STATS): string {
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
export function StatsField({
  stats,
  choices = STATS,
  onChange,
}: {
  stats: DrawingStats;
  /** The stats it lists: a line's (`STATS`), or a measurer's own (`MEASURER_STATS`; D6a). */
  choices?: readonly StatChoice[];
  onChange(stats: DrawingStats): void;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLFieldSetElement>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0, width: 0 });

  useLayoutEffect(() => {
    if (!open) return;
    const box = button.current?.getBoundingClientRect();
    if (!box) return;
    const height = choices.length * 32 + 12;
    const below = window.innerHeight - box.bottom - 8;
    const top = below >= height || below >= box.top ? box.bottom + 4 : box.top - 4 - height;
    setPosition({ left: Math.round(box.left), top: Math.round(top), width: Math.round(box.width) });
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
