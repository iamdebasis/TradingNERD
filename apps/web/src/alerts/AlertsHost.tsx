import { symbolName } from '@tradingnerd/core';
import { compileCached } from '@tradingnerd/pine';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { chartSettings } from '../chart/chartSettings';
import { toChartTheme } from '../chart/chartTheme';
import { RequestLoader } from '../chart/requestLoader';
import { alertScripts } from '../chart/scriptRunner';
import { backgroundMarketApi } from '../data/api';
import { useGateway } from '../data/GatewayContext';
import { ratesStore } from '../data/ratesStore';
import { drawingStore } from '../drawings/drawingStore';
import { librariesStore } from '../pine/librariesStore';
import { darkTheme } from '../theme/tokens';
import { CloseIcon } from '../toolbar/icons';
import { AlertRunner } from './AlertRunner';
import styles from './AlertToasts.module.css';
import { type AlertDef, alertNeedsRate } from './alertModel';
import { playAlertSound } from './alertSound';
import { alertStore, useAlerts } from './alertStore';
import { DrawingAlertSync } from './drawingAlertSync';
import { AlarmIcon } from './icons';

/** The chart's background, as scripts' chart.bg_color reads it in an alert's copy. */
const BACKGROUND = toChartTheme(darkTheme).background;

/**
 * Runs the alerts while the app is open (AlertRunner: scripts on a request loader of its own on
 * the gateway, each in a worker of its own; price alerts on the gateway's live bars; drawing
 * alerts on their symbol's bars, following their drawings), and shows their pop-ups. When one
 * triggers: a log entry, a pop-up and a sound as its notifications ask. Scripts that import
 * libraries compile again when the libraries change.
 */
export function AlertsHost() {
  const gateway = useGateway();

  useEffect(() => {
    const runner = new AlertRunner({
      makeFeed: ({ onHistory, onLive }) =>
        new RequestLoader({
          api: backgroundMarketApi,
          feed: gateway,
          background: BACKGROUND,
          onHistory,
          onLive,
        }),
      compile: (source) => compileCached(source, librariesStore.compileOptions()),
      // Each alert's copy of its script runs in a worker of its own: an alert never holds the page.
      runner: alertScripts,
      live: gateway,
      onFire: (alert, message, time, goesOn) => {
        alertStore.fire(alert, message, time, goesOn);
        if (alert.sound) playAlertSound();
      },
      onError: (alert, message) => alertStore.setError(alert.id, message),
      rates: ratesStore.get,
    });
    // The alerts on drawings follow their drawings (D6b), from the drawings shown now on.
    let log = chartSettings.get().logScale;
    const sync = new DrawingAlertSync(alertStore, () => log, ratesStore.get);
    const shown = drawingStore.get();
    if (shown.symbol && shown.status === 'ready') sync.kept(shown.symbol, shown.drawings, true);
    const stopKept = drawingStore.onKept(sync.kept);
    const stopRemoved = drawingStore.onRemovedOn(sync.removedOn);
    // And a Fib tool's levels as the price scale draws them, logarithmic or not (D7f).
    const stopScale = chartSettings.subscribe(() => {
      const { logScale } = chartSettings.get();
      if (logScale === log) return;
      log = logScale;
      sync.scaleChanged();
    });
    // The currencies' rates, while an active alert on a position needs them (D9a).
    const wantRates = (list: readonly AlertDef[]) =>
      ratesStore.want(
        'alerts',
        list.some((alert) => alert.status === 'active' && alertNeedsRate(alert)),
      );
    const stopRates = ratesStore.subscribe(sync.ratesChanged);
    let alerts = alertStore.get().alerts;
    runner.setAlerts(alerts);
    wantRates(alerts);
    const stopAlerts = alertStore.subscribe(() => {
      const next = alertStore.get().alerts;
      if (next === alerts) return;
      alerts = next;
      runner.setAlerts(alerts);
      wantRates(alerts);
    });
    let revision = librariesStore.get().revision;
    const stopLibraries = librariesStore.subscribe(() => {
      const next = librariesStore.get().revision;
      if (next === revision) return;
      revision = next;
      runner.reset(alertStore.get().alerts);
    });
    return () => {
      stopKept();
      stopRemoved();
      stopScale();
      stopRates();
      stopAlerts();
      ratesStore.want('alerts', false);
      stopLibraries();
      runner.dispose();
    };
  }, [gateway]);

  return <AlertToasts />;
}

const timeOf = (ms: number) =>
  new Date(ms).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

/**
 * An alert's pop-up (the dialog's "Show pop-up"): which symbol, which alert, its message and when;
 * it stays until closed (provisional: TradingView's own pop-up isn't measured, §11).
 */
function AlertToasts() {
  const { toasts } = useAlerts();
  if (toasts.length === 0) return null;
  return createPortal(
    <section className={styles.toasts} aria-label="Alert notifications" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={styles.toast} role="status">
          <span className={styles.icon}>
            <AlarmIcon />
          </span>
          <div className={styles.body}>
            <div className={styles.title}>Alert on {symbolName(toast.symbol)}</div>
            <div className={styles.name}>{toast.title}</div>
            <div className={styles.message}>{toast.message}</div>
            <time className={styles.time} dateTime={new Date(toast.time).toISOString()}>
              {timeOf(toast.time)}
            </time>
          </div>
          <button
            type="button"
            className={styles.close}
            aria-label="Close notification"
            onClick={() => alertStore.dismissToast(toast.id)}
          >
            <CloseIcon />
          </button>
        </div>
      ))}
    </section>,
    document.body,
  );
}
