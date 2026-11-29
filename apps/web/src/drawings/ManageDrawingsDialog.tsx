import { displayName, type LayoutDrawings } from '@tradingnerd/core';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { TrashIcon } from '../indicators/icons';
import { PopupMenu } from '../watchlist/PopupMenu';
import { drawingStore } from './drawingStore';
import { DialogCloseIcon, ListChevronIcon, SortIcon, TOOL_ICONS } from './icons';
import {
  drawingCount,
  formatModified,
  keepLayoutSort,
  LAYOUT_SORT_NAMES,
  LAYOUT_SORTS,
  type LayoutSort,
  orderSymbols,
  readLayoutSort,
  removeQuestion,
  sortDrawings,
} from './layoutDrawings';
import styles from './ManageDrawingsDialog.module.css';

/** Closes on Escape, unless something inside it (the question, the sort menu) took it. */
function useEscape(onClose: () => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * TradingView's "Manage layout drawings" (its Help Center, How can I remove all drawings &
 * indicators from the chart?, text and images of November 2026; its blog, Smarter drawing
 * management, May 2025; docs/SPEC.md §5.27, D3c3): every symbol with drawings, most first, each
 * with its count; a symbol under the pointer offers "Remove all drawings for this symbol", asked
 * first ("Remove drawings?"); opened, its drawings with their tool's icon, name and last change,
 * each with "Remove drawing", sorted by the menu on its row. The chart's own symbol's drawings go
 * as an edit undo brings back; another symbol's are gone for good, as TradingView says.
 *
 * Left out: the layout's name under the title and the sync tabs ("Synced globally", "Synced in
 * layout", "Not synced"): one chart and one layout here, without sync (§3).
 */
