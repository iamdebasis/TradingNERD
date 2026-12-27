import {
  formatPrice,
  formatSignedPercent,
  formatSignedValue,
  formatValue,
} from '@tradingnerd/chart';
import { type MarketStatus, type PriceFormat, resolutionLabel } from '@tradingnerd/core';
import {
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type Ref,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { EyeCrossedIcon, MoreIcon } from '../indicators/icons';
import { CoinLogo } from '../logos/CoinLogo';
import { groupThousands } from '../watchlist/numbers';
import type { LegendView } from './ChartSession';
import styles from './Legend.module.css';
import { MoonIcon, SunriseIcon } from './marketIcons';
import { MARKET_STATUS_NAMES } from './marketStatusNames';

const setText = (element: HTMLElement | null, text: string) => {
  if (element && element.textContent !== text) element.textContent = text;
};

/**
 * The chart's top-left overlay: symbol title, the market status and data pill, OHLC of the
 * hovered bar with its change, and the Sell / spread / Buy quote, then the price pane's
 * indicator rows (`children`). Updated imperatively by ChartSession, so cursor moves and live
 * ticks never re-render React. With the bars hidden (D3c3) its title grays and its values go, a
 * crossed eye after the title showing them again, as TradingView's legend (its Help Center GIF,
 * Candles have disappeared from the chart, October 2025). Under the pointer the title has a box
 * with its "…" (More) over what follows it, as TradingView's has (its Help Center image of
 * October 2025, 43000667881): the symbol's menu, which a right-click on the title opens too. A
 * press on it selects the candles, the box then blue (§4.52).
 */
export function Legend({
  ref,
  seriesHidden = false,
  onShowSeries,
  onMore,
  onSelect,
  selected = false,
  menuOpen = false,
  passive = false,
  children,
}: {
  ref: Ref<LegendView>;
  /** The symbol's bars hidden by the Object tree's eye. */
  seriesHidden?: boolean;
  /** The crossed eye's click: the bars shown again. */
  onShowSeries?: () => void;
  /** The symbol's menu asked for: by its "…", or by a right-click on its title. */
  onMore?: (event: ReactMouseEvent<HTMLElement>) => void;
  /** A press on its title or its "…" selects the candles (docs/SPEC.md §4.52). */
  onSelect?: () => void;
  /** The candles are selected: the title's box stays, blue. */
  selected?: boolean;
  /** Its menu is open: the "…" stays. */
  menuOpen?: boolean;
  /** A drawing tool is on: the title lets its clicks through to the chart. */
  passive?: boolean;
  children?: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  // The symbol changes rarely, so its logo is rendered by React; everything else is imperative.
  const [coin, setCoin] = useState<{ id: string; base: string; letter: string } | null>(null);
  const title = useRef<HTMLSpanElement>(null);
  const open = useRef<HTMLSpanElement>(null);
  const high = useRef<HTMLSpanElement>(null);
  const low = useRef<HTMLSpanElement>(null);
  const close = useRef<HTMLSpanElement>(null);
  const change = useRef<HTMLSpanElement>(null);
  const bid = useRef<HTMLSpanElement>(null);
  const ask = useRef<HTMLSpanElement>(null);
  const spread = useRef<HTMLSpanElement>(null);
  const message = useRef<HTMLDivElement>(null);
  const badges = useRef<HTMLSpanElement>(null);
  const market = useRef<HTMLSpanElement>(null);
  const delayed = useRef<HTMLSpanElement>(null);
  const precision = useRef(2);
  const format = useRef<PriceFormat | undefined>(undefined);

  useImperativeHandle(
    ref,
    (): LegendView => ({
      setInstrument(info, resolution) {
        precision.current = info.pricePrecision;
        format.current = info.format;
        // A formula has no base: its circle shows its name's first letter.
        const letter = (info.base || info.ticker).charAt(0);
        setCoin((current) =>
          current?.id === info.id ? current : { id: info.id, base: info.base, letter },
        );
        setText(
          title.current,
          `${info.description} · ${resolutionLabel(resolution)} · ${info.exchangeName}`,
        );
        // TradingView's "Data is delayed" (D) sign, for symbols whose data runs behind.
        const minutes = Math.round(info.delayMs / 60_000);
        if (delayed.current) {
          delayed.current.hidden = info.delayMs <= 0;
          const text = `Data is delayed by ${minutes} minutes`;
          delayed.current.title = text;
          delayed.current.setAttribute('aria-label', text);
        }
        if (badges.current) badges.current.dataset.delayed = String(info.delayMs > 0);
      },
      setMarketStatus(status: MarketStatus) {
        if (badges.current) badges.current.dataset.market = status;
        if (market.current) {
          market.current.title = MARKET_STATUS_NAMES[status];
          market.current.setAttribute('aria-label', MARKET_STATUS_NAMES[status]);
        }
      },
      showBar(bar, previous) {
        const digits = precision.current;
        const style = format.current;
        setText(open.current, formatValue(bar.open, digits, style));
        setText(high.current, formatValue(bar.high, digits, style));
        setText(low.current, formatValue(bar.low, digits, style));
        setText(close.current, formatValue(bar.close, digits, style));
        if (previous && previous.close !== 0) {
          const delta = bar.close - previous.close;
          const percent = (delta / previous.close) * 100;
          setText(
            change.current,
            `${formatSignedValue(delta, digits, style)} (${formatSignedPercent(percent)})`,
          );
        } else {
          setText(change.current, '');
        }
        if (root.current) root.current.dataset.direction = bar.close >= bar.open ? 'up' : 'down';
      },
      setBook(bidPrice, askPrice) {
        const digits = precision.current;
        // A market cap's Sell and Buy show every digit, grouped: "1,041,724,313,303".
        const book = (price: number) =>
          format.current === 'volume'
            ? groupThousands(formatPrice(price, digits))
            : formatPrice(price, digits);
        setText(bid.current, book(bidPrice));
        setText(ask.current, book(askPrice));
        setText(spread.current, formatPrice(askPrice - bidPrice, digits));
        if (root.current) root.current.dataset.book = 'true';
      },
      setStatus(status, text) {
        if (root.current) root.current.dataset.status = status;
        setText(message.current, status === 'error' ? (text ?? 'Something went wrong') : '');
      },
    }),
    [],
  );

  return (
    <div
      ref={root}
      className={styles.legend}
      data-status="loading"
      data-direction="up"
      data-book="false"
      data-series-hidden={seriesHidden || undefined}
    >
      <div className={styles.titleRow}>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: the "…" beside it opens the same menu */}
        <span
          className={styles.head}
          data-field="head"
          data-menu={menuOpen || undefined}
          data-selected={selected || undefined}
          data-passive={passive || undefined}
          onContextMenu={onMore}
          onPointerDown={(event) => {
            if (event.button === 0) onSelect?.();
          }}
        >
          {coin ? (
            <CoinLogo
              symbol={coin.id}
              base={coin.base}
              letter={coin.letter}
              className={styles.logo}
            />
          ) : (
            <span className={styles.logo} aria-hidden="true" />
          )}
          <span ref={title} className={styles.title} data-field="title" />
          <button
            type="button"
            className={styles.more}
            aria-label="More"
            title="More"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={onMore}
          >
            <MoreIcon />
          </button>
        </span>
        {/* TradingView's pill: the market status icon, then the data's (D: delayed). */}
        <span
          ref={badges}
          className={styles.badges}
          data-field="status"
          data-market="open"
          data-delayed="false"
        >
          <span
            ref={market}
            className={styles.market}
            role="img"
            aria-label={MARKET_STATUS_NAMES.open}
            title={MARKET_STATUS_NAMES.open}
          >
            <SunriseIcon className={styles.sunrise} />
            <MoonIcon className={styles.moon} />
          </span>
          <span ref={delayed} className={styles.delayed} data-field="delayed" role="img" hidden>
            D
          </span>
        </span>
        {seriesHidden && (
          <button
            type="button"
            className={styles.showSeries}
            aria-label="Show"
            title="Show"
            onClick={onShowSeries}
          >
            <EyeCrossedIcon />
          </button>
        )}
        <span className={styles.values}>
          <span className={styles.key}>O</span>
          <span ref={open} className={styles.value} data-field="open" />
          <span className={styles.key}>H</span>
          <span ref={high} className={styles.value} data-field="high" />
          <span className={styles.key}>L</span>
          <span ref={low} className={styles.value} data-field="low" />
          <span className={styles.key}>C</span>
          <span ref={close} className={styles.value} data-field="close" />
          <span ref={change} className={`${styles.value} ${styles.change}`} data-field="change" />
        </span>
      </div>
      <div ref={message} className={styles.message} data-field="message" />
      <div className={styles.tradeRow}>
        <div className={`${styles.trade} ${styles.sell}`} data-field="sell">
          <span ref={bid} className={styles.tradePrice} data-field="bid" />
          <span className={styles.tradeSide}>SELL</span>
        </div>
        <span ref={spread} className={styles.spread} data-field="spread" />
        <div className={`${styles.trade} ${styles.buy}`} data-field="buy">
          <span ref={ask} className={styles.tradePrice} data-field="ask" />
          <span className={styles.tradeSide}>BUY</span>
        </div>
      </div>
      {children}
    </div>
  );
}
