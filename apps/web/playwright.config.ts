import { defineConfig, type Project } from '@playwright/test';
import { GATEWAY_DEFAULT_PORT, WEB_DEV_PORT } from '@tradingnerd/core';

/**
 * The reference screenshot's layout width (docs/SPEC.md §7.2), 1,634 px, plus our right toolbar's
 * 48 px, which the reference doesn't show: everything left of the toolbar sits where the
 * reference has it. At Retina scale.
 */
const viewport = { width: 1634 + 48, height: 1000 };

/**
 * Normal runs mock all market data in the browser and must never reach an exchange: a gateway
 * started here gets unreachable endpoints for every exchange. LIVE=1 (`pnpm test:e2e:live`) runs only the
 * @live tests, against real Binance.
 */
const live = process.env.LIVE === '1';
const nowhere = { rest: 'http://127.0.0.1:9', stream: 'ws://127.0.0.1:9' };
const offlineExchanges = Object.fromEntries(
  ['BINANCE', 'BYBIT', 'OKX', 'COINBASE', 'KRAKEN', 'BITSTAMP'].flatMap((exchange) => [
    [`${exchange}_REST_URL`, nowhere.rest],
    [`${exchange}_STREAM_URL`, nowhere.stream],
  ]),
);
offlineExchanges.OKX_BUSINESS_STREAM_URL = nowhere.stream;
// Binance's open interest: its two futures APIs and its archive (Bybit's and OKX's use the above).
offlineExchanges.BINANCE_FUTURES_URL = nowhere.rest;
offlineExchanges.BINANCE_COINM_URL = nowhere.rest;
offlineExchanges.BINANCE_ARCHIVE_URL = nowhere.rest;
// US stocks: Alpaca's hosts and Nasdaq's symbol directory, unreachable too.
offlineExchanges.ALPACA_DATA_URL = nowhere.rest;
offlineExchanges.ALPACA_TRADING_URL = nowhere.rest;
offlineExchanges.ALPACA_STREAM_URL = nowhere.stream;
offlineExchanges.US_LISTINGS_URL = `${nowhere.rest}/`;
// Older market caps: Live Coin Watch, unreachable too.
offlineExchanges.LIVECOINWATCH_URL = nowhere.rest;

/**
 * Not devices['Desktop Chrome']: its Windows user agent would switch on the Windows wheel
 * handling. This matches the Mac the app is built on.
 */
const chromium: Project['use'] = {
  browserName: 'chromium',
  viewport,
  deviceScaleFactor: 2,
  // Emulated 2× alone leaves ResizeObserver reporting 1× sizes, so charts would render blurry
  // at half resolution; a real 2× device scale matches a Retina Mac.
  launchOptions: { args: ['--force-device-scale-factor=2'] },
};

/**
 * The timing projects (perf and speed, below) record no trace: its pictures of the screen hold
 * frames up with nothing of the page's running in them. On the Mac on 2026-12-28 three of the five
 * perf tests failed on frames of 140 to 276 ms with traces on, and all five passed with them off;
 * in the cloud, the watchlist test's five runs had 116 long frames with traces, 3 with no
 * pictures in them, and 2 with no traces (docs/SPEC.md §9). The perf tests print what ran in one.
 */
const timedChromium: Project['use'] = { ...chromium, trace: 'off' };

/**
 * The timing budgets are for the browser as you use it, which draws on the GPU. Headless Chromium
 * draws in software unless told otherwise (`--enable-gpu`, Chromium's "Using GPU Hardware in
 * Headless Chrome"), and there RSI's line alone, zoomed out to 2,800 bars, takes longer to draw
 * than a frame: on the Mac on 2026-11-10, a frame every 33.2 ms headless and every 8.3 ms in a
 * window on the GPU (docs/SPEC.md §5.6). The screenshot tests keep drawing in software, so their
 * pixels don't change; where there is no GPU (the cloud), Chromium draws in software anyway.
 */
const perfChromium: Project['use'] = {
  ...timedChromium,
  launchOptions: { args: ['--force-device-scale-factor=2', '--enable-gpu'] },
};

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  ...(live ? { grep: /@live/ } : { grepInvert: /@live/ }),
  use: {
    baseURL: `http://127.0.0.1:${WEB_DEV_PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: chromium,
      testIgnore: /perf\.spec\.ts$/,
      // The drawing speed tests run in their own project (below); the live tests only with LIVE=1.
      grepInvert: live ? /@speed/ : [/@live/, /@speed/],
    },
    // The drawing speed tests (tagged @speed: a hundred drawings, one dragged or drawn, no task
    // over 100 ms) run after everything else too and one at a time: beside the others, three at
    // once, one saw a task of 113 ms that neither tree gives alone (docs/SPEC.md §11, item 243).
    // They draw in software, as they were measured. They wait for the perf tests below, not only
    // for the others: two projects that wait only for the same one run side by side, a speed test
    // beside a perf test, as measured with Playwright 1.64.1 on 2026-12-24 (§11, item 431).
    ...(live
      ? []
      : [
          {
            name: 'speed',
            use: timedChromium,
            testIgnore: /perf\.spec\.ts$/,
            grep: /@speed/,
            dependencies: ['perf'],
            workers: 1,
          },
        ]),
    // Timing budgets run after everything else and one at a time, so neither other tests nor each
    // other can skew them (five at once in windows on 2026-11-10, a first switch took 152 ms). The
    // speed tests above follow them: a failing perf test leaves them unrun, as any other failing
    // test leaves both, and `--no-deps` runs either project alone.
    {
      name: 'perf',
      use: perfChromium,
      testMatch: /perf\.spec\.ts$/,
      dependencies: ['chromium'],
      workers: 1,
    },
  ],
  webServer: [
    {
      command: 'node src/main.ts',
      cwd: '../gateway',
      url: `http://127.0.0.1:${GATEWAY_DEFAULT_PORT}/api/health`,
      reuseExistingServer: !process.env.CI,
      env: live ? {} : offlineExchanges,
    },
    {
      command: 'pnpm exec vite',
      url: `http://127.0.0.1:${WEB_DEV_PORT}`,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
