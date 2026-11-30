# tradingNerd architecture

A map of the code for anyone picking up the work. The details, with the reasons behind each choice, are in [SPEC.md](SPEC.md) §6; the rules for working here are in [../AGENTS.md](../AGENTS.md).

## The whole

```
 Browser: React web app (Vite, 127.0.0.1:5173)
 ┌──────────┬───────────────────────────────┬──────────────────────┬──────┐
 │ Top bar, │ Chart: Lightweight Charts     │ Right panel: the     │ Right│
 │ Indica-  │ + our gestures and plugins,   │ watchlists (flags,   │ tool-│
 │ tors     │ indicators, Pine scripts and  │ search, logos) or    │ bar  │
 │          │ their panes; the drawings     │ the Pine Editor      │      │
 └──────────┴───────────────┬───────────────┴──────────────────────┴──────┘
   REST (history /api/bars, search, lists, scripts, drawings, keys) + one WebSocket (live bars, quotes, book)
 Local gateway: Node 26 + Fastify (127.0.0.1:5180, loopback only; its own address sends a browser to the app)
 ┌──────────────────────────▼───────────────────────────────────────┐
 │ MarketService: history paging, resampling, the whole-bar rule,   │
 │ live candles, quotes, an in-memory history cache                 │
 │ Exchanges: Binance · Bybit · OKX · Coinbase · Kraken · Bitstamp  │
 │ US stocks: Alpaca (the user's key) · Nasdaq's symbol directory   │
 │ CRYPTOCAP: market caps from CoinGecko's coins × exchange prices; │
 │ older years from Live Coin Watch and ETH Zurich's dataset        │
 │ Formulas (spreads) · symbol catalog and search · logos           │
│ Open interest (_OI): Binance's archive and APIs, Bybit, OKX      │
 │ My scripts: the Pine Editor's saved scripts and their versions   │
 │ Drawings: the user's, per symbol (data/drawings.json)            │
 │ Drawing templates: per tool (data/drawing-templates.json)        │
 │ Storage: JSON files in data/ (gitignored, owner-only)            │
 └──────────────────────────┬───────────────────────────────────────┘
                            ▼ HTTPS and WebSockets to the providers only
```

## Packages

