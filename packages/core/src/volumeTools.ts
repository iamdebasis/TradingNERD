import type { DrawingFill, DrawingLine, PriceSource } from './drawings.ts';

/**
 * TradingView's Volume-based tools (D9c; docs/SPEC.md §4.60): the Anchored VWAP, the Fixed range
 * volume profile and the Anchored volume profile. What their settings keep; what they draw is
 * worked out by vwap.ts and volumeProfile.ts, and painted by packages/chart.
 */

// ---- the Anchored VWAP ----

/** Its Bands Calculation Mode: standard deviations of the price, or percents of the VWAP. */
export const VWAP_BAND_MODES = ['deviation', 'percent'] as const;
export type VwapBandMode = (typeof VWAP_BAND_MODES)[number];

export const VWAP_BAND_MODE_NAMES: Record<VwapBandMode, string> = {
  deviation: 'Standard Deviation',
  percent: 'Percentage',
};

/** One pair of bands: its multiplier, on or off (Inputs), and its two lines (Style). */
export interface VwapBand {
  on: boolean;
  multiplier: number;
  lower: DrawingLine;
  upper: DrawingLine;
}

/** An Anchored VWAP's settings; its own line's look is the drawing's color, width and style. */
export interface VwapSettings {
  /** Any of PRICE_SOURCES: charts published on TradingView have it on each, hlcc4 too. */
  source: PriceSource;
  mode: VwapBandMode;
  /** Three pairs, always. */
  bands: VwapBand[];
  /** Between the first pair's lines, the only background it has (its Help Center's image). */
  background: DrawingFill;
  /** Its value now on the price scale, in its color ("Price label"). */
  priceLabel: boolean;
}

/** A band's multiplier goes up by this at a time, from 0 (its dialog's). */
export const VWAP_MULTIPLIER_STEP = 0.5;
export const MAX_VWAP_MULTIPLIER = 1_000;

const band = (on: boolean, multiplier: number, color: string): VwapBand => {
  const line: DrawingLine = { visible: true, color, width: 1, lineStyle: 'solid' };
  return { on, multiplier, lower: { ...line }, upper: { ...line } };
};

/** TradingView's own defaults (Charting Library docs, linetoolanchoredvwap; its saved charts). */
export const DEFAULT_VWAP: VwapSettings = {
  source: 'hlc3',
  mode: 'deviation',
  bands: [band(true, 1, '#4CAF50'), band(false, 2, '#808000'), band(false, 3, '#00897B')],
  background: { on: true, color: '#4CAF500D' },
  priceLabel: true,
};

export function copyVwap(settings: VwapSettings): VwapSettings {
  return {
    ...settings,
    bands: settings.bands.map((item) => ({
      ...item,
      lower: { ...item.lower },
      upper: { ...item.upper },
    })),
    background: { ...settings.background },
  };
}

// ---- the volume profiles ----

/** How a profile's rows are cut: so many of them, or so many of the symbol's ticks each. */
export const ROWS_LAYOUTS = ['rows', 'ticks'] as const;
export type RowsLayout = (typeof ROWS_LAYOUTS)[number];
export const ROWS_LAYOUT_NAMES: Record<RowsLayout, string> = {
  rows: 'Number of rows',
  ticks: 'Ticks per row',
};

/** What a row shows: its two sides beside each other, its whole volume, or their difference. */
export const PROFILE_VOLUMES = ['updown', 'total', 'delta'] as const;
export type ProfileVolume = (typeof PROFILE_VOLUMES)[number];
export const PROFILE_VOLUME_NAMES: Record<ProfileVolume, string> = {
  updown: 'Up/Down',
  total: 'Total',
  delta: 'Delta',
};

export const PROFILE_PLACEMENTS = ['left', 'right'] as const;
export type ProfilePlacement = (typeof PROFILE_PLACEMENTS)[number];
export const PROFILE_PLACEMENT_NAMES: Record<ProfilePlacement, string> = {
  left: 'Left',
  right: 'Right',
};

/** A volume profile's settings, a Fixed range's and an Anchored one's alike. */
export interface ProfileSettings {
  layout: RowsLayout;
  /** How many rows, or how many ticks a row ("Row Size"). */
  rowSize: number;
  volume: ProfileVolume;
  /** The share of the volume its value area holds, percent. */
  valueArea: number;
  /** A Fixed range's: on to the last bar, and each new one. */
  extendRight: boolean;
  /** Its rows shown ("Volume profile"). */
  histogram: boolean;
  /** Each row's volume written on it. */
  values: boolean;
  valuesColor: string;
  /** The longest row, percent: of a Fixed range's box, of an Anchored one's pane. */
  width: number;
  placement: ProfilePlacement;
  /** The rows' colors with their opacity: outside the value area, then inside it. */
  up: string;
  down: string;
  areaUp: string;
  areaDown: string;
  vah: DrawingLine;
  val: DrawingLine;
  poc: DrawingLine;
  /** The point of control and the value area as they were at each bar. */
  developingPoc: DrawingLine;
  developingArea: DrawingLine;
  /** Behind its rows, its lowest price to its highest ("Histogram Box"). */
  box: string;
  /** An Anchored one's lines' prices on the price scale ("Labels on price scale"). */
  priceLabels: boolean;
}

/** The dialog's limits. */
export const MIN_ROW_SIZE = 1;
export const MAX_ROW_SIZE = 1_000_000;

const line = (visible: boolean, color: string, width: number): DrawingLine => ({
  visible,
  color,
  width,
  lineStyle: 'solid',
});

/** TradingView's theme color on its dark theme, which this app has (#0F0F0F on its light one). */
const THEME = '#DBDBDB';

/**
 * TradingView's own defaults, as its charts published since October 2025 save them (docs/SPEC.md
 * §4.60). A Fixed range's rows start at its left, an Anchored one's at the price scale.
 */
export const DEFAULT_PROFILE: ProfileSettings = {
  layout: 'rows',
  rowSize: 24,
  volume: 'updown',
  valueArea: 70,
  extendRight: false,
  histogram: true,
  values: false,
  valuesColor: THEME,
  width: 30,
  placement: 'left',
  up: '#26C6DA80',
  down: '#EC407A80',
  areaUp: '#26C6DABF',
  areaDown: '#EC407ABF',
  vah: line(false, THEME, 2),
  val: line(false, THEME, 2),
  poc: line(true, THEME, 2),
  developingPoc: line(false, THEME, 1),
  developingArea: line(false, '#00BCD4', 1),
  box: '#26C6DA0D',
  priceLabels: true,
};

export function copyProfile(settings: ProfileSettings): ProfileSettings {
  return {
    ...settings,
    vah: { ...settings.vah },
    val: { ...settings.val },
    poc: { ...settings.poc },
    developingPoc: { ...settings.developingPoc },
    developingArea: { ...settings.developingArea },
  };
}
