/**
 * Design tokens for TradingView's dark theme, measured from the docs/reference/ screenshots
 * (Display P3 converted to sRGB). docs/SPEC.md §7 explains each one.
 */
export interface Theme {
  color: {
    /** Toolbar, chart and panel surfaces. */
    bg: string;
    /** Gaps between panels and 1 px row separators. */
    gutter: string;
    /** The chart's grid lines, see-through as TradingView's; also a hovered alert's row. */
    grid: string;
    /** Active interval, symbol pill, crosshair labels. */
    chip: string;
    /** Toolbar separators and menu dividers. */
    separator: string;
    /** Menus and dialogs. */
    popup: string;
    /** Selected watchlist row. */
    selection: string;
    up: string;
    down: string;
    /** Positive numbers in text (watchlist changes); candles use `up`. */
    upText: string;
    /** The name of a symbol the exchange doesn't list. */
    unavailable: string;
    /** The letter on a symbol's placeholder avatar. */
    avatarText: string;
    /** The brightest UI color: favorite stars, the chosen category chip. */
    bright: string;
    /** Text field outlines (symbol search). */
    fieldBorder: string;
    /** Buy button, focus rings, matched search text. */
    accent: string;
    crosshair: string;
    /** Text on colored price-axis labels. */
    labelText: string;
    text: string;
    textSecondary: string;
    axisText: string;
  };
  font: {
    family: string;
    /** UI text size in px. */
    sizeUi: number;
    /** Chart axis text size in px. */
    sizeAxis: number;
  };
  /** Lengths in CSS px. */
  size: {
    toolbarHeight: number;
    gutter: number;
    panelRadius: number;
    rowHeight: number;
  };
}

export const darkTheme: Theme = {
  color: {
    bg: '#0F0F0F',
    gutter: '#2E2E2E',
    /**
     * `bright` at 6%, fitted to TradingView's grid (docs/SPEC.md §11, item 387): 28 on the
     * chart's 15, and 41 where two lines cross and it's drawn twice (40 drawn in software).
     */
    grid: 'rgba(242, 242, 242, 0.06)',
    chip: '#3D3D3D',
    separator: '#4A4A4A',
    popup: '#1F1F1F',
    selection: '#132E61',
    up: '#089981',
    down: '#F23645',
    upText: '#22AB94',
    unavailable: '#F7525F',
    avatarText: '#636363',
    bright: '#F2F2F2',
    fieldBorder: '#636363',
    accent: '#2962FF',
    crosshair: '#9C9C9C',
    labelText: '#FFFFFF',
    text: '#DBDBDB',
    textSecondary: '#8C8C8C',
    axisText: '#B8B8B8',
  },
  font: {
    family: '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif',
    sizeUi: 14,
    sizeAxis: 12,
  },
  size: {
    toolbarHeight: 38,
    gutter: 4,
    /** Best pixel match to the reference corners (tests/e2e/reference.spec.ts). */
    panelRadius: 3.5,
    rowHeight: 30,
  },
};