| Package | What it holds |
|---|---|
| `packages/core` | Shared by both sides: the protocol (`protocol.ts`, `market.ts`), resolutions and intervals, the resampler (`resample.ts`), the market clock and status (`clock.ts`, `schedule.ts`, `marketStatus.ts`, `timezone.ts`), formulas (`formula.ts`), watchlists and their TradingView `.txt` files, flags, logos, stocks and older-caps status types, My scripts' types and checks (`scripts.ts`, P1), the Pine libraries' paths and checks (`libraries.ts`, P2), the user's drawings and their file (`drawings.ts`, D1; the channels and pitchforks, their levels, fills and a regression's inputs, D2; a drawing under the bars, Intervals visibility's quick choices and the ids of new drawings, D3a; a drawing's groups, D3c2), their visual order and the Object tree's drags (`drawingOrder.ts`, D3a, D3c2), groups of drawings (`drawingGroups.ts`, D3c2), Displacement's expressions (`displacement.ts`, D3c2) |
| `packages/pine` | **P1:** Pine Script® v6 from text to values (SPEC §6.17). `lexer.ts`, `parser.ts`, `ast.ts` read the code; `compiler.ts`, `types.ts`, `builtins.ts` check its types and qualifiers and turn it into closures over a `Runtime` (`runtime.ts`: each variable's history, the live bar rolled back and committed, outputs in typed arrays, the 500 ms loop limit); `ta.ts` holds each `ta.*` call's state; `script.ts` has `compileScript`, `ScriptProgram` (inputs, `describe`) and `ScriptRun` (the script over the chart's bars, ticks, new bars and corrections); `warmup.ts` is the warm-up rule for scripts. **P2:** every version through `dialect.ts`; collections and objects (`collections.ts`); `catalog.ts` for the editor's help; `convert.ts` and `edits.ts` for Convert code to v6. No DOM **P4:** requests to other symbols and timeframes (`requests.ts`: contexts, merging; `requestCalls.ts`, `tickers.ts`, `execution.ts`; the compiler's slices), SPEC §6.18 **P3:** drawings (`drawings.ts`: labels, lines, boxes, tables, polylines, linefills, `chart.point`; each run's `DrawingStore`, rolled back with the live bar), SPEC §6.19 **P5:** strategies (`strategy.ts`: `strategy()`'s properties, the `Broker` emulator, the `strategy.*` namespace), SPEC §6.20 **Step 4:** Renko, Line Break, Kagi and Point & Figure bars for requests (`chartTypes.ts`), alert events and placeholders (`alerts.ts`), offsets worked out as the script runs (`marks.ts offsetArg`), strategies waiting for a realtime bar's close (`execution.ts`), SPEC §6.21 and §6.22 **Step 2:** scripts in workers of their own: `wire.ts` (what crosses: bars packed as numbers, a symbol without its clock's functions, contexts, results moved by older bars), `remote.ts` (`ScriptHost`, the worker's end; `RemoteRun`, the chart's copy of its results; for an alert's run, its alert() events and alertcondition() values, and what each result was for, `ResultFor`: step 2b), SPEC §6.23 **Step 3:** a script's requested contexts kept from one load to the next when a fresh run would give them again (`requests.ts`: `ContextStore.begin()` and `end()`, `ContextRun.keepable`; the compiler marks code that reads the clock or `request.currency_rate()`), SPEC §6.18 **Steps 3b and 3c:** a context kept after live updates when its code can't tell them from history (the compiler marks the reads that can, `readsLive`), and one with requests inside it, which it asks again once per load and live update before it's used (`ContextRun.ask` and `askedAgain()`, `ContextStore.stamp` and `touch()`); a request inside another follows its inner context's live updates, SPEC §6.18 |
| `packages/indicators` | TradingView's built-in indicators as Pine computes them (I1: Volume and RSI): the `ta.*` kernels (`kernels.ts`), the definitions (`volume.ts`, `rsi.ts`: inputs, plots, levels, fills, defaults), `IndicatorRun` (`run.ts`: closed bars committed, the live bar tentative, a correction redone), the warm-up rule (`warmup.ts`), settings and the registry; RSI's own Pine code for the Pine Editor (`rsi.pine.ts`). No DOM |
| `packages/chart` | The chart engine around Lightweight Charts: `ChartController.ts`, zoom and price zoom, the gesture layer (`interaction/`: wheel, keyboard, vertical drag, viewport), plugins (crosshair, last price, extended-hours price, session shading, axis labels, fills, backgrounds, value labels, a script's marks), `indicators/` (`IndicatorLayer.ts`: the indicators' series, panes, levels and labels; `script.ts`: a Pine script read as an indicator and run), `tuning.ts` for the feel's constants **P4:** a built-in on another timeframe (`indicators/timeframed.ts`), the request feed through `IndicatorLayer` and `ChartController` **P3:** a script's drawings (`plugins/DrawingsPrimitive.ts`), their prices placed through a series with values on the same scale **P5:** a strategy's fills on the candles (`plugins/TradesPrimitive.ts`), `IndicatorLayer.strategies()` **Step 4:** a script's view built again when its run works out other offsets (`IndicatorLayer.takeOffsets`), the realtime bar only while it's forming (`stillForming`) **Step 2:** a `ScriptRunner` runs each script in a worker; `IndicatorLayer.scriptResult` draws what comes back, moved with older bars, a run kept when only the look changed; `ChartController`'s invisible `anchor` series works around Lightweight Charts 5.2.1 **Steps 3b/3c:** a script in a worker waits for its requested contexts to page back to the chart's older bars before running over them (`IndicatorLayer`: `awaitingContexts`, the feed told the chart's reach through `PagingFeed.reachBack`), SPEC §6.18 **D1:** `drawings/`, the user's drawings: the engine (`DrawingEngine.ts`: placing, selecting, dragging, the magnet, the cursor), a layer per pane (`DrawingLayer.ts`), their geometry, time map, stats and paint; `ChartController` takes the pointer for them before the chart does, SPEC §6.24 **D2:** the channels' and pitchforks' constructions and the regression's fit, pure (`drawings/channels.ts`, `pitchforks.ts`, `regression.ts`, a shape's pieces in `parts.ts`); the engine places three points and asks the chart for a regression's older history; the layer paints fills and levels, and the still drawings round a moving one into bitmaps, SPEC §6.24 **D3a:** the engine's selection of several (Ctrl/⌘ + click, a Ctrl/⌘ box), moving, cloning and nudging them together, Shift's straight moves, a right-click's drawing (`contextAt`); the layer's second view, under the series, for drawings sent to back; the chart's keys give the arrows to a selection first (`interaction/keyboard.ts`), SPEC §6.24 |
| `apps/web` | The screen: `layout/` (`AppShell.tsx`, the right toolbar `RightToolbar.tsx`, the panels' widths), `chart/` (pane, legend, interval prompt, chart settings), `toolbar/` (intervals), `indicators/` (the store, the Indicators button and dialog, legend rows, the settings dialog, `definitions.ts`), `pine/` (the Pine Editor: the panel, Monaco and Pine's colors, the open script, Save script; Pine Logs, `PineLogs.tsx`), `watchlist/` (lists, sections, flags, row menus, drag), `search/` (symbol search and typed formulas), `logos/`, `stocks/` (the Alpaca key dialog), `olderCaps/` (the Live Coin Watch dialog), `gestures/` (the tuning popup), `theme/` (tokens), `data/` (the gateway connection and REST client) **P4:** `chart/requestLoader.ts`, the data scripts' requests ask for, from the gateway (since 3b/3c it learns the chart's reach as older bars come in, `reachBack`) **Step 4:** `alerts/` (the alerts and their log in this browser, the runner, the Create Alert dialog, the alert manager, pop-ups and sound; price alerts since 9 November) **Step 2:** `chart/scriptWorker.ts` (a script's worker), `chart/scriptRunner.ts` (`workerScripts`, one per script on the chart; `alertScripts`, one per alert, step 2b), `chart/currency.ts` (the currency pairs, for the loader and the workers) **D1:** `drawings/` (the left toolbar and its menus, the floating toolbar, the settings dialog and color editor, the store with saving, undo and redo, the keys), Undo and Redo in `toolbar/`, `lib/platform.ts` **D2:** the menu's Channels and Pitchforks with their icons; the settings dialog's levels, Background, a regression's Inputs and a pitchfork's Style **D3a:** the drawings' menu (`drawings/DrawingMenu.tsx`), on `watchlist/PopupMenu.tsx`, which gains submenus; the floating toolbar for several, with More (⋯); Settings for several (`SeveralDrawingsDialog`); copy and paste, the copy kept in this browser **D3b:** the Template menus (`drawings/TemplateMenu.tsx`, `templateStore.ts`), a tool's last style (`toolStyles.ts`), the favorites toolbar (`FavoritesToolbar.tsx`) **D3c1:** the Object tree (`drawings/ObjectTree.tsx`, `objectTreeModel.ts`, `objectTreeStore.ts`), opened from the right toolbar; Remove objects' menu as TradingView's; a drawing's name in its settings' title **D3c2:** groups in the Object tree (picked, folded, dragged), "Selected Drawings" (`SelectedDrawingsDialog`, with `drawings/severalStyle.ts`), the floating toolbar for different tools |
| `apps/gateway` | The local server (below) |

## The gateway

| Folder | What it does |
|---|---|
| `main.ts`, `server.ts`, `config.ts`, `security.ts` | Wiring; the Host and Origin checks on every request; settings from the environment |
| `market/` | `MarketService.ts`: bars for any symbol and interval, paged back, resampled from what the source has, only whole bars (A1); live candles (`liveBar.ts`), quotes (`quotes.ts`), the history cache (`historyCache.ts`). `types.ts` defines `ExchangeAdapter` |
| `exchanges/` | One folder per exchange: REST, stream and parsing. An adapter declares its native intervals, how many bars a request gives, whether its history starts at a pair's listing (`historyFromListing`), and whether its bars come gapless |
| `stream/` | `StreamClient.ts`: WebSockets that reconnect and keep themselves alive; after a reconnect, the market service has the tab reload recent history, so nothing is missed |
| `catalog/` | Every exchange's pairs, US listings and CRYPTOCAP symbols, ranked for search (`SymbolCatalog.ts`) |
| `stocks/` | US stocks from Alpaca: REST, stream, minute polling, the market calendar, Nasdaq's listings |
| `cryptocap/` | CRYPTOCAP's symbols: see below |
| `openinterest/` | **P4:** TradingView's `_OI` symbols as an exchange of their own, one adapter per exchange (`OpenInterestExchange.ts`): names and units (`symbols.ts`), Binance's archive and APIs, Bybit and OKX (`sources.ts`, `zip.ts`), the points kept by month in `data/oi/` (`series.ts`), bars from points and live polls (`bars.ts`). `MarketService` sends a ticker ending `_OI` there |
| `formula/` | `FormulaExchange.ts`: a typed formula (TOTAL2/XRPUSD) as its own exchange, built from its symbols' bars; serves up to a day, and the market service builds longer bars from its days (A6) |
| `logos/` | CoinGecko's coin and exchange logos, cached in `data/logos/`; CoinGecko's client and its monthly call count |
| `storage/` | Watchlists, flags, My scripts (`ScriptsStore.ts`, P1), the Pine libraries (`LibrariesStore.ts`, P2), the user's drawings (`DrawingsStore.ts`, D1), their templates (`DrawingTemplatesStore.ts`, D3b), secrets (`secrets.ts`), atomic JSON files (`jsonFile.ts`) |
| `routes/` | REST: bars, symbols, watchlists, flags, scripts (`scripts.ts`), libraries (`libraries.ts`), drawings (`drawings.ts`), drawing templates (`drawingTemplates.ts`), logos, the stock key, older caps |
| `ws/session.ts` | One WebSocket per browser tab: subscriptions to bars, quotes and live candles |

## How data flows

- **A chart's history:**
  1. The web app asks over REST for bars before a time (`GET /api/bars`, `routes/market.ts`; `ChartSession.ts` in the browser).
  2. `MarketService` finds the adapter.
  3. It fetches native bars (cached), resamples them to the interval, and keeps only whole bars.
  4. Scrolling back asks for the next page the same way.
- **Live:** once history is on the chart, the tab subscribes over the WebSocket (`ws/session.ts`: bars, book and quotes). The adapter's candles and trades stream in, `liveBar.ts` merges them into the forming candle, and the session pushes it to the tab.
- **Quotes** (the watchlist's Last, Chg and Chg%) come from the same feeds, throttled.
- **Indicators** (I1) are computed in the browser from the chart's own bars:
  1. The app's indicator store (`apps/web/src/indicators/indicatorStore.ts`, kept in this browser) hands its list to `ChartController.setIndicators`.
  2. `IndicatorLayer` runs each one over the chart's bars (`IndicatorRun`) and draws it: Volume at the bottom of the price pane, the others in panes below.
  3. Every change to the bars reaches it: a page of history (computed afresh), a live tick (the last bar again), a new bar, an exchange's correction.
  4. The legend reads the values on the bar it shows (`indicatorValues`), written at the Style tab's Precision; its "Output values" and "Input values" (`DisplaySettings` in `settings.ts`) only change how values show, so they apply in place, the series and values kept.
  5. The warm-up rule: a value that still depends on bars not loaded isn't drawn; the chart asks for older pages until it's settled, or the gateway says the history starts at the listing (`fromListing` on a page, protocol v10).
- **Pine scripts** (P1) run in the browser the same way:
  1. The Pine Editor (`apps/web/src/pine/`) keeps the open script and its unsaved code in this browser (`pineStore.ts`). A built-in's code opens editable, its original kept for Reset to original.
  2. Add to chart puts the code itself in the indicator store as an indicator of kind `script` (`addScript`); Update on chart replaces it (`updateScript`), and inputs left at the old code's defaults take the new ones.
  3. `IndicatorLayer` reads the compiled script as a definition (`packages/chart/src/indicators/script.ts`: inputs `in_0…`, outputs `plot_0…`, `hline_0…`, `fill_0…`, `bg_0…`), so the legend, the settings dialog and the panes treat it as any indicator, and runs it with `ScriptRun` (`packages/pine`): since step 2 in a worker of its own, which `ChartPane`'s `workerScripts` makes with the script's first bars. The worker's `ScriptHost` runs it on its own copy of the bars and of the requested contexts; the chart's `RemoteRun` keeps a copy of the results, and the layer draws them when they come (SPEC §6.23).
  4. The editor's menu and help (P2): the script menu's dialogs (`OpenScriptDialog.tsx`, `VersionHistoryDialog.tsx`), and help while typing (`help.ts`) from the engine's catalog of built-ins (`packages/pine/src/catalog.ts`).
  5. Libraries (P2): a script's `import` is resolved from My libraries (`apps/web/src/pine/librariesStore.ts`, loaded at start from `GET /api/libraries`; the gateway keeps them in `data/libraries.json`). Their revision makes scripts that import compile again, on the chart (`setLibraries`) and in the editor; the console's "Add library…" opens `LibrariesDialog.tsx`.
  6. Pine Logs (P2): each script's log entries (`ScriptRun.logs`, counted by `logsWritten`) go from the chart (`ChartController.scriptLogs()`) through `ChartPane` to `apps/web/src/pine/logsStore.ts` on each update; `PineLogs.tsx` shows them (timestamps and filters in `logFormat.ts`). An entry's Scroll to bar goes back through the store to `ChartController.scrollToBar()`; its Source code to `pineStore.showLine()`.
  7. Convert code to v6 (P2): `packages/pine/src/convert.ts` compiles v5 code collecting the changes the compiler and the dialect find (`edits.ts`), applies them and checks the result as v6.
  8. Where the editor sits (P2): `pineStore`'s `dock`, right or bottom; `AppShell` lays it out under the chart with a horizontal `Splitter`, or as the right panel, Pine Logs being a right panel of its own.
  6. The plotshape family (P2): marks (plotshape, plotchar, plotarrow) are drawn by `plugins/MarksPrimitive.ts` over a clear series that carries the prices they stand at; plotcandle and plotbar by Lightweight Charts' candles and bars, their high, low and close kept in hidden parts (`partOf`); barcolor() colors the chart's own candles' bodies (`ChartController.recolorBars`).
  6b. Drawings (P3): a run keeps its labels, lines, boxes, tables, polylines and linefills (`ScriptRun.drawings`, a copy made when they change); `IndicatorLayer` hands them to each script's `DrawingsPrimitive` with the chart's bar times, and an overlay's prices go through the candles' series.
  6c. Strategies (P5): the run's `Broker` fills orders on each bar before the script and on its close after it; `ScriptRun.strategy` carries its trades and figures to `TradesPrimitive` (markers on the candles) and, through `ChartController.scriptStrategies()` and `ChartPane`, to `apps/web/src/strategy/` (the store, the figures in `report.ts`, the `StrategyTester` panel below the chart).
  6d. Alerts (step 4): the top bar's Alert (or Alt+A, or the alert manager's +) opens `CreateAlertDialog.tsx` on the chart's scripts that make alert events (`alertSources.ts`); an alert keeps a copy of the script, its inputs, the symbol and the timeframe (`alertStore.ts`, kept in this browser). `AlertsHost.tsx` runs `AlertRunner.ts`: a `RequestLoader` of its own keeps each active alert's symbol live, a copy of each alert's script runs on it, in a worker of its own since step 2b (`alertScripts`: a `RemoteRun` made with `alerts: true`; in the page, a `ScriptRun` with `watchAlerts()`), and after each live update, when its result comes, its `alert()` events, `alertcondition()` values and new fills go through `TriggerState` to `alertStore.fire()`: the log, a pop-up, a sound. `AlertsPanel.tsx` is the alert manager on the right.
  6e. Price alerts (9 November): the dialog starts on the chart symbol's price (`Source`), with an operator, a Value from the gateway's quote and the chart's `SymbolInfo`, and Only once or Every time; the alert has no script (`script: null`). `AlertRunner.ts` subscribes it to the symbol's 1-minute live bars through the gateway (`live`), `PriceWatch` turns each update into a move (the price before, the low and high since, the close), and `PriceTrigger` decides with `priceConditionMet()` whether it triggers (SPEC §6.22).
  7. The warm-up rule for scripts: beside the script's own run, three check runs (one bar later; bar 0 one percent higher; bars 0 and 1 a thousand times apart) show where a value still depends on bars not loaded (`warmup.ts`, SPEC §6.17).
  8. Save script sends the code to the gateway (`POST /api/scripts`, then `PUT` for each new version), which keeps it in `data/scripts.json`. My scripts are listed in the Indicators dialog and the editor's menu.
- **Requests** (P4): a script that asks for another symbol or timeframe gets it the way the chart gets its own:
  1. The engine lists the contexts a run needs and those it lacks (`ScriptRun.requested`, `missing`); `IndicatorLayer.requests()` gathers them for every script, and a built-in on another timeframe's.
  2. `ChartPane` hands them to `apps/web/src/chart/requestLoader.ts` on each update: it loads each from `GET /api/bars` (pages back to 300 bars before the chart's first) and follows it on the WebSocket, and drops what no script asks for. When older chart bars come in, the indicator layer tells it the chart's new first bar first (`reachBack`), and a script whose contexts then page back waits for them.
  3. Each context's bars reach the engine through the loader (a `RequestFeed`); when one comes in, the scripts run afresh, and on its live updates only their live bar.
  4. Open interest symbols (`BINANCE:BTCUSDT.P_OI`) are just symbols to all this: the gateway's `openinterest/` adapters make their bars.
- **Drawings** (D1 to D4a), the user's own on the chart:
  1. The left toolbar (`apps/web/src/drawings/DrawingToolbar.tsx`) chooses a tool or a cursor and the modes; `drawingStore.ts` keeps them in this browser, and `ChartPane` hands them to `ChartController.setDrawingSettings`.
  2. The chart takes the pointer before Lightweight Charts does (`pointerdown` in the capture phase): `DrawingEngine` places, selects and drags drawings, and the chart's own panning pauses while it does.
  3. Each edit goes to the app (`onEdit`), which keeps it as an undo step and saves the symbol's whole list to the gateway (`PUT /api/drawings`); the list comes back to the chart (`setDrawings`). A save that fails is tried again every 3 s, with a notice on the chart.
  4. A symbol change loads its drawings (`GET /api/drawings?symbol=`); the gateway keeps them all in `data/drawings.json`.
  5. Each pane's `DrawingLayer` draws its drawings above the crosshair, those sent to back under the series (D3a), and their labels on the price and time axes. While some drawings move among many, the still ones under and over them are painted once into bitmaps and copied each frame (D2, D3a).
  6. A regression trend (D2) is worked out from the chart's bars between its points; when its first is older than the chart's first bar, the engine asks the chart for that history (`needHistory`, the same pages scrolling back loads) and works it out once every bar is in.
  7. Several at once (D3a): the engine reports the selection (`onSelect`), and a right-click on a drawing (`onMenu`, from `ChartController`'s `contextmenu`); the app's menu and floating toolbar edit every drawing selected through `drawingStore` (one undo step each), and select what a clone or a paste added (`selectAdded`). Copy keeps drawings in this browser (`tn.drawings.clipboard`); Paste adds them to the chart's symbol, whichever it is.
  8. Templates, last styles and favorites (D3b): the Template menus (`TemplateMenu.tsx`) apply a template through `drawingStore.applyStyle` and save one through `templateStore.ts`, which loads every tool's once (`GET /api/drawing-templates`) and saves a tool's whole list (`PUT`), the gateway keeping them in `data/drawing-templates.json`. Each style change sets its tool's last style (`toolStyles.ts`, in this browser), which the engine gives a new drawing (`styleOf`). The favorites are kept with the toolbar's modes; `FavoritesToolbar.tsx` shows them over the chart.
  9. The Object tree (D3c1): `ObjectTree.tsx`, in the right panel, lists the chart's objects in paint order (`objectTreeModel.ts`). It asks the chart to select drawings or open settings through `objectTreeStore.ts`'s numbered requests, which `ChartPane` answers in order; its buttons, drags and renames go through `drawingStore` (one undo step each). A removed indicator takes its drawings from every symbol: `drawingStore.dropPanes` sends its pane to the gateway (`POST /api/drawings/drop-panes`), tried again every 3 s until it's done.
  10. Groups (D3c2): each drawing names its groups, the outermost first (`Drawing.groups`, protocol 18); `normalizeGroups` (core) keeps each group's drawings together after every change, and the gateway's save too. The tree picks a group in `drawingStore` (`picked`, standing for its drawings the chart selects); `createGroup`, `moveItems` and `reorderItems` (core) make, drag and order groups; a tool taken up notes the group its drawings join, and `placeNewDrawings` puts new drawings, clones and pastes in their groups. Settings for several drawings, or a group's, open "Selected Drawings" (`SelectedDrawingsDialog`): `severalStyle.ts` gives their shared style and moves them for Displacement through the chart's bars.
  11. Layout drawings and hiding (D3c3): the gateway stamps each drawing it saves new or changed with the time (`modified`, protocol 19, `stampDrawings` in core). "Manage layout drawings" (`ManageDrawingsDialog.tsx`, from the tree's toolbar) asks `drawingStore.layout()`, which waits for the saves and lists every symbol (`GET /api/drawings/symbols`); `layoutDrawings.ts` orders, sorts and words it. `drawingStore.removeOn` removes the chart's own symbol's drawings as an undoable edit, another symbol's at the gateway after the saves (`POST /api/drawings/remove`). The left toolbar's Hide button keeps a mode and an on state with the toolbar's modes (`hideMode`, `hideOn`): `ChartPane` hands the engine the drawings' part and draws every indicator hidden for the indicators' part. The tree's eye on the symbol's row sets `chartSettings.seriesHidden`, which `ChartPane` hands to `ChartController.setSeriesHidden` and the legend.
  12. Geometric shapes (D4a): eight tools with up to four points each (`SHAPE_TOOLS` in core, protocol 20); a curve takes two clicks (`toolClicks`), its bend points worked out from them (`curveBends`). `shapes.ts` builds each one's outline, fill, handles and text frame in pane pixels, again whenever the drawings or the scales change, as `channels.ts` does a channel's, and works out its handles' drags; the engine takes every drawing's handles first, then every line, then the fills that take a click. `DrawingLayer` strokes an outline as one path (`strokePath`, a rectangle's on whole device pixels), wraps a rectangle's text inside it and cuts its middle line round it, and shows a curve's guides while it's selected. The left toolbar's Geometric shapes button keeps the last shape (`shapeTool`), and the settings dialog shows each shape's own rows (`ShapeStyle`).
- **US stocks:** Alpaca's free plan, 15 minutes delayed, under the market clock (sessions, holidays, extended hours).

## CRYPTOCAP (`apps/gateway/src/cryptocap/`)

TradingView's crypto market caps (TOTAL, TOTAL2, TOTAL3, OTHERS, the ES ones, TOTALE50 and TOTALE100, STABLE.C), every coin's own cap, the dominances (.D) and the ratios. SPEC §4.11 and §5.10 have the definitions as TradingView gives them.

| File | Role |
|---|---|
| `universe.ts` | CoinGecko's 250 largest coins and its stablecoins (the user's key), refreshed every 15 minutes while in use; `EXCLUDED_COINS` (what TradingView doesn't list) |
| `anchors.ts` | Each coin's market cap and price, a point a day, every day kept (`data/cryptocap/anchors.json`): CoinGecko's free year, then each day's snapshot. **This file can't be downloaded again: back it up** |
| `pairs.ts` | Each coin's exchange pair, used for its price |
| `history.ts` | `CapHistory`: a coin's cap is its pair's price × its supply then (from the anchors), or CoinGecko's cap where it has no pair. The composites are added up per bar (`indices.ts`), 1,000 bars a chunk, kept in memory |
| `live.ts` | The live values each second, from the pairs' 1-minute candles |
| `older.ts`, `livecoinwatch.ts` | **M9e:** TOTAL, TOTAL2, TOTAL3 and BTC.D before our own history, from Live Coin Watch's whole market (`data/cryptocap/older.json`), at a day and longer. These are in the charts now |
| `ethzurich.ts`, `olderCoins.ts`, `olderBook.ts` | **M9f:** each coin's older days, for every symbol: the ETH Zurich dataset to February 2018, then Live Coin Watch per coin. Downloaded in the background (`data/cryptocap/older-coins/`), matched by price, each source's own market caps, supplies scaled to meet at the joins. **In the charts only with `CRYPTOCAP_OLDER_COINS=1`**, until the accuracy test passes and the user says YES |
| `CryptoCapExchange.ts` | The adapter: symbols, bars, live, search entries; it owns everything above |

**Joins.** Our own history starts on our first day (`CapHistory.firstBarMs(D1, false)`): where M9e's and M9f's older days end, and where intraday history begins. Older days serve a day and longer only.

## Storage (`data/`, gitignored, owner-only)

SPEC §6.8 lists every file. The ones to protect:
- `secrets.json`: the keys.
- `watchlists.json` and `flags.json`: the user's own lists.
- `scripts.json`: My scripts and every saved version of each (P1).
- `drawings.json`: the user's drawings, every symbol's (D1; the channels' and pitchforks' since D2, protocol 14; whether each is under the bars since D3a, protocol 15; its name since D3c1, protocol 17; its groups since D3c2, protocol 18; its last change since D3c3, protocol 19; the geometric shapes, with up to four points and a rectangle's middle line, since D4a, protocol 20).
- `drawing-templates.json`: the user's drawing templates, every tool's (D3b, protocol 16).
- `cryptocap/anchors.json`: the kept days, which can't be downloaded again.
- `cryptocap/older-coins/`: M9f's downloads, a few days of free requests.
- `oi/`: open interest (P4). Binance's archive can be downloaded again; the points recorded beyond Bybit's and OKX's own windows can't.

## Configuration (environment)

| Variable | Use |
|---|---|
| `GATEWAY_PORT`, `DATA_DIR`, `LOG_LEVEL` | Port (5180), data folder (`data/`), log level (warn) |
| `COINGECKO_API_KEY`, `COINGECKO_PLAN` | CoinGecko key instead of the saved one (demo or pro) |
| `APCA_API_KEY_ID`, `APCA_API_SECRET_KEY` | Alpaca key pair instead of the saved one |
| `LIVECOINWATCH_API_KEY` | Live Coin Watch key instead of the saved one |
| `CRYPTOCAP_OLDER_COINS=1` | M9f's older days in the charts (off by default) |
| `<EXCHANGE>_REST_URL`, `<EXCHANGE>_STREAM_URL`, `OKX_BUSINESS_STREAM_URL`, `BINANCE_FUTURES_URL`, `BINANCE_COINM_URL`, `BINANCE_ARCHIVE_URL`, `ALPACA_*_URL`, `US_LISTINGS_URL`, `LIVECOINWATCH_URL` | Endpoints instead of the real ones (the browser tests point them nowhere) |

## Invariants and gotchas

- **Only whole bars (A1).** A week or month that our data covers only in part is left out, unless the exchange's history starts at the pair's listing (`historyFromListing`).
- **Resampled bars need volume.** Days without volume would be skipped when building weeks, so CRYPTOCAP's, the older days and open interest's bars count as traded (volume 1); the symbols say they have no real volume (an index), so charts and scripts read none.
- **A request's data is the chart's own path:** scripts never name a host; the gateway answers for every symbol, open interest included. A history request for open interest waits until its range has downloaded (the first BTCUSDT daily chart, about 2.5 minutes).
- **Exchanges differ:**
  - Kraken gives the last 720 bars only.
  - OKX stops at its own cut-offs.
  - Bitstamp's front door takes one request at a time.
  - CoinGecko's free plan gives 10,000 calls a month and a year of history.
  - Live Coin Watch allows about 0.4 requests a second after a burst, and 10,000 a day; a 429 means "slow down" unless `/credits` says 0.
- **The user's `pnpm dev` restarts the gateway on every edit** of its files (`node --watch`).
- **Visual baselines** (`apps/web/tests/e2e/visual.spec.ts-snapshots/`) change only after looking at the new image.
- **Each price scale formats its own numbers.** The symbol's format is the candle series' own (`priceFormat: custom`), not the chart's localization, which would override every pane's. Indicator panes format theirs.
- **The library lays out a new pane a frame later:** read a pane's height from the pane (`getHeight()`), not `chart.paneSize(i)`, which throws until then.
- **Fills go under plots, levels over them** (Pine's z-order). A gradient fill is a canvas gradient placed at its two prices each frame, so it follows the pane's scale; beyond those prices it keeps its end colors.
- **Monaco is imported by its exports map** (`monaco-editor/editor/editor.api.js`, `…/editor.worker.js?worker`), loaded the first time the Pine Editor opens, and bundled: nothing comes from a CDN. Its codicon CSS is imported by relative path, and its side-effect imports are declared in `pine/monaco-features.d.ts`.
- **Code Node runs as it is** (the gateway, or a benchmark run with `node` on `packages/pine`) must be erasable TypeScript: no enums or parameter properties (`erasableSyntaxOnly`). Node's type stripping also reads `private declare(` as a declaration, not a method (checked on Node 26, 2026-10-31), hence the compiler's `define`.
- **A script's outputs are numbered by kind and place** (`plot_0`, `hline_0`…, inputs `in_0`…). Its settings follow those ids, so an edit that reorders plots or inputs moves the settings along with the places, not the titles.
- **Only plain data crosses to a script's worker** (`packages/pine/src/wire.ts`): a worker's messages are copied, and functions can't be. A symbol goes without its clock and is made again there from its calendar's data and its hours, so a symbol whose clock has no calendar (other than UTC's) can't be sent and throws. Bars go packed as numbers, the buffer moved rather than copied. A new field on `ScriptSymbol`, `ContextData` or a run's results needs its place in `wire.ts` and `remote.ts`, or it never reaches the chart (SPEC §6.23).
- **A run's results come later than its bars.** The chart draws a worker run's results for the bars they were made on: older bars loaded meanwhile move them (`RemoteRun.prepended`), replaced bars let them go (`replaced`). Code that reads a script's values must allow for none yet (`ready`, `calculating`).
- **An alert reads the bars its run saw.** In a worker, an alert's live update is answered after newer ticks may have come: `AlertRunner.evaluate` reads the bars sent with that update (`ResultFor`), never the feed's latest. Any code that lets an alert go (stop, edit, reset, an "Only once" that triggered) must stop its worker (`AlertRunner.stop`), or the worker runs on unseen.
- **Lightweight Charts 5.2.1 keeps an emptied series' old points** for the time scale, until a later `setData` with points. A script's series that was emptied while its worker calculated and filled again in a later frame could then fail with "Value is null" or lose its marks. `ChartController` keeps an invisible `anchor` series on the first bar's time, so the time scale's points are always the candles'. 5.3.0 fixes the bug; the anchor can go with that upgrade (SPEC §11, item 139).
- **A drawing's x comes from bars 0 and 1.** Lightweight Charts 5.2.1's `logicalToCoordinate` gives 0 for a fractional index, and `coordinateToLogical` rounds up, so the drawings' host maps x to and from fractional logical indexes itself (`ChartController.drawingHost`). A script's drawings (`DrawingsPrimitive`) don't yet (SPEC §11, item 160).
- **The drawings take the pointer first.** `ChartController` listens to `pointerdown` in the capture phase; a press the drawings take is remembered (`takenPresses`), so the vertical drag leaves it alone, and the library's panning is paused (`handleScroll`) until it's let go.

## Adding things

- **An exchange:**
  1. Add `exchanges/<name>/` with `rest.ts`, `stream.ts` and `parse.ts`, and an adapter implementing `ExchangeAdapter`.
  2. Register it in `main.ts`, its logo id in `logos/`, and its endpoints in `config.ts`.
  3. Add tests with a fake server, and a live test in `test/live/`.
  4. Measure its history depth and limits first (SPEC §4.3, core value 5).
- **A CRYPTOCAP symbol:** add it to `symbols.ts` and `indices.ts`, with TradingView's definition from its help center (SPEC §4.11), and check it against the user's screenshots.
- **A chart integration of any kind:** go through core value 5 (compare providers on depth and accuracy) before building.
- **A built-in indicator:**
  1. Research it first (core value 3): TradingView's formula and defaults, from its Help Center, Pine's reference and the built-in's source.
  2. Add its definition to `packages/indicators` (inputs, plots, levels, fills with their edges and any gradient, format, `legendName` and `legendInputs`, `settledFrom`) with any new kernels, and register it.
  3. Test it against published values and hand-built cases, bar by bar against one pass (`run.test.ts`).
  4. Hand-check it against TradingView on the user's screenshots (SPEC §9).
  5. Write its Pine code (our own, as `rsi.pine.ts`), add it to `BUILTIN_CODE` in `apps/web/src/indicators/definitions.ts` and the editor's Create new menu, and test the code against the TypeScript definition bar by bar (`packages/pine/src/rsi.test.ts`).
- **A Pine built-in** (`packages/pine/src/builtins.ts`): its signature and qualifiers from Pine's v6 reference, a test of its values and its errors, and its removal from the `LATER` list, which names what isn't built yet.
