import type { ChartController } from '@tradingnerd/chart';
import { useEffect, useRef, useState } from 'react';
import { ResetScaleIcon } from '../drawings/icons';
import { altShortcut } from '../lib/platform';
import { PopupMenu, type PopupMenuEntry } from '../watchlist/PopupMenu';
import { chartSettings } from './chartSettings';
import styles from './PriceScaleControls.module.css';

/** The scale's Auto, as TradingView names it in its menu and in its A's tooltip. */
const AUTO = 'Auto (fits data to screen)';
/** Its L's tooltip is shown by no source: the menu's word (provisional, docs/SPEC.md §11). */
const LOG = 'Logarithmic';

/** Where the scale's menu is open: from its gear, or at a right-click (window px). */
export type ScaleMenuPlace = 'gear' | { x: number; y: number };

/** ⌥L, the menu's Logarithmic and the L: the logarithmic scale on, or off again. */
export const toggleLogScale = () => chartSettings.set({ logScale: !chartSettings.get().logScale });

/**
 * The candles' price scale's own controls (docs/SPEC.md §4.50, D7f): the gear in the corner under
 * it, whose menu a right-click on the scale opens too, and over the scale's foot, while the
 * pointer is on it, A and L (TradingView's "Scale modes (A and L): Visible on mouse over", its
 * default). Of the menu's rows, those for what we have.
 */
export function PriceScaleControls({
  chart,
  auto,
  log,
  menu,
  onMenu,
}: {
  chart: ChartController;
  /** The scale fits the bars shown. */
  auto: boolean;
  /** The scale is logarithmic. */
  log: boolean;
  menu: ScaleMenuPlace | null;
  onMenu(place: ScaleMenuPlace | null): void;
}) {
  const controls = useRef<HTMLDivElement>(null);
  const gear = useRef<HTMLButtonElement>(null);
  const [onScale, setOnScale] = useState(false);
  const [onGear, setOnGear] = useState(false);

  // The pointer over the scale, whatever lies on it: read from its place, as the buttons take the
  // pointer from the chart.
  useEffect(() => {
    const pane = controls.current?.parentElement;
    if (!pane) return;
    const onMove = (event: PointerEvent) => setOnScale(chart.isOnPriceScale(event));
    const onLeave = () => setOnScale(false);
    pane.addEventListener('pointermove', onMove);
    pane.addEventListener('pointerleave', onLeave);
    return () => {
      pane.removeEventListener('pointermove', onMove);
      pane.removeEventListener('pointerleave', onLeave);
    };
  }, [chart]);

  // The wheel over them is the chart's: over A and L, the scale's.
  useEffect(() => {
    const element = controls.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => chart.wheelOver(event);
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [chart]);

  const box = chart.priceScaleBox();
  // TradingView's image of the menu at a right-click keeps them (43000475599).
  const modes = onScale || (menu !== null && menu !== 'gear');
  const at = menu === null || menu === 'gear' ? { x: 0, y: 0 } : menu;
  return (
    <div ref={controls} style={{ display: 'contents' }}>
      {onGear && (
        <div
          className={styles.lit}
          style={{ left: box.left, width: box.width, height: box.height }}
        />
      )}
      {modes && (
        <div
          className={styles.modes}
          style={{ left: box.left, top: box.height - 30, width: box.width }}
        >
          <button
            type="button"
            className={styles.mode}
            title={AUTO}
            aria-label={AUTO}
            aria-pressed={auto}
            onClick={() => chart.setAutoScale(!auto)}
          >
            A
          </button>
          <button
            type="button"
            className={styles.mode}
            title={LOG}
            aria-label={LOG}
            aria-pressed={log}
            onClick={toggleLogScale}
          >
            L
          </button>
        </div>
      )}
      <button
        ref={gear}
        type="button"
        className={styles.gear}
        style={{ left: box.left, width: box.width, ...box.corner }}
        aria-label="Price scale"
        aria-haspopup="menu"
        aria-expanded={menu === 'gear'}
        onPointerEnter={() => setOnGear(true)}
        onPointerLeave={() => setOnGear(false)}
        onClick={() => onMenu(menu === 'gear' ? null : 'gear')}
      >
        <GearIcon />
      </button>
      {menu !== null && (
        <PopupMenu
          // One opened over another starts afresh, at its own place.
          key={menu === 'gear' ? 'gear' : `${menu.x}:${menu.y}`}
          {...at}
          label="Price scale"
          items={scaleEntries(chart, auto, log)}
          anchor={menu === 'gear' ? gear.current : null}
          over={menu === 'gear'}
          onClose={() => onMenu(null)}
        />
      )}
    </div>
  );
}

/**
 * The menu's rows, in TradingView's order (its Help Center's images, 43000748166 and 43000475599).
 * "Reset price scale" shows only while the scale isn't at its default, its auto-scale off; a
 * logarithmic scale doesn't bring it (Charting Library, Price Scale).
 */
function scaleEntries(chart: ChartController, auto: boolean, log: boolean): PopupMenuEntry[] {
  return [
    ...(auto
      ? []
      : [
          {
            label: 'Reset price scale',
            icon: <ResetScaleIcon />,
            shortcut: altShortcut('R'),
            onSelect: () => chart.setAutoScale(true),
          },
          'separator' as const,
        ]),
    { label: AUTO, ticked: auto, onSelect: () => chart.setAutoScale(!auto) },
    'separator',
    { label: 'Regular', ticked: !log, onSelect: () => chartSettings.set({ logScale: false }) },
    { label: LOG, ticked: log, shortcut: altShortcut('L'), onSelect: toggleLogScale },
  ];
}

/**
 * The gear: a hexagon round a ring, 15 × 13 px. Fitted to TradingView's in the user's screenshot
 * (docs/reference/01-chart-layout.png, at 2×): 2.2 gray levels off it a device px, on average.
 */
function GearIcon() {
  return (
    <svg
      width="15"
      height="13"
      viewBox="0 0 15 13"
      fill="none"
      stroke="currentColor"
      strokeLinejoin="miter"
      aria-hidden
    >
      <path d="M3.8.5h7.4l3.24 6-3.24 6H3.8L.56 6.5z" />
      <circle cx="7.5" cy="6.5" r="2" strokeWidth="1.1" />
    </svg>
  );
}
