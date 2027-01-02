import { type Drawing, isVolumeTool, type VolumeTool } from '@tradingnerd/core';
import type { CSSProperties, MouseEvent as ReactMouseEvent } from 'react';
import { NO_VOLUME } from '../alerts/alertModel';
import styles from '../indicators/IndicatorLegend.module.css';
import {
  ErrorIcon,
  EyeCrossedIcon,
  EyeIcon,
  GearIcon,
  MoreIcon,
  TrashIcon,
} from '../indicators/icons';

/**
 * On a symbol with no volume, an Anchored VWAP and a volume profile have a row in the legend, as
 * an indicator that can't be worked out has (D9c; docs/SPEC.md §4.60): their indicators' names and
 * buttons on TradingView (videos' stills of 2025), and its words why (charts published there).
 */
const ROW_NAMES: Record<VolumeTool, string> = {
  'anchored-vwap': 'Anchored VWAP',
  'fixed-range-profile': 'Fixed Range',
  'anchored-profile': 'Anchored Volume Profile',
};

export interface VolumeRowActions {
  onSelect(id: string): void;
  onHide(id: string, hidden: boolean): void;
  onSettings(id: string): void;
  onRemove(id: string): void;
  /** Its menu, at a place in the window. */
  onMore(id: string, x: number, y: number): void;
}

/** A row for each of `drawings` that's worked out from volume. */
export function VolumeToolRows({
  drawings,
  selection,
  lockAll,
  actions,
}: {
  drawings: readonly Drawing[];
  /** The drawings selected, by id: their rows are in the blue box. */
  selection: readonly string[];
  lockAll: boolean;
  actions: VolumeRowActions;
}) {
  return drawings.map(({ id, tool, name, hidden, locked }) => {
    if (!isVolumeTool(tool)) return null;
    const isSelected = selection.includes(id);
    const removable = !locked && !lockAll;
    const menu = (event: ReactMouseEvent<HTMLElement>) => {
      event.preventDefault();
      const box = event.currentTarget.getBoundingClientRect();
      const byKeys = event.clientX === 0 && event.clientY === 0;
      actions.onSelect(id);
      actions.onMore(
        id,
        byKeys ? Math.round(box.left) : event.clientX,
        byKeys ? Math.round(box.bottom) : event.clientY,
      );
    };
    return (
      // biome-ignore lint/a11y/noStaticElementInteractions: its "…" opens the same menu, and its name selects it
      // biome-ignore lint/a11y/useKeyWithClickEvents: its buttons take the keys, whose clicks come here
      <div
        key={id}
        className={styles.row}
        data-hidden={hidden || undefined}
        data-drawing={id}
        data-selected={isSelected || undefined}
        onContextMenu={menu}
        onPointerDown={(event) => {
          if (event.button === 0) actions.onSelect(id);
        }}
        onClick={(event) => {
          if (event.detail === 0) actions.onSelect(id);
        }}
      >
        <span
          className={styles.head}
          style={{ '--buttons': 4 } as CSSProperties}
          data-field="row-head"
        >
          <button
            type="button"
            className={styles.title}
            title={NO_VOLUME}
            aria-pressed={isSelected}
            onDoubleClick={() => actions.onSettings(id)}
            onAuxClick={(event) => {
              if (event.button === 1 && removable) actions.onRemove(id);
            }}
          >
            {name || ROW_NAMES[tool]}
          </button>
          <span className={styles.buttons}>
            <button
              type="button"
              className={styles.button}
              data-always={hidden || undefined}
              aria-label={hidden ? 'Show' : 'Hide'}
              title={hidden ? 'Show' : 'Hide'}
              onClick={() => actions.onHide(id, !hidden)}
            >
              {hidden ? <EyeCrossedIcon /> : <EyeIcon />}
            </button>
            <button
              type="button"
              className={styles.button}
              aria-label="Settings"
              title="Settings"
              onClick={() => actions.onSettings(id)}
            >
              <GearIcon />
            </button>
            <button
              type="button"
              className={styles.button}
              aria-label="Remove"
              title="Remove"
              disabled={!removable}
              onClick={() => actions.onRemove(id)}
            >
              <TrashIcon />
            </button>
            <button
              type="button"
              className={styles.button}
              aria-label="More"
              title="More"
              aria-haspopup="menu"
              onClick={menu}
            >
              <MoreIcon />
            </button>
          </span>
        </span>
        {!hidden && (
          <span
            className={styles.error}
            role="img"
            aria-label={`Error: ${NO_VOLUME}`}
            title={NO_VOLUME}
          >
            <ErrorIcon />
          </span>
        )}
      </div>
    );
  });
}