export function ManageDrawingsDialog({ onClose }: { onClose(): void }) {
  const titleId = useId();
  const [layout, setLayout] = useState<LayoutDrawings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [sort, setSort] = useState<LayoutSort>(readLayoutSort);
  const [sortMenu, setSortMenu] = useState<{ x: number; y: number; button: HTMLElement } | null>(
    null,
  );
  /** The symbol whose drawings are to go, asked first. */
  const [asking, setAsking] = useState<{ symbol: string; count: number } | null>(null);
  const loading = useRef<AbortController | null>(null);
  const closed = useRef(false);

  const load = useCallback(async () => {
    loading.current?.abort();
    const controller = new AbortController();
    loading.current = controller;
    try {
      const next = await drawingStore.layout(controller.signal);
      if (controller.signal.aborted) return;
      setLayout(next);
      setError(null);
    } catch (reason) {
      if (!controller.signal.aborted) setError(message(reason));
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      closed.current = true;
      loading.current?.abort();
    };
  }, [load]);

  useEscape(asking || sortMenu ? () => {} : onClose);

  const symbols = useMemo(() => orderSymbols(layout?.symbols ?? []), [layout]);

  /** Drawings go: out of the list at once, then the list again as the gateway has it. */
  const remove = async (symbol: string, ids: readonly string[] | null) => {
    setLayout((current) =>
      current
        ? {
            symbols: current.symbols
              .map((item) =>
                item.symbol !== symbol
                  ? item
                  : {
                      ...item,
                      drawings: ids ? item.drawings.filter((d) => !ids.includes(d.id)) : [],
                    },
              )
              .filter((item) => item.drawings.length > 0),
          }
        : current,
    );
    try {
      await drawingStore.removeOn(symbol, ids);
    } catch (reason) {
      if (!closed.current) setError(message(reason));
    }
    if (!closed.current) await load();
  };

  const chooseSort = (next: LayoutSort) => {
    setSort(next);
    keepLayoutSort(next);
  };

  return createPortal(
    <div className={styles.backdrop}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className={styles.header}>
          <h2 id={titleId} className={styles.title}>
            Manage layout drawings
          </h2>
          <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
            <DialogCloseIcon />
          </button>
        </div>
        {error !== null && (
          <div className={styles.problem} role="alert">
            <span>{error}</span>
            <button type="button" className={styles.retry} onClick={() => void load()}>
              Try again
            </button>
          </div>
        )}
        {layout !== null && symbols.length === 0 && (
          // Ours: TradingView's dialog with nothing to list isn't shown anywhere (§11).
          <p className={styles.empty}>No drawings</p>
        )}
        <ul className={styles.list} aria-label="Symbols with drawings">
          {symbols.map((item) => {
            const isOpen = open.has(item.symbol);
            const toggle = () =>
              setOpen((current) => {
                const next = new Set(current);
                if (isOpen) next.delete(item.symbol);
                else next.add(item.symbol);
                return next;
              });
            return (
              <li key={item.symbol} className={styles.symbol} data-symbol={item.symbol}>
                <div className={styles.symbolRow} data-open={isOpen || undefined}>
                  <button
                    type="button"
                    className={styles.symbolButton}
                    aria-expanded={isOpen}
                    onClick={toggle}
                  >
                    <span className={styles.chevron}>
                      <ListChevronIcon open={isOpen} />
                    </span>
                    <span className={styles.text}>
                      <span className={styles.name}>{item.symbol}</span>
                      <span className={styles.detail}>{drawingCount(item.drawings.length)}</span>
                    </span>
                  </button>
                  <span className={styles.buttons}>
                    {isOpen && (
                      <button
                        type="button"
                        className={styles.button}
                        aria-label="Sort drawings"
                        title="Sort drawings"
                        aria-haspopup="menu"
                        onClick={(event) => {
                          const button = event.currentTarget;
                          const box = button.getBoundingClientRect();
                          setSortMenu({ x: box.right - 220, y: box.bottom + 4, button });
                        }}
                      >
                        <SortIcon descending={sort.endsWith('-desc')} />
                      </button>
                    )}
                    <button
                      type="button"
                      className={styles.button}
                      aria-label="Remove all drawings for this symbol"
                      title="Remove all drawings for this symbol"
                      onClick={() =>
                        setAsking({ symbol: item.symbol, count: item.drawings.length })
                      }
                    >
                      <TrashIcon />
                    </button>
                  </span>
                </div>
                {isOpen && (
                  <ul className={styles.drawings} aria-label={`${item.symbol} drawings`}>
                    {sortDrawings(item.drawings, sort).map((drawing) => {
                      const Icon = TOOL_ICONS[drawing.tool];
                      return (
                        <li key={drawing.id} className={styles.drawingRow} data-id={drawing.id}>
                          <span className={styles.icon}>
                            <Icon />
                          </span>
                          <span className={styles.text}>
                            <span className={styles.name}>{displayName(drawing)}</span>
                            {drawing.modified !== null && (
                              <span className={styles.detail}>
                                {formatModified(drawing.modified)}
                              </span>
                            )}
                          </span>
                          <span className={styles.buttons}>
                            <button
                              type="button"
                              className={styles.button}
                              aria-label="Remove drawing"
                              title="Remove drawing"
                              onClick={() => void remove(item.symbol, [drawing.id])}
                            >
                              <TrashIcon />
                            </button>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      {sortMenu && (
        <PopupMenu
          x={sortMenu.x}
          y={sortMenu.y}
          label="Sort drawings"
          anchor={sortMenu.button}
          layer={210}
          items={LAYOUT_SORTS.flatMap((choice, i) => [
            ...(i === 2 ? (['separator'] as const) : []),
            {
              label: LAYOUT_SORT_NAMES[choice],
              icon: <SortIcon descending={choice.endsWith('-desc')} menu />,
              checked: choice === sort,
              onSelect: () => chooseSort(choice),
            },
          ])}
          onClose={() => setSortMenu(null)}
        />
      )}
      {asking && (
        <RemoveQuestion
          symbol={asking.symbol}
          count={asking.count}
          onRemove={() => {
            const { symbol } = asking;
            setAsking(null);
            void remove(symbol, null);
          }}
          onClose={() => setAsking(null)}
        />
      )}
    </div>,
    document.body,
  );
}

/**
 * "Remove drawings?", TradingView's question before a symbol's drawings go (its Help Center
 * image, November 2026): its words, Cancel and a red Remove; Enter removes, Escape cancels.
 */
function RemoveQuestion({
  symbol,
  count,
  onRemove,
  onClose,
}: {
  symbol: string;
  count: number;
  onRemove(): void;
  onClose(): void;
}) {
  const titleId = useId();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Taken here, before it reaches the dialog under it, which stays open.
      event.stopPropagation();
      onClose();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);
  return (
    <div className={styles.questionBackdrop}>
      <form
        className={styles.question}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={(event) => {
          event.preventDefault();
          onRemove();
        }}
      >
        <button
          type="button"
          className={`${styles.close} ${styles.questionClose}`}
          aria-label="Close"
          onClick={onClose}
        >
          <DialogCloseIcon />
        </button>
        <h2 id={titleId} className={styles.title}>
          Remove drawings?
        </h2>
        <p className={styles.questionText}>{removeQuestion(symbol, count)}</p>
        <div className={styles.actions}>
          <button type="button" className={styles.cancel} onClick={onClose}>
            Cancel
          </button>
          {/* biome-ignore lint/a11y/noAutofocus: Enter answers the question asked */}
          <button type="submit" className={styles.remove} autoFocus>
            Remove
          </button>
        </div>
      </form>
    </div>
  );
}
