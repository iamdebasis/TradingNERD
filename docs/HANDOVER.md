# tradingNerd hand-over

The state of the work, for whoever picks it up next, human or AI. Update it at every hand-over. The rules are in [../AGENTS.md](../AGENTS.md); the decisions and their reasons in [SPEC.md](SPEC.md).

**Last updated:** 2 January 2027 (D9c, the Anchored VWAP, the Fixed range volume profile and the Anchored volume profile, built for its own pull request, §2bo; the research rules merged as pull request #68 on 2 January; D9b, the Position forecast, Bars pattern, Ghost feed and Sector, as #67 on 30 December, §2bn), by the AI Lead Architect and Lead Delivery Engineer (Claude).

**New rules of 2 January 2027, before anything else:** core value 6, "Whatever it takes: exactly as TradingView" (research to any extent, any public page read in bulk and by script, tradingview.com's too), and in core value 3, no YES asked for a build before every unknown has had its second research ([../CLAUDE.md](../CLAUDE.md); SPEC §3).

## Final hand-over (18 November 2026)

Everything up to pull request #68 is merged on GitHub, `main` at `4496f2f` (pull request #68, your research rules of 2 January (documents alone), SPEC §3; #67 before it, D9b, the Position forecast, Bars pattern, Ghost feed and Sector, protocol 41, §2bn; #66 before it, the timing tests without recording and the waves' label check (tests alone), §2bm; #65 before it, D9a, the Long position and the Short position, protocol 40, §2bl; #64 before it, dates after the last candle (no protocol change), §2bk; #63 before it, D8c, the three cycles, protocol 39, §2bj; #62 before it, D8b, the five Elliott waves in all 15 degrees, protocol 38, §2bi; #61 before it, D8a, the six chart patterns, protocol 37, §2bh; #60 before it, commas between thousands on every price, and an alert's Value that reads them (no protocol change), §2bg; #59 before it, selecting the candles and the indicators on the chart, with undo for a removed indicator (no protocol change), §2bf; #58 before it, the two safety fixes: an edit kept when exchanges don't answer or the page closes, and a sideways swipe that stays in the app, protocol 36, §2be; #57 before it, D7f, the logarithmic price scale with "Fib levels based on log scale", §2bd; #56 before it, D7e, the Gann box, square fixed, square and fan, §2bc; #55 before it, D7d, the Fib circles, spiral, speed resistance arcs and wedge, §2bb; #54 before it, the paint order's second part: the candles and the indicators moved themselves, §2ba; #53 before it, the paint order as TradingView's: the drawings and indicators behind the candles, §2az; #52 before it, D7c, the Fib time zone, speed resistance fan, Trend-based fib time and Pitchfan, §2ay; #51 before it, D7b, alerts on Fib levels and removing one level, §2ax; #50 before it, D7a, the first of TradingView's Gann and Fibonacci tools, §2aw; #49 before it, the grid see-through as TradingView's, §2av; #48, the flick test on a paused clock, §2au; #47, the timing tests one after another and two pixel tests checked once, §2at; #46, Version history's diff and the pixel test's minute, §2as; #45, the picture test on a Mac's disk, §2ar; #44, D6b, alerts on drawings, §2aq). With D6b, the drawing tools' milestones D1 to D6 are all merged, and with D7f so are D7's six steps. Since then, the timing tests without recording and the waves' label check (§2bm), on `claude/keen-allen-7wubfe` for their own pull request. This part is the state of the Pine work to start from; the sections below it are each step's record.

**What tradingNerd is:** TradingView's chart page, on your Mac. A gateway (Node, 127.0.0.1:5180) brings the six exchanges, Alpaca's US stocks, CRYPTOCAP and open interest; a web app (React, 127.0.0.1:5173) has the chart, watchlists, symbol search, indicators, the Pine Editor, alerts, and since D1 the drawing tools. How the code fits together: [ARCHITECTURE.md](ARCHITECTURE.md). Every decision with its reason: SPEC §3.

### The Pine engine is general, not built for one script

- **You asked on 18 November whether it's built around VuManChu B.** It isn't.
- **The code:** VuManChu B appears 6 times, all comments: 4 in tests, noting where a case came from; one on a page-size setting that applies to every script; one in the corpus tool, noting the community scripts added after it failed.
- **The design:** a compiler and runtime for Pine v1 to v6 (`packages/pine`, SPEC §6.17). It reads, type-checks and runs scripts bar by bar, as TradingView's Execution model describes; nothing in it depends on which script runs.
- **The check:** 1,965 real scripts (TradingView's manual's examples and community collections from GitHub) through the engine (`pnpm test:corpus`). Each engine step since P2 was checked on all of them.
- **VuManChu B's place:** your real, heavy script, so it's the measure for speed and the check against your screenshots. Every fix it led to was general.

### How complete it is, measured on 18 November

| The corpus | Scripts | Run here |
|---|---|---|
| TradingView's manual's examples (some split into parts) | 1,111 | 1,035 |
| Community scripts from GitHub | 854 | 809 |
| **All** | **1,965** | **1,844** |

| Why the other 121 stop | Scripts |
|---|---|
| The manual's own error examples, stopping as intended | 33 |
| Not valid scripts (no output, no version line, placeholders, pseudo-code) | 8 |
| The script's own mistake, which TradingView refuses too | 29 |
| TradingView-only data (`request.financial`, `economic`, `earnings` and the rest) | 17 |
| A published library to paste in first | 12 |
| The manual's demonstrations and page text inside its code | 6 |
| The script's own checks on the corpus's made-up bars | 4 |
| **Ours, or to check on TradingView** (SPEC §11, item 154) | **12** |

- **TradingView's v6 reference:** all 884 entries known (probed on 8 November): TradingView's own data refused with a message, `bid` and `ask` always na (TradingView's on tick charts only).
- **TradingView's releases since April 2025:** up to April 2026 all built but exported constants in libraries and `request.footprint()`, two not checked. Not built after it: `calc_on_every_history_tick`, the `once` structure, binary search on arrays of a user-defined type, tables in the bottom panel (SPEC §4.24; §11, item 149).
- **Limits:** TradingView's 40 requests, drawing limits, 100,000 elements and 500 ms loops are enforced; its 64 plots and 20 s or 40 s per calculation aren't, so we're more lenient there (items 150, 141).
- **The full comparison**, TradingView's way of running a script beside ours, release by release: SPEC §4.24.

### What still stops a TradingView script here, in order

Each is a step of its own, researched first and built on your YES (SPEC §8, "Any script", A to F):

| | What | SPEC §11 |
|---|---|---|
| **A** | **Values that differ from TradingView's, first:** a default outside `minval`/`maxval` clamped (any script; your RSI line's color on 322 of 365 days); chained requests in v4 and v5 scripts without dynamic requests, to calibrate on a screenshot; an inner context's warm-up; 7 qualifier cases to check on TradingView | 145, 111, 147, 154 |
| **B** | **TradingView's newer Pine:** exported constants, `once`, binary search on arrays of a user-defined type, `calc_on_every_history_tick`, the 64-plot and 20/40 s limits. First read the release notes this session couldn't: February, March, May and June 2026, and the rest after April in full | 149, 150, 141 |
| **C** | **Not built:** another indicator's output as a source; strategies' `calc_on_order_fills`, Bar Magnifier, account currency, 9,000-order limit and Properties tab; the chart script's More menu; the Profiler; tables in the bottom panel; chart types on the chart (it draws candles only); alerts that keep running with the page closed, in the gateway (TradingView's run on its servers) | 122, 129, 100, 149, 151, 133 |
| **D** | **Data:** footprints from the exchanges' own trades; TradingView's own data where a provider has the same; forex, futures, indices and bonds. Each compared across providers first (value 5) | 149 |
| **E** | **Built-in indicators:** RSI and Volume now; TradingView's others as our own Pine code, checked against its values as RSI's was | 152 |
| **F** | **Speed,** after the Mac's numbers | 137, 138, 139, 143 |

**What no work can do here:** run protected and invite-only scripts (their code isn't public), or use TradingView's own data feeds.

### Provisional

What TradingView doesn't document ships marked provisional, to calibrate from your screenshots (SPEC §11). For scripts, the ones that matter most: the indicators' and the editor's looks (items 62, 74, 89 to 103), the warm-up checks (75), alerts (133), price alerts (135), Symbol Search's Enter before its results (144), a pane's scale labels (146) and a waiting script's live bar (148).

### Running and checking

- **Commands:** AGENTS.md, "Commands"; `pnpm verify` before every delivery.
- **In a cloud session:** typecheck, lint, the unit tests and the corpus run. The browser suite ran there too, with the repo's config and the preinstalled Chromium, without its visual and performance tests: 513 of 517 passed at the last run (25 December, §2ay); the seventeen speed tests, one at a time, last ran the same day, all passing (§2ay); on 20 December the Image's took 100 ms once, and has passed every time since (§2ao). The 4 failures are the known pixel and font checks, with the same numbers as before. The visual tests can be rendered there with Linux images, as in §2z, to compare one commit with another. tradingview.com doesn't open there: read its pages on the Mac.
- **On the Mac:** everything, the visual, performance and live tests included, and the real check against your running app. Its `pnpm verify` of 28 November: typecheck, lint and the unit tests passed, and 329 of the 338 browser tests. The 4 failures were visual baselines that D1 and D3c1 change, and the 5 perf tests didn't run, as they wait for the others (§2z). Its `pnpm verify` of 13 December, after the icons: typecheck, lint and every unit test but one passed; the gateway's RequestPacer test failed under load, so the browser tests didn't run. The test reads a fake clock now (§2aj). Its `pnpm verify` of 14 December, after D5c: typecheck, lint and the unit tests passed; the browser tests 441 passed, 6 failed and 16 didn't run (the speed and perf tests, which wait for the others). Four failures are the known visual baselines; the other two, the typing field at 10 px, are new and the Mac's alone (§2am; SPEC §11, item 354). Its `pnpm verify` of 23 December, after D6b: the gateway's picture clean-up test failed on the Mac's disk, which ignores case, so the web unit tests and the browser tests didn't run (§2ar). Its run after #45, the same day: typecheck, lint and every unit test passed; the browser tests 489 passed, 7 failed and 20 didn't run. The failures: the four visual baselines, the two typing-field tests at 10 px, and the script menu's test, on a page error from Version history that §2as fixes. Its runs of 28 December, after #65: `pnpm verify` with 701 of 740 browser tests passed, 7 failed (the six known and one new) and 32 didn't run; then the 27 speed tests, all passed, and the 5 perf tests, 2 passed with a trace recorded and all 5 without (§2bm).

### On the Mac, first

The visual baselines renewed first, looking at each (§2z lists them; the icons change the chart page's and the interval menu's, §2ai; the Text's new T the chart page's again, §2am, D5d1's Icons button too, §2an, D6a's measurers' button, Measure and Zoom In, §2ap, and D7a's Gann and Fibonacci button, §2aw; D5b, D5c and D5d2 change none, as far as the cloud can tell, §2ak, §2al, §2ao), then `pnpm verify`: it should pass but for the two typing-field tests at 10 px (§2am; SPEC §11, item 354), and the perf tests' "Renderer:" line should name the Mac's GPU. The font probe's third version, sent on 24 December, run on the Mac, should find those two tests' cause: send its output (SPEC §11, item 354). Then the drawing tools' hand checks against TradingView; a price alert with Play sound, to hear the chime; VuManChu B on 1D and 4h scrolled and zoomed back, `pnpm test:live` and the hand checks: §9. The Mac's run of 28 November checked the work merged through pull request #27 in its unit and browser tests, its run of 13 December the work through #36 in typecheck, lint and the unit tests, its run of 14 December the work through #39 in all but the speed and perf tests, and its run of 23 December, after #45, the work through #45, again in all but the speed and perf tests (§2as); its runs of 28 December the work through #65, the speed and perf tests too (§2bm). The live tests and the hand checks haven't run on it since.

## 1. Where things stand

| | |
|---|---|
| Branches | `main` is at `4496f2f` (pull request #68 (https://github.com/iamdebasis/TradingNERD/pull/68) merged on 2 January: the research rules; #67 on 30 December: D9b, the Position forecast, Bars pattern, Ghost feed and Sector; #66 on 28 December: the timing tests without recording and the waves' label check; #65 the same day: D9a, the Long position and the Short position; #64 the same day: dates after the last candle; #63 the same day: D8c, the three cycles; #62 the same day: D8b, the five Elliott waves; #61 on 27 December: D8a, the six chart patterns; #60 the same day: commas between thousands; #59 the same day: selecting the candles and the indicators; #58 the same day: the two safety fixes, edits kept and sideways swipes; #57 on 26 December: D7f, the logarithmic price scale; #56 the same day: D7e, the Gann box, square fixed, square and fan; #55 the same day: D7d, the Fib circles, spiral, speed resistance arcs and wedge; #54 the same day: the paint order's second part, the candles and the indicators moved themselves; #53 on 25 December: the paint order as TradingView's; #52 the same day: D7c, the Fib time zone, speed resistance fan, Trend-based fib time and Pitchfan; #51 the same day: D7b, alerts on Fib levels; #50 on 24 December: D7a, the Fib retracement, extension and channel; #49 the same day: the grid see-through as TradingView's; #48 the same day: the flick test on a paused clock; #47 the same day: the timing tests one after another and two pixel tests checked once; #46 the same day: Version history's diff and the pixel test's minute; #45 on 23 December: the picture test on a Mac's disk; #44 the same day: D6b, alerts on drawings; #43 the same day: D6a, the measurers, Measure, Zoom in and Zoom out; #42 the same day: D5d2, the Image; #41 on 20 December: D5d1, emojis, icons and the Signpost's Emoji pin; #40 on 19 December: five fixes from SPEC §11; #39 on 14 December: D5c, the Table and the Signpost; #38 on 13 December: D5b, the notes; #37 the same day: the pacer's test on a fake clock; #36 the same day: the icons; #35 on 7 December: typing on lines; #34 on 6 December: the extended-hours test's wait for its request; #33 the same day: D5a, with the view and toolbar fixes; #32 on 5 December: D4c; #31 on 30 November: D4b; #30 the same day: D4a; #29 on 29 November: D3c3; #28 the same day: the popups' screenshots and the Mac's run of 28 November; #27 on 28 November: D3c2; #26 on 27 November: D3c1; #25 on 26 November: D3b; #24 the same day: the pitchforks' lines from point 1; #23 the same day: D3a; #22 the same day: the drawing tools' second milestone, D2; #21 on 25 November: the first, D1; #20 on 19 November: the alert chime's fix; #19 on 18 November: the final hand-over; #18 the same day: Symbol Search's Enter; #17 on 17 November: scripts freezing the tab, steps 3b and 3c, and the wait for contexts; #16 the same day: step 3; #15 on 16 November: step 2b; #14 the same day: step 2; #13 the same day: step 1; #12 on 15 November: the perf tests on the GPU; #11 on 10 November: the Mac's second run; #10 the same day: the Mac's visual baselines; #9: the hand-over of the Mac's first run; #8: the gateway's own address; #7: price alerts; #6 on 9 November: Pine for any script, steps 1 to 4; #5 before it, the hand-over of 8 November; #4, P2 and P4; #3, P1, the Pine Editor), protected by a ruleset; it was brought level with `m7-us-stocks` on 26 October. New work comes from `claude/…` branches as pull requests, which the user merges on GitHub (AGENTS.md, "Git"). `m7-us-stocks` is kept as a historical branch, and no new work happens there. Six older milestone branches (`m1-chart` … `m6-feel-performance`) aren't on GitHub |
| Merged | **Pull request #68** (https://github.com/iamdebasis/TradingNERD/pull/68), your research rules of 2 January: core value 6, and no YES asked for before every unknown's second research (documents alone; SPEC §3), merged on 2 January: `main` is at `4496f2f`. **Pull request #67** (https://github.com/iamdebasis/TradingNERD/pull/67), D9b, the Position forecast, Bars pattern, Ghost feed and Sector, with their settings, icons and floating toolbars (protocol 41) (§2bn), merged on 30 December. **Pull request #66** (https://github.com/iamdebasis/TradingNERD/pull/66), the timing tests without recording and the waves' label check (no change in the app) (§2bm), merged on 28 December. **Pull request #65** (https://github.com/iamdebasis/TradingNERD/pull/65), D9a, the Forecasting menu's Long position and Short position, with Reverse, their settings and alerts, and the currencies' rates (protocol 40) (§2bl), merged on 28 December. **Pull request #64** (https://github.com/iamdebasis/TradingNERD/pull/64), dates after the last candle: labels, vertical grid lines and the pointer's date into the future, by the market's clock (no protocol change) (§2bk), merged on 28 December. **Pull request #63** (https://github.com/iamdebasis/TradingNERD/pull/63), D8c, the Patterns menu's Cyclic lines, Time cycles and Sine line, their settings, icons and floating toolbars (protocol 39) (§2bj), merged on 28 December. **Pull request #62** (https://github.com/iamdebasis/TradingNERD/pull/62), D8b, the Patterns menu's five Elliott waves in all 15 degrees, their labels, settings, icons and floating toolbars (protocol 38) (§2bi), merged on 28 December. **Pull request #61** (https://github.com/iamdebasis/TradingNERD/pull/61), D8a, the left toolbar's Patterns group with the six chart patterns, their ratios, labels, backgrounds, settings, icons and floating toolbars (protocol 37) (§2bh), merged on 27 December. **Pull request #60** (https://github.com/iamdebasis/TradingNERD/pull/60), commas between thousands on every price from 1,000 on, and an alert's Value that reads "77,000" as it's meant (no protocol change) (§2bg), merged on 27 December. **Pull request #59** (https://github.com/iamdebasis/TradingNERD/pull/59), selecting the candles and the indicators on the chart: the rings, the legend row's boxes, Delete, the mouse wheel's click, a double-click, and undo for a removed indicator (no protocol change) (§2bf), merged on 27 December. **Pull request #58** (https://github.com/iamdebasis/TradingNERD/pull/58), the two safety fixes: an edit kept when exchanges don't answer or the page closes, and a sideways swipe that stays in the app (protocol 36) (§2be), merged on 27 December. **Pull request #57** (https://github.com/iamdebasis/TradingNERD/pull/57), D7f, the logarithmic price scale, with its gear, menu, A and L and ⌥L, "Fib levels based on log scale" and alerts on those levels (no protocol change) (§2bd), merged on 26 December. **Pull request #56** (https://github.com/iamdebasis/TradingNERD/pull/56), D7e, the menu's Gann section: the Gann box, the Gann square fixed, the Gann square and the Gann fan, with their levels, fans, arcs, bands, labels, settings, icons and floating toolbars (protocol 35) (§2bc), merged on 26 December. **Pull request #55** (https://github.com/iamdebasis/TradingNERD/pull/55), D7d, the Fib circles, the Fib spiral, the Fib speed resistance arcs and the Fib wedge, with their levels, bands, labels, settings, icons and floating toolbars (protocol 34) (§2bb), merged on 26 December. **Pull request #54** (https://github.com/iamdebasis/TradingNERD/pull/54), the paint order's second part: the candles and the indicators moved themselves, by Visual order on their own menus (the legend's "…", a right-click in the chart, the Object tree) and by dragging their rows; each move an undo step; no protocol change (§2ba), merged on 26 December. **Pull request #53** (https://github.com/iamdebasis/TradingNERD/pull/53), the paint order as TradingView's: one stack on each pane, the candles in front, the drawings and the indicators behind them; what the pointer is on, and what's selected, lifted over them; the Object tree front first, a drawing dropped between two indicators; protocol 33 (§2az), merged on 25 December. **Pull request #52** (https://github.com/iamdebasis/TradingNERD/pull/52), D7c, the Fib time zone, the Fib speed resistance fan, the Trend-based fib time and the Pitchfan, with their levels on whole bars, bands, labels, settings, icons and floating toolbars (protocol 32); the gateway's template saves up to 4 MiB (§2ay), merged on 25 December. **Pull request #51** (https://github.com/iamdebasis/TradingNERD/pull/51), D7b, alerts on a Fib retracement's and a Trend-based fib extension's levels, one or the zone between two; the clock mark as TradingView's; the lit alert button; one Fib level removed with ⌘ and the Eraser or the wheel's click; core value 3's second search; no protocol change (§2ax), merged on 25 December. **Pull request #50** (https://github.com/iamdebasis/TradingNERD/pull/50), D7a, the first of TradingView's Gann and Fibonacci tools: the left toolbar's group after the Trend line tools, with the Fib retracement (⌥F), the Trend-based fib extension and the Fib channel, their levels, bands, labels, settings and floating toolbars, and typing on a level (protocol 31); every drawing tools' menu with TradingView's 5 px pad and #F2F2F2 star (§2aw), merged on 24 December. **Pull request #49** (https://github.com/iamdebasis/TradingNERD/pull/49), the grid see-through as TradingView's: `bright` at 6% in place of an opaque #1C1C1C, brighter where its lines cross, the pre- and post-market shading showing through them, with a browser test against your screenshot 01 (§2av), merged on 24 December. **Pull request #48** (https://github.com/iamdebasis/TradingNERD/pull/48), the flick test on a paused clock: `gestures.spec.ts`'s flick driven on Playwright's paused clock, so a busy machine can't hold its release past the 50 ms that start a glide, no product change (§2au), merged on 24 December. **Pull request #47** (https://github.com/iamdebasis/TradingNERD/pull/47), the timing tests one after another and two pixel tests checked once: the drawing speed tests waiting for the perf tests, which ran beside them, and the Notes' line-and-dot test and the Image's grey-box test checking their pixels once, no product change (§2at), merged on 24 December. **Pull request #46** (https://github.com/iamdebasis/TradingNERD/pull/46), Version history's diff and the pixel test's minute: Version history keeping its diff's view model itself, so a diff still waiting on Monaco's worker is let go quietly, with two browser tests that hold the worker's answers, and the Image's picture test checking its pixels once (§2as), merged on 24 December. **Pull request #45** (https://github.com/iamdebasis/TradingNERD/pull/45), the picture test on a Mac's disk: the gateway's picture clean-up test with its stray name in capitals another picture's, no product change (§2ar), merged on 23 December. **Pull request #44** (https://github.com/iamdebasis/TradingNERD/pull/44), D6b: alerts on drawings, their clock mark, and the alert store saving each change before its listeners hear of it, no protocol change (§2aq), merged on 23 December. **Pull request #43** (https://github.com/iamdebasis/TradingNERD/pull/43), D6a: the measurers, Measure, Zoom in and Zoom out, protocol 30 (§2ap), merged on 23 December. **Pull request #42** (https://github.com/iamdebasis/TradingNERD/pull/42), D5d2: the Image, its pictures kept by the gateway, copy and paste on the browser's events (§2ao), merged on 23 December. **Pull request #41** (https://github.com/iamdebasis/TradingNERD/pull/41), D5d1: emojis, icons and the Signpost's Emoji pin (§2an), merged on 20 December. **Pull request #40** (https://github.com/iamdebasis/TradingNERD/pull/40), five fixes from SPEC §11: the shapes' line style, the channels' and markers' text, a vertical line's Extend, the Text's icon and two slow tests (§2am), merged on 19 December. **Pull request #39** (https://github.com/iamdebasis/TradingNERD/pull/39), D5c: the Table and the Signpost (§2al), merged on 14 December. **Pull request #38** (https://github.com/iamdebasis/TradingNERD/pull/38), D5b: the notes (§2ak), merged on 13 December. **Pull request #37** (https://github.com/iamdebasis/TradingNERD/pull/37), the gateway's pacer test on a fake clock (§2aj), merged on 13 December. **Pull request #36** (https://github.com/iamdebasis/TradingNERD/pull/36), the icons calibrated against TradingView's (§2ai), merged on 13 December. **Pull request #35** (https://github.com/iamdebasis/TradingNERD/pull/35), typing on lines (§2ah), merged on 7 December. **Pull request #34** (https://github.com/iamdebasis/TradingNERD/pull/34), the extended-hours browser test waiting for its bar request (§2ag), merged on 6 December. **Pull request #33** (https://github.com/iamdebasis/TradingNERD/pull/33), D5a: the Text, typing on the chart and the Annotation group (§2ae), with the view kept on its bars when a page of older bars arrives and the shapes' floating toolbar as TradingView's (§2af), merged on 6 December. **Pull request #32** (https://github.com/iamdebasis/TradingNERD/pull/32), D4c: the Arrows, and the line tools' settings as TradingView's (§2ad), merged on 5 December. **Pull request #31** (https://github.com/iamdebasis/TradingNERD/pull/31), D4b: the Path, Polyline, Brush and Highlighter, the curves as TradingView's and every shape's line on the floating toolbar (§2ac), merged on 30 November. **Pull request #30** (https://github.com/iamdebasis/TradingNERD/pull/30), D4a: the left toolbar's Geometric shapes group, its menu and its first eight shapes (§2ab), merged on 30 November. **Pull request #29** (https://github.com/iamdebasis/TradingNERD/pull/29), D3c3: "Manage layout drawings", hiding the bars and the left toolbar's Hide menu (§2aa), merged on 29 November. **Pull request #28** (https://github.com/iamdebasis/TradingNERD/pull/28), the visual tests' four popup shots taken with the app hidden behind them, and the Mac's run of 28 November recorded (§2z), merged on 29 November. **Pull request #27** (https://github.com/iamdebasis/TradingNERD/pull/27), D3c2: groups of drawings, Selected Drawings, the menus as TradingView's (§2y), merged on 28 November. **Pull request #26** (https://github.com/iamdebasis/TradingNERD/pull/26), D3c1: the Object tree, hiding, renaming, Remove objects as TradingView's and a removed indicator's drawings dropped for every symbol (§2x), merged on 27 November. **Pull request #25** (https://github.com/iamdebasis/TradingNERD/pull/25), D3b: drawing templates, a tool's last style and favorites (§2w), merged on 26 November. **Pull request #24** (https://github.com/iamdebasis/TradingNERD/pull/24), the pitchforks' lines from point 1 (§2v), merged on 26 November. **Pull request #23** (https://github.com/iamdebasis/TradingNERD/pull/23), D3a: several drawings at once, the drawings' menu, visual order, copy and paste (§2u), merged on 26 November. **Pull request #22** (https://github.com/iamdebasis/TradingNERD/pull/22), the drawing tools' second milestone, D2, channels and pitchforks (§2t), merged on 26 November. **Pull request #21** (https://github.com/iamdebasis/TradingNERD/pull/21), the drawing tools' first milestone, D1 (§2s), merged on 25 November. **Pull request #20** (https://github.com/iamdebasis/TradingNERD/pull/20), the alert chime's fix (§2r), merged on 19 November. **Pull request #19** (https://github.com/iamdebasis/TradingNERD/pull/19), the final hand-over, documents only (above), merged on 18 November. **Pull request #18** (https://github.com/iamdebasis/TradingNERD/pull/18), Symbol Search's Enter, before its results are in (§2q), merged on 18 November. **Pull request #17** (https://github.com/iamdebasis/TradingNERD/pull/17), scripts freezing the tab, steps 3b and 3c: a requested context's run kept after live updates, and with requests inside it; a script waiting for its contexts to page back (§2p), merged on 17 November. **Pull request #16** (https://github.com/iamdebasis/TradingNERD/pull/16), scripts freezing the tab, step 3: a requested context's run kept when a fresh run would give it again (§2o), merged on 17 November. **Pull request #15** (https://github.com/iamdebasis/TradingNERD/pull/15), scripts freezing the tab, step 2b: alerts' scripts in workers of their own (§2n), merged on 16 November. **Pull request #14** (https://github.com/iamdebasis/TradingNERD/pull/14), scripts freezing the tab, step 2: scripts on the chart in workers of their own (§2m), merged on 16 November. **Pull request #13** (https://github.com/iamdebasis/TradingNERD/pull/13), scripts freezing the tab, step 1 (§2l), merged on 16 November. **Pull request #12** (https://github.com/iamdebasis/TradingNERD/pull/12), the perf tests on the GPU, one at a time (§2k), merged on 15 November. **Pull request #11** (https://github.com/iamdebasis/TradingNERD/pull/11), the Mac's second run (§2j): the Bitstamp polling test, two live tests and the gateway asking a dropped connection again, merged on 10 November. **Pull request #10** (https://github.com/iamdebasis/TradingNERD/pull/10), the five visual baselines renewed on the Mac (§2j), merged on 10 November. **Pull request #9** (https://github.com/iamdebasis/TradingNERD/pull/9), the hand-over of the Mac's first run (§2i), merged on 10 November. **Pull request #8** (https://github.com/iamdebasis/TradingNERD/pull/8), the gateway's own address sending a browser on to the app (§2h), merged on 10 November. **Pull request #7** (https://github.com/iamdebasis/TradingNERD/pull/7), price alerts (§2g), merged on 10 November. **Pull request #6** (https://github.com/iamdebasis/TradingNERD/pull/6), Pine like TradingView's for any script, merged on 9 November: steps 1 to 4 (compatibility with older versions, §2c; drawings, §2d; strategies and the Strategy Tester, §2e; alerts on scripts and the non-standard data, §2f). **Pull request #5** (https://github.com/iamdebasis/TradingNERD/pull/5), the hand-over of P2 and P4, on 8 November |
| Under way | **D9c, the Anchored VWAP, the Fixed range volume profile and the Anchored volume profile** (§2bo): the Volume-based section of the Forecasting and measurement tools' menu, their settings, icons and floating toolbars, and alerts on the VWAP (protocol 42). On `claude/keen-allen-7wubfe` from `main` at `4496f2f`, for its own pull request |
| Waiting on the Mac | The visual baselines renewed: the chart page (now with D4a's Geometric shapes button and D5a's Annotation button too, §2ab, §2ae, the icons' Lock all drawings and Remove objects, §2ai, the Text's new T, §2am, D5d1's Icons button, §2an, D6a's measurers' button, Measure and Zoom In, §2ap, D7a's Gann and Fibonacci button, §2aw, D7f's gear under the price scale, §2bd, and D8a's Patterns button, §2bh; D6b, D7b, D7c, D7d, D7e, the paint order's two parts, the safety fixes, the chart's selection, the commas, D8b, D8c, the future dates, D9a, D9b and D9c change none, §2aq, §2ax, §2ay, §2bb, §2bc, §2az, §2ba, §2be, §2bf, §2bg, §2bi, §2bj, §2bk, §2bl, §2bn, §2bo), the crosshair, the interval menu (with the icons' +, carets and stars, §2ai) and the Gestures popup, perhaps a row's menu (§2z), then `pnpm verify` in full, which on 28 December, after #65, passed but for those baselines, the two typing-field tests at 10 px and the waves' label check that §2bm mends (it should pass but for those two, §2am; D5b and D5c change no baseline, §2ak, §2al); then, while those two fail, the perf and speed tests on their own, one at a time (§9, item 4), as they run only when every other browser test passes: on 28 December all 27 speed tests passed there, and the 5 perf tests with no trace, which is how they run now (§2bm); the font probe's third version, sent on 24 December, its output for those two tests' fix (SPEC §11, item 354); D1's to D7f's hand checks against TradingView, with §2af's, typing on lines' (§2ah), the icons' (§2ai), the notes' (§2ak), the Table's and Signpost's (§2al), the five fixes' (§2am), D5d1's (§2an), D5d2's (§2ao), D6a's (§2ap), D6b's (§2aq), D7a's (§2aw), D7b's (§2ax), D7c's (§2ay), D7d's (§2bb), D7e's (§2bc), D7f's (§2bd), the paint order's two parts' (§2az, §2ba), the safety fixes' three (§2be), the chart's selection's (§2bf), the commas' (§2bg), D8a's (§2bh), D8b's (§2bi), D8c's (§2bj) and the future dates' (§2bk), and the screenshots SPEC §11 items 161 to 592 ask for; Apple's emoji order, read on the Mac on its own YES (SPEC §11, item 360); a price alert with Play sound to hear the chime; the user's VuManChu B on 1D and 4h, scrolled and zoomed back, an alert on it; `pnpm test:live`; a screenshot of our chart in the browser you view TradingView in, for its grid's crossings (§2av); the other hand checks (§9) |
| Home | https://github.com/iamdebasis/TradingNERD, public |
| Committed | M0–M8e (chart, intervals, watchlists, search, exchanges, feel, US stocks, several watchlists), M9a–M9e (CRYPTOCAP, formulas, Bitstamp, kept history, older market caps), A1, A2, A6 (accuracy steps), I1 with its gaps (indicators: Volume and RSI), P1 (the Pine Editor), P2 (real Pine scripts, the editor as TradingView's), P4 (other symbols and timeframes, open interest), Pine for any script (compatibility with older versions, drawings, strategies and the Strategy Tester, alerts on scripts, Renko, Line Break, Kagi and Point & Figure data), price alerts, the gateway's own address, steps 1, 2, 2b, 3, 3b and 3c against scripts freezing the tab, with the wait for contexts, Symbol Search's Enter before its results are in, the final hand-over, the alert chime's fix, the drawing tools' D1, D2, D3a, D3b, D3c1, D3c2, D3c3, D4a, D4b, D4c, D5a, D5b, D5c, D5d1, D5d2, D6a and D6b, the pitchforks' lines from point 1, the view kept on its bars when older bars arrive, the shapes' floating toolbar as TradingView's, the extended-hours test's wait for its request, typing on lines, the icons, the pacer's test on a fake clock, the popups' screenshots, the five fixes of 19 December, the picture test on a Mac's disk, Version history's diff and the pixel test's minute, the timing tests one after another, the flick test on a paused clock, the grid see-through, the drawing tools' D7a to D7f, the paint order's two parts, the two safety fixes, selecting the candles and the indicators, commas between thousands, D8a, the six chart patterns, D8b, the five Elliott waves, D8c, the three cycles, the dates after the last candle, D9a, the Long position and the Short position, and the timing tests without recording; all merged on GitHub |
| Committed, switched off | **M9f, each coin's older days:** steps 1–2 in `c4f260a`, built and tested, switched off in the charts; its download runs on the user's gateway (§4) |
| History cleaned (26 October) | Before the first push, every commit was rewritten: the author is **Debasis `<30506767+iamdebasis@users.noreply.github.com>`** (GitHub's private address), with times in UTC; the TradingView name and avatars in two reference screenshots are painted over. Every file, message and moment is otherwise as before. All 1,406 objects were searched afterwards: no personal email, name, home folder, Mac name, time zone or key |
| Merged: P2 | **P2, real Pine scripts and the editor as TradingView's** (31 October to 2 November), from `main` at `4295233`, committed step by step on the user's YES: step 1 (versions and types, `212fb59`), step 3 (the built-ins on TradingView's own values, `0c80d88`), step 4 (the plotshape family, `074a0a7`), step 5 (libraries, protocol v12, `264218c`), step 6 (the script menu, Version history, help while typing, `f296709`) and step 7 (Pine Logs, Convert code to v6, Move script to bottom, the corpus's last fixes, `e90c080`). The corpus: 478 of 481 manual examples and 199 of 199 community scripts that need only P2 run (99.6%), and the manual's error examples all stop as on TradingView; 671 of 689 plots equal TradingView's (SPEC §4.17). Merged with P4 on 7 November (pull request #4). Provisional: SPEC §11, items 89 to 103 |
| Merged: P4 | **P4, other symbols and timeframes** (3 to 7 November), on the same branch after P2, committed step by step on the user's YES: step 1 (`request.security()`, `44abccf`), step 2 (dynamic requests, `8765ac4`), step 3 (lower timeframes, `timeframe =`, ticker ids, currencies, `fa1e80c`), step 4 (requested data from the gateway, the legend's ring, RSI's Timeframe, Symbol Search for `input.symbol`, `1628f6e`), step 6 (open interest symbols, `e59a120`) and step 7 (the docs, `84e6e2e`). Step 5, measuring the open interest providers, has no code. Merged on 7 November (pull request #4); §3 below. Provisional: SPEC §11, items 104 to 117 |
| Taken out | A3 (hiding unchecked coins), on the user's rule against hiding data |
| Not built | M7c (stock logos); A4 and A5 (overtaken by M9e and M9f) |

What's left for the Mac, for every milestone, is one list: §9. The milestone table is SPEC §8.

## 2bo. The Anchored VWAP and the two volume profiles, D9c (2 January)

**Asked:** "Open rules PR, build D9c", to the question that named both: the new research rules' own pull request (#68), then this step's build, commit, push and pull request. It's the last of D9's three steps, so every tool of TradingView's Forecasting and measurement tools' menu is here now.

**What was researched** (SPEC §4.60): TradingView's Help Center, Charting Library and blog, 35 videos' stills and guides, searched for in seven languages; then, on your word of 2 January, 1,526 charts published on TradingView, read by script, none refused. Each carries its drawings with the numbers TradingView worked out. Seven points were still open after the first round; the second settled six.

**How exact it is:** the app's own sums, run on what those charts had saved (their rows, prices and candles), and on Binance's own archive:

| | TradingView's saved | Ours the same |
|---|---|---|
| Point of control, value area | 350 profiles | 350 |
| Where the rows are cut | 176 profiles | 176 |
| Anchored VWAP, with its bands | 176 | 176, within 0.01% |
| Developing point of control | 1,523 candles | 1,523 |

**What's built:**

| | |
|---|---|
| In the menu | VOLUME-BASED, between Forecasting and Measurers: three tools, with their icons and stars |
| Anchored VWAP | One click. The average price by volume from there to now, live; three pairs of bands; its value on the price scale |
| Fixed range volume profile | Two clicks. The volume traded at each price between them, with the point of control and the value area |
| Anchored volume profile | One click, from there to now, its rows at the price scale |
| Settings and floating toolbars | Each tool's own, in TradingView's order and words; the profiles' headed FRVP and AVP |
| An alert on the VWAP | From the toolbar, the menus and the Object tree, its clock mark under the line's end |
| A symbol with no volume | TradingView's own sentence in the legend, with a row for each |

**Where the volume comes from:** the chart's own exchange, in the shorter candles TradingView would take (1 minute to a day, fewer than 5,000 of them). No new provider, no key. A profile waits until every one is in and never shows a part.

**Protocol 42:** restart `pnpm dev` after pulling, as the app and the gateway must be the same version. No new dependency, nothing new leaves your Mac, and every older drawing reads unchanged.

**Found while building, and fixed before it got here,** each with a test that fails without it:
- a stock that doesn't trade in its first minutes could have been taken for one whose minutes the exchange no longer has, and been counted from longer candles;
- OKX takes some nine seconds to send 5,000 candles, and a minute that ended meanwhile would have missed its last trades in a live profile; so would one in a break of the line too soon after another.

**Tests:**
- 144 new unit tests and 15 new browser tests, one of them for speed. They check rows, lines, tints, rings, colors and icons by their pixels, and the sums against TradingView's saved numbers.
- 77 faults planted, each alone and put back: 62 against the unit tests and 15 against the browser tests, all caught now. Three got past at first and led to a check added or tightened: a stretch of exactly 5,000 candles; shorter candles that start as a later day opens; a profile's box left out.

**The real check,** with a gateway of its own, on OKX's own candles: 300 random drawings on Bitcoin 1D, Ether 4h, Solana 1h and XRP 15m, each against a calculation apart from our code, whose candles were asked for separately. 1,941 comparisons and 5,243 rows, no difference. Then one of each placed with the mouse, kept, the same after a reload, and shown on 4h.

**Live:** the exchanges' live feeds don't reach the cloud. So OKX's real candles were asked for every second and handed to the page as our gateway would, for 84 seconds, with the line dropped over the end of a minute. 198 readings: 194 right to the trade, 4 while the line was down, none wrong. The feeds themselves are yours to see on the Mac.

**The full checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean, 848 files |
| Unit tests | All 4,151 passed: core 826, indicators 78, Pine 459, chart 1,372, gateway 653 (78 live ones skipped, as always), web 763 |
| Browser tests but the timing ones | 721 of 739 passed. 17 of the others fail in the cloud on `main` too: 13 visual baselines and 4 font checks. The last, an older test, listed the menu's sections without the new one; it's updated. After two last small fixes the three test files around them ran again on the final code: 37 of 37 |
| Drawing speed tests, one at a time | All 29 passed in 4.5 min, D9c's among them |
| Perf tests | Not run: they need a real GPU, which the cloud hasn't |
| Visual tests' pictures | All 13 the same as `main`'s to the pixel, drawn at the same time |

**Provisional** (SPEC §11, items 649 to 663). The ones that matter most: no alert on the VWAP's bands, as no source shows one; the hint for these three tools alone; an Anchored VWAP's look while it waits.

**Left for later, on its own YES:** the market caps' traded volume (SPEC §11, item 660). TradingView's TOTAL and BTC.D have a real dollar volume, so these tools work on them there; ours have none yet. CoinGecko, whose key you have, already sends such totals.

**Still to do on the Mac:** after merging, pull `main` and restart `pnpm dev`. Then `pnpm verify` (this step changes no visual baseline), the speed tests on their own, and by hand beside TradingView, on BINANCE:BTCUSDT:
- an Anchored VWAP on the same candle on both, 1D and 4h: its value on the price scale, its bands, hlc3 then close;
- a Fixed range volume profile over the same two candles on both: the point of control's price, then VAH and VAL ticked, then Values;
- an Anchored volume profile from the same candle, its price on the scale as trades come in;
- an alert on the VWAP, "Crossing";
- CRYPTOCAP:TOTAL: the row in the legend.

A screenshot that would settle the one open question: TradingView's Create alert window on an Anchored VWAP with its bands on (item 649).

## 2bn. The Position forecast, the Bars pattern, the Ghost feed and the Sector, D9b (30 December)

**Asked:** "YES . GO AHEAD AND BUILD D9b EXTREMELY CAREFULLY AS ALWAYS. THEN CREATE PR.", to D9b's plan of the same day, which covers the build, the tests, the docs, the commit, the push and the pull request. A first build, begun that day, was taken back on your word, "lets not build D9b before PLANNING", and everything unknown was researched once more first. The branch moved forward to `main`'s `60097e4`, with no force.

**What was researched** (SPEC §4.59): TradingView's Help Center in seven editions, its Charting Library and its videos' stills, with guides and searches in ten languages; then each open point on its own, twice. The second time found something new: a chart published on TradingView carries its drawings as they were saved, so six of them gave exact numbers where a picture leaves doubt. Two choices already coded were wrong, and are right now: how a pattern scales on a logarithmic chart, and the Sector's floating toolbar.

**What's built:**

| | |
|---|---|
| In the menu | Position forecast, Bars pattern, Ghost feed and Sector, after the Short position, with their icons and stars |
| Position forecast | Two clicks: a curved arrow, the change, its percent and how long it takes. SUCCESS or FAILURE once the target's date has a bar, by that bar's close |
| Bars pattern | Two clicks copy the bars between them, to move and stretch. Seven modes, Mirrored and Flipped |
| Ghost feed | A click a point, a double-click to end: made-up candles along your line, as high as the chart's own average range |
| Sector | Three clicks: a slice of a circle, its color going over from the centre to the arc |
| Settings and floating toolbars | Each tool's own, in TradingView's order |

**Where ours differs from TradingView's, on purpose:** a Ghost feed has a candle on every bar. TradingView's newer pictures leave one out before each turn.

**Found while building, and fixed:** every drawing carries every tool's settings, so these four made all of them a little bigger, and 5,000 on one symbol would no longer have been saved. The gateway takes up to 48 MiB now, for 16, with a test that holds it.

**A test that failed now and then, fixed:** one Fib test of 26 December set its next drawing up right after an edit, before the page had heard that the edit was saved. The page then sent it again as it closed, as it should, and the test's own set-up was lost. It failed on `main` too. It's three tests now, and the product hasn't changed (SPEC §9).

**Protocol 41:** restart `pnpm dev` after pulling, as the app and the gateway must be the same version. No new dependency, nothing new leaves your Mac, and every older drawing reads unchanged.

**Tests:**
- 127 new unit tests and 16 new browser tests, one of them for speed. They check curves, boxes, bars, candles, colors and icons by their pixels, and the rules against numbers TradingView's own published charts saved.
- 44 faults planted, each alone and put back: 29 against the unit tests and 15 against the browser tests, all caught now. Three got past at first and led to a check added or tightened: an arrow on the wrong end of a curve that goes left, a label's border half as thick, a pattern bent on a logarithmic scale.

**The real check,** with a gateway of its own, on OKX's own Bitcoin bars: 960 random drawings at 1D, 4h, 1h and 15m, every word, bar and candle against a calculation apart from our code. 2,151 comparisons, no difference. Then one of each placed with the mouse, kept, and the same after a reload.

**The full checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean, 826 files |
| Unit tests | All 4,007 passed: core 784, indicators 78, Pine 459, chart 1,302, gateway 653 (78 live ones skipped, as always), web 731 |
| Browser tests but the timing ones | 705 of 723 passed. 17 of the others fail in the cloud on `main` too: 13 visual baselines and 4 font checks. The last, a Fib test, failed now and then on `main` as well; its cause is found and fixed, above |
| Drawing speed tests, one at a time | All 28 passed, D9b's among them |
| Perf tests | Not run: they need a real GPU, which the cloud hasn't |
| Visual tests' pictures | All 13 the same as `main`'s to the pixel, drawn at the same time |

**Provisional** (SPEC §11, items 627 to 646). The ones that matter most: the forecast's floating toolbar once it's selected; a close exactly on the target; where a pattern's points go when Mirrored is ticked.

**Left for later, on its own YES:** D9c, the volume-based tools (Anchored VWAP, Fixed range volume profile, Anchored volume profile).

**Still to do on the Mac:** after merging, pull `main` and restart `pnpm dev`. Then `pnpm verify` (this step changes no visual baseline), the speed tests on their own, and by hand beside TradingView:
- a Position forecast on BTCUSD 1D between two past dates, one that came true and one that didn't, then one ahead of the last candle;
- a Bars pattern of some 30 bars, dragged to the right of the last candle and stretched; its Modes, Mirrored and Flipped; the same on a logarithmic scale;
- a Ghost feed of three points on both, their Avg HL side by side;
- a Sector, its third point dragged round.

Screenshots that would settle the rest: a Position forecast selected, with its floating toolbar (item 627); one pattern before and after Mirrored is ticked (item 635); a new Ghost feed's Inputs with the ATR (14) on the same chart (item 640).

## 2bm. The timing tests without recording, and the waves' label check (28 December)

**Asked:** "Fix tests and open PR", to a question that named it all: the three test fixes, these documents, the commit, the push and the pull request into `main`. It followed your three runs on the Mac after D9a merged. The branch moved forward to `main`'s `6d07451`, with no force. **Nothing in the app changes,** so there's nothing to restart.

**What your Mac's runs of 28 December gave:**

| Run | Result |
|---|---|
| `pnpm verify`: typecheck, lint, unit tests | Clean (808 files); all 3,880 passed |
| `pnpm verify`: browser tests, 740 in 12.7 min | 701 passed, D9a's 12 among them. 7 failed: the four visual baselines still to renew, the typing field's two at 10 px (SPEC §11, item 354), and one new, the Elliott waves' labels |
| Speed tests on their own | All 27 passed, on their first run on the Mac. The four that go past their limit now and then in the cloud are settled (SPEC §11, items 370, 388, 483 and 510) |
| Perf tests on their own | 2 of 5 passed. The other three failed on single frames of 140 to 276 ms; every other number was inside its limit |
| Perf tests again, with `--trace off` | All 5 passed |

**What was wrong, and what's changed:**

| | Why | Now |
|---|---|---|
| The perf tests' long frames | Playwright records every test for its report, with pictures of the screen, and taking them holds frames up. In the cloud, five runs of the watchlist test had 116 long frames with a full trace, 3 with one that takes no pictures, and 2 with none | The perf and speed tests record nothing. The limits are as they were |
| "229.2 ms" said nothing of the cause | The test printed only the time | It prints what ran in each frame over 50 ms, or "no script of the page" |
| The waves' labels, "Submillennium 5" and "Minor 5" | The check was too strict: a 5's round foot hangs one device pixel lower in the Mac's font. A font like it gives the same two failures in the cloud | The check works in device pixels and allows that one. Three faults planted in the product are still caught, in both fonts |

**Is the app slower than it was?** In one place, yes. In the cloud, the first two symbol switches after the page opens take 170 ms, for 108 in mid-November. It came with the drawing tools' first step (#21, 25 November) and hasn't grown since. On your Mac the slowest switch is 80 ms, inside the 150 asked. It isn't changed here: a fix would be a step of its own (SPEC §11, item 626). Otherwise the code of 24 December and today's, side by side, differ by 4 to 8% over the same tests, and a page opens as fast. Your browser tests took 12.7 minutes for 6.1 on the 24th: there are 222 more, but unchanged ones took longer too, and the code doesn't explain it. Something else on the Mac that day may (SPEC §11, item 624).

**Found, and not changed:** when a page of 1,000 older bars arrives, one frame is longer. With 20,000 bars, Volume and RSI it's 118 to 176 ms in the cloud, and under 100 ms on your Mac. November's code does the same (SPEC §11, item 623). It would be a step of its own.

**The checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean, 808 files |
| Unit tests | All 3,880 passed (78 live ones skipped, as always) |
| The waves' browser tests | 16 of 16, and the label test in both fonts |
| Speed tests, one at a time | All 27 passed |
| Perf tests | 1 of 5: their limits are for a real GPU, which the cloud hasn't. They record no trace now, and name each long frame |
| The other browser tests | Not run again: nothing they use has changed |

**Still to do on the Mac:** after merging, `pnpm verify`: it should pass but for the four visual baselines and the two 10 px tests. Then the perf and speed tests on their own: `pnpm exec playwright test --project=perf --project=speed --no-deps --workers=1` in `apps/web`, with no `--trace off` needed now.

## 2bl. The Long position and the Short position, D9a (28 December)

**Asked:** "YES BUILD EXTREMELY CAREFULLY AS ALWAYS AND CREATE PR", to D9a's plan of the same day, which covers the build, the tests, the docs, the commit, the push and the pull request. It came with your screenshot of TradingView's "Forecasting and measurement tools" menu: these exact tools, the forecasting ones first. The branch moved forward to `main`'s `ba778c2`, with no force.

**What was researched** (SPEC §4.58): TradingView's Help Center, blog, video, Charting Library and own indicator, measured on their images, then guides and forums in five languages. Then each open point again on its own. All six forecasting tools were researched together; the notes for the other four are ready for D9b.

**What's built:**

| | |
|---|---|
| In the menu | FORECASTING, over MEASURERS: Long position and Short position, with their icons and stars |
| Placing | One click, its entry there, as wide and as high as TradingView's |
| On the chart | The two zones, deeper where the trade ran; a dashed line from the entry to where it ended; three labels with every sum |
| Settings | Inputs (account and its currency, lot size, risk, entry, leverage, both levels, QTY precision), Style with the 13 stats, compact mode and "Always show stats", Visibility |
| Reverse | In the right-click menu, the Object tree's and "…" |
| Alerts | One for all three levels: the entry tells once and it goes on; the target or the stop tells and ends it. Move the drawing and it starts again |
| Another currency | The account in any of 55 currencies, by Coinbase's rates |

**Where ours is better than TradingView's:** an account in another currency. TradingView's own picture counts the rate twice there, and shows 732.09 where 750 is right. And a number that can't be known yet is "—", never a wrong one.

**The gateway** has one new route, `GET /api/rates`, read-only: what currencies are worth, from Coinbase, asked for only when a position's account needs it. Nothing of yours is sent (SECURITY.md). **Protocol 40:** restart `pnpm dev` after pulling. No new dependency; every older drawing reads unchanged.

**Also in the docs:** pull request #64 had put its four new sections of SPEC at the top of the file. They're in their places now (§4.57, §5.35, §6.35, §11), their words unchanged.

**Tests:**
- 162 new unit tests and 13 new browser tests, one of them for speed. They check the zones, lines, dashes, labels and icons by their pixels, and the sums against TradingView's own examples.
- 115 faults planted, each alone and put back: 92 against the unit tests and 23 against the browser tests, all caught now. On the way eight got past: for six a check was added or tightened, and two were in code that did nothing, which is gone.

**The real check:** with a gateway of its own, on OKX's own Bitcoin bars:
- 320 random trades, 80 each at 1D, 4h, 1h and 15m, a quarter of them with a euro account: how each ran, where its zone stands and every sum, against a calculation apart from our code. 1,136 comparisons, no difference. The 72 with a bar that holds two of the three prices have only their levels' labels compared, as a bar can't say which came first (SPEC §11, item 594).
- A long and a short placed by a click at 1D and 1h, as big as they should be.
- An alert on a 1-minute chart, on OKX's real prices relayed to the gateway, as the cloud can't reach its live stream: the entry told at 48,258.5, then the target at 48,262.9, and it ended.

**The full checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean, 808 files |
| Unit tests | All 3,880 passed: core 748, indicators 78, Pine 459, chart 1,219, gateway 651 (78 live ones skipped, as always), web 725 |
| Browser tests but the timing ones | 689 of 708 passed. 17 fail in the cloud on `main` too: 13 visual baselines and 4 font checks. Two more went past the 30 s a test may take, with four browsers at once on a slow machine: a Fib one, and the candles' Visual order. Alone they pass, in 18 and 19 s, the same as on `main` (three runs each, side by side) |
| Drawing speed tests, one at a time | 25 of 27. The Fib circles' (101 ms) and the Fib fan's (140 ms) went past their 100 ms limit, as both did on `main` too, in all three of its runs in turns with ours (SPEC §11, items 483 and 510). This step doesn't slow them by anything we can measure: over 14 runs each, the drags' whole work is +1.6% ± 6% and +2.6% ± 7%. The Mac's run settles it |
| Perf tests | Not run: they need a real GPU, which the cloud hasn't |
| Visual tests' pictures | All 13 the same as `main`'s to the pixel, drawn at the same time |

**Provisional** (SPEC §11, items 594 to 622). The ones that matter most: which level one tall candle reached first; the words "SL" and "TP" in a notification; QTY precision's list; whether the levels go with a typed entry.

**Left for later, each on its own YES:** D9b, the Position forecast, Bars pattern, Ghost feed and Sector; D9c, the volume-based tools. "Create limit order" needs a broker and is left out.

**Still to do on the Mac:** after merging, pull `main` and restart `pnpm dev`. Then `pnpm verify` (this step changes no visual baseline), the speed tests on their own, and by hand beside TradingView:
- a Long position on BTCUSD 1D, on past candles: its size, zones, dashed line and labels;
- its Inputs: the entry, a level in ticks, the account in EUR;
- Reverse, and one ⌘Z after it;
- an alert on a 1-minute chart with its levels close to the price: the entry's notification, then the target's or the stop's.

Screenshots that would settle the rest: a position whose stop and target are inside one tall candle (item 594); a notification from a stop or a target (item 596); QTY precision's list open (item 595); a Style tab with every stat ticked, the labels showing (items 600 and 611).

## 2bk. Dates after the last candle (28 December)

**Asked:** "Build dates and open PR", to the plan of the same day, which covers the build, the tests, the docs, the commit, the push and the pull request. The branch moved forward to `main`'s `86b92b3`, with no force. It began with your screenshot of the three cycles on your own app, whose lines ran on past the last candle where the time scale was blank.

**What was researched** (SPEC §4.57): your weekly screenshot of TradingView, its users' published charts, measured label by label, its Pine manual, Help Center and Charting Library, and forums, in six languages. Then each open point again on its own.

**What's built:**

| | Before | Now |
|---|---|---|
| After the last candle | Blank: no labels, no vertical grid lines, no date at the pointer | All three go on, as far as the view goes |
| US stocks ahead | | Weekends, holidays and closed hours left out, as on TradingView |
| A line placed 10 trading days ahead on a stock | Slid back to 5 as the days passed | Stays on its day, and an alert on it too |
| A script that draws by time on US stocks | On 1D at the chart's left edge, on 1h four bars off | On the bar that holds the time |

- **Every interval** but tick charts, whose bars open with the trades.
- **A new candle** takes the first date's place, and the view follows it as before.
- **No shading** of pre-market or after hours ahead, as TradingView has none.
- **A line already placed ahead on a stock can move once,** to the date it was saved with.

**Kept:** no saved file changes, no protocol change, nothing in the gateway, no new dependency. `pnpm dev` picks it up after pulling.

**Found while building, and fixed:** with the chart zoomed far out, a candle that came late left the furthest dates blank until the next scroll. A check added for it now holds it.

**Tests:**
- 15 new unit tests and 10 new browser tests, which check the labels, the grid lines, the pointer's date box and the scripts' lines by their pixels.
- 16 faults planted, each alone and put back: 14 were caught at once, and one after its check was tightened. The last changes nothing on the chart, so no test sees it.

**The real check:** on OKX's own BTCUSDT bars, with a gateway of its own: at 1M, 1W, 1D, 1h and 1m, the last bar and the 40 dates after it are all right, with no page errors. A new live candle couldn't be seen, as the cloud can't reach a live stream: the browser tests check it, on time and late.

**The full checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean, 788 files |
| Unit tests | All 3,718 pass: core 704, indicators 78, Pine 458, chart 1,163, gateway 642 (77 live ones skipped, as always), web 673 |
| Browser tests but the timing ones | 679 of 696 pass, in 20.6 min. The 17 others fail in the cloud on `main` too: 13 visual baselines (the Mac's own) and 4 font checks |
| Drawing speed tests, one at a time | 25 of 26 pass, in 4.2 min. The Fib circles' failed, as it does now and then on `main` here: in turns, 3 of 6 runs on `main` and 5 of 6 on this branch. Six runs can't tell the two apart; the whole work of the drag, measured over 22 runs each and with the dates switched on and off in one page, is the same (SPEC §11, item 510) |
| Perf tests | Not run: they need a real GPU, which the cloud hasn't |
| Visual tests' pictures | All 13 the same as `main`'s to the pixel: their chart ends before the next label's day |

**Provisional** (SPEC §11, items 588 to 592): how far ahead TradingView's dates go (ours fill the view); a line placed ahead as its bars arrive; a script's time in closed hours; holidays past the end of Alpaca's calendar; the dates after a candle that comes late.

**Left for later, each on its own YES:** an indicator's values ahead, such as Ichimoku's cloud (item 79); your drawings on whole candles on other intervals, as TradingView's are (item 593).

**Still to do on the Mac:** after merging, pull `main`. Then `pnpm verify` (this step changes no visual baseline), the speed tests on their own, the Fib circles' first (SPEC §11, item 510), and by hand beside TradingView:
- BTCUSD on 1D, 1W and 1h, dragged left: labels, grid lines and the pointer's date after the last candle;
- AAPL on 1D and 1h: weekends and holidays left out, the labels at the same places as TradingView's;
- a live candle on 1m: a new one takes the first date's place with no jump (the cloud can't reach a live stream);
- a vertical line a week ahead on AAPL, its date the same as TradingView's.

Screenshots that would settle the rest: your 1D chart zoomed all the way out with the last candle at the left edge (item 588); a script's label at a Saturday on AAPL 1D (item 590).

**Merged on 28 December** as pull request #64 (https://github.com/iamdebasis/TradingNERD/pull/64); `main` is at `ba778c2`.

## 2bj. The three cycles, D8c (28 December)

**Merged on 28 December** as pull request #63 (https://github.com/iamdebasis/TradingNERD/pull/63); `main` was at `86b92b3`.

**Asked:** "YES BUILD  EXTREMELY CAREFULLY AS ALWAYS AND CREATE PR.", to D8c's plan of the same day, which covers the build, the tests, the docs, the commit, the push and the pull request. The branch moved forward to `main`'s `0905bcf`, with no force.

**What was researched** (SPEC §4.56): TradingView's Help Center with its images, its Charting Library, its own video of the drawing tools, your screenshot of the menu, and its users' charts and videos' stills. Then each open point again on its own, in nine languages.

**What's built:** the Patterns menu's last section, CYCLES. With it the fourteen tools of your screenshot are all here.

| | Cyclic lines | Time cycles | Sine line |
|---|---|---|---|
| What it draws | Vertical lines at equal steps | Half circles in a row | A smooth wave |
| Its two clicks | The first line and the second | Where one half circle starts and ends | A low and the next high, or a high and the next low |
| It runs | From the first line past the second, with no end; nothing behind the first | Both ways, with no end | Both ways, with no end |
| A new one | Light blue, 1 px, a grey dashed line joining its two points | Green, 2 px, a see-through green background | Green, 2 px |

- **They follow the bars:** each line is on a whole bar, on every interval.
- **Time cycles' two points share one price:** drag either up or down, or type a price for one, and both move.
- **Their settings:** Lines, or a Time cycles' Line and Background; Coordinates; Visibility. Each has its small toolbar.
- **Everything a drawing does:** templates, favorites, copy, undo, lock, hide, the Object tree, Visual order, other intervals, a logarithmic scale.
- **No alerts and no shortcuts,** as TradingView has none.
- **Better than TradingView's:** the Sine line is a true curve. Theirs is some 30 straight pieces to a half wave.

**Kept:** no new data source and no new dependency; nothing new leaves the computer. Older drawings read unchanged. The protocol goes to 39, so `pnpm dev` needs a restart after merging.

**A slow spot found while building, and fixed:** zoomed all the way out, hundreds of dotted lines took 518 ms a frame, and a squeezed wave 1,732. They're painted another way there now, in 78 and 90, and look the same (SPEC §4.56).

**Tests:**
- 59 new unit tests and 19 new browser tests, with 4 speed tests. The browser tests check the menu's icons, the lines, dashes, dots, half circles and the wave by their pixels.
- 71 faults planted one at a time: 42 against the unit tests and 29 against the browser tests. 68 were caught at once. Two had been planted badly, and are caught planted properly. One showed a browser check too loose, tightened since, and is caught now: lines between two bars at a longer interval.

**The real check:** on 28 December in the cloud, our own gateway on 5191, with a data folder of its own, and the web app, on OKX's BTCUSDT hours, in Chromium at 2×: 24 of 24 (SPEC §9). Each of the three placed by clicks and drawn as worked out apart from our code; a point dragged and undone; a price typed; clicks on a wave and through a background; the same 480 bars back, on a log scale, at 4h and after a reload; a Sine line on OKX's own low and the next high; both points in one day at 1h and at 1D; drawings from before unchanged. No page error, no request beyond 127.0.0.1. OKX's live stream can't be reached from the cloud.

**The full checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean, 785 files |
| Unit tests | All 3,703 pass: core 695, indicators 78, Pine 458, chart 1,159, gateway 642 (77 live ones skipped, as always), web 671 |
| Browser tests but the timing ones | 669 of 686 pass; the 17 that fail do so there on `main` too (13 visual baselines, 4 checks of the Mac's fonts) |
| Drawing speed tests, one at a time | All 26 pass, in 3.8 min |
| Perf tests | Not run: they need a real GPU, which the cloud hasn't |
| Visual tests' pictures | As `main`'s, all 13 to the pixel. No baseline to renew for this step |

**Provisional** (SPEC §11, items 579 to 587): a new Cyclic lines 1 px thick, where one of TradingView's own pictures has 2; both points on one bar; a click inside a half circle going through; Time cycles' height while placing; Shift doing nothing; the joining line's thickness at rest; the dashes of Time cycles and the Sine line; how each looks squeezed far together; Time cycles' small toolbar, from a picture of 2023.

**Still to do on the Mac:** after merging, pull `main` and restart `pnpm dev`. Then `pnpm verify`, and by hand beside TradingView:
- each of the three on the same two points, then scrolled far back and forward;
- Cyclic lines placed from right to left: the lines run left (item 579 for its thickness);
- Time cycles' second click well over the first, then one point dragged up (item 582), and a click inside a half circle (item 581);
- Time cycles a few hours wide on 1h, then on 1D (item 580);
- all three dashed and dotted, and on a logarithmic scale (item 585);
- one with small steps, zoomed all the way out: no stutter (item 586).

Screenshots that would settle the rest, at 2×: a Cyclic lines just placed, not selected; the same selected, with its small toolbar; a Time cycles selected, with its small toolbar; a Time cycles and a Sine line dashed.

## 2bi. The five Elliott waves, D8b (27 December)

**Merged on 28 December** as pull request #62 (https://github.com/iamdebasis/TradingNERD/pull/62); `main` was at `0905bcf`.

**Asked:** "YES BUILD THIS EXTREMELY CAREFULLY AS ALWAYS AND CREATE PR", to D8b's plan of the same day, which covers the build, the tests, the docs, the commit, the push and the pull request. The branch moved forward to `main`'s `7127006`, with no force.

**What was researched** (SPEC §4.55): TradingView's Charting Library, blog, its own post on the 15 degrees with its pictures, its Help Center, your screenshot of the menu, its users' charts and videos' stills. Then each open point again on its own, in eight languages: that found the Style tab, which D8a's research hadn't, in a Japanese guide.

**What's built:** the Patterns menu's second section, ELLIOTT WAVES.

| Wave | Clicks | Its labels | Its color |
|---|---|---|---|
| Impulse | 6 | 1, 2, 3, 4, 5 | Blue |
| Correction | 4 | A, B, C | Blue |
| Triangle | 6 | A, B, C, D, E | Orange |
| Double combo | 4 | W, X, Y | Green |
| Triple combo | 6 | W, X, Y, X, Z | Green |

- **The first click is the wave's start,** and the count begins at the second, as on TradingView. The start's "0" shows only while you point at the wave, select it or place it.
- **All 15 degrees,** from Supermillennium to Miniscule: circled, in parentheses or bare; 1, I or i; A or a; five sizes. A new wave starts at Intermediate, "(1)", and the next one takes the last one's.
- **Its settings:** Color; Wave, its lines on or off with their thickness; Degree. With Wave off only the numbers or letters stay.
- **Everything a drawing does:** the small toolbar, templates, favorites, copy, undo, lock, hide, the Object tree, Visual order, other intervals, a logarithmic scale.
- **No alerts and no shortcuts,** as TradingView has none. It counts nothing by itself: you place each point.

**Kept:** no new data source and no new dependency; nothing new leaves the computer. Older drawings read unchanged. The protocol goes to 38, so `pnpm dev` needs a restart after merging.

**A fault found by a test, and fixed:** the labels' text stood 1 px too high in its circle. The browser's own "middle" of a line of text isn't half its height, so ours is placed from the text's size now (SPEC §4.55).

**Tests:**
- 40 new unit tests and 16 new browser tests, with a speed test of their own. The browser tests check the menu's icons, the circles and the labels by their pixels.
- 54 faults planted one at a time: 31 against the unit tests and 23 against the browser tests. 51 were caught at once. Two showed a browser test too loose, tightened since, and are caught now: a label's side judged by the point after it, and a circle with a faint filling. One changes nothing a chart shows.

**The real check:** on 27 December in the cloud, our own gateway on 5191, with a data folder of its own, and the web app, on OKX's BTCUSDT hours, in Chromium at 2×: 25 of 25 (SPEC §9). The five placed by clicks, their labels, sides and points as worked out apart from our code; all 15 degrees chosen in the dialog; an impulse on OKX's own highs and lows; a point dragged and undone; the 0; Wave off; the same after a reload, at 4h and on a log scale; drawings from before unchanged. No page error, no request beyond 127.0.0.1. OKX's live stream can't be reached from the cloud.

**The full checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean, 780 files |
| Unit tests | All 3,644 pass: core 688, indicators 78, Pine 458, chart 1,111, gateway 642 (77 live ones skipped, as always), web 667 |
| Browser tests but the timing ones | 650 of 667 pass; the 17 that fail do so there on `main` too (13 visual baselines, 4 checks of the Mac's fonts) |
| Drawing speed tests, one at a time | All 22 pass, in 3.6 min |
| Perf tests | Not run: they need a real GPU, which the cloud hasn't |
| Visual tests' pictures | As `main`'s: 12 of 13 the same to the pixel, the last in all but one device px, which `main`'s own runs also draw either way. No baseline to renew for this step |

**Provisional** (SPEC §11, items 572 to 578): a label's side when two points in a row rise or fall; what a click takes with the lines off; the settings' words "Color" and "Wave"; four of the five sizes as drawn now; the 0 at other degrees than Intermediate; the small toolbars of the other four.

**Still to do on the Mac:** after merging, pull `main` and restart `pnpm dev`. Then `pnpm verify`, and by hand beside TradingView:
- each of the five on the same points, their labels over the highs and under the lows;
- one wave at a few degrees: Supermillennium, Cycle, Minute, Micro (item 575);
- the 0 as you point at a wave, and away from it;
- Wave unticked, then a click where a line was, and on a number (item 573);
- an impulse whose 2 is dragged over its 1 (item 572).

Screenshots that would settle the rest: an Elliott wave's Style tab, and a wave at each of those degrees, at 2×.

## 2bh. The six chart patterns, D8a (27 December)

**Merged on 27 December** as pull request #61 (https://github.com/iamdebasis/TradingNERD/pull/61); `main` is at `7127006`.

**Asked:** after pull request #60 merged, with your screenshot of TradingView's Patterns menu: "NOW in the next phase we will be focusing on next set of tools "CHART PATTERNS, ELLIOTT WAVES , CYCLES etc. "", then "YES BUILD EXTREMELY CAREFULLY AS ALWAYS and OPEN PR" to D8a's plan, which covers the build, the tests, the docs, the commit, the push and the pull request. The branch moved forward to `main`'s `c357fb2`, with no force. The fourteen tools come in three steps: D8a, the six chart patterns; D8b, the five Elliott waves; D8c, the three cycles.

**What was researched** (SPEC §4.54): TradingView's Help Center pages of all fourteen and their images, its Charting Library's defaults, its blog, your screenshot, charts its users published, and videos' stills. Then each point still unknown was searched again on its own.

**What's built:** a new button in the left toolbar, after the Gann and Fibonacci tools'. It opens CHART PATTERNS, and keeps the pattern you used last.

| Pattern | Clicks | What it shows |
|---|---|---|
| XABCD | 5 | X, A, B, C, D, four ratios on dotted lines, two filled triangles |
| Cypher | 5 | The same, with the Cypher's own ratios |
| Head and shoulders | 7 | Left shoulder, Head, Right shoulder, the dotted neckline, the three filled areas |
| ABCD | 4 | A, B, C, D and two ratios |
| Triangle | 4 | A, B, C, D, the two lines on to where they meet, the area between them |
| Three drives | 7 | Two ratios |

- **It follows you from the first click:** the lines, letters and ratios your points so far make, with the pointer's.
- **The ratios** are worked out from the points' exact prices, so they stay right at any zoom, on another interval and on a logarithmic scale. Each formula gives the numbers on TradingView's own images.
- **Everything a drawing does:** settings (Label, Border, Background), the small toolbar, templates, favorites, copy, undo, lock, hide, the Object tree, Visual order.
- **No alerts, no line style and no shortcuts on them,** as TradingView has none.

**Kept:** no new data source and no new dependency; nothing new leaves the computer. Older drawings read unchanged. The protocol goes to 37, so `pnpm dev` needs a restart after merging.

**Tests:**
- 54 new unit tests and 17 new browser tests, with a speed test of their own. The browser tests check the menu's icons, the background, the dotted lines and the labels by their pixels.
- 66 faults planted one at a time: 35 against the unit tests and 31 against the browser tests. 62 were caught at once. Three showed a test missing or too loose, written or tightened since, and are caught now. One changes nothing a chart shows.
- The test that placed all six did too much, and ran past Playwright's 30 s beside the rest of the suite. It is two tests now.

**The real check:** on 27 December in the cloud, our own gateway on 5191, with a data folder of its own, and the web app, on OKX's BTCUSDT hours, in Chromium at 2×: 26 of 26 (SPEC §9). The six placed by clicks, their ratios, letters and points as worked out apart from our code; an XABCD on OKX's own highs and lows; a point dragged and undone; the same after a reload, at 4h and on a log scale; drawings from before unchanged. No page error, no request beyond 127.0.0.1. OKX's live stream can't be reached from the cloud.

**The full checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean, 777 files |
| Unit tests | All 3,604 passed: core 680, indicators 78, Pine 458, chart 1,083, gateway 642 (77 live ones skipped, as always), web 663 |
| Browser tests but the timing ones | 632 of 650 passed. 17 fail in the cloud on `main` too: 13 visual tests (the Mac's baselines) and 4 font checks. The eighteenth was the test since split in two; the patterns' file ran again in full on the final code: 17 of 17 |
| Drawing speed tests, one at a time | 19 of 21 passed. The Fib circles' and the fan's went past 100 ms, as in earlier cloud runs. Run again turn by turn, they passed in 1 of 8 runs on `main`'s code and in 4 of 8 here, so nothing shows this step slowing them. The Mac settles it (SPEC §11, items 483 and 510) |
| Perf tests | Not run: they need a real GPU, which the cloud hasn't |
| Visual tests' pictures | The chart page's differs from `main`'s by the new button and nothing else. The hovered watchlist row's is one `main` has drawn too; the other 11 are the same to the pixel |

**Provisional** (SPEC §11, items 564 to 571): a Triangle whose lines spread apart or run side by side; a label at equal prices; a ratio over a leg with no range; the small toolbars of a Cypher, an ABCD and a Three drives; a Head and shoulders' settings; the background taking a click.

**Still to do on the Mac:** after merging, pull `main` and restart `pnpm dev`. Then `pnpm verify`, and by hand beside TradingView:
- each of the six on the same points: its letters, ratios, dotted lines and background;
- a Head and shoulders whose neckline doesn't meet a leg, and one upside down;
- each one's settings and small toolbar;
- a click inside a pattern, away from its lines (item 570).

Screenshots that would settle the rest: a Triangle pattern whose lines spread apart; an XABCD with A and B typed at one price; a Head and shoulders' Style tab; and, before D8b, an Elliott wave's Style tab.

The chart page's visual baseline changes by the new button; it was already waiting to be renewed.

## 2bg. Commas between thousands, and an alert's Value (27 December)

**Merged on 27 December** as pull request #60 (https://github.com/iamdebasis/TradingNERD/pull/60); `main` was at `c357fb2`.

**Asked:** after pull request #59 merged, "Plan thousands commas", then "BUILD THIS CAREFULLY AS ALWAYS AND CREATE PR" to the plan, which covers the build, the tests, the docs, the commit, the push and the pull request. The branch moved forward to `main`'s `bb7f7cd`, with no force. It builds §11's item 461.

**What was researched** (SPEC §4.53): TradingView's Pine manual, which gives the rule, its Help Center's and blog's images and videos, charts users published, and a guide's pictures. Then each point still unknown was searched again on its own, in four languages.

**What's built:**

| Where | Before | Now |
|---|---|---|
| Legend, Sell and Buy, price scale, crosshair, indicators' values, drawings' labels | 82912.00 | 82,912.00 |
| Percents, pips, bars, days, the Strategy Tester's percents | 2082.19%, 1187d | 2,082.19%, 1,187d |
| Alerts' rows, messages, lists and pop-ups | BTCUSD Crossing 77000.00 | BTCUSD Crossing 77,000.00 |
| "77,000" typed or pasted in an alert's Value | An alert at 77 | An alert at 77,000 |

- **An alert's Value** is left alone while you type, and gets its commas when you leave it, press Enter or use the arrows.
- **An alert made before** shows its price, and its own message, with commas. A message you typed stays as it is.
- **No commas, as on TradingView:** a drawing's Coordinates, a strategy's trade marks, an alert's placeholders, Pine's `str.tostring()`.

**One thing the plan had wrong:** it said the Strategy Tester had commas already. Its money had; its percents hadn't. They have now.

**Kept:** the gateway's protocol stays 36, so a reload is enough after merging. No new data source and no new dependency; no file in `data/` changes. A chart under 1,000 looks as it did, to the pixel; on Bitcoin the price scale is 2 px wider.

**Tests:**
- unit tests: 13 more; browser tests: `thousands.spec.ts` (5, on a chart of Bitcoin at 82,912.00). All 5 fail on `main`'s code;
- faults planted in scratch copies, each put back: 26 against the unit tests and 10 against the browser tests, every one caught in the end. Three got past the unit tests at first, each a missing test, written since (SPEC §9).

**The real check:** 21 of 21, with our own gateway on 5191 and OKX's own Bitcoin bars (SPEC §9): the bars against OKX's answer, every number against the browser's own English formatter, a price really copied and pasted, alerts and drawings `main`'s code had kept. The same checks on `main`'s code: 15 fail. OKX's live stream can't be reached from the cloud, so the price an alert starts at was asked from OKX and handed to the page.

**The full checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean (774 files) |
| Unit tests | All passed: core 673, indicators 78, Pine 458, chart 1,040, gateway 642 (77 live ones skipped, as always), web 659 |
| Browser tests but the timing ones | 617 of 634 passed. The 17 others fail in the cloud on `main` too: 13 visual tests (the Mac's baselines) and 4 font checks. The Strategy Tester's percents came after that run, so the script tests and the new file ran again on the final code: 26 of 26 |
| Drawing speed tests, one at a time | All 20 passed, in 3.2 min |
| Perf tests | Not run: they time the drawing on a real GPU, and the cloud has only SwiftShader, which does a GPU's work in software |
| Visual tests' pictures | 12 of 13 the same as `main`'s to the pixel; the hovered watchlist row's differs by at most 3 of 255 steps, as `main`'s own runs do |

**Provisional** (SPEC §11, items 560 to 562): commas always, as the app is in English; when an alert's Value groups what's typed, and how it reads "1,5"; and the numbers past 999 that no source shows, the Strategy Tester's percents among them.

**Seen, and left for its own YES** (item 563): since 2026 TradingView's price scale has its round numbers in bold.

**Still to do on the Mac:** after merging, pull `main` and reload (`pnpm dev` needs no restart for this step, but does if it hasn't been restarted since #58). Then `pnpm verify`, and by hand beside TradingView:
- a chart of Bitcoin: the legend, Sell and Buy, the price scale, the crosshair, a moving average, a Fib retracement and a Date and price range;
- a price copied from TradingView pasted in an alert's Value;
- a screenshot of TradingView's own alert Value, 123456 typed in it and the field left; and what "1,5" does there (item 561).

No visual baseline changes by this step.

## 2bf. Selecting the candles and the indicators on the chart (27 December)

**Merged on 27 December** as pull request #59 (https://github.com/iamdebasis/TradingNERD/pull/59); `main` is at `bb7f7cd`.

**Asked:** after pull request #58 merged, "Plan chart selection", then "YED BUILD IT CAREFULLY AS ALWAYS. AND CREATE PR" to the plan, which covers the build, the tests, the docs, the commit, the push and the pull request. The branch moved forward to `main`'s `583d519`, with no force. It builds §11's items 486 and 487, parked on 26 December.

**What was researched** (SPEC §4.52): TradingView's Help Center, blog, release notes and Charting Library docs, their images measured to the pixel and their GIFs read frame by frame; guides in English, Japanese, Russian and Chinese. Then each point still unknown was searched again on its own.

**What's built:**

| You do | What happens |
|---|---|
| Press the candles or an indicator's line | It's selected: small blue rings on it, its legend row in a blue box, drawn in front. A right-click, its legend row's buttons and its row in the Object tree select it too |
| Press an empty part of the chart, or Esc | Lets it go |
| Delete or Backspace | Removes the selected indicator, with the drawings on its pane. The candles stay |
| Click the mouse wheel on a drawing, an indicator or its legend name | Removes it. With ⌘ held it still takes one Fib level alone |
| Undo (⌘Z) | Brings a removed indicator back in its place, with its settings and its pane's drawings, until another symbol or a reload |
| Double-click the candles, or an indicator's line | Opens Chart settings, or the indicator's own |

One thing is selected at a time: the candles, one indicator, or drawings.

**Kept:** the gateway's protocol stays 36, so a reload is enough after merging. No new data source and no new dependency; nothing new leaves the computer. A chart with nothing selected looks as it did, to the pixel.

**Two changes you may notice:** a plain click of the wheel on a drawing did nothing before, and now removes it, as TradingView's does (undo brings it back). And a line can be pointed at only where it's seen: not where a candle covers it.

**Found on the way, and fixed** (SPEC §4.52): removing an indicator with the pointer on its pane could break the chart; undoing the removal of one with drawings on its pane could too; at some window widths the rings would have jumped to other bars at the first scroll; and on Linux the wheel's click would also have pasted the text selected last.

**Tests:**
- unit tests: 34 more; browser tests: `selection.spec.ts` (16, and one of speed), `paintOrder.spec.ts`, `objectTree.spec.ts` and `fib.spec.ts` updated;
- faults planted in scratch copies, each put back: 34 against the unit tests and 31 against the browser tests, every one caught in the end. Nine got past them at first: seven showed a test that was missing or proved too little, each corrected since, and two showed code that did nothing, taken out (SPEC §9).

**The real check:** 35 of 35, with our own gateway on 5191 and OKX's own bars (SPEC §9): the bars, the rings and the average's and RSI's values against figures worked out apart, Delete and undo with a pane's drawings, the other symbol's, the wheel's click, the double-clicks, another interval. OKX's live stream can't be reached from the cloud, so a live candle with something selected is checked in the browser tests alone.

**The full checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean (771 files) |
| Unit tests | All passed: core 673, indicators 78, Pine 458, chart 1,034, gateway 642 (77 live ones skipped, as always), web 652 |
| Browser tests but the timing ones | 611 of 629 passed. 17 fail in the cloud on `main` too: 13 visual tests (the Mac's baselines) and 4 font checks. The eighteenth was the new live-candle test, whose last check was wrong; it's corrected, and the file's 16 tests passed when run again |
| Drawing speed tests, one at a time | All 20 passed, in 4.1 min |
| Perf tests | Not run: they time the drawing on a real GPU, and the cloud has only SwiftShader, which does a GPU's work in software |
| Visual tests' pictures | 12 of 13 the same as `main`'s to the pixel; the hovered watchlist row's differs by at most 3 of 255 steps, as `main`'s own runs do |

**Provisional** (SPEC §11, items 546 to 554): the rings and the boxes in the dark theme, as every picture of TradingView's that shows them is in the light one; Esc; Delete with the candles selected; how long it stays selected; what shows no rings; the pointer over the candles; and which is taken where a line crosses a candle.

**Not built, each on its own YES** (items 555 to 558): undo for adding an indicator and for its settings, and the Undo button naming the action; an indicator copied with ⌘C; an indicator dragged to another pane (with I3); a row of the Object tree lifting its thing on the chart while it's pointed at.

**Still to do on the Mac:** after merging, pull `main` and reload (`pnpm dev` needs no restart for this step, but does if it hasn't been restarted since #58). Then `pnpm verify`, and by hand beside TradingView:
- press a candle, a moving average, Volume and the RSI's line: the rings, the blue box, the thing in front;
- Delete the RSI with a drawing on its pane, then ⌘Z: both are back;
- click the wheel on a drawing and on an indicator's name;
- a press on an average where it runs behind a candle's body: what TradingView selects (item 553);
- screenshots of your TradingView in the dark theme with the candles, an average and Volume each selected, and one with the pointer on a row (item 546).

No visual baseline changes by this step.
## 2be. Edits kept when exchanges don't answer or the page closes, and sideways swipes (27 December)

**Merged on 27 December** as pull request #58 (https://github.com/iamdebasis/TradingNERD/pull/58); `main` is at `583d519`.

**Asked:** after pull request #57 merged, "Plan safety fixes", then "YES BUILD CAREFULLY AS ALWAYS AND OPEN PR." to the plan, which covers the build, the tests, the docs, the commit, the push and the pull request. The branch moved forward to `main`'s `b03ea8b`, with no force. Two faults our own checks had found are fixed (SPEC §11, items 475 and 495).

**What was researched** (SPEC §4.51): TradingView's release notes, Help Center and blog on autosave and closing; the browsers' rules for requests that outlive a page, for "Leave site?" and for the swipe back; both faults reproduced and the fixes tried outside the repository first. Then each point still unknown was searched again on its own.

**What's built:**

| Part | What it does |
|---|---|
| Saves never wait | What waits for exchanges shares five of the browser's six connections, and the watchlist asks each exchange one row at a time. One that doesn't answer no longer holds a save, or another exchange's rows |
| A last save as the page closes | Drawings, templates, watchlists and flags not saved yet go in a request that outlives the page, with text still being typed. Of a symbol's drawings only what changed |
| "Leave site?" | The browser's own question, only when something would be lost: the gateway stopped, or more changed than a closing page may send (64 KiB, about 25 trend lines) |
| Tried again | A failed watchlist or flag save after 3 s, as drawings had; a row whose look-up failed after 30 s |
| The swipe | Two fingers sideways over a dialog, a toolbar or the watchlist no longer leave the app. One style rule for Chrome and Firefox, and a small guard for Safari, which ignores that rule |

**Kept:** nothing looks different. **The gateway's protocol is 36** (`PATCH /api/drawings`), so restart `pnpm dev` after merging. No new data source and no new dependency; nothing new leaves the computer.

**Before and after, on the real app in the cloud** (Binance never answering, OKX real):

| Measured | Before | Now |
|---|---|---|
| A line just drawn is at the gateway after | 17.5 s | 2 ms |
| The whole browser quit 150 ms after drawing | lost 8 of 8 | lost 0 of 8 |
| Every connection held on purpose, a line drawn, then the page closed, closed as a person does, or reloaded | lost 4 of 4 each | lost 0 of 4 each |
| The same, a real window closed (on a virtual screen) | lost 8 of 8 | lost 0 of 8 |
| The same, the whole browser quit by force | lost 8 of 8 | lost 8 of 8 |
| The three OKX coins below 15 of Binance's looked up after | 18.0 s | 0.6 s |
| The same below 20, the outage begun once the gateway knew two of them | more than 25 s | 0.6 s |
| A coin whose look-up failed asks again within 33 s | never | once |
| The gateway stopped, a line drawn, the tab closed | closed, the line lost | the browser asks |
| 120 lines moved at once with every connection held, the tab closed | closed without asking | the browser asks |

With every exchange answering, `main` and this code by turns (medians of 11 loads, three turns; of 7 loads, two turns, with 100 rows; of 4 with a fresh gateway):

| Measured | Before | Now |
|---|---|---|
| The chart ready after | 462 to 578 ms | 487 to 560 ms |
| The last of 15 rows of one exchange looked up after | 480 to 606 ms | 531 to 618 ms |
| The last of 100 rows of one exchange | 600 and 673 ms | 734 and 803 ms |
| The first load after the gateway starts, 20 Binance rows, each answer 200 ms away | 1,469 ms | 1,471 ms |

So the chart is as fast as before, and a list's last row comes up to about 0.1 s later, as an exchange's rows go one at a time.

**Tests:**
- unit tests: 41 more; browser tests: `saving.spec.ts` (8) and `swipe.spec.ts` (16);
- faults planted in scratch copies, each put back: 54 against the unit tests and 27 against the browser tests, every one caught in the end. Six got past the unit tests at first and three past the browser tests. Seven of the nine showed a test that was missing or proved too little, each corrected since; one a check that did nothing, taken out; and one was planted where its test couldn't see it (SPEC §9);
- **two hazards in our own tests, closed:** Playwright doesn't see what a page sends as it closes, so with your `pnpm dev` running, a browser test's new last save would have gone into your `data/`; every test page has a server of its own for it. And the live browser tests faked an address from before M8, so they would have written into your open watchlist, before this step too; they answer every write themselves now. By our notes that half of `pnpm test:live` has never run on your Mac.

**The real check:** 24 of 24, against our own gateway with its own data folder, on OKX's own bars (the last 100 finished hours equal to OKX's answer). With no save answered, a line, a template, a flag, a coin taken off the list and a Text still being typed were all kept after the tab closed. With the gateway stopped the browser asked; staying, the line was saved a second after the gateway was back. A swipe stayed over all seven surfaces.

**The full checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean (766 files) |
| Unit tests | All passed: core 673, indicators 78, Pine 458, chart 1,015, gateway 642 (77 live ones skipped, as always), web 637 |
| Browser tests but the timing ones | 596 of 613 passed. The 17 others fail in the cloud on `main` too: 13 visual baselines and 4 font checks, which are the Mac's own. The extended-hours test, the eighteenth until now, passes (SPEC §11, item 495) |
| Drawing speed tests, one at a time | All 19 passed, in 3.4 min |
| Perf tests | Not run: they time the drawing on a real GPU, and the cloud has only SwiftShader, which does a GPU's work in software |
| Visual tests' pictures | Ten of 13 the same as `main`'s to the pixel; the other three differ as `main`'s own runs do (SPEC §9). No baseline changes |

**Provisional, or not solved** (SPEC §11, items 540 to 545): when the browser asks; a whole browser quit by force while something else holds all six connections still loses the last change; Safari's guard and ⌘Q haven't been tried on a Mac.

**Still to do on the Mac:** after merging and pulling `main`, restart `pnpm dev` and reload. Then `pnpm verify`, and by hand:
- in Safari, and in the browser you use: two fingers swept to the right over the Chart settings, the top bar and the watchlist. The app stays;
- a line drawn, then ⌘Q at once; open the app again: the line is there;
- the gateway stopped (`pnpm dev` ended), a line drawn, the tab closed: the browser asks first.

No visual baseline changes by this step.

## 2bd. The logarithmic price scale (D7f, 26 December)

**Merged on 26 December** as pull request #57 (https://github.com/iamdebasis/TradingNERD/pull/57); `main` is at `b03ea8b`.

**Asked:** D7f was researched and planned after pull request #56 merged, and its question answered "YES BUILD THIS CAREFULLY AS ALWAYS AND THEN CERATE THE PR.", which covers the build, the tests, the docs, the commit, the push and the pull request. The branch moved forward to `main`'s `8c3f25c`, with no force. It's the last of D7's six steps.

**What was researched** (SPEC §4.50): TradingView's Help Center pages on the price scale, its menu, Autoscale, the Fib tools and alerts on a logarithmic scale, with their images measured to the pixel; its Charting Library's docs; its blog and one of its ideas; 15 of its users' published charts, whose printed levels give the formula to the last decimal; five videos' stills. Then each point still unknown was searched again on its own, in four languages. Lightweight Charts' own logarithmic mode was tried first on six price series outside the repository, which showed two faults in it that ours works round.

**What's built:**

| Part | What it does |
|---|---|
| The gear | In the corner under the price scale, always there. Its menu: Reset price scale ⌥R (while Auto is off), Auto (fits data to screen), Regular, Logarithmic ⌥L. A right-click on the scale opens it too |
| A and L | Over the scale's foot while the pointer is on it: auto-scale and Logarithmic, each on or off |
| The logarithmic scale | The symbol's candles, the indicators over them and the drawings on it; the same change in percent is as high anywhere. An indicator's own pane stays regular |
| The gestures | The wheel over the scale, dragging, Zoom In and Zoom Out keep the price under the pointer, as on a regular scale |
| "Fib levels based on log scale" | Works now, on the Fib retracement and the Trend-based fib extension, on a logarithmic scale |
| Alerts on those levels | At the price the level is drawn at, and following when the scale or the option changes |

**Kept:** the choice in this browser, for every symbol. No gateway or protocol change: it stays 35. No new data and nothing new leaves the computer.

**Tests:**
- unit tests: 41 more (chart 36, web 5), the levels checked against the numbers TradingView's published charts print;
- browser tests: `log-scale.spec.ts`, 10 tests, with the gear, A and L, the menu and its arrow checked in device pixels;
- faults planted in scratch copies, each put back: 29 against the unit tests and 36 against the browser tests. Four got past the browser tests at first, and each has a check of its own since. Two showed code that did nothing, which was taken out. The rest were caught (SPEC §9).

**The real check:** 34 checks of 34, on OKX's own bars (BTCUSDT at 1h and 1D, DOGE and PEPE), by the app and a gateway of my own. Every candle is where the formula puts it; the Fib levels, their labels and an alert on one are at the same price, with the option on and off; the drag, the wheel, Zoom In and Out, Reset, the switch with auto-scale off, another symbol and a reload all as they should be; two older Fib drawings read unchanged. No page error, and no request beyond 127.0.0.1. OKX's live stream can't be reached from the cloud, so a candle moving live on a logarithmic scale is for the Mac to see.

**The full checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean (753 files) |
| Unit tests | All passed: core 669, indicators 78, Pine 458, chart 1,015, gateway 637 (77 live ones skipped, as always), web 605 |
| Browser tests but the timing ones | 571 of 589 passed. The 18 others fail in the cloud on `main` too: 13 visual baselines and 4 font checks, which are the Mac's own, and the extended-hours test (SPEC §11, item 495) |
| Drawing speed tests, one at a time | 19 of 19 |
| Perf tests | Not run: they time the drawing on a real GPU, and the cloud has only SwiftShader, which does a GPU's work in software |
| Visual tests' pictures | The chart page's and the crosshair's differ from `main`'s by the gear and nothing else: both baselines were waiting to be renewed already. The watchlist's flags vary from run to run on `main` too; the other ten are the same to the pixel |

**Provisional** (SPEC §11, items 525 to 535 and 539), each with what would settle it. The main ones: A and L's colors, and the lit scale and corner, in the dark theme; the browser's own tooltips; Logarithmic kept from one symbol to the next.

**Left for later,** each on its own YES (items 536 to 538): the menu's other rows (Lock price to bar ratio, Scale price chart only, Invert scale, Percent, Indexed to 100, Move scale to left, Labels, Lines, Plus button, More settings…); a logarithmic scale on an indicator's own pane; and trend lines' alerts following the line as it's seen on a logarithmic scale, which TradingView's own don't promise either.

**Still to do on the Mac:** after merging and pulling `main`, reload the page (the protocol hasn't changed since D7e's 35; restart `pnpm dev` if it's still running from before D7e). Then `pnpm verify`, the speed tests on their own (§9, step 2.4), and beside TradingView on the same symbol:
- the gear and its menu, and a right-click on the scale;
- A and L with the pointer on the scale;
- Logarithmic on the same bars: the candles' heights and the numbers on the scale;
- a Fib retracement with "Fib levels based on log scale" on, between the same two points: each level's price;
- the wheel over the scale, a drag up and down, Zoom In and Zoom Out;
- the RSI's pane, still regular.

The chart page's and the crosshair's visual baselines change by the gear; both were waiting to be renewed already (§9, step 2.2). Your screenshots would settle the most from two things: your TradingView's price scale in the dark theme with the pointer on it, A and L showing, and the same with its menu open.

## 2bc. The Gann box, squares and fan (D7e, 26 December)

**Merged on 26 December** as pull request #56 (https://github.com/iamdebasis/TradingNERD/pull/56); `main` is at `8c3f25c`.

**Asked:** D7e was researched and planned after pull request #55 merged, and its question answered "YES GO AHEAD AND BUILD IT CAREFULLY AS ALWAYS AND CREATE PR", which covers the build, the commit, the push and the pull request. The branch moved forward to `main`'s `7c26d2e`, with no force.

**What was researched** (SPEC §4.49): TradingView's Help Center page of each tool and its images, measured to the pixel; its Charting Library's defaults and shortcuts; its blog; 61 of its users' published charts and 18 videos' stills; guides. Then each point still unknown was searched again on its own. Three guides, on sites you chose not to allow, weren't read.

**What's built,** the Gann section of the "Gann and Fibonacci tools" menu, under Fibonacci, two clicks each:

| Tool | What it draws |
|---|---|
| Gann box | Seven price levels and seven time levels between its two corners, the bands between them, and each level's number on all four sides. Angles, off at first, draws every corner's lines to the levels away from it. A handle at each corner |
| Gann square fixed | A square five units a side on the screen, whatever the scale, a unit as long as its two points are apart: levels, fans and round arcs |
| Gann square | The same between two corners of any shape, with its price range, its ratio and its bars at three of its corners |
| Gann fan | Nine rays, 1/8 to 8/1, 1/1 through its second point, with their bands and names |

- **The Gann square's ratio:** kept with Shift on one of its points; typed in its settings, it moves the second point's price.
- **Settings as TradingView's,** row by row, and the floating toolbars. Reverse on all but the fan, as on TradingView.
- **Everything the Fib tools have:** templates, favorites, undo, Clone, Copy, Lock, Hide, Visual order, the Object tree, and one line removed with ⌘ and the Eraser or the wheel's click, a square's fans and arcs too.
- **A click on a box's or a square's background takes it,** as two videos of TradingView show; a fan's doesn't.
- **No alerts:** no TradingView page or picture shows one on a Gann tool.

**Kept:** by the gateway as every drawing. The protocol goes to 35, for the settings only these four have; every older drawing reads unchanged. Nothing new leaves the computer.

**Tests:**
- unit tests: 63 more (core 9, chart 50, web 4), the shapes checked against the sizes measured on TradingView's images;
- browser tests: `gann.spec.ts`, 19 tests, four of them reading the pixels at 2×, and its speed test; two changed in `fib.spec.ts`, for the menu's two sections, 673 px tall as TradingView's, and for the new icons;
- faults planted in scratch copies, each put back: 78 against the unit tests, all caught in the end, and 41 against the browser tests, 37 caught there in the end and the other 4 by the unit tests. Three got past the unit tests at first and four past the browser tests; each has a check of its own since (SPEC §9).

**The real check:** an older file written by `main`'s own code, then the four drawn on OKX's live BTCUSDT bars (1,000 at 1h), by the app and a gateway of my own: 32 checks, all good. The lines, arcs and rays are where a separate script puts them; the square's corners say −2438.2, 90.3033410 and 27, right for its points; Shift keeps its ratio, a typed one moves its price; the fixed square stays square as the price scale is squeezed; all four are the same after a reload and still there at 4h. The older drawings read unchanged. No page error, and no request beyond 127.0.0.1.

**The full checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean (746 files) |
| Unit tests | All passed: core 669, indicators 78, Pine 458, chart 979, gateway 637 (77 live ones skipped, as always), web 600 |
| Browser tests but the timing ones | 560 of 579 passed. 18 of the 19 others fail in the cloud on `main` too: the 13 visual baselines, which are the Mac's own, 4 font checks and the extended-hours test (SPEC §11, item 495). The nineteenth, `fib.spec.ts`'s test of the menu, still expected it without the Gann section; corrected, and it and all of that file and `gann.spec.ts` passed again (33 tests) |
| Drawing speed tests, one at a time | 18 of 19. The new one passed, and in five more runs. The Fib circles' had a task of 116 ms, its limit being 100, as it does here now and then (SPEC §11, item 510); the Mac's GPU will tell |
| Perf tests | Not run: they time the drawing on a real GPU, and the cloud has only SwiftShader, which does a GPU's work in software |
| Visual tests' pictures | 11 of 13 the same as `main`'s to the pixel; the two others, of the watchlist, vary from run to run on `main` too. No visual baseline changes |

**Provisional** (SPEC §11, items 511 to 524), each with what would settle it. The main ones: how a square looks with Reverse on; the Gann square's own floating toolbar; the bands when a level between them is off; which point a typed ratio moves; the color of what a square's corners say.

**Left out** (items 512 and 523): a Gann box's "fixed increments" with Shift, as no source says how big they are; and resetting a Gann square moving its second point so it looks square, which only a TradingView post of 2017 mentions.

**Not in this step:** the logarithmic price scale (D7f). Parked on your word, to be picked up later: the browser's swipe back over a dialog (SPEC §11, item 495), and selecting the candles or an indicator on the chart (items 486 and 487).

**Still to do on the Mac:** after merging and pulling `main`, restart `pnpm dev` (the protocol is 35) and reload the page. Then `pnpm verify`, the speed tests on their own (§9, step 2.4), and beside TradingView on the same bars:
- each of the four drawn on the same two points: their lines, arcs and bands, and every number and name;
- a box's corners dragged, its Angles on, and a box drawn with Shift;
- a fixed square before and after squeezing the price scale;
- a square's point dragged with Shift, then a ratio typed;
- Reverse on the box and both squares;
- each one's settings to the last row, and its floating toolbar.

Your screenshots would settle the most from three things: a Gann square and a Gann square fixed with Reverse on; a Gann box drawn with Shift held, its Coordinates tab open; and a Gann square selected with its floating toolbar.

## 2bb. The Fib circles, spiral, speed resistance arcs and wedge (D7d, 26 December)

**Merged on 26 December** as pull request #55 (https://github.com/iamdebasis/TradingNERD/pull/55); `main` is at `7c26d2e`.

**Asked:** after pull request #54 merged, you parked the two small steps proposed after it and asked for D7d. It was researched and planned, and its question answered "YES BUILD CAREFULLY as always AND CREATE PR", which covers the build, the commit, the push and the pull request. The branch moved forward to `main`'s `629ac62`, with no force.

**What was researched** (SPEC §4.48): TradingView's Help Center page of each tool and its images, measured to the pixel; two of its blog posts; its Charting Library's defaults; its users' published charts and videos' stills; guides in English, Korean and Japanese. Then each point still unknown was searched again on its own, in seven languages. Your own screenshot of the menu is no longer in this session, so the four new icons were matched to TradingView's Help Center images.

**What's built,** the last four of TradingView's Fibonacci tools, in its menu's order:

| Tool | Clicks | What it draws |
|---|---|---|
| Fib circles | 2 | Rings round the middle of the two points; level 1's touches the four sides of their box. Shift makes them perfectly round |
| Fib spiral | 2 | From its centre, through the second point one whole turn round, growing by the Fibonacci numbers; a ray through both points. Clockwise, or the other way with Counterclockwise |
| Fib speed resistance arcs | 2 | Half circles round the first point, opening towards the second, up or down, level 1's through it. Full circles adds the other half |
| Fib wedge | 3 | Its apex, its first side, then its second side's direction, always as long; an arc between them for each level |

- **Levels:** eleven on the circles, arcs and wedge, each with its checkbox, number, color, thickness and style; bands at 20%; a 12 px number beside each. The spiral has none.
- **Everything the other Fib tools have:** the settings dialog as TradingView's, the floating toolbar, templates, favorites, undo, Clone, Copy, Lock, Hide, Visual order, the Object tree, and one level removed with ⌘ and the Eraser or the wheel's click.
- **No alerts,** as on TradingView, which has them on the retracement and the extension alone.

**Kept:** by the gateway as every drawing. The protocol goes to 34, for the arcs' Full circles and the spiral's Counterclockwise; every older drawing reads unchanged. Nothing new leaves the computer.

**Tests:**
- unit tests: 74 more (core 7, chart 65, web 2), the shapes checked against the sizes measured on TradingView's images;
- browser tests: `fib-round.spec.ts`, 18 tests, some reading the pixels at 2×, and its speed test; two changed in `fib.spec.ts` for the menu's eleven rows and the new icons;
- faults planted in scratch copies, each put back: 66 against the unit tests and 26 against the browser tests, every one caught in the end. Five got past the unit tests at first and one past the browser tests; each has a check of its own since (SPEC §9).

**The real check:** 26 checks of 26, on OKX's own bars (BTCUSDT at 1h) with our own gateway, no keys: older drawings read as they were; each of the four placed from the menu by clicks and measured against its formula; Shift, Full circles, Counterclockwise, a drag, undo and one level removed; the price scale squeezed; a reload, 4h and another symbol; removed again; no page error and no request beyond this computer (SPEC §9). TradingView's own screen beside ours is the Mac's check.

**The full checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean (739 files) |
| Unit tests | All passed: core 660, indicators 78, Pine 458, chart 929, gateway 637 (77 live ones skipped, as always), web 596 |
| Browser tests but the timing ones | 542 of 560 passed. The 18 others fail in the cloud on `main` too: 13 visual baselines and 4 font checks (the Mac's own), and the extended-hours test (SPEC §11, item 495) |
| Drawing speed tests, one at a time | 16 of 18 passed. D7d's circles took 122 ms in their longest task and D7c's fan 129 ms, for less than 100: the cloud draws in software, and the fan does the same on `main`. The circles passed in two of five runs. Not settled until the Mac runs them (SPEC §11, items 483 and 510) |
| Perf tests | Not run: they time the drawing on a real GPU, and the cloud has only SwiftShader, which does a GPU's work in software |
| Visual tests' pictures | 12 of 13 the same to the pixel as `main`'s. The thirteenth, a watchlist row under the mouse, varies from run to run on `main` too (a fade), and four of five runs here match one of `main`'s exactly. No baseline changes |

**Provisional** (SPEC §11, items 496 to 508), each with what would settle it. The main ones: how Full circles looks, as no picture of it was found anywhere; the circles' and the arcs' floating toolbars; Use one color taking the trend line too, and being in the arcs' dialog at all; what a wedge shows between its clicks; the order of the last rows in the circles' dialog.

**Not in this step:** the four Gann tools (D7e) and the logarithmic price scale (D7f). Parked on your word, to be picked up later: the browser's swipe back over a dialog (SPEC §11, item 495), and selecting the candles or an indicator on the chart (items 486 and 487).

**Still to do on the Mac:** after merging and pulling `main`, restart `pnpm dev` (the protocol is 34) and reload the page. Then `pnpm verify`, the speed tests on their own (§9, step 2.4), and beside TradingView on the same bars:
- each of the four drawn on the same two or three points: the rings, arcs, sides and curve, and their numbers;
- the circles with Shift, and a handle dragged with Shift;
- the arcs towards a point under the first, then with Full circles;
- the wedge: what shows after each click; then the price scale squeezed;
- each one's settings to the last row, and its floating toolbar.

Your screenshots would settle the most from three things: the arcs with Full circles on; the foot of the circles' and the arcs' Style tabs; and the circles and the arcs selected with their floating toolbars.

## 2ba. The paint order, part 2: moving the candles and the indicators (26 December)

**Merged on 26 December** as pull request #54 (https://github.com/iamdebasis/TradingNERD/pull/54); `main` is at `629ac62`.

**Asked:** the paint order's first part (§2az) let drawings move among the candles and the indicators, but not the candles and the indicators themselves (SPEC §11, item 482). It was researched and planned, and its question answered "Yes, build and open PR", which covers the build, the commit, the push and the pull request. The branch moved forward to `main`'s `c6e73d8`, with no force.

**What was researched** (SPEC §4.47): the main unknown was whether TradingView's main symbol has Visual order at all, and what its menu holds. Its Help Center's image of October 2025 shows that menu whole, and its GIFs of the same month show an indicator's, and the symbol's row dragged below an average's in the Object tree. Then each point still unknown was searched again on its own, in English, Chinese, Japanese and Russian; five have no source, and are ours (below).

**What's built:**

| Part | As TradingView's |
|---|---|
| The symbol's menu | Add alert on it…, Visual order ›, Hide, Settings… |
| An indicator's menu | Visual order ›, Source code… (a script's), Hide, Remove, Object Tree…, Settings… |
| Where they open | The new "…" beside the title and at the end of an indicator's row; a right-click on the name; a right-click on the candles or on the indicator's line in the chart; a right-click on their rows in the Object tree |
| Visual order | Bring to front, Send to back, Bring forward, Send backward; a move that does nothing greyed out |
| Object tree | The symbol's and the indicators' rows dragged up and down; above or below a group, never inside one |
| The title | A box round it with the "…" under the pointer, over the values after it |

**Kept:** the order is kept in this browser with the indicators, one for every symbol. Each move is one undo step. No gateway or protocol change (it stays 33), and nothing new leaves the computer.

**Tests:**
- unit tests: 39 more (core 18, chart 1, web 20);
- browser tests: 6 more in `paintOrder.spec.ts`, which read the pixels at 2× after each move, open each menu from each place, drag the rows, and check the price axis, a line that crosses another pane, and the title's box against TradingView's measures; the Object tree's menu test changed for the indicator's new item;
- faults planted in scratch copies, each put back: 51 against the unit tests and 29 against the browser tests. At first 40 of the 51 were caught; one of the 11 others was a line that did nothing (made simpler), and the rest have tests since: now 50 of 51, the last (the app's own link between the two stores) caught by the browser tests. In the browser, 27 of 29 were caught, one of them only once its test looked at the right button. The other two changed nothing a user could see: asking for the series before the drawing on a right-click, as the chart names no series while a drawing takes the pointer, and an effect that closed a gone indicator's menu, since taken out.

**The real check:** 33 of 33, on OKX's own bars (BTCUSDT at 1h and 4h, and ETHUSDT), with a gateway of our own on port 5191, an empty data folder and no keys: both menus from each place, each move read by pixels at 2×, undo and redo, a reload, the symbol's row dragged under Volume's, the same order on ETHUSDT and at 4h, a new line in front, Add alert, Hide and Show; no page error, and no request from the page beyond 127.0.0.1. The cloud can't reach Binance's or Bybit's live prices, so its check runs on OKX. TradingView's own screen beside ours is the Mac's check.

**The full checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean (734 files) |
| Unit tests | All passed: core 654, indicators 78, Pine 458, chart 864, gateway 637 (77 live ones skipped, as always), web 594 |
| Browser tests but the timing ones | 523 of 542 passed in the full run. 17 of the 19 others fail in the cloud on `main` too, as always (13 visual baselines, their pictures the same as `main`'s to the pixel, and 4 font checks, with `main`'s numbers). One was a test's selector, which the title's new "…" matched too: corrected, 12 of 12 since. **The last, the extended-hours test, fails on `main` too: a swipe to the left over an open dialog makes the browser go back a page (SPEC §11, item 495)** |
| Drawing speed tests, one at a time | 17 of 17 passed, the fan's with them (SPEC §11, item 483) |
| Perf tests | Not run: they time the drawing on a real GPU, and the cloud has only SwiftShader, which does a GPU's work in software |

**Provisional** (SPEC §11, items 484 to 494), each with what would settle it. The main ones: a move is one undo step, and can't be undone after changing the symbol; the order is the same on every symbol, so the candles stepped past one drawing here may stand past others on another symbol; a new drawing still goes just in front of the frontmost drawing wherever the candles are; the symbol's "Add alert" names no price; where a drawing is over a candle, a right-click opens the drawing's menu.

**Not in this step:** selecting the candles or an indicator on the chart, with TradingView's rings and the blue box on its legend row, and a hovered row's grey box (SPEC §11, items 486 and 487): proposed next, on its own YES, and parked on your word the same day. Move to another pane, Pin to scale, Visibility on intervals and alerts from an indicator's menu come with its later milestones (I2, I3). Then D7d.

**Found by the checks, on `main` too, and not fixed here** (each its own YES): the browser's swipe back (SPEC §11, item 495); and a page load held up for 11 s by look-ups of an exchange that can't be reached, the cause item 475 already names.

**Still to do on the Mac:** after merging and pulling `main`, reload the app (restart `pnpm dev` if it hasn't been since #53). Then, beside TradingView on the same bars:
- the "…" beside the title and on an indicator's row, and a right-click on the candles and on an average's line: the menus and their places;
- the candles sent to the back, stepped forward one at a time, and brought to the front; an average brought over them; each undone;
- in the Object tree, the symbol's row dragged below an average's, and past a group;
- the same order on another symbol and after a reload;
- a new drawing after the candles were sent to the back.

TradingView's own answer to three things would settle most of what's provisional: whether its undo arrow takes back Send to back on the candles; where the candles stand on another symbol after they were stepped behind one drawing; and which price its candles' "Add alert on … at …" names.

## 2az. The paint order: the drawings and indicators behind the candles (25 December)

**Merged on 25 December** as pull request #53 (https://github.com/iamdebasis/TradingNERD/pull/53), `c6e73d8`.

**Asked:** D7c found that TradingView draws its drawings and indicators behind the candles, and ours didn't (§2ay). After pull request #52 merged, the order was researched and planned, and its question answered "YES BUILD AND THEN CREATE THE PR", which covers the build, the commit, the push and the pull request. The branch moved forward to `main`'s `c518517`, with no force.

**What was researched** (SPEC §4.46): TradingView's own words of May 2015 on its support forum, its Help Center, Charting Library and Pine docs; 21 of its Help Center's images, two of its GIFs frame by frame, 45 of its users' published charts and your own two screenshots, all measured to the pixel. One rule fits every one of them: **a new indicator goes to the very back; a new drawing goes just in front of the frontmost drawing, or to the very back when there's none.** Then each point still unknown was searched again on its own, in English and Japanese; three have no source, and are ours (below).

**What's built:**

| Part | As TradingView's |
|---|---|
| The order | One stack on each pane: the candles in front, the drawings and the indicators behind them. A Text's letters, a Table's opaque background and a Price label are behind them too |
| A new drawing | Just in front of the frontmost drawing. A pane's first goes to the very back, behind the indicators already there |
| A new indicator | At the very back, behind the drawings already there |
| The pointer | What it's on is over everything: a drawing, the candles, or a whole indicator. Then what's selected, then the stack. A candle under the pointer covers even a selected drawing |
| Object tree | The front at the top (D3c1 had read it the wrong way round). A drawing can be dropped anywhere on its pane, between two indicators too |
| Visual order | Bring forward and Send backward step past an indicator as past a drawing |
| Scripts | Their boxes, lines, labels and marks behind the candles with them; their tables over everything; one with `behind_chart = false` starts in front |

**What you'll notice on the first start:** every drawing you've made moves behind the candles once, still over the indicators, in the order they had. Those you had sent to the back stay behind the others. One you had brought to the front moves back too, as the old file never said which those were: Visual order, Bring to front, puts it over the candles again. The first indicator in the legend is over the next. What the gateway keeps is changed only when a symbol's drawings are next saved.

**Kept:** protocol 33 (a drawing's place, `z`, in place of `below`); an indicator's place is kept with it in the browser. Nothing new leaves the computer.

**Tests:**
- unit tests: 45 more (core 19, chart 16, web 8, Pine 1, gateway 1), and others changed for the new order;
- browser tests: `paintOrder.spec.ts`, 6 tests that read the pixels at 2× where a candle, an opaque box and thick lines cross, and the Object tree's rows; 15 older ones changed for the new order;
- faults planted in scratch copies, each put back: 107 against the unit tests and 21 against the browser tests. All were caught but one, which changes nothing that's painted (a gap's old bitmaps kept in memory); one of the first is caught by the browser tests alone. Eighteen of the unit tests' faults and two of the browser tests' got past at first: five were lines that did nothing, now taken out, and the others that matter have tests since.

**The real check:** on 25 December our own gateway on 5191, no key, its data folder its own, and the web app, on OKX's own BTCUSDT bars at 1h (1,000 of them), in Chromium at 2×, with a `drawings.json` written by `main`'s own protocol-32 code. All 29 checks passed (SPEC §9), your older drawings' move behind the candles first among them. On its first run one of the 29 failed: the check read a pixel that the crosshair's own dashes were over, so the pointer now stands elsewhere in the box.

**The full checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean (733 files) |
| Unit tests | All passed: core 636, indicators 78, Pine 458, chart 863, gateway 637 (77 live tests skipped), web 574 |
| Browser tests but the timing ones | 519 of 536 passed, the 6 new ones among them. The 17 failures are the known ones, the cloud's own on any branch: the 13 visual baselines (the Mac's pictures) and 4 measures of the Mac's fonts |
| Drawing speed tests, one at a time | 16 of 17 passed. The one that fails, a fan dragged among sixty (its limit 100 ms a task), fails on `main`'s own code on this machine too, every time: 6 runs of 6, its longest task 106 to 166 ms, and here 11 of 11, 106 to 158 ms (SPEC §11, item 483). |
| Perf tests | Not run: they time the drawing on a real GPU, and the cloud has only SwiftShader, which does a GPU's work in software |
| The visual tests' pictures, before and after | Each is the same to the pixel as in at least one of two runs made before this step: against either run 12 of the 13 are identical, and the thirteenth differs by 6 px (the watchlist's flags) or by 124 px (a row's hover, still fading in). No baseline changes. |

**The Mac's two `pnpm verify` runs of 25 December,** which you sent with #52's merge:

| | Before #52 (D7b) | After it (D7c) |
|---|---|---|
| Typecheck, lint, unit tests | All passed | All passed: core 617, indicators 78, Pine 457, chart 847, gateway 636 (77 skipped), web 566 |
| Browser tests | 510 passed, 6 failed, 21 didn't run | 524 passed, 6 failed, 22 didn't run |

- **The 6 are the known ones, the same in both:** four visual baselines that wait to be renewed on the Mac (the chart page, the crosshair, the interval menu, the Gestures popup) and the typing field's two at 10 px (SPEC §11, item 354).
- **D7c's 14 new tests all passed there.**
- **The 22 that didn't run are the speed and perf tests:** they run only when every other browser test passes. They still haven't run on the Mac: §9, item 4 has the command that runs them alone.

**Provisional** (SPEC §11, items 476 to 481), each with what would settle it. The main ones: a new indicator at the very back is measured, not stated; an indicator stands behind every drawing made before it on whatever symbol; with the pointer on both a candle and a drawing behind it, the drawing takes it; a Note's box is behind the candles, which no image shows either way.

**Not in this step, next on its own YES:** moving the candles and the indicators themselves, by Visual order on their menus and by dragging their rows in the Object tree (SPEC §11, item 482). Then D7d.

**Still to do on the Mac:** after merging and pulling `main`, restart `pnpm dev` (protocol 33) and reload the app. Then, beside TradingView on the same bars:
- your charts with drawings: the candles over them, the drawings over the averages and the Volume, as on yours;
- the pointer on a drawing, then on a candle, with a drawing selected;
- the pointer where a trend line passes behind a candle's body: which of the two TradingView picks;
- the Object tree: a drawing dragged between two indicators, and Bring forward and Send backward step by step;
- an indicator added to a chart that already has drawings, then the same on another symbol.

A screenshot of TradingView's Object tree right after adding an indicator to a chart with drawings, and one of a Note with candles across its box, would settle most of what's provisional.

## 2ay. The Fib time zone, speed resistance fan, Trend-based fib time and Pitchfan, D7c (25 December)

**Asked:** after D7b merged, D7c was researched and planned, and its question, "Shall I build D7c now…?", answered "YES GO AHEAD AND BUILD IT CAREFULLY AS ALWAYS". The branch moved forward to `main`'s `7f7316c`, with no force.

**What was researched** (SPEC §4.45): TradingView's Help Center page and images of each tool, its page on a fan reversed, its blog's list of the tools Shift holds to 45°, the Charting Library's defaults, its users' published charts, and the public stills of six videos, measured to the pixel. Then each point still unknown on its own. Two were missed by that second search and found only while building: whether a time tool's lines cross the indicator panes under it (they don't), and whether a time zone's levels fall on whole bars (they do). Both were answered by a published chart before their code was called done. What no source shows is provisional, below.

**What's built:**

| Part | As TradingView's |
|---|---|
| Fib time zone | Two clicks: 0 at the first, 1 at the second, then 2, 3, 5, 8, 13, 21, 34, 55 and 89 times as far, lines down the whole pane |
| Trend-based fib time | Three clicks: a trend, then where its levels start; bands between them |
| Fib speed resistance fan | Two clicks, a box: price and time levels, their rays on to the pane's edge, the bands, the grid, labels on four sides, Reverse; Shift holds 45° |
| Pitchfan | Three clicks, as a pitchfork, its levels fanned out from the first point |
| While placing | The levels follow the pointer between the clicks |
| On whole bars | Every time level is on the nearest bar, as measured |
| Painted in its order | On the fan and the Pitchfan a band tints half of the ray before it, as in TradingView's pixels |
| Menu, icons, dialogs, floating toolbars | The four rows and icons of your screenshot; each dialog's rows as its Help Center's images; the line style on the time zone's and the fan's toolbars alone; no alert on any |
| As every drawing | Handles, moving, templates, copy, lock, hide, the Object tree, favorites, undo; one level removed with ⌘ and the Eraser or the wheel's click |

**Also changed:** a level's number goes up to 1,000 on every Fib tool and pitchfork, so a time zone can take 144 to 987; and the gateway takes template saves of up to 4 MiB. With its web server's 1 MiB, a full set of 200 Fib retracement templates with long level texts (1.52 MB) would have been refused since D7a.

**Kept:** protocol 32 (the fan's time levels, its labels' sides and its grid, in every style); every older drawing and template reads unchanged. Nothing new leaves the computer.

**Tests:**
- unit tests: 66 more (chart 52, core 10, web 4), one of the gateway's widened to every tool's templates;
- browser tests: 14 more and a speed test (`fib-time-fans.spec.ts`), two of `fib.spec.ts`'s brought up to the seven rows and icons. They place each tool and check its bars and prices, its dialog row by row, and its bands, lines and labels in device px at 2×;
- faults planted in scratch copies, each put back: 96 against the unit tests and 35 against the browser tests. Nine got past the unit tests at first: eight have a check of their own since, and the ninth changes nothing (a second guard behind the one that does the work). One got past the browser tests, and tracing it showed two of my new tests' titles promising more than they checked (hiding a drawing; a tool's next drawing taking its last look): both now check it.

**The real check:** on 25 December my own gateway on 5191, its data folder empty, no key, with OKX's BTCUSDT at 1h (1,000 bars), in Chromium at 2×. All 22 checks passed, each level's place worked out apart from the app:

| Checked | Found |
|---|---|
| Time zone, its points 7 bars apart | Eleven levels, each on point 1's bar + its number × 7; three of them past the last bar |
| Trend-based time, a trend of 13 bars | Levels 0, 5, 8, 13, 18, 21, 26, 31, 34 and 39 bars from point 3 (unrounded, 0.382 is 4.97) |
| Fan of 21 bars | Fourteen rays through each level on the box's far sides, to the thousandth of a pixel; time levels 21, 16, 13, 11, 8, 5 and 0 bars from point 1; with Reverse 0, 5, 8, 11, 13, 16 and 21 |
| Pitchfan | Its median and four rays through their shares of points 2 to 3, to the thousandth |
| Moved by a level, then undone | Three bars, then back |
| Settings | A level set to 144, a Background, Reverse, all kept |
| Ctrl and the wheel's click | One level gone, the drawing and the others kept |
| Reload, then 4h | All four the same; on 4h the levels on whole 4h bars |
| Removed | From the chart, and from the gateway |

No page error, and no request left 127.0.0.1. OKX's live stream can't be reached from the cloud, so the last bar stood still.

**What the check also showed, not D7c's:** the last removal reached the gateway 16.6 s late. The watchlist's look-ups of Binance and Bybit symbols, which the cloud can't reach, held the browser's connections, and the save waited behind them. Closed in that time, the page lost the change (tried apart, on a Fib retracement). It has been so since the first drawing tools, for every one of them, and needs exchanges that don't answer (SPEC §11, item 475).

**The full checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean (728 files) |
| Unit tests | All passed: core 617, indicators 78, Pine 457, chart 847, gateway 636 (77 live tests skipped), web 566 |
| Browser tests but the timing ones | 513 of 530 passed, the fourteen new ones among them. The 17 failures are the known ones, the cloud's own on any branch: the 13 visual baselines (the Mac's pictures) and 4 measures of the Mac's fonts |
| Drawing speed tests, one at a time | All 17 passed, the new one among them: a fan dragged among sixty of the four, no task over 100 ms |
| Perf tests | Not run: they time the drawing on a real GPU, and the cloud has only SwiftShader, which does a GPU's work in software |
| The visual tests' pictures, before and after | Unchanged: a run of this branch is the same as pull request #51's to the pixel in all 13. Between runs of the same code, up to 140 pixels differ in the watchlist's and one in the logo prompt's (fades). No visual baseline changes |

**Provisional** (SPEC §11, items 463 to 472), each with what would settle it. The main ones: a time tool drawn from right to left goes on to the left; the Trend-based fib time's floating toolbar follows a picture of 2022, without the line style; the fan's grid keeps its own color under Use one color; the four dialogs in the dark theme.

**Found, not built, each for its own YES:**
- **TradingView draws new drawings and indicators behind the candles,** and lifts one over them while it's hovered or selected. In its Object tree the top row is the front; D3c1 read it the wrong way round (SPEC §11, item 473). It reaches every tool, so it was a step of its own, built right after this one (§2az).
- TradingView hides the ring of a point while it's dragged; ours keeps it (item 474).
- A drawing's save can wait behind look-ups when exchanges don't answer, and is lost if the page is closed then (item 475, above).

**Still to do on the Mac:** after merging and pulling `main`, restart `pnpm dev` (protocol 32) and reload the app. Then, beside TradingView on the same bars:
- each of the four placed on the same points: its levels' bars and prices, its labels, its bands;
- the fan with Shift, and with Reverse; a time zone drawn from right to left;
- each one's settings, row by row, and its floating toolbar;
- a level removed with ⌘ and the Eraser; the same drawings on another interval.

Your screenshots of a Trend-based fib time selected with its toolbar, a fan after Use one color, a time zone drawn from right to left, and one of these dialogs in the dark theme would settle most of what's provisional.

**Merged on 25 December** as pull request #52 (https://github.com/iamdebasis/TradingNERD/pull/52), at `c518517`.

## 2ax. Alerts on Fib levels, and removing one level, D7b (25 December)

**Asked:** after D7a merged, D7b was researched and planned. You asked whether the deep research was complete with every unknown part searched again. It wasn't, and the second search found two features of TradingView's the first had missed. You then made that second search part of core value 3 (`CLAUDE.md`, `AGENTS.md`; committed as `fff038e`) and answered the plan's question with "Commit and build D7b". No force was needed: the branch had moved forward to `main`'s `183501f`.

**What was researched** (SPEC §4.44): TradingView's blog and video of 27 May 2026 on alerts on Fibonacci drawings, its posts of August 2026 on rectangles and on long and short positions, with their videos, and its Help Center pages on the two tools, on alerts, and on removing one Fib level, with their images. Then each point still open on its own, in seven languages. Two sites were down and two are closed to this network; what no source shows is provisional, below.

**What's built:**

| Part | As TradingView's |
|---|---|
| Alerts on a Fib level | On the Fib retracement and the Trend-based fib extension, from the floating toolbar, the right-click and Object tree menus, and ⌥ A. Crossing, Crossing Up, Crossing Down, Greater Than, Less Than on one level, chosen from those the drawing shows, each with its price |
| Alerts on a zone | Entering, Exiting, Inside and Outside Channel, between an Upper bound and a Lower bound |
| They follow the drawing | Move it, change a level's number or text, or turn on Reverse, and the alert follows. A level's own text is the alert's message |
| The clock mark | Redrawn: the disc is the clock, its hands cut out, its bells outside. On a Fib level it's past the line's end; on a rectangle, outside the top left corner |
| Opening a mark | A double-click opens its alert; hovering describes it. One click selects the drawing |
| The alert dialog | Opened on a drawing, the drawing is in a fixed grey box, always by its tool's name. The trigger says "Once only" |
| The lit alert button | While an alert on the drawing is active, the floating toolbar's alert button is light with a dark clock; a click opens that alert |
| Removing one level | The Eraser with ⌘ (Ctrl) held, or ⌘ (Ctrl) and a click of the mouse wheel, on any of the three Fib tools. Undo brings it back |

**What this corrects of D6b's:** the mark's white clock, its place on a rectangle, its single click, the drawing's drop-down in the dialog, a renamed drawing's own name in the alert's words, and "Only once" in every alert dialog. TradingView's own images and videos of 2026 show each otherwise (SPEC §11, items 417 to 420 and 424).

**Kept:** alerts stay in the browser, as before; no protocol or gateway change. Alerts made before are kept, now named by their drawing's tool. Nothing new leaves the computer.

**Tests:**
- unit tests: 27 more (chart 12, web 15), others changed for the tool's name, the mark's place and press, and "Once only";
- browser tests: 4 more, 1 rewritten. They check the dialog against TradingView's image, the clock mark's shape in device px at 2×, active and stopped, the lit button by its pixels, and one level removed both ways, each undone;
- faults planted in scratch copies, each put back: 69 against the unit tests and 31 against the browser tests, every one caught in the end. Six got past the unit tests at first and two past the browser tests; each has a check of its own since (SPEC §9).

**The real check:** our own gateway on 5191 with an empty data folder, on OKX:BTCUSDT 1h, 1,000 bars, driven as by hand; all 22 checks passed (SPEC §9):
- the dialog's 11 levels, each price within its 0.1 tick of the formula worked out apart; the alert and its mark following a drag and Reverse;
- Less Than 0.382 and Inside Channel, 0.382 to 4.236, each triggered with its message, their mark grey after, 0.236's still in its color;
- one level removed with Ctrl and the wheel's click and one with the Eraser and Ctrl, the first undone; everything the same after a reload; the drawing removed with its three alerts, and undone.

The cloud has no live prices (OKX's stream isn't reachable from it), so those alerts ran on the bars the loader brought. A price crossing a level live is left for the Mac.

**The full checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean (721 files) |
| Unit tests | All passed: core 607, indicators 78, Pine 457, chart 795, gateway 636 (77 live tests skipped), web 562 |
| Browser tests but the timing ones | 516 on 4 workers: 498 passed and 18 failed, in 12.0 min. 17 are the 13 visual tests (their baselines are the Mac's) and the 4 font checks, which always fail in the cloud. The other was `fib.spec.ts`'s toolbar test, whose list was D7a's, without Add alert; brought up to date, it passes |
| The tests changed after that run | Run again with those of the alerts, the levels and the toolbars: passed |
| Drawing speed tests, one at a time | All 16 passed, in 3.5 min |
| Perf tests | Not run: they time the drawing on a real GPU, and the cloud has only SwiftShader, which does a GPU's work in software |
| The visual tests' pictures, before and after | 12 of 13 the same to the pixel; the watchlist row under the mouse differs by a fade's moment, as it does from run to run. No baseline changes |

**Provisional** (SPEC §11, items 452 to 460), each with what would settle it. The main ones: a level hidden after its alert is made keeps the alert, without its mark; a click on the lit button opens the alert; the message says "level 0.5" after "Fib retracement", where TradingView's images cut it off.

**Found, not built, each for its own YES:**
- TradingView writes prices with commas on the axis and in the alert's list, "76,319.67". Ours had them in the watchlist alone (item 461), and has them everywhere since §2bg.
- A double-click on an alert's row in TradingView's Alerts panel opens its Edit. Ours has the row's Edit button alone (item 462).

**Still to do on the Mac:** after merging and pulling `main`, reload the app (nothing in the gateway changed). Then, beside TradingView on the same retracement:
- an alert on 0.5 and one from 0.618 to 0.382: the dialog, the levels' list, the whole message, and the mark's place;
- the drawing moved, a level's number changed, Reverse on: the alert's level each time;
- the mark hovered, clicked and double-clicked; the lit button clicked;
- a level removed with ⌘ and the Eraser, and with ⌘ and the wheel's click, then undone;
- a rectangle's mark and its dialog.

Your screenshots of TradingView's whole message, its mark's description, the lit button's click, and an alert whose level was hidden would settle most of what's provisional.

**Merged on 25 December** as pull request #51 (https://github.com/iamdebasis/TradingNERD/pull/51); `main` is at `7f7316c`.

## 2aw. The Fib retracement, extension and channel, D7a (24 December)

**Asked:** on 24 December, with your screenshot of TradingView's left toolbar and its Gann and Fibonacci menu open: that whole group next, with deep research and a build plan first, for the "EXACT SAME FEATURES". Then a double check that nothing was left unknown. Its question, "Shall I build D7a now?", was answered "YES GO AHEAD AND BUILD IT CAREFULLY AS ALWAYS". The grid's pull request (#49) had merged; the branch moved forward to `main`'s `7eae25e`, with no force. Built on it, then, once the evidence below was handed over, "Yes Commit and CREATE COMPLETE PR FOR THIS" for its commit, push and pull request.

**The plan, in six steps,** each its own YES and pull request (SPEC §8):

| Step | What |
|---|---|
| **D7a: this one** | The group's button and menu; the Fib retracement, Trend-based fib extension and Fib channel; typing on a level |
| D7b | Alerts on the retracement and the extension |
| D7c | Fib time zone, Trend-based fib time, Fib speed resistance fan, Pitchfan |
| D7d | Fib circles, Fib spiral, Fib speed resistance arcs, Fib wedge |
| D7e | Gann box, Gann square fixed, Gann square, Gann fan |
| D7f | A logarithmic price scale, which "Fib levels based on log scale" waits for |

**What was researched** (SPEC §4.43): your screenshot; TradingView's Help Center page for each of the fifteen tools, with its images and GIFs; its blog on text for Fibonacci tools (May 2024) and on alerts on them (May 2026); the Charting Library's pages for all fifteen. The three tools' formulas were checked against the numbers in TradingView's own images, to the cent.

**What's built:**

| Part | As TradingView's |
|---|---|
| The left toolbar | The group's button right after the Trend line tools, holding the tool last chosen; its menu "Fibonacci" with Fib retracement (⌥ F, Alt + F elsewhere), Trend-based fib extension and Fib channel. The menu's size, rows, star and icons are your screenshot's |
| The retracement | Two clicks, or a drag: 0 at the second point, 1 at the first |
| The extension | Three clicks: a trend, then where the levels count from |
| The channel | Three clicks: a line, then its width; its levels parallel to the line |
| The levels | 24 each, eleven on at first, in TradingView's colors, with bands between them at 20%. Each written "0.618 (241.07)" |
| A level's text | On a selected retracement or extension, the level under the pointer shows "+ Add text": click it and type one line of up to 50 characters. Enter, Escape or a click elsewhere ends it |
| Clicks | The lines and labels take a click. A colored band doesn't: the click goes through to the chart |
| Settings | TradingView's rows, in its order: Trend line, Levels line, Extend, the 24 levels, Use one color, Background, Reverse, Prices, Levels (Values or Percents), Labels, Text, Font size, "Fib levels based on log scale". Then Coordinates and Visibility |
| The floating toolbar | Templates, the pencil (one color for every line), the thickness (not on a channel), Settings, Lock, Remove, More. TradingView's Add Alert, on the retracement and the extension, comes with D7b |
| Everything the other drawings have | Templates, favorites, Clone, Copy, Lock, Hide, Visual order, the Object tree, undo and redo, kept per symbol |

**Two changes to every drawing tools' menu on the left toolbar,** both from your screenshots: its pad is 5 px, not 6, and a favorite's star is TradingView's #F2F2F2, not orange (SPEC §11, item 183).

**Greyed out on purpose:** "Fib levels based on log scale", as TradingView's own is on a normal price scale. Ours had no logarithmic scale then; it has since D7f (§2bd).

**Kept:** protocol 31 (a level's text and the Fib tools' settings). Older files read unchanged. Nothing new leaves the computer.

**Tests:**
- unit tests: 70 more (core 12, chart 48, web 10), 11 changed for the new tools, the levels' text and protocol 31;
- `fib.spec.ts`: 13 browser tests and a speed test. One draws the menu against your screenshot, one measures its three icons, one checks the levels' colors, the bands and the dashes in device px at 2×, one lays the typing field over the text the chart draws; `drawings.spec.ts`'s menu test now checks the 790 px of your screenshot of 25 November;
- faults planted in scratch copies, each put back: 59 against the unit tests and 30 against the browser tests, every one caught in the end. Four got past the unit tests at first and one past the browser tests; each has a check of its own since (SPEC §9);
- the speed test: a retracement dragged among sixty Fib drawings, then typed on; no task of 50 ms or more in three runs.

**The real check:** our own gateway on 5191 with an empty data folder, on OKX:BTCUSDT 1h, 1,000 bars, driven as by hand; all 14 checks passed (SPEC §9):

- the retracement's, the extension's and the channel's prices, each within its 0.1 tick of the formula worked out apart: 0.618 between 45,363.3 and 48,437.7 reads 46,537.7;
- a click on a band took nothing; one on a line took the tool; of 62 letters typed on 0.618, the first 50 were kept;
- Reverse and Percents set in the dialog; all three kept by the gateway, the same after a reload, the retracement's prices the same on 4h; then removed.

**The full checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean (721 files) |
| Unit tests | All passed: core 607, indicators 78, Pine 457, chart 783, gateway 636 (77 live tests skipped), web 547 |
| Browser tests but the timing ones | 512 on 4 workers: 495 passed and 17 failed, in 13.2 min. The 17 are the 13 visual tests (their baselines are the Mac's) and the 4 font checks, which always fail in the cloud |
| Drawing speed tests, one at a time | All 16 passed, in 3.3 min |
| Perf tests | Not run: they time the drawing on a real GPU, and the cloud has only SwiftShader, which does a GPU's work in software |
| The visual tests' pictures, before and after | Only the chart page changes, by the left toolbar from the new button down; the other 12 are the same to the pixel |

**Provisional** (SPEC §11, items 433 to 450), each with what would settle it. The main ones: a channel drawn from right to left; a channel's labels when its lines are extended; Enter ending the typing; no 45° with Shift; the dialog's exact sizes in the dark theme, as TradingView's images of it are all light.

**Found, not built, each for its own YES:**
- TradingView shows a small floating toolbar, the grip and Templates, as soon as a tool is chosen, before it's drawn. Ours shows none until the drawing is down, for every tool (item 448).
- TradingView's Fib dashes are 5 and 6 line widths. Our other tools' dashes are 3 and 2, from a third party (item 449).

**Still to do on the Mac:** restart `pnpm dev` (protocol 31); renew the chart page's visual baseline (the new button), then `pnpm verify`; the three tools beside TradingView's on the same points: their prices, bands, labels, settings, typing on a level, a click on a band. For the next steps, no public source shows the floating toolbars of eleven tools (item 451): your screenshots of each selected would settle them; so would a Gann box drawn with Shift, its Coordinates tab open.

**Merged on 24 December** as pull request #50 (https://github.com/iamdebasis/TradingNERD/pull/50); `main` is at `183501f`.

## 2av. The grid see-through (24 December)

**Asked:** "YES CAREFULLY FINISH IT NOW. and complete this step TOTALY then Create the PR.", after you asked what was left of the step and what an ordinary user would miss. The answer was a look detail, not a blocker: where two of TradingView's grid lines cross, a square of one CSS px is 13 levels brighter than the lines, and the pre- and post-market shading shows through the lines. The YES covers the build, the checks, the commit, the push and the pull request. Pull request #48, the flick test, merged first on 24 December (`main` at `6f31778`); the branch moved forward to it, with no force.

**What was found** (SPEC §4.42): TradingView's grid is see-through. In your screenshots 01 and 03 its lines are 28 on the chart's 15, and every crossing seen clean is 41, where the two lines' colour is laid twice. Ours was an opaque #1C1C1C: its crossings stayed at its lines' 28, and the pre- and post-market shading, drawn under the grid, was cut by plain grey lines.

**The change:** one colour, the theme's `grid` (`apps/web/src/theme/tokens.ts`): `bright` at 6%, rgba(242, 242, 242, 0.06). It draws the chart's grid, and a hovered alert's row in the Alerts panel, which stays 28 as before.

**Why that colour.** No source gives TradingView's dark grid colour, so it's fitted, in Chromium at 2× over #0F0F0F (lines / crossings):

| Colour | In software, as the browser tests draw | On the GPU canvas |
|---|---|---|
| #1C1C1C, ours until now | 28 / 28 | 28 / 28 |
| **`bright` at 6%: built** | 28 / 40 | **28 / 41**, as TradingView's |
| A grey of 206 to 219 at 7%, such as 212 | 28 / 41, as TradingView's | 29 / 42 |

`bright` at 6% gives TradingView's numbers on the GPU canvas, and it's at TradingView's own 6%: the Charting Library's light grid is rgba(42, 46, 57, 0.06). The grey at 7% gives them only in software. Which one fits depends on how the browser you view TradingView in draws its canvas, which a screenshot of our chart in it will show (§9).

**Tests:**
- A browser test against your screenshot 01 (`reference.spec.ts`): the grid's lines at 28, in over 20 rows and 20 columns of device px, and every crossing seen clean at one grey: 41 in TradingView's, 40 or 41 in ours. TradingView's: 34 rows and 30 columns, and 954 crossing px seen clean, all 41. Ours: 44 rows and 26 columns, and 972 px, all 40.
- Faults planted in a scratch copy, each put back: #1C1C1C failed it (ours 28); `bright` at 8% failed it (no lines at 28); 212 at 7% passed it, in software, and failed the two unit tests that pin the theme's colours.

**The real check:** our own gateway on 5191 with an empty data folder and the web app's dev server, OKX:BTCUSDT 1h (1,000 bars), in Chromium at 2×, run twice with the same numbers:

| | In software | On the GPU canvas |
|---|---|---|
| The grid's lines | 28 | 28 |
| Its crossings | 40 (658 device px seen clean) | 41 (659) |
| An alert's row under the mouse | 28 on 15 | 28 on 15 |

The usual 22 console errors (`/api/symbols/resolve` answering 502 for the default watchlist's Binance symbols, which this cloud can't reach); no request left 127.0.0.1. Both servers were stopped after.

**The shading under the lines** (the fixtures' AAPL 5m with extended trading hours, at 2×):

| Band | The band | Under a line, before | After |
|---|---|---|---|
| Post-market, blue | (16, 21, 33) | (28, 28, 28), plain grey | (29, 33, 45) |
| Pre-market, orange | (33, 25, 13) | (28, 28, 28), plain grey | (45, 37, 26) |

**The visual baselines:** none change. Rendered before and after in the cloud, 4 of the 13 visual tests differed, in at most 997 device px, and Playwright's comparator at their settings passed all 13; it failed a white block planted as a check.

**The full checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean (717 files) |
| Unit tests | All passed: core 595, indicators 78, Pine 457, chart 735, gateway 636 (77 live tests skipped), web 537 |
| Browser tests but the timing ones | 499 on 4 workers: 482 passed and 17 failed, in 10.2 min. The 17 are the 13 visual tests (their baselines are the Mac's) and the 4 font checks, which always fail in the cloud. The new test passed, in 3.1 s |
| Drawing speed tests, one at a time | All 15 passed, in 3.0 min |
| Perf tests | Not run: they time the drawing on a real GPU, and the cloud has only SwiftShader, which does a GPU's work in software |

**Provisional** (SPEC §11, item 387): the colour itself, fitted to your screenshots, and that the browser you view TradingView in draws its canvas on the GPU.

**Still to do on the Mac:** `pnpm verify` as usual: the new test should pass there at 40, as the Mac's browser tests draw in software too (SPEC §4.42). Then a screenshot of our chart at 2× in the browser you view TradingView in, to be measured: its crossings should be 41 (§9).

## 2au. The flick test on a paused clock (24 December)

**Asked:** "Build the flick fix", after pull request #47 opened: the YES to build the fix §2at found and left for its own YES (SPEC §11, item 432). Then "MERGED YES CONTINUS": #47 merged on 24 December (`main` at `7027a3c`, its tree the branch's own), and the YES to commit this step on the branch, moved forward to `main` with no force, so it gets a pull request of its own. Its push and its pull request wait for their own YES. No product change: one browser test and the docs.

**The cause, read in the code:** Lightweight Charts 5.2.1 records each move of a drag at the page's `performance.now()`. At the release it starts the glide only if the last move came 50 ms or less before. The test sent its moves and its release from the test's process on real time, so a busy machine could hold the release past 50 ms (§2at).

**The page's clock:** the fixtures already pin it at `NOW` for every test (`page.clock.setFixedTime`). That fakes `Date`, `performance`, the timers, the frames and each event's `timeStamp`, but keeps them running on real time. Read in Playwright 1.64.1's own code:

| Call | What it does |
|---|---|
| `setFixedTime(NOW)`, in the fixtures | The date fixed at NOW; the timers, the frames and `performance.now()` faked, running on real time |
| `pauseAt(NOW)` | Stops the clock there, the date unchanged: nothing runs until the test runs it |
| `runFor(ms)` | Moves the clock on by that much, firing the timers and frames due |
| `install()` | Sets the date to today's and doesn't pause, so it wasn't used |

**The fix (`apps/web/tests/e2e/gestures.spec.ts`):** once the chart is open, the test pauses the clock at NOW. It runs it 16 ms before each of its six moves of 40 px and before the release, then 32 ms to draw the release and 400 ms for the glide. It no longer calls `settle()` after the release: that waits for two frames, which a paused clock never gives.

**Measured outside the repository,** with a scratch copy of the test that records when each move and the release reach the page:

| Run | Glides |
|---|---|
| Idle, 3 runs: the moves 16 ms apart, the release 16 ms after the last, by the page's clock | All, 88.1 bars each |
| A real wait of 100 ms planted before the release (3 runs), then of 300 ms (3) | All, the gaps the same |
| The 4 CPUs kept busy, 12 runs: each gesture took 656 to 945 ms of real time, about 490 idle | All, 88.1 to 89.7 bars, the gaps the same |
| A release 50 ms after the last move (2 runs) | Both |
| A release 51 ms after the last move (2 runs) | Neither |

On the real clock the old test never glided with 45 ms or more added before the release (§2at); idle, it glided 39 to 65 bars, its moves 13 to 59 ms apart.

**Faults,** planted in the scratch copy, each failing it in both of two runs with the cloud's failure ("Expected: < 981.33", "Received: 982.33": no glide at all):
- a release 60 ms after the last move;
- moves 250 ms apart, the release still 16 ms after the last (0.16 px/ms, under the 0.2 that starts a glide);
- the chart's mouse glide off (`kineticScroll.mouse` in `packages/chart/src/ChartController.ts`), put back after, git showing no change.

**The repo's test:**

| Check | Result |
|---|---|
| `gestures.spec.ts` in full, three times over | 57 of 57 passed |
| The flick test 20 times, on one worker | 20 passed |
| The same on 4 workers, with the 4 CPUs kept busy (a load average of 9.3) | 20 passed |
| With the chart's mouse glide planted off | Failed both runs |

**The full checks in the cloud,** on this branch:

| Check | Result |
|---|---|
| Typecheck, lint | Clean (717 files) |
| Unit tests | All passed: core 595, indicators 78, Pine 457, chart 735, gateway 636 (77 live tests skipped), web 537 |
| Browser tests but the timing ones, 498 on 4 workers | 481 passed, 17 failed, in 10.1 min. The 17 are the ones that always fail in the cloud: the 13 visual tests (their baselines are the Mac's) and the 4 checks of the platform's fonts. The flick test passed, in 3.5 s |
| Drawing speed tests | Not run: the step changes none of them |
| Perf tests | Not run: they draw on the GPU, which the cloud lacks |

No product change, so there's nothing new to check in the running app.

**Still to do on the Mac:** nothing of its own. The next `pnpm verify` runs it there.

## 2at. The timing tests one after another, and two pixel tests checked once (24 December)

**Asked:** Version history's diff and the pixel test's minute merged as pull request #46 on 24 December ("MERGED"; `main` at `261db12`). With the Mac's `git pull` and `pnpm verify` after it came "build everything whats left for THIS fix. then creste the PR. no need to wait for my YES in this case": the YES for this step, its commit, its push and its pull request. THIS fix is the one proposed after #46: the speed tests waiting for the perf tests, the two pixel tests §2as left checking their pixels once (SPEC §11, item 430), and the docs, with §2as's wrong line corrected. The branch moved forward to `main` at `261db12` without a force push. No product file changes: the browser tests' config and two browser tests do (SPEC §3, §9; §11, items 430 and 431).

**The Mac's run of 24 December, after #46:**

| Check | Result |
|---|---|
| Typecheck, lint | Clean (717 files) |
| Unit tests | Passed: core 595, indicators 78, Pine 457, chart 735, web 537, and the gateway's (the paste doesn't show its totals, but the browser tests run only once every unit test passes) |
| Browser tests | 518 on 5 workers in 6.1 min: 492 passed, 6 failed, 20 didn't run: the 5 perf tests and the 15 drawing speed tests |

| The 6 failures | Why |
|---|---|
| The chart page (5,222 px differ), the crosshair (its image 104 device px narrower), the interval menu (1,819 px), the Gestures popup (140 px) | The four visual baselines still to renew (§2z), as on 23 December |
| The typing field at 10 px, on a horizontal line and along a sloped one | The field's text ends at 117 and 115 device px, the canvas's at 120 and 118: the same 3 px (SPEC §11, item 354) |

#46's fixes held: the script menu's test passed (6.5 s), as did Version history's two new tests (5.2 and 5.4 s), and the Image's picture test took 5.3 s, where it took a minute. The two pixel tests §2as left took 12.2 s (the Notes') and 5.9 s (the Image's grey box).

**What §2as had wrong:** it said that, with those two tests failing, "the speed and perf tests should run after the others". They don't. Both projects wait for the `chromium` project, which holds every other browser test, and Playwright runs a project only once the projects it waits for pass ("List of projects that need to run before any test in this project runs", its `TestProject.dependencies`). So while any browser test fails, the 20 timing tests don't run. The perf tests last ran in a `pnpm verify` on 10 November, before they drew on the GPU (§2k): on 18 November one test failed, and every run since has had a failure or stopped before the browser tests. The speed tests, a project since D4b (§2ac), have never run on the Mac.

**Found while checking it:** whenever both projects ran, they ran side by side, a speed test beside a perf test. Each waited only for `chromium`, and Playwright runs projects that wait for the same one at once; a project's `workers: 1` keeps only its own tests to one at a time. Measured in the cloud with Playwright 1.64.1, outside the repository:

| Check | Result |
|---|---|
| Two projects, each waiting only for the same one | Both started at once |
| One project waiting for another | One after the other |
| A failure planted in the first of a chain | The rest "did not run" |
| The repo's own projects (their names, waits and workers, read from its config), with three 1 s stand-in tests in each timing project, on `main`'s config | 4 pairs of a perf test and a speed test overlapped |
| The same, with the speed tests waiting for the perf tests | None overlapped: perf from 0 to 3.0 s, speed from 3.5 to 6.5 s |
| A failure planted in a perf stand-in | The 3 speed stand-ins "did not run" |
| `--project=perf --project=speed --no-deps` | Side by side again (3 pairs overlapped) |
| The same with `--workers=1` | One at a time (none overlapped) |

No result on record came from the two side by side, as far as the records show: on the Mac neither project has run since the speed tests came (§2ac), and the cloud's records run the speed tests on their own (SPEC §9).

**The fix (`apps/web/playwright.config.ts`):** the speed project waits for the perf project, which waits for `chromium` as before. So after every other browser test, the perf tests run, then the speed tests, each one at a time, as SPEC §11, item 243, and §2k meant. The perf tests go first so that their own place doesn't change; only the speed project's wait moves. Either way round, one project failing leaves the other unrun: a failing perf test now leaves the speed tests unrun, as any other failing test already left both.

**The two pixel tests:** each gathers the pixels that fail and checks once for each thing it checks, its message counting them and naming the first ten, as the Image's picture test does since §2as. Alone on one worker in the cloud, three runs each:

| Test | `expect`s | Times | With the repo's own trace setting |
|---|---|---|---|
| The Notes' "draws a Note’s and a Price note’s line and dot under the candles, their box and label over them" (`notes.spec.ts`) | 7,033 → 25 | 6.2, 6.0, 6.0 s → 3.5, 3.5, 3.7 s | 7.4, 6.9, 6.4 s → 4.3, 4.2, 4.2 s |
| The Image's "shows a grey box for a picture the gateway no longer has, and lets go of pictures no drawing shows" (`images.spec.ts`) | 3,491 → 28 | 4.9, 4.6, 4.4 s → 3.7, 3.5, 3.7 s | 6.0, 5.9, 5.5 s → 4.3, 4.1, 4.2 s |

The repo's config keeps the trace of a failed test (`trace: 'retain-on-failure'`), so it records one for every test; the cloud's runs had traces off. With them on, each test took 0.5 to 1.3 s more, gathered or not. In the cloud an `expect` cost about 0.26 ms in the grey-box test's 3,500, 0.36 ms in the Notes' 7,000 and 0.62 ms in the picture test's 21,000 (§2as): the more a test has, the more each costs. The Mac's picture test paid about 2.6 ms each; why the Mac's cost more isn't known (SPEC §11, item 430).

Faults planted in the product, each run and then put back, git showing no change left:

| Fault | `main`'s test | Gathered |
|---|---|---|
| A Note's line drawn over the candles too, its dot kept under | "n: a candle over its line" | "n: 58 of 145 device px of candles on its line not over it, the first ten" |
| A note's box drawn under the candles | "n: a candle over its box" | "n: 813 of 3360 device px of its box showing a candle, the first ten" |
| The missing picture's box at 40%, not 20% | "edge at 9,9" | "176 of 176 device px on its edge, at 68% off, the first ten" |
| Its edges not put on whole device px | "edge at 9,9" | "176 of 176 device px on its edge, at 68% off, the first ten" |
| An Image drawn over the candles | "candle at 23,9" | "1920 of 1920 device px of a candle over it, as without it off, the first ten" |

**Checked in the cloud, on 24 December:**

| Check | Result |
|---|---|
| Typecheck, lint | Clean (717 files) |
| Unit tests | core 595, indicators 78, Pine 457, chart 735, gateway 636 (77 live tests skipped), web 537 |
| The browser tests but the timing ones, 498 on 4 workers | 480 passed and 18 failed, in 9.9 min: the 13 visual tests, whose baselines are the Mac's, and the 4 checks of the platform's fonts that fail in the cloud, as in #46's run the same day (§2as); and the flick test, below |
| The two pixel tests in that run | The Notes' 6.4 s (10.6 s in #46's run), the grey box's 5.6 s (6.9 s) |
| `expect`s in that run | 9,967 in its 498 tests, from 20,479 in #46's; no test makes more than 424 |
| The 15 drawing speed tests, one at a time, after it | All passed, in 3.0 min, the Table's typing test among them (SPEC §11, item 370) |

The perf tests weren't run here: they draw on the GPU (§2k), and the cloud has none. The two projects' order was measured on stand-ins (above).

**Found in that run, older than this step:** `gestures.spec.ts`'s "a quick flick keeps gliding after release" failed, the chart's range the same 400 ms after the release as at it (982.33 both, where it asks for at least 1 bar more). It's a known cloud flake: it failed in the cloud on 7 November ("the 1 px flick", SPEC §9), and §8 lists it among the known flaky tests, its cause not found. It passed in the 29 full cloud runs whose logs are kept, from 25 November to #46's run the same day, and no run on the Mac on record has failed it. Lightweight Charts 5.2.1 starts the glide only if the button comes up within 50 ms of the drag's last recorded position (`KineticAnimation`, its `MaxStartDelay`), at 0.2 px/ms or more, reading `performance.now()` as each event arrives. The test sends six moves of 40 px and the release as separate input events from the test's process, so how far apart they reach the page depends on how loaded the machine is. Measured outside the repository, with the same gesture and a delay added before the release:

| Run | Release after the last move | Glides |
|---|---|---|
| Idle, no delay (3 runs) | 10 to 20 ms | All |
| Idle, 30 ms added (3) | 40 to 44 ms | All |
| Idle, 45, 55, 70 or 100 ms added (3 each) | 56 to 113 ms | None |
| The 4 CPUs kept busy, no delay (12) | 12 to 45 ms, twice within 7 ms of the limit | All |

In the busy runs the moves still came at 0.42 px/ms or more, twice the speed needed, so a release more than 50 ms after the last move is the likely cause; the failed run's own gaps weren't recorded. It's a test reading the real clock with a margin, against the rule in AGENTS.md. This step doesn't touch it, so it's left for its own YES: the test would drive the gesture on Playwright's fake clock (`page.clock`, which fakes `performance` and `requestAnimationFrame`), so the release comes a set time after the last move on any machine (SPEC §11, item 432). Built the same day: §2au.

**Still to do on the Mac:** once this is merged and pulled: the four visual baselines renewed, looking at each (§9, item 2); the font probe's output (SPEC §11, item 354); then `pnpm verify`. It should pass but for the two typing-field tests at 10 px, so, as on 24 December, the 20 timing tests won't run. Run them on their own after it, one at a time, in `apps/web`: `pnpm exec playwright test --project=perf --project=speed --no-deps --workers=1` (§9, item 4), and send the output: the perf tests' "Renderer:" line and budgets, and what each speed test gives. The rest is §9's list.

## 2as. Version history's diff and the pixel test's minute (24 December)

**Asked:** the picture test merged as pull request #45 on 23 December ("Merged. check below"; `main` at `4cfd7b6`), with the Mac's `pnpm verify` after it. The plan's question, "Shall I move claude/keen-allen-7wubfe forward to main and build these, with no commit yet: the Version history fix, two new Version history tests in pine.spec.ts, the images test checking its pixels once, and the docs in SPEC, HANDOVER, AGENTS and ARCHITECTURE?", got "Build the two fixes". The branch moved forward to `main` at `4cfd7b6` without a force push. One product file changes, `VersionHistoryDialog.tsx`; two tests are new and one checks its pixels once (SPEC §3, §9; §11, items 429 and 430). Nothing is committed.

**The Mac's run of 23 December, after #45:**

| Check | Result |
|---|---|
| Typecheck, lint | Clean |
| Unit tests | All passed: core 595, indicators 78, Pine 457, chart 735, gateway 636 (77 skipped), web 537 |
| Browser tests | 516 on 5 workers in 6.8 min: 489 passed, 7 failed, 20 didn't run (the speed and perf tests wait for the others) |

| The 7 failures | Why |
|---|---|
| The chart page (5,222 px differ), the crosshair (its image 104 device px narrower), the interval menu (1,819 px), the Gestures popup (140 px) | The four visual baselines still to renew (§2z): the drawings toolbar, 52 px, and the looks added since |
| The typing field at 10 px, on a horizontal line and along a sloped one | The field's text ends at 117 and 115 device px, the canvas's at 120 and 118: the same 3 px as on 14 December (§2am; SPEC §11, item 354) |
| The script menu's test (`pine.spec.ts`) | A page error from Version history, "no diff result available": fixed here |

The Image's picture test passed, but took 1.0 min, the run's slowest: fixed here too.

**Version history's page error:** Version history shows two versions side by side in Monaco's diff editor. When it closed, or another version was picked, it disposed the two documents. The view model Monaco makes for documents given to `setModel({ original, modified })` is never disposed (Monaco 0.57.0), so a diff still waiting on Monaco's editor worker wasn't cancelled. When the worker answered with nothing, Monaco threw "no diff result available", and nothing handled it. The test passed in the cloud 6 times in 6, where the worker answers before the dialog closes. Why the Mac's answered later wasn't measured; likely, five test workers at once, and an editor worker started afresh when a script is opened.

**The fix:** the dialog makes the view model itself (`createViewModel`), gives it to the editor, and disposes it before its documents, when another version is picked and when the dialog closes. Disposing it cancels its diff, and Monaco then lets the diff go quietly. Nothing changes on the screen. Two browser tests hold the worker's answers, so the diff waits every time, on any machine.

**The pixel test:** the Image's picture test checked about 21,000 device pixels one by one, with 21,341 `expect`s (counted on `main`), and Playwright records each `expect` as a step. It now gathers the pixels that fail and checks once, its message counting them and naming the first ten. AGENTS.md and ARCHITECTURE.md gain that rule.

**Checked in the cloud:**

| Check | Result |
|---|---|
| The two new tests on `main`'s dialog (10 repeats each, 4 workers) | 20 of 20 fail: `["no diff result available"]` |
| The same with the fix | 20 of 20 pass |
| `pine.spec.ts` and `pine-logs.spec.ts` with the fix | 25 of 25 |
| The pixel test alone, 3 runs | 16.1, 16.3, 16.5 s before; 3.0, 3.1, 3.2 s after (23 `expect`s, not 21,341) |
| The pixel test with its Transparency ignored | Fails: "312 of 312 device px not half blue, the first ten" |
| The pixel test with a checkerboard in the picture's place | Fails: "11510 of 20384 device px not blue, the first ten" |
| The browser suite without the perf tests (4 workers, 10.3 min) | 481 of 498 pass. The 17 failures: the 13 visual tests (the Mac's baselines) and the 4 known font checks, with the same numbers as before. Without the visual tests, 481 of 485 |
| Every browser test's `expect`s, counted | 20,479 in 498 tests. Two others still check pixels one at a time: the Notes' line-and-dot test (7,033; 12.9 s on the Mac) and the Image's grey-box test (3,492; 5.1 s). Left as they are: each needs its own YES (SPEC §11, item 430; both gathered since, §2at) |
| A real check: our own gateway on 5191, an empty data folder, OKX:BTCUSDT 1m, Chromium at 2× | "My RSI" with three versions: each diff right, Inline, Add version to chart. Then 20 closes and 20 moves: no console message, no page error. `main`'s dialog gave none either: the cloud's worker answers in time, so only the tests' held worker shows the race. Both runs: 22 console errors from `/api/symbols/resolve` answering 502 for the default watchlist's Binance symbols, as this cloud can't reach Binance |
| Typecheck, lint, the unit tests | Clean (717 files); core 595, indicators 78, Pine 457, chart 735, gateway 636 (77 live ones skipped) and web 537 passed |

**The typing field at 10 px:** the font probe's third version went to you on 24 December. It adds a measure of the font cache that page text shares with canvas text at twice its size at 2× (its section G), with four settings that might mend it (SPEC §11, item 354). A cause a third-party source reports, not confirmed on the Mac: Chromium issue 489579956 (Pretext's notes), Chrome on a Mac picking different SF Pro optical sizes for page and canvas text at some sizes.

**Still to do on the Mac:** once this is merged and pulled, the four visual baselines renewed, looking at each (§9, item 2); the probe's output; then `pnpm verify`. It should pass but for the two typing-field tests at 10 px. (Until §2at, this said that the speed and perf tests would then run after the others. They don't: they run only when every other browser test passes, so while those two fail they don't run, as on 24 December; §9, item 4, runs them on their own.) The rest is §9's list.

## 2ar. The picture test on a Mac's disk (23 December)

**Asked:** D6b merged as pull request #44 on 23 December ("MERGED"; `main` at `8fad660`). Then you sent the Mac's `pnpm verify`, which had stopped at one gateway test. The plan's question, "Shall I move claude/keen-allen-7wubfe forward to main's 8fad660 without a force push, change that one name in apps/gateway/test/images.test.ts, and update SPEC (§3, §8, §9, a new item 428), HANDOVER (with pull request 44's merge and its out-of-date lines), AGENTS and ARCHITECTURE, with no commit until you say YES?", got "Build the test fix" the same day. The branch moved forward to `main` at `8fad660` without a force push. One test's name changes, and no product code (SPEC §3, §9; §11, item 428). Nothing is committed.

**The Mac's run of 23 December:**

| Check | Result |
|---|---|
| Typecheck, lint | Clean (717 files) |
| Unit tests: core, indicators, Pine, chart | 595, 78, 457 and 735 passed |
| Unit tests: the gateway | 635 passed, 77 skipped and 1 failed: `images.test.ts`, "leaves files it didn’t write alone, and removes a half-written one after an hour" |
| Unit tests: the web app | Cut short by the gateway's failure (`pnpm -r` stops the others); the 45 files done had passed |
| Browser tests | Not run: `verify` stops at the first failure |

**The cause:** a Mac's disk ignores case by default, and keeps the case a name was made with: Apple's File System Guide says APFS "is available in case-sensitive and case-insensitive variants on macOS, with case-insensitive being the default". The test writes stray files beside its picture, to show the clean-up leaves alone what it didn't write. One was the picture's own name in capitals. On the Mac, that was the picture itself, written over, so the folder held 7 names, not 8: "expected [ …(7) ] to deeply equal [ …(8) ]", the missing one `00012CCE…0ADE.png`. On Linux, where D5d2 was built, they're two files. The app was never affected: the store writes and takes only lower-case names.

**The fix:** the stray name in capitals is another picture's (`ABAB…AB.png`), which no disk takes for this picture's file, with a comment saying why. AGENTS.md and ARCHITECTURE.md gain the rule: a test that writes files never gives two of them names that differ only by case. SPEC §8's rows for D3c1, D3c2, D3c3 and D4a now say they were merged (#26, #27, #29 and #30), which they had never said; D6b's says #44.

**Checked in the cloud:**

| Check | Result |
|---|---|
| The old test on a disk that ignores case (a FUSE layer written for this, outside the repository, under `TMPDIR`) | Fails with the Mac's message and the same missing name |
| The whole gateway suite there, before the fix | 1 failed, 635 passed, 77 skipped: the Mac's totals |
| The new test, there and on Linux's own disk | 20 of 20 on each |
| The new test, with the store's name rule made to ignore case | Fails on both disks, at `unused.json`'s list: it still guards the rule |
| The whole gateway suite there, after the fix | 636 passed, 77 skipped |
| Every unit suite, with the time zone and locale away from UTC | All passed |
| Tracked paths that differ from another only by case | None of 2,497 |
| A real check: our own gateway on 5191, its data on that disk, no keys, the exchanges pointed at a closed port | A picture uploaded is read back whole by its name, and refused in capitals (404); after a restart, the clean-up records only the picture and leaves a stray name in capitals alone |
| Typecheck, lint, the unit tests | Clean (717 files); core 595, indicators 78, Pine 457, chart 735, gateway 636 (77 live ones skipped) and web 537 passed |
| Browser tests | Not run in the cloud (AGENTS.md, "Commands"); nothing in the change reaches the browser |

**Still to do on the Mac:** once this is merged and pulled, `pnpm verify` in full: the web unit tests and the browser tests that the run of 23 December didn't reach. They can run now, on their own, before the merge: `pnpm --filter @tradingnerd/web test`, then `pnpm test:e2e`. The rest is §9's list.

## 2aq. Drawing tools, D6b: alerts on drawings (23 December)

**Asked:** D6a merged as pull request #43 on 23 December ("MERGED"; `main` at `14eb1a8`), and you asked what to check locally for it. Then "Plan D6b" (23 December). The plan's question, "Shall I build D6b as planned above (alerts on the trendline, ray, extended line, horizontal line, horizontal ray, vertical line, parallel channel and rectangle, opened from the floating toolbar's Add Alert, the right-click menu, ⌥A and the Object tree, following their drawing, with the clock mark on the chart) on claude/keen-allen-7wubfe, moved forward to main at 14eb1a8 first, with no commit until you say YES to one?", got "YES GO AHEAD AND BUILD IT CAREFULLY AS ALWAYS" the same day. The branch was already at `14eb1a8`, so nothing needed moving. Nothing is committed.

**What it does** (SPEC §5.27):

| Part | What you see |
|---|---|
| Which drawings | The trend line, ray, extended line, horizontal line, horizontal ray, vertical line, parallel channel and rectangle, drawn on the price pane: the tools whose own Help Center pages have an Alert section |
| Four ways in | The floating toolbar's Add Alert (a clock with a plus), between Settings and Lock; "Add alert on trendline…" with ⌥A, first in the right-click menu, the ⋯ menu and the Object tree's row menu, with a line after it; ⌥A with one of them selected alone; and the Create alert dialog, whose condition gets a third drop-down, Value or one of the chart's drawings (shown only while the chart has one) |
| Its conditions | A line: Crossing, Crossing Up, Crossing Down, Greater Than and Less Than. A channel: Entering, Exiting, Inside and Outside channel. A rectangle: those four, and Greater Than (above its top) and Less Than (below its bottom). A vertical line: Crossing alone, shown fixed, with no Trigger row; it triggers once, at its time, by the clock |
| Its triggers | Only once, Once per bar, Once per bar close and Once per minute. Once per bar close checks the bar that closed, as the next opens, so a wick across the line triggers nothing |
| How it measures | Each price against the drawing at its own bar, a sloped line on past both its points, the closed hours left out as the chart draws it; a channel's two lines; a rectangle's bottom and top at any time. Inside and Outside are strict |
| It follows its drawing | An edit, once it ends, gives the alert the drawing's new points and name; an active alert starts afresh, a stopped one stays stopped. Removed on the chart, a drawing's alerts go with it and undo brings them back; removed from another symbol by Manage layout drawings, they go for good. A load never removes one |
| The clock mark | A disc 12 px across in the drawing's color with a white clock, grey (#787B86) once all its alerts have stopped. 17 px above the middle of the part of a line that shows (below it near the pane's top), above a channel's higher line or a rectangle's top, 17 px left of a vertical line halfway down. A click opens its alert's Edit, over the drawing under it, which stays unselected. None while the drawings are hidden |
| The dialog and the panel | The message follows the condition ("XRPUSDT, 1D Crossing trendline") until you type in it. Edit shows the drawing fixed, its operator still yours to change. The Alerts panel's rows name the drawing, and its empty text names drawings too |
| Kept | In the browser, as the price alerts are; no gateway or protocol change (protocol 30) |

**Measured** (SPEC §4.41, §7.8):

| What | TradingView's | Ours |
|---|---|---|
| The clock mark | A disc about 11.5 px across, 14 px tall with its two bells, its centre 16.5 px left of a vertical line, near the pane's middle (its Help Center image, October 2025, at 2×) | 12 px, 17 px left, halfway down |
| The mark's color | The "same color as the drawing"; it "becomes gray" when its alert isn't active (an older copy of How to set up alerts) | The line color without its alpha; #787B86 once stopped |
| Add Alert on the toolbar | Between Settings and Lock, on the rectangle's toolbar (its image of 7 November 2025, at 1.5×) | The same place, on all eight tools. The icon fitted to that image stroke by stroke: drawn by Chromium at 1.5×, it differs from it by 0.94 gray levels a device px; the one first drawn by eye differed by 25.9 |
| Inside and Outside | For a channel from 100,000 to 105,000: Inside at 100,000.01 and 104,999.99, Outside at 99,999.99 and 105,000.01 (Learn how to configure alerts) | The same |
| The menus' item | "Add alert on Fib retracement…" with ⌥ A, first, then a line (its blog, May 2026); "Add alert on trendline…" first in the Object tree's menu (its image of October 2026) | "Add alert on trendline…", "…on rectangle…" and the rest, with ⌥A, first, then a line |

**Decided while building, each for a reason** (SPEC §3):

| Decision | Why |
|---|---|
| The eight tools, and no others yet | Their own pages have an Alert section; the info line's, trend angle's, cross line's, flat top/bottom's, disjoint channel's and rotated rectangle's have none. The Fib retracement, the long and short positions and the Anchored VWAP take alerts on TradingView, but weren't drawn here yet (the retracement came with D7a, §2aw; its alerts are D7b) |
| A sloped line goes on past its points | TradingView's image of a trend line's alert sets Crossing on a line that ended about 7 months before the last bar (item 406) |
| A single click on the mark opens its alert, not the plan's double-click | A double-click on a drawing already opens its settings, and a first click would select the drawing under the mark; the mark takes its press over it (item 420) |
| The mark off the middle of the part of a line that shows, not the plan's "past the right end" | A horizontal line's, an extended line's and a ray's right end is the pane's edge or beyond, so a mark there would be off the pane (item 419) |
| Several alerts on one drawing share one mark, which opens the first active one | One clock per drawing; an active alert is the likelier one to edit (item 421) |
| The conditions in sentence case: "Entering rectangle", not the plan's "Entering Rectangle" | The 2026 dialog writes them so (item 409) |
| The ⋯ menu has "Add alert on …" too | It is the right-click menu, since D3a (item 426) |
| Undo brings a removed drawing's alerts back | A drawing brought back should have its alerts; they're held while the chart shows its symbol (item 412) |
| A vertical line already behind never triggers | Its time has passed; "Once the line is crossed, the alert will trigger" (item 411) |

**Provisional** (SPEC §11, items 406 to 427): a sloped line past its points (406); a rectangle outside its sides (407); a channel's bounds (408); the conditions' words (409); the price measured and the first price (410); the vertical line (411); undo bringing alerts back (412); a stopped alert left stopped by an edit (413); a load never removing one (414, ours); a line standing on end (415, ours); a reach beyond 100,000 bars (416, ours); the dialog's list of drawings (417); the mark's look (418), place (419), click (420) and several alerts (421); the Add Alert icon (422, fitted); a hidden drawing (423); a renamed drawing's menu item (424); alerts only while the app is open (425, ours: TradingView runs them on its servers); the ⋯ menu (426); a press on a mark with a tool (427, ours). Item 294 is settled by D6b, and item 192's "Add alert…" with it; the rest of 192 (an indicator's and the symbol's menus) stays provisional.

**Found and fixed while building:**
- the plan's mark just past a line's right end would have been off the pane for a horizontal line, an extended line and a ray; it sits off the middle of the part that shows;
- the plan's double-click on the mark would have selected the drawing under it first; a single click opens the alert;
- the Add Alert icon, first drawn by eye, differed from TradingView's by 25.9 gray levels a device px; it was fitted to its image (0.94), with a pixel test at 2×;
- sixteen mutants survived the first tests (each listed in SPEC §9); each is caught by a test added for it;
- the real check found that two alerts triggered by one update kept only the first in the browser's storage. The second's pop-up showed, but after a reload it was active again, to trigger a second time, and its log entry was gone. The alert store saved a change after telling its listeners; the runner, told at once, triggered the second alert inside the first one's change, and the first's save, made after, put back the older state. On `main` nothing triggered inside another change (price alerts each trigger from their own stream, alert scripts from their workers), so D6b's drawing alerts were the first to meet it. The store now saves before it tells (`alertStore.ts`), with three tests that failed without it.

**Checks (cloud):**
- typecheck clean; lint failed once on Biome's layout of one chain in `ChartController.ts`, a format change only, then passed (717 files);
- the unit tests pass, run with nothing else: core 595, chart 735 (20 more), web 537 (67 more), gateway 636 (77 live ones skipped), Pine 457, indicators 78;
- mutation checks, each rule broken once: 94. 92 caught, 18 of them only once a test was added (2 of the store's 5, after the real check: a trigger's log entry and its Only once status not saved, which all 534 earlier web tests let through); one equivalent (Crossing's own guard for a first price, which was then taken out); one survives (the bells at 45° rather than 47.6°, a quarter of a pixel at most, below what the 2× test can tell);
- the browser suite without its visual and performance tests, before the icon was redrawn: 478 of 482 pass. The 4 failures are the known font and pixel checks, with the same numbers as before (50.21875 for 51, 128.71875 for 129.5, 35.75 for under 1.5, 252.0625 for 252). After the icon, the six specs it and D6b touch: 84 of 84. After the store's fix, the nine specs that touch alerts: 121 of 121;
- the fifteen drawing speed tests, one at a time: 15 of 15 pass, twice. D6b's own logged no task of 50 ms or more in three runs, and one of 50 ms in the fourth (its limit is 100), a run in which tests D6b doesn't touch logged up to 78 ms, where D6a's run logged none. To tell D6b from a busier machine, two of those tests ran three times each on `main`'s code and on the branch's, in turn: the brushes' long tasks summed 53 to 311 ms a run on `main` and 126 to 253 on the branch, the Image's 532 to 1,480 on `main` and 628 to 1,043 on the branch, so the machine was busier, and D6b adds nothing measurable without alerts (its marks return at once when there are none). The longest single task was the Image's, 94 ms once on the branch, 77 on `main`; that test took 100 ms once in the cloud before, on `main` (SPEC §11, item 388);
- the visual baselines: none change. The visual tests show no selected drawing, drawings' menu, alert or Alerts panel;
- a real check on 23 December, against our own gateway on 5191 (protocol 30) with an empty data folder and the web app's dev server, on OKX:BTCUSDT 1m (1,000 bars), in Chromium at 2×, driven as by hand. The cloud has no live prices (OKX's stream, `ws.okx.com`, isn't reachable from it), so the alerts ran on the bars their loader brought; a price crossing a line live is left for the Mac:
  - a trend line's Add Alert, between Settings and Lock: the dialog with Crossing and Trendline, the five conditions, the four triggers and "BTCUSDT, 1 Crossing trendline"; its mark 17.00 px off the line's middle, its blue and white exact to the pixel. ⌥A with the line selected opened Create on it, and a click on its mark opened Edit with the line left unselected;
  - a rectangle's right-click menu: "Add alert on rectangle…" with Alt + A first; its six conditions; Inside rectangle triggered on its first price, 8,966 ms after it was made, and its mark went grey (#787B86). Dragged 3 bars, its alert took the new points; deleted, its alert and mark went; undo brought all three back, still triggered;
  - a vertical line 31 s ahead: Crossing fixed, no Trigger row, its mark left of it halfway down; it triggered by the clock 1 ms after its time, logged once, its pop-up within 99 ms;
  - the first price past a line's second point, on two lines crossing the price: before the fix, the bug above (B's Less Than shown but kept active, with no log entry); after it, A's Greater Than and B's Less Than triggered and were logged once each (9,892 and 9,894 ms), B's Greater Than stayed active, and after a reload and 30 s nothing changed and no pop-up came;
  - no request left 127.0.0.1; the only errors were the 502s for the default watchlist's Binance symbols (the cloud's proxy refuses `api.binance.com`); both servers stopped after.

**On the Mac, after merging:** no protocol change, so `pnpm dev` needs no restart; reload the page. Then `pnpm verify`: no visual baseline changes, and it should pass but for the two 10 px tests, until their fix (§2am). Then the hand checks in §9: an alert on each of the eight beside TradingView's, its conditions and triggers; one triggered by a price crossing a sloped line; the mark's place and look beside TradingView's on a line, a channel, a rectangle and a vertical line; the drawing moved, removed and brought back with ⌘Z; and the screenshots SPEC §11 asks for (items 406 to 427).

## 2ap. Drawing tools, D6a: the measurers, Measure, Zoom in and Zoom out (23 December)

**Asked:** D5d2 merged as pull request #42 on 23 December ("MERGED"; `main` at `f010cfa`). You asked what D6 holds, feature by feature, then "Research and plan D6" (23 December). The plan split it in two: D6a, measuring, and D6b, alerts on drawings, on its own YES. Its question, "Shall I build D6a as planned above (the measuring group with its three ranges, Measure, Zoom in and Zoom out, protocol 30, with tests and docs) on claude/keen-allen-7wubfe, moved forward to main first, with no commit until you say YES to one?", was answered "YES GO AHEAD AND BUILD IT CAREFULLY AS ALWAYS" (23 December). The branch was moved forward to `f010cfa` (`main`'s merge of #42) with no force. Built on it for its own pull request; not committed.

**What it does** (SPEC §5.27):

| Part | What you see |
|---|---|
| The left toolbar | The Forecasting and measurement tools group after the Trend line tools, its button the measurer last chosen (the Price range at first), its menu one section, "Measurers", each with its icon and star. After the Icons group, between separators, the ruler (Measure) and the magnifier (Zoom In); Zoom Out beside them after a zoom |
| The three ranges | Placed by two clicks or a press and drag. A Price range measures prices, a Date range time, a Date and price range both: a box #2962FF at 15% with 2 px lines at its ends, and a middle line each way it measures, with an open arrow at the second point's side. A Price range and a Date and price range are over the candles; a Date range is under them, its label too |
| Their label | 10 px past the second point, centred on the points' middle: over the box on a rise, under it on a fall, on its other side where it doesn't fit. A row for each Stats tick: "−3,040.00 (−61.31%) −304,000", "52 bars, 364d", "Vol 3.58 T". Worked out from the chart's bars each time it's drawn, so on another interval they're that interval's. #2E2E2E with white text in the dark theme |
| Their settings and toolbar | Style: Line, Border (the Date and price range's), Background, Extend (left and right on a Price range, top and bottom on a Date range), then Stats (each tool's own ticks), Label and Label background; then Text, Coordinates and Visibility. The floating toolbar: Templates, Line color, Background color, Text color, Line thickness, Settings, Lock, Remove and More, with no line style. Templates, Clone, Copy, Lock, Hide, the Object tree and favorites work as for every drawing |
| Measure | Shift + click on the chart, or the ruler then a click: its end follows the pointer, and a second click or the end of a drag sets it. The blue at 20% (a fall in TradingView's red), its label the blue with white text and every stat; its ends' prices and times on the axes. The legends hide while it shows, and the ruler is lit while it measures. The next press takes it away and goes on as it would; Escape, and a right-click while it's made, let it go. It's never kept or undone |
| Zoom In and Zoom Out | The magnifier, then an area chosen as Measure's is: its bars fill the pane from edge to edge, and its prices from top to bottom when it's at least 3 px tall, auto-scale off. Zoom Out then shows, each click a step back. Another interval or symbol, or Alt+R, forgets them |
| Kept | Protocol 30: every style's Extend top and bottom, Border, Label background and the Volume stat; older files read unchanged |

**Measured** (SPEC §4.40, §7.8):

| What | TradingView's | Ours |
|---|---|---|
| A range's box and lines | #2962FF at 15%, lines 2 px (its Help Center's images of August 2026, ETHUSDT 1W, light) | The same |
| A range's label | White, black 12 px text, rows 20 px apart, padded about 8.8 px across and 6.4 down, 10 px past the second point | The same sizes; #2E2E2E with white text in the dark theme (item 390) |
| Its words | "−3,040.00 (−61.31%) −304,000", "52 bars, 364d", "1 bars, 1d", "Vol 3.58 T" | The same: a true minus, "1 bars", a narrow space before the unit |
| The volume | Both end bars counted, in its Measure GIF (January 2025, AAPL 1D): "0 bars" 53.42 M, "1 bars" 159.6 M | The same (item 401) |
| Measure | The blue at 20%; its label the blue, 9 px round its rows; arrows on middle lines 53 px long, none on 44 | The same; arrows from 50 px (item 393); a fall's label exactly [242, 54, 69] at 2× |
| The ruler while measuring | Its icon (41, 98, 254) on the toolbar's unchanged background | rgb(41, 98, 255) on the button's own background |
| The left toolbar | Icons to Measure 47 px, Measure to Zoom in 36, Zoom in to the magnet 48, centre to centre | 51, 38 and 51, as your screenshot of 25 November measures (a button every 38 px, each separator 25.5 px from the buttons either side). TradingView's image is drawn about 5% smaller: 36 px a button, so its 47 and 48 are 49.6 and 50.7 at your screenshot's scale |

**Decided while building, each for a reason** (SPEC §3):

| Decision | Why |
|---|---|
| A measurer is two points; its numbers are worked out from them and the bars each time it's drawn, never kept | The bars between two times differ from one interval to another, and the volume changes as the live bar trades |
| The look of TradingView's images of August 2026, not the Charting Library's defaults | The images are newer, and contradict the library's transparency 60 and #585858 label |
| A new Date range under the candles, its label too | Two candles' wicks cross its label in TradingView's image, and its box doesn't tint them; the other two images' boxes do (item 400) |
| Measure is never a drawing; the next press takes it away and goes on as it would | TradingView's Masterclass: "To remove a measurement, simply click on the chart". Shift keeps its other uses: on a drawing it drags along an axis, and with Ctrl/⌘ it draws the selecting box |
| The ruler and the magnifier each for one use | The GIF shows the ruler dark again once the measurement is set; the magnifier's is ours (item 397) |
| Zoom in's area edge to edge, its prices only when it was dragged 3 px tall | No source shows how far it fills; a click or a flat line has no prices to fill with (item 391) |

**Provisional** (SPEC §11, items 389 to 404): a fall's red in Measure (389); the label in the dark theme (390); Zoom in's box and its area (391); Zoom out's steps (392); the arrows' lengths (393); where a label goes when it doesn't fit (394); a range drawn back in time (395); the legends while measuring (396); the ruler's and magnifier's one use (397); the right-click (398); the lit buttons in the dark theme (399); the Date range under the candles (400); the volume's ends on other charts (401); Measure on an indicator's pane and with no volume (402); the icons (403); the Extend checkboxes' names (404).

**Found and fixed while building:**
- a new Date range was over the candles, though SPEC §5.27 and TradingView's image put it under them, label and all. Found while writing the browser tests; `newDrawing` now starts it under them, and core's test and two browser tests (its layer, and its label's pixels with a candle across it) fail without it.
- the volume of a range seen on another interval. Found in the real check: a Date and price range drawn on OKX:BTCUSDT 1h, seen on 4h, has its first point at 13:00, inside the 4h bar of 12:00. The first rule counted the bars whose open lies between the points, so it dropped that bar but kept the later point's: 9 bars, Vol 12.14 K. Each end now counts the bar it's in, by the points' logical indexes: 10 bars, Vol 13.16 K, as the bars' own volumes add up. Two new unit tests fail without the fix (SPEC §11, item 401).

**Checks (cloud):**
- typecheck and lint clean (709 files);
- the unit tests pass, run with nothing else: core 595 (9 more), chart 715 (53 more), web 470 (3 more), gateway 636 (77 live ones skipped), Pine 457, indicators 78;
- mutation checks, each rule broken once: 19, all caught (SPEC §9 names each);
- the browser suite without its visual and performance tests: 474 of 478 pass. The 4 failures are the known font and pixel checks, with the same numbers as before (50.21875 for 51, 128.71875 for 129.5, 35.75 for under 1.5, 252.0625 for 252);
- the fourteen drawing speed tests, one at a time: 14 pass; none of the eleven that log their tasks had one of 50 ms or more, measure's among them;
- the visual baselines: the chart page's changes, by its left toolbar (the measurers' button, the ruler and the magnifier); the cloud can't render the Mac's;
- a real check in the cloud on 23 December: our own gateway on 5191 (protocol 30) with an empty data folder, the web app's dev server, OKX's data (OKX:BTCUSDT 1h, 1,000 bars), and Chromium at 2× as the browser tests launch it, driven as by hand (SPEC §9):
  - the left toolbar: the Icons group, a separator, Measure, Zoom In, a separator, the magnet, 51, 38 and 51 px apart centre to centre; the buttons 34 × 34; Zoom Out hidden;
  - Measure from a Shift+click to the next click, on a rise: "2,480.9 (5.51%) 24,809", "49 bars, 2d 1h", "Vol 17.88 K", each equal to the numbers worked out apart from the bars; the ruler lit and the legends hidden while it showed; its label the blue, 152 × 70 px; gone at the next press. With the ruler, on a fall: "−3,189.7 (−6.67%) −31,897", "40 bars, 1d 16h", "Vol 11.27 K", equal; its label (242, 54, 69), under the box; the ruler off once it was set; gone on Escape;
  - Zoom In on an area dragged: its bars and prices on the pane's edges, 0 px off on each side; Zoom Out put the view back exactly, auto-scale on, and hid itself;
  - the menu: "Measurers", over the Price range, the Date range and the Date and price range, 283 × 158 px;
  - the three ranges placed by two clicks each: "2,268.3 (5.08%) 22,683"; "31 bars, 1d 7h" and "Vol 10.39 K"; "−2,410.0 (−5.09%) −24,100", "36 bars, 1d 12h" and "Vol 12.55 K"; each equal to the bars' own numbers, each kept with protocol 30's fields;
  - their layers by their pixels: the Price range's and the Date and price range's boxes tinted every candle pixel inside them (8,770 and 15,341), the Date range none of its 12,876, the candles over it; a Date range with candles across its label kept all 1,184 candle pixels there;
  - the Price range's settings: its tabs, its three Stats, the pips unticked ("2,268.3 (5.08%)"), Extend left to the pane's edge, Label background off; kept as set, and the same after a reload;
  - on 4h: "8 bars, 1d 7h" and "Vol 10.39 K"; "9 bars, 1d 12h" and "Vol 13.16 K" over 10 bars, each equal to the 4h bars' own numbers (12.14 K over 9 bars before the fix above);
  - nothing was asked of any host but 127.0.0.1; the console's only errors were the default watchlist's Binance lookups (502), which the cloud can't reach. Both servers were stopped after;
  - its first runs also found a fault of the check's own: it clicked while the Coin logos dialog was open, as "Skip for now" was answered only after 15 s in the cloud (3 ms when the gateway is asked directly; SPEC §11, item 405, not D6a's and not fixed).

**On the Mac, after merging:** restart `pnpm dev` (protocol 30). D6a changes the chart page's visual baseline: its left toolbar has the measurers' button, Measure and Zoom In (the cloud can't render the Mac's baselines; look at the new one before keeping it). Then `pnpm verify`: it should pass but for the two 10 px tests, until their fix (§2am). Then the hand checks in §9: the three ranges beside TradingView's, their labels' numbers on the same bars; a Date range with candles across its label; Measure by Shift + click and by the ruler, on a rise and a fall; Zoom In and Zoom Out; with the screenshots SPEC §11 items 389 to 404 ask for.

## 2ao. Drawing tools, D5d2: the Image (20 and 21 December)

**Asked:** D5d1 merged as pull request #41 on 20 December ("MERGED"; `main` at `b6af8e0`). The Image's plan of the same day asked "Shall I build D5d2 as planned above? That means the Image tool with its dialog, settings, handles and transparency; pictures saved by the gateway in data/images/ with a 30-day clean-up; ⌘C and ⌘V moved onto the browser's copy and paste events, with pasted text becoming a Text; and protocol 29, with its tests and docs", and was answered "YES GO AHEAD AND BUILD CAREFULLY as always" (20 December). The branch was moved forward to `b6af8e0` (`main`'s merge of #41) with no force. Built on it for its own pull request; not committed.

**What it does** (SPEC §5.27):

| Part | What you see |
|---|---|
| The Annotation menu | Its sections "Text and notes" and "Content", with the Image in Content, its icon a frame with hills and a sun. The row, the group's button or a favorite opens the Image dialog at once, with no tool held |
| The Image dialog | 380 × 403 px: a dashed zone reading "Choose image", "JPG, PNG or WEBP" and "Max size 2MB", which opens the computer's chooser and takes a picture dropped on it or pasted; Transparency, 0 to 100%; Cancel and Ok. A picture chosen shows whole in the zone and is sent to the gateway at once. Ok places it in the price pane's middle, selected; the next Image starts at the same Transparency |
| Pasted and dropped | A picture pasted on the chart (⌘V) goes to the pane's middle, one dropped on it where it's let go. Pasted text becomes a Text there. Why a picture couldn't be added is said at the chart's foot for 6 s |
| Its first size | Its own pixels as CSS px (a PNG marked 144 dpi, as a Retina screenshot is, at half), made smaller with its shape kept to fit the pane, never larger |
| Editing | Four corner handles size it, the picture's shape kept and the opposite corner still, 10 to 10,000 px a side; a drag on the picture moves it. It keeps its size in px at any zoom. Each is an undo step |
| Settings, toolbar, Object tree | Its dialog: the name, Style (the picture, replaced by a click or a drop and fitted in the old box; Transparency) and Visibility. Its floating toolbar: Templates, Settings, Lock, Remove and More. Its Object tree row reads "Image" |
| Drawn | Under the candles and over the grid, at its Transparency, its edges on whole device pixels. A grey box with the Image's icon for a picture the gateway no longer has |
| Kept | The gateway keeps each picture in `data/images/`, named by its SHA-256, owner-only, once it has read its kind and size from its bytes: a JPG, PNG or WEBP of 2 MB and 2000 × 2000 px at most, never an SVG. A picture no drawing has shown for 30 days goes when the gateway starts. Protocol 29: a drawing's `image` and every style's `transparency`; older files read unchanged |
| Copy and paste | ⌘C also writes the selected drawings to the computer's clipboard; ⌘V takes, in order, what the drawings' menu's Copy kept, a picture, tradingNerd's drawings, then text. A field, a dialog or selected text keeps its own copy and paste |
| Over the grid | Every drawing under the bars, and every indicator's fill, now covers the grid, as TradingView's picture does |

**Measured** (SPEC §4.39, §7.8):

| What | TradingView's | Ours |
|---|---|---|
| The dialog | 380 × 403 in its Help Center's image (September 2025), read at 2.2 device px a CSS px (the plan had read it at 2, a tenth too big); the zone 339 × 189 | 380 × 403; the zone 340 × 189, the dialog's width less 20 a side |
| The Image's icon | Its Annotation menu of spring 2026 | Traced at 2×, a mean difference of 0.87% |
| Three pictures pasted in its idea of July 2022 | 781 × 738 px at their own size; their middles at the pane's middle height, 52 to 55 px right of its middle | At their own size, at the pane's middle (item 372) |
| The grid | See-through: lines 28 on a background of 15, crossings 41 (your screenshot 01) | Opaque #1C1C1C, its crossings 28; now under every fill and picture, so it crosses none (item 387) |
| Copy and paste | Ctrl+V or ⌘V pastes a picture, or text, onto the chart (its Help Center; its blog of June 2022) | Measured in Chromium: a key handler that stops ⌘V's default stops the paste event, the only way a page gets a picture from the clipboard, and a click on a menu's Copy fires no copy event. So ⌘C and ⌘V moved onto the browser's events, and the menu's Copy is kept in this browser, pasted first |

**Decided while building, each for a reason** (SPEC §3):

| Decision | Why |
|---|---|
| The drawings under the bars and the indicators' fills drawn over the grid: lightweight-charts' `normal` layer's background pass, not its `bottom` layer | A browser test found the grid crossing a picture under the candles, and TradingView's blog image shows a picture hiding it. Each pass runs once a frame either way, from reading the library's code, so it draws nothing more |
| A picture's edges on whole device pixels, drawn with Chromium's "high" smoothing | At a fraction of a pixel, Chromium keeps a picture's edges hard but shifts its inside: 3 px stripes came out up to 52 levels off. "High" took 31 ms for ten 2000 × 2000 pictures, "low" 25 |
| A picture taken at its upright size, a phone's photo turned as its Exif data says | The box is measured from what's drawn; a turned JPEG's header swaps its sides |
| A picture's kind and size read from its bytes, by the app and again by the gateway; SVG refused | An SVG can carry script, and the gateway never trusts what a page calls a file (docs/SECURITY.md) |
| Pictures named by their SHA-256 | One added twice is kept once, and `drawings.json` holds only a name, so it's written as quickly as before |
| A picture no drawing shows kept 30 days, its file as old too | Undo brings a removed Image back with its picture, and one kept but not yet drawn isn't lost |

**Provisional** (SPEC §11, items 371 to 386): a new Image's first size and a Retina picture's density (371); where it lands across (372); a dropped file (373); the dialog's rules (374); its point, handles and corner sizing (375, 376); its floating toolbar (377); the dialog's dark colors (378); the refusals' words and the notice's 6 s (379); 2 MB read as 2 MiB (380); pasted text (381); the paste's order (382); the 30 days (383); a replaced picture's box (384); the grey box (385); ⌘C and ⌘V in Safari and Firefox, a hand check (386). Making the grid see-through as TradingView's (387) is a change on its own YES.

**Found and fixed while building:**
- the grid over a picture (above), found by the browser tests;
- a gap in the tests, found by a mutation check: with an Image's box left out of a ⌘ box's test, every test passed, so a ⌘ box across an Image's edge, with none of its corners in it, missed it. The engine's test of a box across an edge was written for it, and fails without the line;
- another, found the same way: with a picture's edges left off whole device pixels, the solid-blue pixel test still passed, as Chromium draws the edges hard anyway. The test of a box between device pixels compares a striped picture's pixels now: the three mutations differ by 55 to 57 levels, for at most 2.

**Watched** (SPEC §11, item 388): the Image's own speed test took 100 ms once, for under 100, straight after the 14-minute suite, at a load average of 4.13. On 20 December, 3 runs on each tree all passed (the longest task 83 ms with D5d2's layer, 54 with the old one); on 21 December, in a new container, 12 on each all passed with no task over 50 ms. It hasn't run on the Mac.

**Checks (cloud):**
- typecheck and lint clean (706 files);
- the unit tests pass, run with nothing else: core 586 (26 more), chart 662 (36 more), web 467 (34 more), gateway 636 (20 more; 77 live ones skipped), Pine 457, indicators 78;
- mutation checks, each rule broken once: 68, all caught. The gateway's 15, the chart's 16, the app's and core's 13, and 24 against the browser tests and the layer's two unit tests;
- the browser suite without its visual and performance tests: 463 of 467 pass. The 4 failures are the known font and pixel checks, with the same numbers as before (50.21875 for 51, 128.71875 for 129.5, 35.75 for under 1.5, 252.0625 for 252);
- the thirteen drawing speed tests, one at a time: 12 pass, the Table's among them this time; the Image's failed once (above);
- the visual baselines: none changes, as no visual test shows the Annotation menu, an indicator or a drawing;
- a real check in the cloud on 21 December: our own gateway on 5191 (protocol 29) with an empty data folder, the web app's dev server, OKX's data (OKX:BTCUSDT 1h), and Chromium at 2× as the browser tests launch it, driven as by hand (SPEC §9):
  - the menu's two sections; the dialog 380 × 403, its zone 340 × 189; an SVG, a GIF, a PNG over 2 MB and one 2001 px wide each turned away in its words, nothing sent;
  - a PNG of 781 × 738 marked 144 dpi, chosen: kept under its SHA-256, the same bytes, the file 600 and the folder 700; placed 391 × 369 in the pane's middle, selected, under the bars. Of the 562,016 device px inside its box, 44,006 were the candles', drawn over it, and every other one its blue; the 18,920 px of grid under it were all covered;
  - a corner dragged (451 × 426.17, the picture's own shape, its top left still), a move and Ctrl+Z, Transparency 50 (at most 0.5 of a level from half the blue over what's under it), a replacement fitted at the same centre, Remove and Ctrl+Z;
  - the same PNG pasted: Chromium handed it over re-encoded, 11,339 bytes for 3,803, with no density, so it came 781 × 738 (item 371). Dropped as a file, it kept its density, 391 × 369. A PNG of 2000 × 2000 dropped was fitted to the pane, 926 × 926;
  - Ctrl+C and Ctrl+V cloned an Image without sending its picture again; pasted text became a Text; an SVG dropped on the chart was refused at its foot, the notice gone after 6.3 s;
  - the gateway asked directly: an SVG and a PNG 2001 px wide turned away (400), one over 2 MB too (413), nothing written. A picture served as `image/png`, kept by the browser for good, `nosniff`; 404 for an unknown name, `drawings.json` and `..%2Fdrawings.json`;
  - after a reload, everything back. Then the gateway started again on that folder, aged by hand: it removed the picture unshown for 31 days with a file as old, and a half-written file 2 hours old ("Removed 2 unused picture(s)"), and kept the rest as its rules say: one unshown for 31 days but added again, one with an old file never seen unshown, the one the Image shows, a half-written file 10 minutes old and a file it hadn't written;
  - a dropped picture's centre landed 0.4 to 0.8 px above the point let go, with the price scale unmoved: Chromium gives a drag's position in whole px (883.4, 458.7 arrive as 883, 458);
  - nothing was asked of any host but 127.0.0.1. The console's only errors were 502s from exchanges this cloud can't reach. The check's own network log couldn't read the gateway's answers to the two pictures picked from disk; the saved file names, which only those answers give, show the app read them.

**On the Mac, after merging:** restart `pnpm dev` (protocol 29). D5d2 changes no visual baseline. Then `pnpm verify`: it should pass but for the two 10 px tests, until their fix (§2am). The Image's speed test runs there for the first time, with the others (item 388): say what it gives. (The speed tests run only once every other browser test passes, so with the two 10 px tests failing they don't: §2at, and §9, item 4, for running them on their own.) Then the hand checks in §9: the dialog beside TradingView's; a Retina screenshot pasted, and dropped as a file, in TradingView and here (item 371); its corners and a move; under the candles and over the grid; Transparency; a replacement; the paste's order; ⌘C and ⌘V in Safari and Firefox (item 386); with the screenshots SPEC §11 items 371 to 385 ask for. Making the grid see-through (item 387) is a step of its own, on its own YES.

## 2an. Drawing tools, D5d1: emojis, icons and the Signpost's Emoji pin (19 and 20 December)

**Asked:** the five fixes merged as pull request #40 on 19 December ("MERGED"; `main` at `5f7f269`). D5d's plan of the same day split it in two: D5d1, emojis, icons and the Signpost's Emoji pin, then D5d2, the Image, on its own YES. Its question, "Shall I build D5d1 on claude/keen-allen-7wubfe, moved forward to main at 5f7f269 without a force push, with nothing committed until you say so?", was answered "YES BUILD D5d1 CAREFULLY as always" (19 December). The branch was moved forward from `b6b935d` (#40's own commit) to `5f7f269` (`main`'s merge of it) with no force. Built on it for its own pull request; not committed.

**What it does** (SPEC §5.27):

| Part | What you see |
|---|---|
| The Icons group | A smiley on the left toolbar after the Annotation group's T. Pressed, it places the emoji or icon last picked again (😀 at first). Its tab opens the Icons panel beside the toolbar: 354 × 680 px, its tabs Emojis and Icons at its foot, open on the tab last open |
| The Emojis tab | 1,738 emojis, Twemoji's pictures, in 8 categories, with 9 tabs over the list (Recently used first, once something is picked). Each category is under its title, 9 to a row. A tab scrolls the list to its category, and scrolling chooses the tab. The arrows, Home and End move through them, Enter picks and Escape closes |
| The Icons tab | The Charting Library's 196 icons in its 7 sections, drawn with Font Awesome's glyphs, each button named for its glyph ("Thumbs up outline") |
| Placing | A pick closes the panel and takes up the Emoji or Icon tool. A click places it there, 40 px across whatever the zoom, upright and selected. Keep drawing keeps placing |
| Editing | One handle, in the middle of its box's top edge, sizes it (10 to 2,000 px) and turns it round its centre; a drag in its box moves it. Each is an undo step |
| Toolbars, settings, Object tree | An emoji: Templates, Settings, Lock, Remove and More; its dialog Coordinates and Visibility. An icon: Color too; its dialog Style (Color), Coordinates and Visibility. Their Object tree rows read "Emoji" and "Icon", each with its own picture |
| A Signpost's Emoji pin | Its dialog opens on its Style tab: "Emoji pin", the pin's emoji (the Emojis tab, 354 × 328, under its button) and its plate's color. Ticked, a plate 35 px round sits on the pole with its emoji, 32 px, and the label stays 80 px further from its bar |
| Kept | Protocol 28: an emoji's or icon's picture, size and angle (`glyph`), and a Signpost's `pin`. Every older drawing reads unchanged. The panel's tab, its Recently used and the last picks are kept in this browser |
| The artwork | Twemoji 13.0.2's 1,738 SVGs (3.2 MB, in `apps/web/public/twemoji/`) and Font Awesome Free 5.15.4's 196 outlines (112 KB, in `drawingIcons.ts`), both CC BY 4.0, credited in the README, a NOTICE file and the files themselves. `tools/artwork/artwork.ts` makes them from sources downloaded by hand. The browser still loads nothing from outside |

**Measured** (SPEC §4.38, §7.8): TradingView's Help Center images (September 2025, at 2.5×) against ours at 2× in the cloud's browser:

| Part | TradingView's | Ours |
|---|---|---|
| The panel | 354 px wide; 9 category tabs 38 px apart; emojis 24 px, 9 to a row 37.5 px apart, the rows 38 apart | The same, 680 px tall |
| A placed emoji | About 30.4 px of ink, for the library's size 40 | 40 px, its picture three quarters of it: 😀's ink 59 to 61 device px across |
| A Signpost's pin | 8 px of pole, a ring about 1.2 px, a plate 69.6 px across in #2962FF, its emoji about 32 px | 8 px of pole, a ring of 1, a plate 70 px across, its emoji 32 px |
| The pin's list | 3 px under its button | 354 × 328 px, 4 px under it, as our drop-downs |

**Speed, in the cloud's browser** (React's development build, which `pnpm dev` and the tests run):

| | Every emoji drawn | Only the rows near the view (built) |
|---|---|---|
| Opening the panel: the main thread busy | 5.30 s | 0.75 s; one task of 132 ms |
| After the Flags tab | 3.78 s | 1.08 s; longest task 111 ms |
| 50 emojis and 50 icons on the chart: the panel's tasks (limit 250 ms) | | 52 to 137 ms, two runs |
| The same: placing, sizing and panning (limit 100 ms) | | none over 50 ms, then one of 70 ms |

**Decided while building, each for a reason:**

| Decision | Why |
|---|---|
| The panel's list draws only the rows near its view (4 rows past each edge) and the row with the keys | Drawn whole, its 1,738 pictures held the page 5.3 s on opening, and 3 browser tests failed. Each picture is a document of its own to the browser |
| A category's rows are drawn in the scroll's own handler (`flushSync`) | Left to React's next task, a category tab's jump showed an empty list for a frame, its rows drawn about 60 ms later |
| Each icon's button named by its glyph's words, "outline" after an outlined one's | Named by the glyph alone, 12 pairs shared a name, so neither a screen reader nor a test could tell them apart. F10C is "Circle outline" |
| The emojis' list is Emoji 12.1's (1,738), from emoji-datasource 5.0.1 | TradingView's images show none of Emoji 13's faces, though Twemoji 13.0.2 draws them |
| Smiles & People starts with TradingView's first 117, in its order; the rest in Unicode's | TradingView's faces follow Apple's keyboard order, which no open dataset gives; every Mac's Character Viewer has it, so a probe there can read it, on its own YES (SPEC §11, item 360) |
| An emoji is drawn once into a bitmap of its size in device px (256 px at most), the 256 last used kept | Drawing an SVG at every frame is slow; a bigger emoji is drawn from its SVG each time |
| The pin's emoji list is the panel's Emojis tab, its Recently used shared | TradingView's image shows a list under the pin's button with Recently used, the pin's emoji first |
| A template keeps an icon's color and a Signpost's pin, never an emoji's or icon's picture, size or angle | A template is a style, as the Charting Library's overrides are; the picture is what was placed |

**Provisional** (SPEC §11, items 355 to 368): the group's button after an icon (a heart in TradingView's image of August 2026, item 355); the panel's height and dark colors (356); its keys (357); how many Recently used are kept (358); the Icons tab, its names and whether the website's has the library's 196 (359); the emojis' order past the first 117 (360); a placed emoji's handle, box and size (361, 362); their toolbars and dialogs (363); the pin's ring in the dark theme, and mirrored under the bar (364); an emoji without its picture (365); the bitmaps (366); the list drawn by rows (367). X posts and Ideas are your call (368).

**Found and fixed while building:**
- the panel's freeze (above), found by the browser tests; a category tab's empty frame (above); the icons' twelve shared names (above);
- a line of the glyph's box test that did nothing, found by a mutation check: broken, no test failed, and every test passed without it. Taken out, as D3c2's was;
- a gap in the tests, found by a mutation check after the full checks: with the pictures' version taken out of the still drawings' bitmaps' key, every test passed. An emoji whose picture came in while another drawing was dragged among twelve standing still would have stayed blank until the drag ended. Two browser tests now hold a picture back and let it in, one with nothing else done and one mid-drag; the drag test fails without the version (2 of 2);
- Biome 2.5 lints SVG files, and the first full lint asked each of Twemoji's 1,738 pictures for a title. `biome.json` now leaves `apps/web/public/twemoji/` out: they're Twemoji's own files, written by `tools/artwork/artwork.ts` and never by hand, shown through `<img>` with a label, and `twemoji.test.ts` checks them;
- the gateway's templates test: a tool's most templates with the longest names come to 413 kB with the Emoji pin in every style (402 kB on `main`), past the test's own 400 KiB. Every style carries every tool's fields, so each new field adds to it. The test now asks for half of Fastify's 1 MiB, the route's limit, at most, in bytes, and the save still has to succeed.

**Found, not D5d1's** (each measured on `main` and the branch, the trees taking turns; each fix a step of its own, on its own YES):

| Check | What happened | Measured | The fix |
|---|---|---|---|
| `workers.spec.ts`, a heavy script in its worker (SPEC §11, item 369) | 208 ms in the browser suite, for under 200 | 24 runs a tree, two at a time: longest task median 79.5 ms on `main`, 68.5 with D5d1; one run of 206 ms on `main`, none with D5d1 | Run it one at a time with the speed tests (`@speed`) |
| `table.spec.ts`, typing among forty tables (item 370) | 121 ms in the speed tests, for under 100 | 12 runs a tree, one at a time: longest task median 123 ms on `main`, 98 with D5d1; 9 runs at 100 ms or more on `main`, 5 with D5d1. D5c's runs in another container: 51 to 54 ms | Each key costs about 80 ms here on both trees: the 40 tables drawn again (25 ms), React rendering the toolbars and legend again (22 ms), the browser's own work (30 ms). A key could draw only its own drawing, and the toolbars render only when what they show changes |

**Checks (cloud):**
- typecheck and lint clean (687 files);
- the unit tests pass, run with nothing else: core 560 (17 more), chart 626 (49 more), web 433 (14 more), gateway 616 (77 live ones skipped), Pine 457, indicators 78;
- mutation checks, each rule broken once: 36. Core 10 of 10 caught, the app's 6 of 6, the chart's 18 of 20, the pictures' version in the still drawings' key among them, once the drag test was written. Not caught: the glyph's line above, which changed nothing, and the chart's redraw when a picture comes in. The chart draws again each second anyway (the countdown's tick), so without it a picture comes on up to a second late, which only a test of timing could tell;
- the browser suite without its visual and performance tests: 444 of 449 pass. 4 failures are the known font and pixel checks, with the same numbers as before (50.21875 for 51, 128.71875 for 129.5, 35.75 for under 1.5, 252.0625 for 252); the fifth is item 369 (above). After the glyph line came out, `emojis.spec.ts` and `signpost.spec.ts` again: 19 of 19; with the two tests of a picture coming in, 21 of 21, and those two 5 times each, 10 of 10;
- the twelve drawing speed tests, one at a time: 11 pass, the emojis' among them; the Table's is item 370 (above);
- the visual baselines: the Icons button changes the chart page's, to renew on the Mac; nothing else a visual test shows changes;
- a real check in the cloud: our own gateway on 5191 (protocol 28) with an empty data folder, the web app's dev server, OKX's data (OKX:BTCUSDT 1h), and Chromium at 2× as the browser tests launch it, driven as by hand:
  - the Icons group after the Annotation group, before the magnet; its panel 354 × 680 px, open in 0.74 s with 171 emojis drawn;
  - 🚀 picked and placed: saved at 40 px, upright, drawn 59 by 59 device px of its picture's 60, in Twemoji's own red;
  - its handle dragged up and right: 113.14 px and 45°, as twice the handle's distance gives; moved with its size and angle kept; undone;
  - an emoji's toolbar and dialog, an icon's ("Chevron left", made red with Color), and their Object tree rows, as SPEC §5.27 says;
  - a Signpost typed "Pinned", given an Emoji pin of 🎯 from its list (354 × 328 px, 🚀 in Recently used): its plate 35 px round, ringed 1 px;
  - after a reload: all three back from the gateway as saved, the group's button "Icon", the panel on its Icons tab, Recently used 🎯 then 🚀;
  - nothing asked of any host but 127.0.0.1; all 453 pictures answered; the console's only errors were 502s from exchanges this cloud can't reach.

**On the Mac, after merging:** restart `pnpm dev` (protocol 28). Renew the chart page's visual baseline with the rest (§9): the left toolbar has the Icons group's smiley after the Annotation group's T; no other visual test shows the left toolbar. Then `pnpm verify`: it should pass but for the two 10 px tests, until their fix (§2am). The Table's typing check (item 370) runs there for the first time, as the speed tests waited for the others on 14 December: say what it gives. Then the hand checks in §9, with the screenshots SPEC §11 items 355 to 364 ask for. Reading Apple's emoji order from the Mac's Character Viewer (item 360) is a step of its own, on its own YES.

## 2am. Five fixes: the shapes' line style, the channels' and markers' text, a vertical line's Extend, the Text's icon and two slow tests (19 December)

**Asked:** D5c merged as pull request #39 on 14 December. Asked what was left and what came next ("ok whats left or whats next?", 19 December), the answer offered five small fixes from SPEC §11 in one pull request, then D5d's research for a plan of its own; it was answered "YES GO AHEAD DO BOTH CAREFULLY as always" (19 December). Built on `claude/keen-allen-7wubfe` from `main` at `d204773`, for its own pull request; not committed.

**The Mac's run of 14 December,** after #39 merged, before this step:
- typecheck, lint and the unit tests passed;
- the browser tests: 441 passed, 6 failed and 16 didn't run (the 11 speed and 5 perf tests, which wait for the others);
- four failures are the visual baselines known to need renewing (§2z, §2ab, §2ae, §2ai);
- two are new and the Mac's alone: `lines-text.spec.ts`'s typing field at 10 px, on a horizontal line and along a sloped one. The canvas draws "Typed here" 3 device px wider than the typing field over it; every other size passes, and the cloud's browser passes at every size (SPEC §11, item 354). A font probe went to you on 14 December: its output will find the cause, and the fix is a step of its own.

**What it does** (SPEC §5.27):

| Fix | What you see |
|---|---|
| No line style for five shapes (item 292) | A circle's, ellipse's, triangle's, arc's and brush's settings and floating toolbar have no line style, as TradingView's; nor has Selected Drawings for them. One drawn dashed or dotted before is drawn solid, and saved so at its next save. The rectangle, rotated rectangle, polyline, path, curves and lines keep theirs |
| A vertical line's Extend (item 304) | A checkbox after the Line row of its settings, on at first: on, the line crosses every pane, as every vertical line did; off, it stays in its own pane. Every vertical line from before reads as on (protocol 27) |
| Text on its field's baseline (item 302) | A channel's, an Arrow marker's and an Arrow mark's text drawn where a text field puts its baseline, as the lines' text since 7 December: 0.9 to 1.2 px lower than before at 20 px in the cloud's browser. On the Mac it's worked out, not measured: 16 px text 0.2 px lower |
| The Text's icon (item 331) | The Annotation group's T, on the left toolbar and in its menu, at TradingView's size: 14 units wide on a 17-unit stem, its ends flat |
| Two slow tests (item 333) | The gateway's libraries test and older coins test check the same things with less work, and the older coins test one thing more; nothing you see changes |

**Measured** (SPEC §4.37, §9): each text's ink against where a text field puts its baseline, in the cloud's browser at 2× (Inter in place of the Mac's SF Pro), a plain and a bold trend line's text the controls:

| Text, 20 px (device px) | Before | After |
|---|---|---|
| A trend line's (control) | 0.36 | 0.36 |
| A bold trend line's (control) | | 0.48 |
| A parallel channel's, under its lower line at its left (the default) | 2.02 higher | 0.02 |
| A parallel channel's, over its upper line at its right | 2.19 higher | 0.19 |
| An Arrow marker's, bold, beside its tail | 1.85 higher | 0.15 |
| An Arrow mark up's, under it | 2.35 higher | 0.35 |

Across, each text's end moved less than 0.01 device px.

The T against TradingView's Annotation menu of spring 2026, at 2×: a mean difference of 0.19% with a stray mark at the crop's left edge left out (D5a's T: 10.2%); over the whole crop 1.82%, where round ends give 2.04% and four other shapes 1.83 to 1.89%.

The two tests, alone and then beside 12 busy loops (three for each of the cloud's four cores):

| Test | Before, alone | Before, under load | After, alone | After, under load |
|---|---|---|---|---|
| The libraries' limit | 743 ms | 2.5 to 2.6 s | 21 to 24 ms | 43 to 83 ms |
| The older coins' looking | 741 ms | 2.1 to 2.6 s | 196 ms | 463 to 516 ms |
| The download's count of 1,000 (new) | | | 77 ms | 185 to 261 ms |

**Decided while building, each for a reason:**

| Decision | Why |
|---|---|
| Extend is a field of its own (`extendPanes`), not the line tools' `extendLines` | Every older vertical line holds `extendLines` as false, the default for a tool without it: read as Extend, it would have put each one in its own pane |
| A dashed or dotted line in a file is drawn solid for the five | A drawing looks as its settings say, and theirs have no style to show. The gateway reads its file the same way and writes it so at its next save |
| The rotated rectangle keeps its line style | Its Help Center article says its outline is "solid, dashed, or dotted", though the Charting Library's properties for it have none |
| The flag is `styledLine` (`toolbarLineStyle` before) | It rules the settings and Selected Drawings too, not only the floating toolbar |
| The Arrow marker's gap kept at 8 px over or under its tail and 10 beside it | On a field's baseline its 16 px text comes down 0.2 px on the Mac (worked out from SF Pro's ascent and descent as recalled, not measured) and 1.2 px in the cloud: 16.3 and 15.3 px over the tail, where TradingView's image shows 17.8. A gap of about 9.5 px would match it on the Mac: a step of its own, measured there first (item 261) |
| Every drawing's text drawn by one function (`drawField`); the layer's own layout (`layoutText`, `layoutBlock`) gone | So no text can be drawn one way and typed another, if channels or markers are ever typed on |
| The older coins' download takes its count of misses as an option (`giveUpAfter`, 1,000 unless told otherwise) | So the test stops after 20; a test of its own checks the download's 1,000 |

**Provisional** (SPEC §11): the Extend checkbox's label, "Extend", where TradingView's image shows "Ext" under a color picker (item 353); where TradingView's own channel text sits, which no image measured shows (item 302); the marker's and marks' text on the Mac, worked out, not measured (items 261 and 262).

**Checks (cloud):**
- typecheck and lint clean (671 files; Biome's format fixed four of the changed files, its own slips);
- the unit tests pass, run with nothing else: core 543 (2 more), chart 577 (8 more; 11 taken out with `layoutText` and `layoutBlock`), web 419 (1 more), gateway 616 (1 more; 77 live ones skipped), Pine 457, indicators 78;
- 4 new browser tests (`shapes.spec.ts`, `drawings.spec.ts`, `lines-text.spec.ts` and `icons.spec.ts`), each failing without what it tests: the T's, the channel's text and the markers' on the code before (the layer's three files as on `main`);
- mutation checks, each rule broken once: 34, all caught (item 292: 7; 302: 12; 304: 9; 333: 6);
- the whole browser suite without its visual and performance tests: 434 of 438 pass. The 4 failures are the known font and pixel checks, with the same numbers as before (50.21875 for 51, 128.71875 for 129.5, 35.75 for under 1.5, 252.0625 for 252). Then the eleven drawing speed tests, one at a time: all pass;
- the visual baselines: the T changes the chart page's (the left toolbar's Annotation button), to renew on the Mac; nothing else a visual test shows changes;
- a real check in the cloud: our own gateway on 5191 (protocol 27) with an empty data folder, the web app's dev server, OKX's data (OKX:BTCUSDT 1h), and Chromium at 2× as the browser tests launch it, driven as by hand:
  - item 331: the left toolbar's T on the device px `icons.spec.ts` checks (its ink 16 to 45 across and 10 to 45 down, its bar's ends, stem and foot);
  - item 302: a plain and a bold trend line, a parallel channel, a bold Arrow marker and an Arrow mark up, each given "HI" at 20 px in its dialog. The canvas was asked to draw each text at its field's baseline exactly (read from its own calls), and each text's foot sat on that baseline's nearest device pixel: 0.00 device px off for all five, the two trend lines included. Across, each text ended within 0.13 device px of where its width puts it;
  - item 292: a circle's floating toolbar had no Line style, and its settings' Border a thickness but no line style; a rectangle's kept theirs;
  - item 304: with RSI added, a vertical line drawn on its pane crossed both panes, its Extend checked; unchecked, the line stayed on RSI's pane and was saved so. A file edited to read as an older one (the circle dashed, the vertical line with no Extend) came back from the gateway and the chart as a solid circle and a line across both panes, its Extend checked, and was saved so after a move;
  - the console's only errors were 502s from exchanges this cloud can't reach (the watchlist's 22 Binance symbols);
  - a first run launched Chromium without `--force-device-scale-factor=2`. The chart then draws at 1×, as SPEC §9 says of Playwright's emulated 2× alone, and the marker's text came out 1.2 device px high, its baseline rounded to a whole CSS px. Run as the tests launch it, every text sat on its device pixel.

**Found, not fixed:** the typing field at 10 px on the Mac (item 354, above), waiting on the font probe's output.

**On the Mac, after merging:** restart `pnpm dev` (protocol 27). Renew the chart page's visual baseline with the rest (§9): the Annotation button's T is larger. Then `pnpm verify`: it should pass but for the two 10 px tests, until their fix. Run the font probe and send its output. Then the hand checks in §9, with the screenshots SPEC §11 items 261, 262, 292, 302 and 353 ask for.

## 2al. Drawing tools, D5c: the Table and the Signpost (14 December)

**Asked:** after pull request #38 merged ("MERGED", 13 December), the D5c plan of the same day. Its question, "YES to build D5c (the Table and the Signpost, without the emoji pin, with their tests and docs) on the branch claude/keen-allen-7wubfe, after moving it forward to main without a force push, with nothing committed until you say so?", was answered "YES completely build this step. DO advanced work as always" (14 December). The branch was moved forward from `1d54aec` (#38's own commit) to `1ed1525` (`main`'s merge of it) with no force. Built on it for its own pull request; not committed.

**What it does** (SPEC §5.27):

| Part | What you see |
|---|---|
| The Annotation menu | "TEXT AND NOTES": the Text, Note, Price note, Pin, **Table**, Callout, Comment, Price label, **Signpost** and Flag mark, in TradingView's order, each with its icon and star |
| A Table | One click: three by three, its top left at the click, columns 120 px, rows as tall as their text. Selected at once, not typed in |
| Typing in it | Select it, then click a cell: you type there, the cell edged in blue. Tab goes to the next cell, along the row then down, the last round to the first; Shift+Tab goes back. Enter starts a new line in the cell, and its row grows. All of it one undo step |
| Rows and columns | Add column to right and Add row below on its floating toolbar and at the top of its right-click menu: after the cell picked, or at the end. Remove row and Remove column in the menu while a cell is picked. A right-click on a cell picks it. Never the last row or column; greyed when locked, and Add when full (100) |
| Sizes | While it's selected, a border under the pointer shows a 7 px blue band and a resize cursor (⇔, ⇕, or ✥ where two cross); dragging it sizes that column or row alone. A corner sizes the whole table, the corner across from it staying, each column and row keeping its share; never under a row's text or a "0" and its padding |
| Its look | The dark theme's: lines #575757, background #0F0F0F, text #DBDBDB 14 px at its cells' left |
| Its toolbar and settings | Templates, Add column to right, Add row below, Line color, Background color, Text color, then Settings, Lock, Anchor, Remove, More. Its dialog "Table": Style (Background, Border, Text and its size, Text alignment) and Visibility |
| Anchored | From its toolbar or menu, as a Text: it stays where it is on the pane as the chart scrolls |
| A Signpost | Two clicks, or a drag: its bar, then its label's height straight over or under it. You type at once, "Add text" faint until you do; dropped if left empty |
| Its look | A label of 12 px text, padded 8 by 6, corners 4, edged 1 px: 82 × 26 for "Buy the dip"; a 1 px grey pole from 3 px over the bar's high (or under its low) to the label |
| Moving it | Its label straight up or down by its square, over the bar or under it; along the bars by its label; the arrow keys a bar along, or 1% of its height up or down |
| Its toolbar and settings | Templates and Font size, then Settings, Lock, Remove, More. Its dialog "Signpost": Text, Coordinates ("#1 (vertical position %, bar)") and Visibility |
| With the rest | Templates, a tool's last style, favorites, the Object tree, Visual order, Clone, Copy and paste, Lock, Hide, Intervals visibility, undo and Selected Drawings, as for every drawing |
| Kept | In `data/drawings.json` (protocol 26: a Table's grid, a Signpost's height); older drawings read unchanged |

**Measured** (SPEC §4.36, §7.8), on TradingView's Help Center images (the Table's of September 2025 at 2.5 device px a CSS px; the Signpost's of 2026 at 2); ours in the browser at 2×:

| Part | TradingView's (CSS px) | Ours (CSS px, then device px at 2×) |
|---|---|---|
| A new Table's columns | 120 | 120 (240) |
| Its rows | 31 empty, 32 with a line of 14 px text | 31 (62), 32 (64) |
| Its text | Its ink 10 right of a cell's line | 10 (20) |
| The cell picked | #2962FF, 2 inside its lines | 2 (4) |
| A border under the pointer | "Highlighted in blue" | A band 7 wide (14), #2962FF at 20% (the third party's) |
| A Signpost's label | 82 × 26 for "Buy the dip" | 82 × 26 (164 × 52) |
| Its pole | 1 px #808080, ending 3 over its bar's high | 1 (2), #808080, 3 (6) over |

The four new icons (Table, Signpost, Add column to right, Add row below), traced on the 28-unit grid and compared with TradingView's at their scales: a mean difference of 0.03%, 1.40%, 0.05% and 0.06%.

**Decided while building, each for a reason:**

| Decision | Why |
|---|---|
| A drawing with text and one whose text has a color are told apart | A browser test found a Signpost's Font size missing from its toolbar: the size had come to go with a text color, which a Signpost's text hasn't (TradingView's Help Center: its Text sets the size, Bold and Italic) |
| A press of the arrow keys past 100% or -100% leaves a Signpost as it is | The mutation checks found no test holding the stop; a file reads a height past it as out of range, so the Signpost would jump on the next load. And an unchanged copy would be saved, a step that undoes nothing |
| A Signpost's label is an even number of px wide | As TradingView's text boxes are (D5a); the mutation checks found no test holding it, so one was added |
| A corner goes where the pointer is | As every handle does here. Taken a px outside the corner, the table grows that px too |
| A right-click on a cell picks it | So Remove row and Remove column know which (item 341, ours) |

**Provisional** (SPEC §11, items 334 to 352), each a short look in TradingView:
- the dark theme's Table and Signpost (every image is light; ours are the third party's dark colors);
- Tab round from the last cell to the first, and Enter in a cell;
- rows growing with their text, and a corner drag's scaling;
- the band's width, the cursors, and borders only while selected;
- a right-click picking its cell; Remove greyed rather than gone; the limits;
- Text alignment as one drop-down;
- how the Signpost's % is counted (the third party's way: TradingView's two images, at 56.4% and 57.9%, were placed by hand and settle nothing), and off the bars;
- an empty Signpost dropped;
- the Signpost's floating toolbar, its Coordinates tab and its arrow keys, which no image shows;
- the four icons, fitted to one image each.

**Checks (cloud):**
- typecheck and lint clean (671 files);
- the unit tests pass, run with nothing else: core 541 (22 new), chart 580 (86 new), web 418 (15 new), gateway 615 (77 live ones skipped), Pine 457, indicators 78;
- the browser tests: `table.spec.ts` (12: 11, and a speed test) and `signpost.spec.ts` (9: 8, and a speed test); `notes.spec.ts`'s and `text.spec.ts`'s menu tests changed (ten rows). The whole suite without its visual and performance tests: 430 of 434, the 4 known font and pixel checks failing with the same numbers as before (50.21875 for 51, 128.71875 for 129.5, 35.75 for under 1.5, 252.0625 for 252); then the eleven speed tests, one at a time, all passing; after the last engine change, `signpost.spec.ts` again, 8 of 8;
- the new speed tests, three runs each: a cell typed in one key at a time among 40 tables of 10 by 10, its longest task 51 ms, none over 50, and 54 ms; a Signpost placed and typed among 200, no task over 50 ms (the limit is 100);
- mutation checks, each rule broken once: 66. All 24 aimed at the browser tests and 14 at the web app's unit tests caught; 25 of 27 aimed at the core's and the chart's caught, and the 2 that weren't now have a unit test each (above), caught; 1 more for the fix they led to, caught;
- no visual baseline changes, as far as the cloud can tell: no visual test opens the Annotation menu, and its button still shows the Text's icon;
- a real check against our own gateway on 5191 (protocol 26, an empty data folder) with OKX's data (BTCUSDT 1h, 1,000 bars), in a browser at 2× driven as by hand:
  - the menu, 192 × 438 px, with its ten rows;
  - a Table placed: three by three, 120 by 31 px, its toolbar's eleven buttons;
  - typed in with Tab, Enter and Shift+Tab ("Pair | Bias | Note", "BTC | Long | Above / the range"); Tab from the last cell to the first;
  - a column and a row added from the toolbar after the cell picked; a row and a column removed from the menu of a cell right-clicked;
  - a border dragged 40 px (⇔ over it), its column 120 to 160 px; a corner dragged 80 by 40 px, every column and row keeping its share;
  - its dialog: Style and Visibility; Text alignment set to Center, the text centred;
  - anchored, the chart scrolled: it moved 0 px;
  - a Signpost typed at once ("Buy the dip"): 82 × 26 px, its pole 3 px over the bar's high; its toolbar, its dialog's Coordinates row, → and ↑; one by a drag under its bar; an empty one dropped;
  - the Table copied and pasted, undone and redone; the Object tree's rows; all four back after a reload.

  No page errors. The console's only errors were 22 answers of 502, all `/api/symbols/resolve`: the default watchlist's symbols on exchanges this cloud can't reach (SPEC §9).

**Found, not D5c's, not fixed:** nothing new. Items 331 (D5a's Text icon smaller than TradingView's T) and 333 (two gateway tests near Vitest's 5 s limit when run beside the browser suite) stand, each for its own YES.

**On the Mac, after merging:** restart `pnpm dev` (protocol 26). No new baseline for D5c, as far as the cloud can tell. Then `pnpm verify`, and the hand checks against TradingView in §9, with the screenshots SPEC §11 items 334 to 352 ask for.

## 2ak. Drawing tools, D5b: the notes (13 December)

**Asked:** after pull request #37 merged ("MERGED", 13 December), the D5b plan of the same day. Its question, "YES to build D5b (the Note, Price note, Pin, Callout, Comment, Price label and Flag mark, with their tests and docs) on the branch claude/keen-allen-7wubfe, after moving it forward to main without a force push, with nothing committed until you say so?", was answered "YES do COMPLETE BUILD CAREFULLY." (13 December). The branch was moved forward from `d4d6e51` (#37's own commit) to `afdf18e` (`main`'s merge of it) with no force. Built on it for its own pull request; not committed.

**What it does** (SPEC §5.27):

| Part | What you see |
|---|---|
| The Annotation menu | "TEXT AND NOTES": the Text, then the Note, Price note, Pin, Callout, Comment, Price label and Flag mark, in TradingView's order, each with its icon and star. The one chosen becomes the group's button |
| A Note | Two clicks, or a drag: the point it's about, then where its box goes. You type at once, "Add text" faint until you do. A 1 px line from a dot at the point to the box, which sits over, right of, under or left of its second point by the way the line runs. #DBDBDB text on #2E2E2E with a soft shadow (the dark theme's) |
| A Price note | Two clicks: the price, then its label. The label is that price as the price scale writes it, white 12 px on blue, with a blue line to a ringed dot. Text from its Text tab runs along the line |
| A Pin | One click: a blue marker. Its text is set in its settings (a double-click on it, or Settings). It shows in a box over the Pin while it's selected or the pointer is on it, and under it near the pane's top. Anchor on its toolbar and in its right-click menu, as a Text's |
| A Callout | Two clicks: the point, then the middle of its box, the box following the pointer. You type at once. Teal at 70%, white 14 px text, a pointer to its point. Dragging the box moves the box alone. With Text wrap on (200 px), a handle on the box's right edge sets the width |
| A Comment | One click: a blue balloon saying "Text", its bottom left corner at the point. Select it, then click its text to type |
| A Price label | One click: the price there, bold white 14 px on blue, 8 px right of its point and 14 px over it, a tail down to a ringed dot |
| A Flag mark | One click: a blue pennant on a grey pole, always the same size |
| Under and over the candles | A Note's and a Price note's line and dot under the candles; every box, label, balloon, marker and flag over them. Visual order's Send to back puts the whole note under |
| Left empty | A Note, Callout or Comment with no text goes once it's neither selected nor typed in, with no undo step, as an empty Text does |
| Floating toolbars | A Note's: Templates, Line color, Background, Text color. A Pin's: Templates, Line color, Text color, Font size, and Anchor after Lock. The others' from their settings, in the same order. Then Settings, Lock, Remove, More. None has a thickness |
| Settings | TradingView's tabs and rows: a Note's, Price note's and Pin's Style and Text; a Callout's and Comment's Text alone; a Price label's and Flag mark's Style; then Coordinates and Visibility |
| With the rest | Templates, a tool's last style, favorites, the Object tree (their names and icons), Visual order, Clone, Copy and paste, Lock, Hide, Intervals visibility, undo and Selected Drawings, as for every drawing |
| Kept | In `data/drawings.json` (protocol 25); older drawings read unchanged |

**Measured** (SPEC §4.35, §7.8), on TradingView's Help Center images (2024 to 2026, at 1.25, 2 and 2.5 device px a CSS px), its blog's images of the Note and its idea on the Price note; ours in the browser at 2×. The heights and offsets are held to TradingView's within 1 px; a box's width follows its text, whose font each machine sets:

| Note | TradingView's (CSS px) | Ours (CSS px, then device px at 2×) |
|---|---|---|
| Note | 26 high (92 × 26 for "Hello there!" at 14 px) | 26 (52) |
| Price note | Its label 26 high (70 × 26 for an 8-character price) | 26 (52) |
| Pin | 24 × 30; its text box 236 × 38, its bottom 43.5 over the point | 24 × 30.5 (48 × 61); 236 × 38 (472 × 76), 43.4 over (86.85) |
| Callout | 36 high for one line at 14 px | 36 (72) |
| Comment | 42 high | 42 (84) |
| Price label | 26 high, 8 right of its point, 14.2 over it | 26 (52), 8 (16), 13.9 (27.85) |
| Flag mark | 19.2 × 18.8, its pennant 10 high | 19.5 × 19 (39 × 38), 10 (20) |

The seven icons, traced on the 28-unit grid and compared at 2× with TradingView's Annotation menu of spring 2026: a mean difference of 0.26% to 1.17% (the Pin's curves).

**Decided while building, each for a reason:**

| Decision | Why |
|---|---|
| The Comment's corner at its point 2 px round; the plan said square | TradingView's images of the Comment, measured (SPEC §4.35) |
| Each box moved onto whole device pixels, by half a device pixel at most | So its edges are as sharp as TradingView's at 2×, wherever its points fall (SPEC §3) |
| The Price note's label padded 8 × 6 inside a 2 px border | It gives TradingView's 70 × 26 for an 8-character price; the third party's 1 px border comes out 1 px smaller each way (item 325) |
| A Callout with Text wrap on gets a handle on its box's right edge | As a Text's (D5a). TradingView's Callout with Text wrap on isn't seen selected (item 330) |
| Shift gives a note's second point no 45° steps | TradingView's sources give them none (item 329) |
| The Price note's dialog has a Text tab as a trend line's | Its own Text tab isn't seen in any image (item 318) |

**Provisional** (SPEC §11, items 316 to 330 and 332), each a short look in TradingView:
- a Note's box or a Price note's label crossing a candle: over it here, as no image shows one;
- the dark theme's Note and Pin (every image is light; ours are the third party's dark colors);
- where a Price note's own text goes: along its line here, as TradingView's idea of 2021 says; its Help Center of 2026 says in the label. **Your call** (item 318);
- a Pin's text on hover, and "Add text" when it has none;
- the Price note's, Callout's, Comment's, Price label's and Flag mark's floating toolbars;
- a Note and a Comment with several lines;
- the Pin's dialog, which no image shows;
- an empty Note, Callout or Comment dropped;
- the seven icons, fitted to one image.

**Checks (cloud):**
- typecheck and lint clean (661 files);
- the unit tests pass, run with nothing else: core 519 (14 new, 1 changed), chart 494 (86 new), web 403 (8 new), gateway 615 (77 live ones skipped), Pine 457, indicators 78;
- the browser tests: `notes.spec.ts` (14: 13, and a speed test); `text.spec.ts`'s menu test changed (the Text, then the seven). The whole suite without its visual and performance tests: 411 of 415, the 4 known font and pixel checks failing with the same numbers as before (50.21875 for 51, 128.71875 for 129.5, 35.75 for under 1.5, 252.0625 for 252); then the nine speed tests, one at a time, all passing;
- the new speed test, a Note placed and typed one key at a time among 200 notes: no task over 50 ms (the limit is 100);
- mutation checks, each rule broken once: 14, all caught (10 by the browser tests, 4 by the unit tests);
- no visual baseline changes, as far as the cloud can tell: the visual tests' pages show the Annotation button's Text icon, as before;
- a real check against our own gateway on 5191 (protocol 25, an empty data folder) with OKX's data (BTCUSDT 1h, 1,000 bars), in a browser at 2× driven as by hand, in two passes:
  - the menu, 192 px wide, with its 8 rows;
  - each of the seven placed from it: the Note and Callout typed at once, nothing saved before typing; the Comment saved with "Text"; the Price note's and Price label's prices as the scale writes them;
  - each one's floating toolbar, and its dialog's title, tabs and rows;
  - the Pin's text from its dialog, shown while selected and on hover, none otherwise; anchored, the chart scrolled, it moved 0 px;
  - the Callout's box dragged alone; its Text wrap handle dragged from 200 to 140 px;
  - the Comment typed over ("Maybe?"); a Note typed on two lines; a Price note's text along its line;
  - the right-click menus, the Object tree's seven rows, copy and paste, undo and redo, and the toolbar for two notes;
  - all seven back after a reload.

  No page errors. The console's only errors were 22 answers of 502 a pass; the second pass's script noted their addresses, all `/api/symbols/resolve`: the default watchlist's symbols on exchanges this cloud can't reach (SPEC §9).

**Found, not D5b's, not fixed** (each for its own YES):
- **D5a's Text icon is smaller than TradingView's T** (SPEC §11, item 331): a mean difference of 10.4% at 2× from its Annotation menu of spring 2026, with 30% less ink. A T 14 units wide on a 17-unit stem comes within 1.8%. Changing it changes the left toolbar's Annotation button, so the chart page's visual baseline too.
- **Two gateway unit tests near Vitest's 5 s limit** (SPEC §11, item 333): run beside the browser suite's three workers in the cloud, `libraries.test.ts` (5.6 s) and `olderCoins.test.ts` (5.5 s) went past the limit and failed. Alone they take 2.1 and 1.6 s. `pnpm verify` runs the unit tests before the browser tests, not beside them, and they passed in the Mac's run of 13 December.

**On the Mac, after merging:** restart `pnpm dev` (protocol 25). No new baseline for D5b, as far as the cloud can tell. Then `pnpm verify`, and the hand checks against TradingView in §9, with the screenshots SPEC §11 items 316 to 333 ask for.

## 2aj. The pacer's test on a fake clock (13 December)

**Asked:** after pull request #36 merged (13 December), you ran `pnpm verify` on the Mac and sent its output. To the plan that followed, "YES to move `claude/keen-allen-7wubfe` forward to `main` at `f84315a` (no force push), replace the RequestPacer test in `apps/gateway/test/shared.test.ts` with the two fake-clock tests above, and update SPEC §3 and §9, HANDOVER, ARCHITECTURE and AGENTS, with nothing committed?", you answered "do whats best practices in the it industry as always" (13 December), taken as the YES. The branch was moved forward from `1723bc8` (#36's own commit) to `f84315a` (`main`'s merge of it) with no force. Built on it for its own pull request; not committed.

**The Mac's run** (SPEC §9):

| Check | Result |
|---|---|
| Typecheck, lint | Passed (656 files) |
| Unit tests: core, indicators, Pine, chart, web | 505, 78, 457, 408 and 395: all passed |
| Unit tests: gateway | 613 passed, 77 live ones skipped, 1 failed: the RequestPacer's "spaces requests at least the given gap apart, in order", "expected 34 to be greater than or equal to 35" |
| Browser tests | Didn't run: `verify` stops at the first check that fails |

**The cause:** the pacer (`exchanges/shared.ts`, which paces OKX's, Bybit's, Kraken's and Coinbase's requests and three open-interest sources) lets requests asked together go on slots 40 ms apart on its own clock. The test read the real clock only when each request's code ran, after its slot, and wanted at least 35 ms between them. Whatever holds the thread in between (other test workers, as `pnpm test` runs the packages side by side; a garbage collection) shortens the gap the test sees by as much. Measured in the cloud, with the thread held between the two:

| Held | Smallest gap seen (3 runs) | The old test |
|---|---|---|
| 0 ms | 39 to 40 ms | Passes |
| 2 ms | 38 ms | Passes |
| 4 ms | 36 to 37 ms | Passes |
| 5 ms | 35 to 36 ms | Passes |
| 6 ms | 34 to 35 ms | Fails, with the Mac's very message |
| 8 ms | 32 to 33 ms | Fails |
| 10 ms | 30 ms | Fails |

The pacer itself was right: its slots are 40 ms apart. A wider margin would only make the failure rarer.

**What changes:** `apps/gateway/test/shared.test.ts` alone. Its one RequestPacer test becomes two on a fake clock (`vi.useFakeTimers`, faking `setTimeout` and `Date`), each checking the pacer's own slots exactly:
- three requests asked together go at 0, 40 and 80 ms, in the order they asked;
- a request after a quiet spell goes at once, and one asked 15 ms into a gap waits out the 25 ms left, the way the gateway pages (one request after another's answer).

Vitest's own guide gives fake timers for code with timeouts, rather than tests that wait them out, and its `vi.useFakeTimers` fakes `Date` too, `toFake` naming what it fakes (its docs for our version, 5.0.4, read on GitHub on 13 December). The pacer's code doesn't change, nor does the app's.

**Checks (cloud):**
- each test fails without what it checks: 7 mutations of the pacer, each caught, `shared.ts` put back byte for byte after each (the old test's column is from the same mutations of a copy outside the repository):

  | The pacer broken this way | The old test | New test 1 | New test 2 |
  |---|---|---|---|
  | The gap counted from the ask | Fails | Fails | Passes |
  | A slot kept after a pause | Fails | Fails | Fails |
  | Always a whole gap | Fails | Fails | Fails |
  | Never a wait | Fails | Fails | Fails |
  | Half the gap | Fails | Fails | Fails |
  | Two waiting requests swapped | Passes | Fails | Fails |
  | The clock read once | Passes | Passes | Fails |

- under load: with the thread held 10 ms, the old test failed 5 runs of 5 ("expected 30 …") and the new ones passed 5 of 5; with 12 busy loops on the cloud's 4 cores, the old test failed 1 run of 40 ("expected 33 …") and the new ones passed 40 of 40; after the change, the whole file passed 40 runs of 40 with 12 busy loops;
- typecheck and lint clean (656 files). The unit tests: core 505, chart 408, web 395, gateway 615 (77 live ones skipped; one test more than before), Pine 457, indicators 78. The whole unit suite, the packages side by side as on the Mac, 3 times with 8 busy loops: all passed each time;
- the 12 other unit test files that read the real clock (the live tests aside), read for the same weakness: none has it (SPEC §9);
- not run: the browser tests and a real check against the app, as neither the app's code nor the gateway's changes.

**Found, not changed** (SPEC §11, item 315): the pacer gives each request its slot when it asks, so if the gateway's thread were held while requests wait, those whose slots passed meanwhile go together when it frees. Held a quarter of a second or more during a long run of requests, that could pass OKX's limit of 20 history requests in 2 s or Coinbase's 10 a second, and a refusal (429) fails that load. None has been seen since the pacer came (19 October), so it's left as it is unless one shows up.

**On the Mac:** nothing to restart, as no gateway source changes. Now, before this pull request: renew the visual baselines (§9, step 2), then `pnpm test:e2e`, the browser tests the run of 13 December didn't reach. After merging it: `pnpm verify`, which should pass in full.

## 2ai. The icons, calibrated against TradingView's (12 December)

**Asked:** after pull request #35 merged (7 December), "Hi, YES check your previous research, also the unknown parts Thoroughly everything should be completed properly. DO ADVANCED RESEARCH" (12 December), to the plan of 7 December: "YES to build the icon calibration above on `claude/keen-allen-7wubfe`, moved forward to `main` at `272c09f` with no force push?" The research was checked again first, with fresh scripts, and its unknowns researched further (SPEC §4.34). The branch was moved forward from `e88cdc1` (#35's own commit) to `272c09f` (`main`'s merge of it) with no force. Built on it for its own pull request; committed as `1723bc8` on your YES, merged as pull request #36 on 13 December.

**What it does** (SPEC §5.27, §7.8 "The icons"):

| Part | What you see |
|---|---|
| The floating toolbar | #131313, TradingView's bar color, under TradingView's shadow (two black shadows: 2 px all round, and 9 px dropped 3 px); its grip's six dots #555. The favorites toolbar the same |
| Its icons | Templates three squares and a plus; Line color a pencil; Background color a bucket; Text color a T; the color under them a 22 × 4 px pill; Line style a 20 px line; Settings a hexagon round a ring; Lock a padlock, its shackle's right leg gone; Remove TradingView's trash; More three rings. Each starts where TradingView's does, on whole device pixels |
| The thickness button, "— 2px" | 65.5 px wide whatever the font, its text in TradingView's 23.5 px box, so every icon after it is crisp |
| The drawings' menu and the Object tree's menus | Visual order two layers; Clone; Lock; Hide, an eye with a slash; Remove, the trash; Settings… the hexagon; a pitchfork kind's ✓ 1.5 px; and the › for a submenu, a filled chevron in the item's color |
| The interval menu | The + 17 px, its bars 1.25 px on whole pixels, as TradingView's; a section's caret 9.5 × 6 px; a favorite's star 16.5 × 16 px. A label too wide for its row ends in an ellipsis rather than squeezing the + |
| The left toolbar | Lock all drawings: the padlock, its shackle swung open to the right while off; Remove objects: the trash |
| Your screenshots | 16 and 17, a curve's and a double curve's floating toolbar (30 November), kept as `docs/reference/09` and `10`, for the tests |

**Measured** (SPEC §4.34): each icon redrawn and compared with TradingView's as the Mac's GPU draws it, four samples a device pixel. The ink that differs from TradingView's is now 0.2% to 8% of it on the floating toolbar (45% to 215% before), 0.5% to 6.3% in the menus (43% to 130% before), and 0.2% to 5.8% for the ›, the caret, the star and the left toolbar's padlock (18% to 198% before). The shadow darkens the chart within 0.02 of TradingView's on average: 0.5 gray levels apart, RMS, where ours was 5.8.

**Changes to the plan, each for a reason:**

| Change | Why |
|---|---|
| Visual order as two layers, not three | TradingView's Help Center images of October 2025; the plan's three layers were its GIF of November 2024 |
| The left toolbar's padlock with its shackle swung open | Your screenshot 08 (2026); the plan had the floating toolbar's padlock, from the GIF of November 2024 |
| The thickness button's text in a 23.5 px box | TradingView's box. It makes the button 65.5 px in any font, rather than a width worked out from the text. A font wider than the Mac's runs a pixel into the button's padding |
| The interval menu's + kept at 17 px, its label cut with an ellipsis | The cause of its half-pixel offset (SPEC §11, item 216): the row squeezed the 17 px icon to 16.5 px when "Add custom interval…" was wider than the 139.5 px left for it (the cloud's font), not the menu's place at a fraction of a pixel. TradingView's label fits on the Mac |
| The right toolbar's Object tree button kept as ours | It isn't the menu's Visual order icon: 56 × 48 device px against 57 × 40 (TradingView's GIF of October 2025) |
| A sixth browser test: the left toolbar's padlock and trash against your screenshot 08 | Found by the mutation checks: only the chart page's visual baseline held them, and the Mac renews it |

**Provisional** (SPEC §11, items 306 to 314), each a short look in TradingView:
- a shut padlock: a locked drawing's Unlock, and Lock all drawings while on;
- the menus' Show eye, on a hidden drawing;
- the outlined star of an interval or tool not yet a favorite;
- a folded section's caret in the interval menu;
- the color pill for several colors at once, and for a transparent color (not built);
- the dashed and dotted Line style icons;
- the floating toolbar's hover color on its darker bar;
- TradingView's drawings' menu in 2026 (fitted to its images of October 2025);
- the + in Symbol Search and the alerts panel, still 1 px.

**Checks (cloud):**
- the browser tests (`icons.spec.ts`, 6, new), at 2×, against your screenshots 03, 07, 08, 09 and 10 and the sizes measured on TradingView's Help Center image (its images stay out of the repository): the floating toolbar part by part, 0.00 to 1.33 gray levels per CSS px (the limit 1.5), the grip's dots 85 in their middles as TradingView's; the shadow within 0.010 to 0.017 on average; the menu's icons within 0.1% to 4.2% of their ink; the +'s bars 78, 219, 219 and 78 across; the left toolbar's padlock and trash, 6.0% and 3.7% of TradingView's ink (a device px off, 46% and more). `shapes.spec.ts`'s thickness button changed to 65.5 px;
- 17 mutation checks, each icon or rule broken once, all caught; the files put back byte for byte after each. Two gaps were found this way and closed: the grip's old color passed at first, as its box is mostly the bar, so the test now takes its dots alone; and the left toolbar's icons had no test but the visual baseline (above);
- typecheck and lint clean, run again on the final tree. A first typecheck failed on the new test file (a tuple read as an array), fixed. The unit tests pass, the same in number, as no unit test draws an icon: core 505, chart 408, web 395, gateway 614 (77 live ones skipped), Pine 457, indicators 78;
- the whole browser suite without its visual and performance tests: 398 of 402, `icons.spec.ts`'s six among them. The 4 failures are the cloud's known font and pixel checks, with the same numbers as before (50.21875 for 51, 128.71875 for 129.5, 35.75 for under 1.5, 252.0625 for 252). A first full run, before the sixth test, gave 397 of 401, the same four failing;
- the eight drawing speed tests, one at a time after it: 8 of 8;
- a real check against our own gateway on 5191 (an empty data folder) with OKX's data (OKX:BTCUSDT 1h), in a browser at 2× driven as by hand, run twice. The first run's left toolbar shots were taken while the coin logo prompt's backdrop was still fading, so they were set aside; the second waited for it. A curve's and a double curve's toolbars gave the test's very numbers against your screenshots 09 and 10; the drawings' menu showed its icons on whole device pixels, each › 12 × 15 px; a hidden curve's Object tree menu showed Show with an eye and no slash; the interval menu's + was on whole device pixels, 78, 219, 219 and 78 across, its label cut with an ellipsis in the cloud's font; the favorites toolbar had the bar's color and shadow; the left toolbar's padlock and trash were 6.0% and 3.7% from your screenshot 08, the shackle swung open while off and shut while on. No page errors; the console's only errors were 502s from symbol lookups this cloud can't reach.

**On the Mac, after merging:** no gateway change, so nothing to restart; reload the page. Renew the two visual baselines the icons change, the chart page (the left toolbar's Lock all drawings and Remove objects) and the interval menu (the +, the carets and the stars), looking at each first. Then `pnpm verify`, whose `icons.spec.ts` is the first measure of the icons on the Mac's own GPU, and the hand checks in §9, with the screenshots SPEC §11 items 306 to 314 ask for.

## 2ah. Typing on lines (7 December)

**Asked:** after pull request #34 merged, "YES BUILD IT CAREFULLY as always" (7 December), to the plan of 6 December: "YES to build typing on lines on `claude/keen-allen-7wubfe`, after moving it forward to `main` at `f0747cb` with no force?" The branch was moved forward from `80a71c6` to `f0747cb` with no force (their files were the same). Built on it for its own pull request; committed as `e88cdc1` on your YES, merged as pull request #35 on 7 December.

**What it does** (SPEC §5.27):

| Part | What you see |
|---|---|
| The eight lines | The trend line, ray, info line, extended line, horizontal line, horizontal ray, vertical line and Arrow are typed on, on the chart. The trend angle and the crossline have no text, as on TradingView |
| "+ Add text" | Select a line on its own with no text, and point at it: "+ Add text" shows where its text would go, faint, along the line, with an I-beam over it. On a ray it's halfway between the two points |
| Starting | Click "+ Add text": the "+" goes and you type, the caret before a faint "Add text". On a line with text, select it, then click its text: the caret goes after the text. A first click on a line that isn't selected only selects it |
| While typing | The text shows at once along the line, turned with it, where its alignment puts it. With the text on the line (Middle), the line is cut round the text as it grows. The chart's keys stay off; Enter makes a new line |
| Ending | Esc, a click elsewhere, the settings opening, or the line removed or locked. The whole edit is one undo step |
| Where the text sits | Where the chart draws it: the typing field lies on the same pixels, so nothing moves when typing starts or ends |
| Text color | Every line's floating toolbar has the T between Line color and the thickness, with text or without |
| A vertical line's Text orientation | A new row under "Text alignment": Vertical (the default, read upwards along the line, as before) or Horizontal (level: left of the line, on it with the line cut round it, or right of it; at the pane's top, middle or bottom). Kept in templates |
| Kept | In `data/drawings.json` (protocol 24); older drawings read unchanged, a vertical line's as Vertical |

**Measured** (SPEC §4.33, §7.8): in TradingView's images of September 2025, a line's 20 px text has its letters' near edge 9.1 to 9.6 px from the line and their far edge 23.4 to 24.4 px. Our lines' text was placed 1 to 1.6 px from that, and is now placed as the typing field places it, about 0.5 px from it. Both numbers are worked out from the font's metrics, not measured here: the Mac's hand check measures them. On our chart, the field's text and the chart's own now cover the same pixels at every size: within 0.11 device px of each other, the ink's edges within 1 device px (SPEC §9).

**Changes to the plan, each for a reason:**

| Change | Why |
|---|---|
| The typing field has room round its lines, half its size | Found by this step's pixel checks: the field was as tall as its lines, and cut their descenders while typing (the last pixel of a 20 px text). D5a's rectangle, circle and ellipse had the same fault; D5a's pixel check used a Text, whose box pads its lines, so it didn't show. Fixed for all of them (SPEC §11, item 303) |
| A rectangle among the pixel checks | To check that fault in D5a's shapes, too |
| The typing field's lines on the chart's baseline at every size, and a turned field placed by its transform alone | Found by the pixel checks at 14 px, the size most drawings' text starts at: the field's lines sat a CSS px lower than the chart's (2 device px at 2×), so the text jumped up as the typing ended, on D5a's Text and shapes too. The page rounds a font's height at its pixel ratio and the chart's canvas at its CSS size; the field now measures the page's own baseline and moves its lines onto the canvas's. A turned field's own place was also put on a whole device px, up to half of one off; it's now placed by its transform alone (SPEC §3, §4.33, §11 item 305) |
| The pixel checks at 14 and 20 px, and at every size the Size menu has, measured by a fit | The first checks, at 20 px alone, passed: the page and the canvas round alike there. The middle of a turned text's ink proved a poor measure (the page draws turned glyphs a percent or two heavier from one end to the other), so the checks fit the shift that best lays the drawn text on the typed text |
| The vertical line's Extend | The plan said ours stays in its own pane. It doesn't: since D1 it crosses every pane, as TradingView's does with its Extend checkbox on, its default. What's missing is the checkbox (SPEC §11, item 304), found in TradingView's Help Center images while writing these docs |

**Provisional** (SPEC §11, items 299 to 302 and 304), each a short look in TradingView:
- Enter in a line's text, and a double-click on it;
- a vertical line's level text: how far it sits from the line and the pane's edges, and Center;
- an info line's floating toolbar;
- typing on a line in the dark theme;
- the channels', pitchforks' and markers' text, still placed the old way, worked out as 1 to 1.6 px from TradingView's.

**Checks (cloud):**
- the cause measured first (SPEC §4.33): a text area over a canvas in a blank page, at 2×, at every size from 10 to 40 px, bold and italic too: the page's baseline was where its rounding at 2× puts it, at each size;
- the pixel checks, failing before the fix and passing after it (device px at 2×; a quarter of one allowed): before, 8 of 13 failed: every check at 14 px (the ink's edges 2 device px apart, the typed text that much lower), a Text's at 14 px, the sloped line's at 20 px (the turned field's own place rounded), and every size's at 10 px (1 device px). After, all 14 pass (the every-size check is now two tests), the text within 0.11 device px;
- mutation checks, each rule broken once, all seven run again with the final tests and all caught (each with its count in SPEC §9): the shift onto the chart's baseline taken out (8 browser tests fail), a turned field placed by its own box as before (3: 0.48 device px off on a sloped line at 14 px), the field not turned (5), no room round its lines (11), a click tested where the text would be unturned (11), no T on the lines (1), no Text orientation (4); each also fails unit tests but the shift, which the unit tests give themselves (they run with no page to measure in). The working tree afterwards was as before, byte for byte;
- typecheck and lint clean; the unit tests pass: core 505 (6 new, 2 changed), chart 408 (22 new), web 395 (3 new, 2 changed), gateway 614 (77 live ones skipped), Pine 457, indicators 78;
- the whole browser suite without its visual and performance tests: 392 of 396. The 4 failures are the cloud's known font and pixel checks, with the same numbers as before (50.21875 for 51, 128.71875 for 129.5, 35.75 for under 1.5, 252.0625 for 252). A first full run had the every-size check as one test, which ran past its 30 s under the suite's load (30.1 s; 24 s alone): split in two (14.9 and 16.6 s alone), both pass;
- the eight drawing speed tests, one at a time after it: 8 of 8;
- a real check against our own gateway on 5191 (protocol 24, an empty data folder) with OKX's data, in a browser at 2× driven as by hand, run twice with the same results: the eight lines drawn, "+ Add text" on each along it, typed, saved once at Esc, the T on each toolbar; the drawn text within 0.02 device px of the typed text on six lines and a Text at their default sizes, the very same pixels on the horizontal line and ray; the horizontal line cut round its text (53.32 px, then 84.42); a vertical line's Text orientation set Horizontal, its text left of the line, centred and right (9.67 to 59.51 px from it), kept in a template a second line took; one undo step; all ten drawings back after a reload; a double-click on a selected line's text selecting the word under it, with no dialog ("typed" on the trend line, on a horizontal ray and on a Text), and on each not selected its settings. The console's only errors were 502s from symbol lookups this cloud can't reach. A first run this morning only emulated 2×, which leaves the chart's canvas at 1×, so its pixel numbers were set aside.

**On the Mac, after merging:** restart `pnpm dev` (protocol 24). No visual baseline changes for this step: none has a drawing. Then `pnpm verify`, whose pixel checks are the first measure of the typing field on the Mac's own font (SPEC §11, item 305), and the hand checks against TradingView in §9, with the screenshots SPEC §11 items 299 to 304 ask for.

## 2ag. The extended-hours test waiting for its request (6 December)

**Asked:** after pull request #33 merged, "YES go ahead" (6 December), to fixing SPEC §11's item 298 in the test alone. On `claude/keen-allen-7wubfe`, moved forward to `main` at `0b987e8` (no force), for its own pull request; committed as `80a71c6` on your YES, merged as pull request #34 on 6 December.

**What changes:** `extended-hours.spec.ts`'s "day charts stay on the regular sessions with extended hours on" waits for the day chart's bar request, then checks that it asks for no extended session. Before, it read the last request once, as soon as the legend said "1D". The app doesn't change.

**Why it failed now and then:** the app writes the legend (`ChartSession.ts`, `legend.setInstrument`) before it asks for the bars (`api.getBars`). On a busy machine the "1D" request could reach the test's fake gateway after the test had read the last request, the 5-minute chart's. It failed once in the cloud's full run of 6 December (§2af).

**Why the session isn't waited for too:** it comes in the same request as the "1D", so once that request is in, its session is there to read. A second wait could pass on a later request and hide a wrong first one.

**Checks (cloud):**
- with the day chart's request held back 300 ms in the page, on `main` at `0b987e8`: the test as it was fails 3 runs of 3 ("5" where it wanted "1D"); the fixed test passes 3 of 3;
- it still catches what it's for: with day charts given the extended session (the app's rule for extended hours without its intraday check), the fixed test fails, finding a session in the "1D" request;
- `extended-hours.spec.ts` ten times over with 3 workers: 100 of 100;
- typecheck and lint clean; the unit tests pass, unchanged: core 499, chart 386, web 392, gateway 614 (77 live ones skipped), Pine 457, indicators 78;
- the whole browser suite without its visual and performance tests: 368 of 372, the fixed test among them. The 4 failures are the cloud's known font and pixel checks, with the same numbers as before (50.21875 for 51, 128.71875 for 129.5, 35.75 for under 1.5, 252.0625 for 252);
- the seven drawing speed tests, one at a time after it: 7 of 7.

**On the Mac, after merging:** nothing to restart. `pnpm verify` runs the fixed test with the rest.

## 2af. The view when older bars arrive, and the shapes' floating toolbar as TradingView's (6 December)

**Asked:** "YES GO AHEAD  CAREFULLY" (6 December), to the plan for SPEC §11's items 291 and 290, the two found during D5a (§2ae). Built on `claude/keen-allen-7wubfe` on top of D5a's commit `788a821`, for the same pull request; committed as `a54ecd2` and merged with D5a as pull request #33 on 6 December.

**What changes** (SPEC §5.27):

| Part | Before | Now |
|---|---|---|
| Scrolling back into older history | When the page of older bars came, the view jumped: the keys, the wheel and a drag each landed on bars 804 to 1,000 of 2,000 | The view stays on the bars you were looking at; a scroll made as the page lands moves from them, by what you asked |
| The floating toolbar's order | Line color, the thickness, Line style, a separator, Background, Text color, a separator | TradingView's: Templates, Line color, Background, Text color, the thickness, Line style, then Settings, Lock, Remove and More; no separators |
| Line style on it | On every shape | Only where the line has one: the lines, channels, pitchforks, curves, path and polyline, and the rectangle's and rotated rectangle's border; not a circle's, ellipse's, triangle's, arc's or brush's |
| A circle's and an ellipse's Text color (T) | Always | Once it has text, or while you type in it |
| The thickness button | "2px", in 12 px | "— 2px": a line as thick as the drawing's, then "2px" in 14 px |
| Spacing | Buttons 2 px apart, the first 18 px in | 4 px apart (38 px from one to the next), the first 26 px in; the favorites toolbar too |

**The jump's cause** (SPEC §4.32), read in Lightweight Charts' own code (5.2.1, ours, and 5.3.0) and reproduced with the library alone: it tells bars added on the left from bars added on the right by its first time. The invisible anchor series (16 November) got the page's first time before the candles, so the candles' older bars looked added on the right, and the library moved the view back by their count. Now the candles get the page first. A scroll asked for in the same frame was counted in the old bar numbers: it's moved by the bars added.

**A correction to the plan, found while writing these docs:** the plan took the Line style off the rectangle's and rotated rectangle's toolbars too, from TradingView's GIFs of November 2024 and the Charting Library alone. TradingView's newer sources say they have one: its blog of 5 February 2025 ("Dashed borders for rectangles"), its Help Center image of a rectangle's toolbar of 7 November 2025, with the Line style button, and its Help Center's rotated rectangle, "solid, dashed, or dotted". Both keep their Line style, under the YES's own rule, "Line style only for tools that have one".

**Measured** (SPEC §7.8): TradingView's toolbar at 2×, in its GIF of a circle (November 2024, light) and your screenshot of its double curve (30 November, dark), which agree to the pixel: 38 px tall; 34 px buttons, 4 px apart; the first 26 px from the left edge; the thickness button 64 to 66 px wide, 8 px in, an 18 px line as thick as the drawing's, 8 px, then "2px" in 14 px; no separators.

**Provisional** (SPEC §11):
- the toolbars of a rotated rectangle, triangle, arc, brush and polyline, which no source shows (item 297);
- the T's rule, as TradingView's follows a "Text" checkbox ours doesn't have (item 295).

**Checks (cloud):**
- typecheck and lint clean;
- the unit tests pass: core 499 (1 new, 1 changed), chart 386 (5 new), web 392 (9 new), gateway 614 (77 live ones skipped), Pine 457, indicators 78;
- the browser tests: `chart.spec.ts` (4 new: the view kept after the keys, the wheel and a drag, and a scroll as the page lands; each fails on the code before the fix: the view at bar 804 where it should stay at 1,377 to 1,379, the scroll's at 367 for 1,367); `shapes.spec.ts` (1 new: the layout, measured; 1 changed: every shape's buttons in TradingView's order); `text.spec.ts` (1 new: an ellipse's T). The nine drawing specs: 118 of 118;
- mutation checks, each rule broken once: 14, all caught (the anchor first again, no shift, the shift ignored, always asked for or the wrong way; the line style for every line, the rectangle's taken off; the T always, never, not while typing; the buttons 2 px apart, a separator back, the thickness line always 2 px, the grip 14 px). One more, the candles first on every load, not only for a page of older bars, failed no test, and rightly: the anchor still holds the last load's first time then, so the candles are never alone; a reload keeps the 16 November order all the same;
- the whole browser suite without its visual and performance tests: 367 of 372. 4 failures are the cloud's known font and pixel checks, with the same numbers as before (50.21875 for 51, 128.71875 for 129.5, 35.75 for under 1.5, 252.0625 for 252). The fifth is a test that reads a request too soon, not this change (below, and SPEC §11, item 298);
- the seven drawing speed tests, one at a time after it: 7 of 7.

**The real check** in the cloud, against our own gateway on 5191 with an empty data folder and the web app's dev server, on OKX's data (OKX:BTCUSDT 1h), in a browser driven as by hand. Scrolling back until OKX's page of 1,000 older bars came in:

| Scrolled back by | The page of older bars | The bar in the middle of the view | Where the view settled |
|---|---|---|---|
| The keys (Ctrl+← twice, 20 bars) | Landed after the keys: 1,000 bars became 2,000 | 14 Nov 18:00 just before it landed, and just after | 20 bars back from where it was, as asked |
| A sideways wheel (10 bars) | The same | 15 Nov 04:00 before, and after | 10 bars back, as asked |
| A drag of 320 px at 6.03 px a bar, three times | Once during the drag, twice just after it | Where it landed mid-drag, the view moved 1.33 bars in that step: the drag's own 8 px | 50.67 bars back each time, whenever the page came: the drag's own move. Lightweight Charts starts a drag's scroll at its second move, so 304 of the 320 px scroll (50.4 bars); 0.3 bars of it is unexplained, the same in every run |

Before the fix, each of these landed on bars 804 to 1,000 of the 2,000 (§2ae).

The floating toolbar, each shape drawn from the menu:
- the rectangle's and rotated rectangle's: Templates, Line color, Background, the thickness, Line style, Settings, Lock, Remove, More;
- the circle's, ellipse's, triangle's and arc's: the same without Line style;
- the curve's: no Background;
- the polyline's: with Background and Line style;
- the brush's: Line color and the thickness alone.

The rectangle's toolbar measured: 38 px tall, the grip "Drag" then the first button 26 px in, every gap 4 px, the buttons 34 px. The thickness button is 66.45 px wide: its line 8 px in, 18 px long and 2 px thick, "2px" in 14 px. At 1, 3 and 4 px the line was 1, 3 and 4 px, and 4 was saved.

The circle: no T just drawn; the T at once when clicked to type in "+ Add text"; still there with "Pivot" saved; gone again after ⌘Z (Ctrl+Z here). After a reload, all nine drawings were back. No page errors. The console's only errors were 502s: one load gives 22, each a symbol lookup for the default watchlist's Binance pairs, which this cloud can't reach. Only our own data folder was written.

**Found, not fixed** (each for its own YES):
- the circle's, ellipse's, triangle's, arc's and brush's settings still offer a line style, which TradingView's don't have (SPEC §11, item 292);
- the toolbar's icons and color: TradingView's Templates are three squares and a plus, its Settings a hexagon, its More three rings, its bar #131313; ours differ (item 293);
- Add alert, between Settings and Lock on TradingView's rectangle: alerts on drawings are D6's (item 294);
- a circle's and an ellipse's "Text" checkbox (item 295);
- **a rectangle's Text color:** TradingView's image of 7 November 2025 shows a T on a rectangle with no text shown, where D5a's rule (from its GIFs of 2024) gives none. The circle's and ellipse's rule rests on images as old. Your screenshots of a rectangle and a circle just drawn and selected, on today's TradingView, would settle both (item 296);
- **a browser test that reads a request too soon:** `extended-hours.spec.ts`'s "day charts stay on the regular sessions with extended hours on" failed once in this run, reading the last bar request as "5" where it wanted "1D"; it had passed in the 18 earlier full runs whose logs are kept in the cloud. It waits for the legend's "1D", then reads the last request once, but the app writes the legend before it asks for the bars. On the code before this change (`788a821`), with the day chart's request held back 300 ms, the test fails the same way ("5" for "1D"), and passes when it waits for the request with `expect.poll`, as the test above it does. The fix is that wait, in the test alone (item 298); made on 6 December (§2ag).

**On the Mac, after merging:** nothing new to restart for these. Hand checks against TradingView: scroll back past the first page by the keys, the wheel and a drag, and watch the view stay; select each shape and compare its floating toolbar.

## 2ae. Drawing tools, D5a: the Text, typing on the chart, the Annotation group (5 and 6 December)

**Asked:** after pull request #32 (D4c) merged, "YES GO AHEAD, and RESEARCH carefully as always", then "DO PROPER RESEARCH AND FIND OUT. BEFORE STARTING ANY DEVELOPMENT YOU MUST HAVE CLEAR UNDERSTANDING OF THE PRODUCT" (5 December). The plan's question was answered "Can you complete the research on "Still open, said plainly:" part. you always can download whatever needed for the research purposes- YES. Research the unknown parts. then Dive into the Building part as always". Built on `claude/keen-allen-7wubfe`, started again from `main` at `c33f403`, for its own pull request; committed as `788a821` on your YES, merged with §2af's fixes as pull request #33 on 6 December.

**What it does** (SPEC §5.27):

| Part | What you see |
|---|---|
| The Annotation group | A new button on the left toolbar after Geometric shapes, a "T". Its menu, 192 px wide: "TEXT AND NOTES" with the Text. The rest of TradingView's list comes with D5b to D5d |
| A Text | One click places it, and you type at once where it stands: a faint "Add text" until you do. Enter makes a new line; Esc or a click anywhere else ends the typing. Blue (#2962FF), 14 px |
| Typing again | Click a Text to select it, then click its text: the caret goes after the text, as in TradingView's GIF. A click in the text then moves the caret |
| A rectangle, circle or ellipse | Selected alone with no text, it shows "+ Add text" in its middle while the pointer is on it: click it and type. One with text: click its text. A selected circle hides its centre handle while its middle holds text |
| The field | What you type sits exactly where the chart draws it, in its font, size and color: nothing moves when the typing ends (measured to the pixel) |
| While typing | The chart's keys stay off: the arrows, Backspace, Delete, digits and / edit the text. The floating toolbar keeps the typing going, and a color or size chosen there shows at once |
| Undo | What you typed, with the toolbar's changes meanwhile, is one undo step |
| A Text left empty | Never saved, and gone once you click away: TradingView's own rule, from its Charting Library |
| The box | In the Text's settings: Background (blue at 25% when on), Border (#707070) and Text wrap (200 px; a handle on the box's right edge then sets the width) |
| Anchor | On the floating toolbar between Lock and Remove, and in the right-click menu before Lock: an anchored Text stays where it is on the pane as the chart scrolls. Let go, it stays where it shows |
| The floating toolbar | A Text's: Templates, Text color, Font size, Settings, Lock, Anchor, Remove, More. A circle's and an ellipse's gain Text color |
| Settings | "Text", with Text and Visibility tabs; the text selected as it opens |
| Kept | In `data/drawings.json` (protocol 23); older drawings read unchanged |

**Measured** (SPEC §4.31, §7.8), on TradingView's Help Center images and GIFs (2024 to 2026):
- a new Text's "Add text" is its color at 50%;
- the box: padding a sixth of the size, lines the size tall, the border max(size/12, 1) px outside it;
- selected, a 2 px blue outline right outside the border;
- the caret 1 px wide, as tall as the text;
- the menu 192 px wide, its rows 40 px.

On our chart, the field's text and the chart's own cover the same 1,932 device pixels.

**Changes to the plan, each for a reason:**

| Change | Why |
|---|---|
| A Text left empty is never saved; the plan kept one | The Charting Library's v29.3.0 note, found after the plan |
| "+ Add text" shows only while the pointer is on the shape | The Charting Library's v28.0.0 ("appears on hover"), and TradingView's circle image of September 2025: none with the pointer away |
| A selected circle hides its centre handle while its middle holds text | TradingView's circle GIFs |
| A rectangle's toolbar has no Text color; a circle's and an ellipse's do | TradingView's GIFs |
| The selected drawing's text takes a press before a drawing over it | Ours, found by D4a's speed test |
| The caret after the text when typing starts | As the plan said. The first build put it at the click; it now matches the plan and TradingView's GIF |

**Provisional** (SPEC §11, items 273 to 290), each a short look in TradingView:
- today's Annotation menu (is the Anchored text row gone?), and an anchored Text's right-click menu;
- the caret, "Add text" and the anchor when on, in the dark theme (every image is light);
- a selected Text with Text wrap off;
- a double-click on a Text;
- the font sizes offered;
- a color changed from the toolbar while typing;
- the cursor over the text being typed;
- the icons, traced by eye.

**Checks (cloud):**
- typecheck and lint clean;
- the unit tests pass: core 498 (10 new, 1 changed), chart 381 (32 new), web 383 (16 new), gateway 614 (77 live ones skipped), Pine 457, indicators 78;
- the browser tests: `text.spec.ts` (13 new, and a speed test); `shapes.spec.ts`'s toolbar test changed (a circle's and an ellipse's Text color). The whole suite without its visual and performance tests: 362 of 366, the 4 known font and pixel checks failing with the same numbers as before; then the seven speed tests, all passing;
- the field over the drawn text, by its pixels: the same pixels typed and drawn, the same box to the pixel; with the field hidden for a moment, none;
- the new speed test, typing in a Text among 200 Texts: no long task at all;
- mutation checks, each rule broken once: 26, all caught (12 by the unit tests, 14 by the browser tests);
- a real check against our own gateway on 5191 (protocol 23, an empty data folder) with OKX's data, in a browser driven as by hand: the menu; a Text typed at once ("Breakout", "watch"), nothing saved while typing; typed in again with the caret after the text (14 of 14); a double-click typing in a selected Text, and opening an unselected one's "Text" dialog with its text selected; the toolbar's eight buttons and the sizes 10 to 40; anchored, the chart scrolled 106.7 bars and the Text moved 0 px, then let go from the right-click menu where it showed (0 px); a rectangle's "+ Add text" only while the pointer was on it; a circle's centre handle hidden; undo and redo; an empty Text gone; all three back after a reload, with their text and the size 20 (SPEC §9). No page errors; the console's only errors were 502s from exchanges this cloud can't reach.

**Found and fixed on the way:**
- the floating toolbar and the field shared a React key, so the field never closed: they're keyed apart;
- under React's StrictMode (the dev server), the field's cleanup ended the typing at once: it no longer does, and the chart pane ends it when the chart goes;
- an end of the typing from the store (the gear, a double-click, an undo) left the chart leaving the text out, so it would have been invisible: the field's cleanup now tells the chart;
- D4a's speed test found a trend line over a selected circle's middle taking the press meant for its "+ Add text": the selected drawing's text now takes it first (SPEC §11, item 277).

**Found, not D5a's, not fixed** (each for its own YES; both fixed since, §2af):
- **The view jumps when a page of older bars arrives**, on `main` too, whichever way you scroll back. Measured on OKX's real data (BTCUSDT 1h: 1,000 bars, then 1,000 older), against our own gateway, on `main` at `c33f403` (this branch gave the same):

  | Scrolled back by | Where it was | Where it should be | Where it landed |
  |---|---|---|---|
  | The keyboard's path, 120 bars | 2026-11-02 13:00 | 2026-10-28 13:00 | 2026-10-21 12:00 |
  | The wheel, 107 bars | 2026-11-19 05:00 | 2026-11-14 18:00 | 2026-10-21 12:00 |
  | A drag, 111 bars | 2026-11-19 01:00 | 2026-11-14 10:00 | 2026-10-21 12:00 |

  Each time it lands on bars 804 to 1,000 of the 2,000, the first page's oldest bar at its right edge, wherever it was. In the browser tests' chart (daily bars) the keyboard's path and the wheel jumped the same way (450 bars asked, 1,009 gone); a drag kept its dates there, as the fake gateway's page came while the button was still down. `prependBars` says the view stays where it is; it doesn't. The cause, read in Lightweight Charts 5.2.1's own code (`updateTimeScale`): it tells bars added on the left from bars added on the right by the time at its first index. `setSeriesData` gives the anchor series the new first time before the candles, so when the candles follow, the library takes the 1,000 older bars for new ones on the right and moves the view back by as many; it measures that move against the old last bar, so it stops at the old first bar. That's why the view's right edge lands on the old first bar, wherever it was (SPEC §11, item 291). The fix (the view kept on its bars, moved by the count added), with a browser test that fails today, is for its own YES.
- **The shapes' floating toolbar differs from TradingView's** (SPEC §11, item 290): TradingView's GIFs show Templates, Line color, Background, the thickness, Settings, Lock, Remove and More for a rectangle, a circle's with Text color after Background, and no Line style on either. Ours keeps D4b's order, with a Line style.

**On the Mac, after merging:** restart `pnpm dev` (protocol 23). Renew the chart page's baseline: the left toolbar has the new Annotation button. Then `pnpm verify`, and the hand checks against TradingView in §9, with the screenshots §11 items 273 to 290 ask for.

## 2ad. Drawing tools, D4c: the Arrows, and the line tools' settings as TradingView's (1 to 5 December)

**Asked:** after pull request #31 (D4b) merged, "YES GO AHEAD, and \ RESEARCH" (30 November), then the plan's question answered "YES build D4c CAREFULLY. as Always." Built on `claude/keen-allen-7wubfe` from `main` at `ee35e64`, for its own pull request, not committed.

**What it does** (SPEC §5.27):

| Part | What you see |
|---|---|
| The menu | Geometric shapes now has ARROWS between BRUSHES and SHAPES: Arrow marker, Arrow, Arrow mark up, Arrow mark down, each with its star and its icon traced from TradingView's |
| Arrow | A trend line with an arrow at its end: two clicks or a drag, blue, 2 px. Its settings are the trend line's |
| Arrow marker | Two clicks, the tail then the tip (Shift holds the tip at 45°): a filled #1E53E5 arrow, its body widening from the tail to a swept-back head, as TradingView draws it. Its text, bold 16 px, sits at the tail on the side away from the tip |
| Arrow marks | One click at the tip: up green (#089981), down red (#CC2F3C), always the same size; text under an up mark, over a down mark. One handle, at the tip |
| The line tools' Style tab | The Line swatch now shows a sample of the line, with the left and right ends as buttons beside it; Extend is one drop-down; Middle point; Price labels; then INFO with Stats as one drop-down of checkboxes ("Price range, ..."), Stats position and Always show stats. Every other line swatch shows its sample too, and the curves', path's, brush's and two channels' ends sit beside their swatch |
| The Text tab | Color, size, B and I on one row; the text; one "Text alignment" row, vertical then horizontal. A line's choices are now named as TradingView names them: "Top" is above the line. Your drawings' text stays exactly where it was: only the names changed |
| A selected drawing | Its labels on the price and time axes are TradingView's blue, with a blue band at 25% between them, whatever its color; its own Price labels stay in its color |
| Middle point | A ring in the line's color, shown while the line is selected (it was a dot, always shown) |
| Extended lines | An arrow end stays drawn at its point when the line extends past it (it disappeared) |
| A horizontal line's text | A new one's text sits on the line, centred, the line cut round it (it sat under the line) |
| Coordinates | "#1 (price, bar)", "#2 (price, bar)" |
| Kept | In `data/drawings.json` (protocol 22); older drawings read unchanged |

**Measured** (SPEC §4.30, §7.8): on TradingView's image of two Arrow markers, the outline we draw fits within 0.26 px RMS (0.7 px at most) once its 5 px rounded edge is counted. Its text sits 1 to 1.3 px nearer the tail than TradingView's. The Arrow marks: a 12 by 19.2 px head on a 10 by 10 px shaft. The selection's blue #2962FF on 12 images, its band at 25%. The middle point's ring 11.5 px across. The four icons, overlaid on TradingView's menu image, within 0.01 to 0.10 of an icon unit.

**One correction to the plan:** the plan of 30 November gave a fit of my own for the marker (head 26%, body 29%, 0.8 to 2.1 px RMS). It left the marker's rounded edge out. Measured again with the edge, the third-party construction fits far better (0.26 px), so that's what's built.

**Provisional** (SPEC §11, items 257 to 272), each a short look in TradingView:
- the Arrow marker's own dialog (no image of it exists anywhere): ours has Style "Background", Text without alignment, Coordinates, Visibility;
- what the end buttons open (ours: Normal and Arrow);
- the Stats drop-down with nothing ticked (ours: "None"), the end of the "Always show…" label, and the Stats position's choices;
- a short marker's head, and the marker's and marks' text gaps (1 to 1.3 px);
- the marker's and marks' floating toolbar (ours: their color alone);
- the dialog's control sizes, scaled from TradingView's 41 px to our 34 px;
- the dark theme (TradingView's images are all light).

**Checks (cloud):**
- typecheck and lint clean;
- the unit tests pass: core 488 (7 new), chart 349 (22 new, 1 changed), web 367 (1 changed), gateway 614 (77 live ones skipped), Pine 457, indicators 78;
- the browser tests: `arrows.spec.ts` (8 new, and a speed test). Six older tests changed with the dialog: the Brushes and Shapes menus (the Arrows section), a brush's, a path's and a curve's ends now buttons, Extend a drop-down, and D3b's Template menu test given a window with no room under its button (the Style tab got shorter). The whole suite without its visual and performance tests: 349 of 353, the 4 known font and pixel checks failing with the same numbers as before; then the six speed tests, all passing;
- the new speed test, drawing a marker over 100 markers and 100 marks: three runs, no long task at all;
- mutation checks, each rule broken once: 29, all caught (20 by the unit tests, 9 by the browser tests);
- a real check against our own gateway on 5191 (protocol 22, an empty data folder) with OKX's data, in a browser driven as by hand: the menu; an Arrow and its dialog, extended with its arrow kept; an Arrow marker with "Up?" at its tail; Arrow marks with "Buy" under the up one; a trend line's Stats, right end and text "Breakout" above it as "Top"; the selection's blue on both axes; a horizontal line's text starting "Middle"; all six back after a reload. No page errors; the console's only errors were 502s for exchanges this cloud can't reach.

**Found and fixed on the way:**
- the Arrow first opened a shape's Style tab (its group is the Geometric shapes'); it now opens the trend line's;
- my first pixel checks read the test screenshots at 1×; the tests run at 2×.

**On the Mac, after merging:** restart `pnpm dev` (protocol 22); `pnpm verify` (D4c changes the Geometric shapes menu, not the chart page the visual tests take, as far as the cloud can tell); then the hand checks against TradingView in §9, with the screenshots §11 items 257 to 272 ask for.

## 2ac. Drawing tools, D4b: the Path, Polyline, Brush and Highlighter; the curves as TradingView's; every shape's line on the toolbar (30 November)

**Asked:** after pull request #30 (D4a) merged, your screenshots of TradingView's curve and double curve beside ours ("i want exact like tradingview, the points used to make changes in the curves are far outside in our case") and of an arc's floating toolbar ("keep the line thickness in pixel"); then D4b with those fixes in it, on your "YES BUILD CAREFULLY.". Built on `claude/keen-allen-7wubfe` from `main` at `b3a952c`, for its own pull request, not committed.

**What it does** (SPEC §5.27):

| Part | What you see |
|---|---|
| The menu | Geometric shapes now opens with BRUSHES (Brush, Highlighter), then SHAPES with the Path after the Rotated rectangle and the Polyline after the Ellipse, each with its star and its icon traced from TradingView's |
| Path | Click by click, the next point following the pointer; a double-click on the last point (or Esc, or a right-click) finishes it, and the double-click opens no settings. Blue, 2 px, an arrow at its end |
| Polyline | The same, and a click on its first point (with three placed) closes it into a shape, filled #00BCD4 at 20%; finished any other way it stays open, unfilled |
| Brush and Highlighter | Press and drag: the stroke follows the pointer between bars, smoothed, the magnet left out. The tool stays chosen for the next stroke until a right-click or the cursor. The Brush cyan, 2 px, its background off (on, it fills the stroke to the line joining its ends); the Highlighter red at 20%, 20 px wide, no darker where it crosses itself |
| Editing | A path's and polyline's handles each move their point; a stroke's two end handles move it whole; a closed polyline's inside takes a press. On the axes, the span they cover, without labels |
| Settings | Style and Visibility: a path's Line and its ends; a polyline's Border and Background; a brush's Line, its ends and Background; a highlighter's color alone, with its opacity |
| The curves | Their handles now sit on them, as TradingView's: the curve one smooth curve through its bend handle, the double curve through all four handles; no guide lines. An older file's curves are converted once when the gateway reads it, so they look as before |
| The floating toolbar | Every shape now has Line color, thickness ("2px") and style: the rotated rectangle, circle, ellipse, triangle and arc had none. A filled shape has its Background button; a curve, path or brush has none, as TradingView's curves don't; a highlighter only its color |
| Kept | In `data/drawings.json` (protocol 21): 2 to 1,000 points for the four, a polyline's `closed`, the curves' points on them, and `curvesThrough` in the file |

**Measured** (SPEC §4.29, §7.8): your screenshots of TradingView's curves: its curve is one quadratic through its bend handle at its middle (1.09 px RMS over 3,089 pixels); its double curve three cubic pieces through its four handles (1.12 px RMS over 4,736 pixels; no single cubic comes closer than 3.73 px). Ours are those constructions: in the real check, every handle lay 0.00 px from the drawn curve. From TradingView's images: the polyline's fill 20%, the brush's 10%, the highlighter 20% and 20 px. The four icons, overlaid on TradingView's menu image: within 0.04 to 0.16 of an icon unit on average.

**Provisional** (SPEC §11, items 244 to 256), each a short look in TradingView:
- how near a click must be to finish a path (12 px here) and whether a right-click finishes a Path, as it does a Polyline;
- what a stroke's end handles do when dragged (ours: move it whole) and how its points are spaced (3 px) and capped (1,000);
- a selected highlighter's band on the axes (faint, its own 20% color);
- where TradingView puts a curve's bends after its two clicks;
- TradingView's thickness button shows a short line beside "2px"; ours "2px" alone.

**Checks (cloud):**
- typecheck and lint clean;
- the unit tests pass: core 481 (10 new), chart 327 (24 new, 4 changed), web 367 (3 new), gateway 614 (1 new; 77 live ones skipped), Pine 457, indicators 78;
- the browser tests: `brushes.spec.ts` (7 new), `shapes.spec.ts` (1 new, 2 changed). The whole suite without its visual and performance tests: 341 of 345 in the main run, the 4 known font and pixel checks failing with the same numbers as before; then the five speed tests, all passing;
- the drawing speed tests now run after the others, one at a time (the `speed` project: D1's, D2's, D3a's, D4a's and D4b's new one). Three runs: D4b's stroke over 100 drawings, 40 of them strokes of 1,000 points, its longest task 56, 64 and 54 ms; the four others none over 50 ms;
- mutation checks, each rule broken once: 26, all caught (22 by the unit tests, 3 by the browser tests, 1 by the gateway's);
- a real check against our own gateway on 5191 (an empty data folder) with OKX's data, in a browser driven as by hand: the menu; a path finished by a double-click (no settings opened); a polyline closed on its first point and one finished by a right-click (no menu); brush strokes with the tool kept, then left by a right-click; a highlighter stroke; the curves' handles 0.00 px from the curves; each shape's toolbar buttons; the four dialogs; undo and redo; everything back after a reload. Run before and after the speed fixes, the same both times. No page errors; the console's only errors were 502s for exchanges this cloud can't reach.

**Found and fixed on the way:**
- D4b's speed test failed at first (tasks of 82 to 111 ms): every pointer move worked every drawing's shape out again, smoothing 40 long strokes, and the still layers wrote every point into their key. Now each drawing's shape is kept while it and the view stay, the smoothing uses running sums, and the axes' bands are worked out only for drawings selected;
- the speed test itself read the chart's whole drawing list (40,000 points) before reading its long tasks, which made long tasks of its own; it now waits for the save at the gateway instead.

**Found, not changed:**
- (SPEC §11, item 256) in the cloud, the menu's Rectangle row shows "Recta…" beside "Alt + Shift + R" (Linux and Windows write the shortcut out); a Mac's "⌥ ⇧ R" fits. From D4a;
- the gateway's open interest test "on their exchange only, the rest going where they went" failed once, in one full run of the unit tests on 30 November, and its message wasn't kept. It hasn't failed since: four full runs and twelve runs of its file under load. Its adapter's clock is fixed in the test, and D4b touches nothing it uses. If it fails again, keep its output: a test that fails now and then gets its cause found (AGENTS.md).

**On the Mac, after merging:** restart `pnpm dev` (protocol 21; the gateway converts an older file's curves as it reads it, then writes them so); `pnpm verify` (D4b changes nothing the visual tests take, as far as the cloud can tell); then the hand checks against TradingView in §9.

## 2ab. Drawing tools, D4a: the Geometric shapes group's first eight shapes (29 November)

**Asked:** after pull request #29 merged, D4's research (every unknown looked into first, as you asked: TradingView's Help Center articles and their images, its blog, the Charting Library's defaults, a third-party library, other languages), then its plan in three parts; you answered "YES build D4a CAREFULLY. always remember core values". Built on `claude/keen-allen-7wubfe` from `main` at `1cc4cac`, for its own pull request, not committed.

**What it does** (SPEC §5.27):

| Part | What you see |
|---|---|
| The group | A new button in the left toolbar after the Lines tools, showing the last shape chosen (the Rectangle at first). Its tab opens the menu: SHAPES, with Rectangle (⌥⇧R), Rotated rectangle, Circle, Ellipse, Triangle, Arc, Curve and Double curve, each with its star. ⌥⇧R (Alt + Shift + R elsewhere) picks the Rectangle |
| Drawing | Rectangle: two clicks, Shift for a square. Rotated rectangle: three (a corner, the first edge, the width). Circle: the centre, then the radius. Ellipse: three (one axis, then the other half), or with Shift a circle after two. Triangle: three corners. Arc: its two ends, then its bulge. Curve and Double curve: two clicks, bent at once, then bent further by their handles |
| The look | TradingView's colors (the rectangle purple, the rotated rectangle green, the circle orange, the ellipse red, the triangle teal, the arc pink, the curve blue, the double curve violet), 2 px, their backgrounds at 20% (the curves' off at first); the arc as TradingView draws it |
| Editing | Each shape's handles as TradingView's images show them: the rectangle's 8 (round at its corners, square halfway along its edges), the rotated rectangle's 6, the circle's 2, the ellipse's 4, the triangle's and the arc's 3, the curves' ends and bends (with thin guides while selected). A press inside a filled shape takes it; a line drawn over a shape is taken first |
| Settings | Each shape's own tabs, as TradingView's: the rectangle's Extend, Border, Middle line and Background, its Text (Top above it, Middle inside it and wrapped, Bottom below it) and Coordinates; the rotated rectangle's and the arc's Style and Visibility only; the circle's and the ellipse's text in their middle; the curves' line ends, Extend and Background. The floating toolbar adds a Background color; its line color sets the border only |
| Kept | In `data/drawings.json` (protocol 20: up to four points, a rectangle's middle line) |

**Measured** (SPEC §7.8): the menu from TradingView's images (40 px rows, 24 px section titles; 240 px wide in 2026); the eight icons traced from its menu image and compared side by side; the arc (a 60° arc stretched to its bulge fits TradingView's within 0.47 px over 345 columns, where a parabola is 1.27 px off); the arc's fill (#E91E63 at 20.0%).

**Provisional** (SPEC §11, items 229 to 242), each a short look in TradingView:
- the menu's width and colors in your dark theme;
- what each of a rotated rectangle's six handles does, and the circle's, ellipse's and arc's handle rules;
- whether a curve's bend handles sit on the curve or off it (ours: off, on its bend points);
- whether the chart pans from inside an unselected filled shape (ours: the press takes the shape);
- the shapes' axis labels where TradingView's images show none (the ellipse, the arc, the curves).

**Checks (cloud):**
- typecheck and lint clean;
- the unit tests pass: core 471 (7 new), chart 303 (41 new), web 364 (3 new), gateway 613 (77 live ones skipped), Pine 457, indicators 78;
- the browser tests: 10 new in `shapes.spec.ts`, three of them reading the chart's pixels (the circle's and rectangle's text, a curve's guides, the middle line's cut). The whole suite without its visual and performance tests: 338 of 342, the 4 known font and pixel checks failing with the same numbers as before. In the first full run D3a's speed test failed once (below); it passed in the two runs after;
- mutation checks, each rule broken once: 56, 55 caught. The first pass missed 9; 8 then got tests and are caught, and the ninth changes nothing (a rotated rectangle's third point kept where it was draws the same far edge);
- a real check against our own gateway on 5191 (an empty data folder) with OKX's data, by hand in a browser: the eight shapes drawn from the menu and saved with their points and colors; a circle's edge dragged (its radius 66 to 96 px, its centre kept); the rectangle's Extend right, Middle line and text set in its dialog and saved, undone and redone; the Object tree naming all eight with their icons; copy and paste; a template saved; a shape starred onto the favorites toolbar; everything back after a reload. No page errors; the console's only errors were 502s for the watchlist's symbols on exchanges this cloud can't reach.

**Found and fixed on the way:**
- a comment on the ellipse's Shift circle said its third point lies a whole axis out; the code, and its test, put it half the axis out: the comment now says so;
- the rules no test covered yet (above) now have tests.

**Found, not changed** (SPEC §11, item 243): D3a's speed test saw one task of 113 ms (budget under 100 ms) in the cloud's first full run. Measured against `main`'s code: alone or three at a time, no long task with either; beside the Object tree's tests, which load pages, tasks of 50 to 96 ms with both; the drag's main-thread time within 5% of `main`'s. A page loading beside it made it, not D4a. Running the drawing speed tests one at a time, as the perf tests are, would end it, on your YES.

**Found on the way, for D4c** (SPEC §11, item 242): TradingView's line tools' dialog differs from D1's. It has one Extend drop-down, the stats in one drop-down under INFO, and one "Text alignment" row whose "Top" puts the text above the line, where D1's dialog says "Bottom".

**On the Mac, after merging:** restart `pnpm dev` (protocol 20); renew the chart page's visual baseline (the toolbar's new button), then `pnpm verify`; then the hand checks above against TradingView.

## 2aa. Drawing tools, D3c3: "Manage layout drawings", hiding the bars, the Hide menu (29 November)

**Asked:** after pull request #28 merged, D3c3's research (every unknown looked into first, as you asked), then its plan; you answered "YES to build D3c3 CAREFULLY". Built on `claude/keen-allen-7wubfe` from `main` at `d4071c1`, for its own pull request, not committed.

**What it does** (SPEC §5.27):

| Part | What you see |
|---|---|
| "Manage layout drawings" | The Object tree toolbar's right button. Every symbol with drawings, most first, each with its count. A symbol under the pointer: "Remove all drawings for this symbol", asked first ("Remove drawings?", TradingView's words). Opened: its drawings with their icon, name and last change ("Nov 29, 2026 15:49 GMT+5:30"), each with "Remove drawing" (not asked). Its sort menu: by name either way, or by date either way, newest first at first, kept in this browser |
| Removing | The chart's own symbol's drawings go as an edit, ⌘Z brings them back; another symbol's are gone for good, as TradingView says |
| A drawing's last change | Set by the gateway when it saves a drawing that's new or changed (protocol 19). Your drawings from before show no date until they change |
| Hiding the bars | The Object tree's eye on the symbol's row: no candles and no price label, the scale as it was; the row and the legend's title gray; the legend's crossed eye shows them again. Kept across symbols and reloads |
| The Hide menu | The left toolbar's eye has a tab: Hide drawings, Hide indicators, Hide all. A choice hides at once and stays the button's mode, its badge a brush, "fx" or none; the button (blue while on) and ⌘⌥H hide and show that. Hide indicators keeps the panes and grays the legend rows; Hide all never hides the bars. A new drawing brings the drawings back |

**Measured** (SPEC §7.8): the dialog and its question from TradingView's Help Center images of November 2026 at 2× (480 px wide, 50 px rows, 20 px title, 14 px names, 12 px counts and dates; the question 40 px in, its words wrapping where TradingView's do); the Hide menu and the lit button from its GIF of November 2024 (#2962FF, #1E53E5 under the pointer).

**Provisional** (SPEC §11, items 217 to 228), each a 30-second look in TradingView:
- with an RSI in its own pane, what Hide indicators does to the pane and its legend;
- the eye's icon after "Hide all"; the button's tooltips;
- in "Manage layout drawings": the symbols' order with different counts, the sort chosen the first time, whether removing one drawing asks, and whether locking or hiding a drawing changes its "Date modified";
- the dialog in TradingView's dark theme (its images are light; its black is #F2F2F2 here, as its dark theme does with its black buttons).

**Checks (cloud):**
- typecheck and lint clean;
- the unit tests pass: core 464 (14 new), gateway 613 (11 new; 77 live ones skipped), web 361 (20 new), chart 262, Pine 457, indicators 78;
- the browser tests: 12 new (`layoutDrawings.spec.ts` 5, `hideMenu.spec.ts` 5, `hideBars.spec.ts` 2) and D1's Hide test renamed for the button's new name. The whole suite without its visual and performance tests: 328 of 332, the 4 known font and pixel checks failing with the same numbers as before;
- mutation checks, each rule broken once: 34 (21 unit, 13 browser), 33 caught. The one not caught removed only half of a doubled guard (the question's Escape; removing both was caught), so the guard is now single;
- a real check against our own gateway on 5191 (an empty data folder) with OKX's data, by hand in a browser: drawings on two symbols stamped as saved, a lock moving only that drawing's time; the dialog's list, dates and question; ETH's drawings removed at the gateway, one of BTC's removed and brought back with ⌘Z; the bars hidden, kept after a reload, shown from the legend; Hide indicators (RSI's pane and grayed row kept, the trend lines shown), Ctrl+Alt+H, Hide all, and a new drawing bringing everything back. No page errors.

**Found and fixed on the way:**
- after a click, a symbol's row kept its pointer look (its keyboard focus styled as hover): now only keyboard focus shows it;
- the sort menu's icons sat 5 px above their words (an 18 px icon in a 28 px column): centred;
- D1's Hide test looked for a name starting "Hide drawings", which the toolbar's "Hide drawings toolbar" arrow also has: the test names the button exactly.

**On the Mac, after merging:** restart `pnpm dev` (the gateway changed); `pnpm verify` (no visual baseline should change: the Hide button keeps its brush icon and its tab shows only on hover); then the hand checks above against TradingView.

## 2z. The Mac's `pnpm verify` of 28 November, and the popups' screenshots (28 and 29 November)

**Asked:** on 28 November, after merging D3c2 (pull request #27), you sent the Mac's `pnpm verify` output: "check this". You then said YES to moving every popup onto whole pixels; the real check found that made their edges softer (below). After the research you asked for, "YES GO AHEAD" to this instead: the code back as on `main`, the four popup screenshots taken with the app hidden behind them, and this record. Built on `claude/keen-allen-7wubfe`, level with `main` at `23cc514`, for its own pull request.

**The Mac's run of 28 November:**

| Check | Result |
|---|---|
| Typecheck, lint | Pass |
| Unit tests | All pass |
| Browser tests | 329 pass, 4 fail (visual), 5 didn't run: the perf tests, which wait for every other test |

**The four failures, measured:** the visual tests rendered in the cloud at each merged pull request from #20 (before D1) to #27, and compared as Playwright compares them. Two renders of one commit came out identical.

| Image | Mac | Cloud | Changed by | What changed |
|---|---|---|---|---|
| chart-page | 4,981 px | 5,187 px | D1 (5,052), D3c1 (135) | D1: the drawings toolbar at the left, the legend 52 px to the right, Undo and Redo in the top bar. D3c1: the Object tree's button |
| crosshair | 2,614 → 2,510 px wide | the same | D1 | The chart is 52 px narrower: its left edge moved from x 4 to 56 |
| gestures-popup | 169 px | 254 px | D1 | The sliver of chart beside the popup: Undo and Redo moved the popup 81 px to the right, over other candles |
| interval-menu | 27 px | none | D1 | The sliver of chart beside the menu: D1 moved the legend behind it |

D2, D3a, the pitchforks' fix, D3b and D3c2 change no baseline. D1's hand-over (§2s) said all 13 would change; only these 4 did.

**Why two popups' shots took in the chart:** Playwright crops an element's screenshot at whole CSS pixels around its box (`enclosingIntRect` in playwright-core 1.64.1: the box's edges rounded outward). The interval menu sits at x 559.07 and the Gestures popup at 904.84, where the text before their buttons ends, so their crops took in up to two device pixels of the chart beside them.

**Tried and dropped: moving the popups onto whole pixels** (28 November, never committed):
- **The idea was wrong.** It assumed a popup at a fraction of a pixel blends its edge with the chart behind it. It doesn't: browsers lay boxes out in fractions of a pixel but paint their edges on device pixels (WebKit's LayoutUnit notes, read through search summaries, as their hosts are outside this session's network list).
- **Measured:** at x 904.84 the Gestures popup's edge is a clean step from the chart to its gray. Your Mac's baselines show the same: the interval menu's edge column is its gray in 1,966 of 1,966 rows, the Gestures popup's in 944 of 944.
- **It made the edges softer.** The change moved each popup by its fraction with a CSS `translate`, which browsers don't snap (a known cause of blurred borders: Ben Nadel's Chrome test; WebKit bug 120583). In the real app on OKX's data, the Gestures popup's edge column became a blend, #191919, in 913 rows. It was dropped; the code is as on `main`.
- **A popup's text does move with its fraction:** about 11,000 of the interval menu's pixels differ between x 559.07 and 559. It's no sharper or softer, and its "+" icon is the same either way.

**Built: the popups' screenshots taken with the app hidden behind them** (SPEC §3, §9):
- `apps/web/tests/e2e/popup-only.css` sets `#root { opacity: 0 }`. The popups are portalled to the page's body, beside `#root`, so only the popup shows.
- `visual.spec.ts` passes it as Playwright's `stylePath` ("the stylesheet to apply while making the screenshot … to help you creating repeatable screenshots") to four shots: a row's menu, the watchlist's ⋯ menu, the interval menu and the Gestures popup.
- **Verified in the cloud:** all 13 visual tests rendered with the change before D1 (#20) and on `main` (#27).
  - The four popup shots are identical across D1, where today's Gestures shot differs by 254 pixels.
  - On `main`, the change alters only the interval menu's shot (109 px) and the Gestures popup's (133 px): the sliver beside them and their rounded corners now show the plain background. Inside the popups, 88 and 76 pixels differ, all faint (at most 31 levels), at their corners.

**Found on the way, for calibration (SPEC §11, item 216):** our "+" icon ("Add custom interval…") has a 1 px stroke whose vertical bar sits half a device pixel off (122, 219, 116 across it). TradingView's, in your screenshot 03, is about 1.25 px and centered on whole pixels (78, 219, 219, 78 across both bars).

**Checks (cloud):**
- typecheck and lint clean;
- the unit tests pass: core 450, indicators 78, Pine 457, chart 262, web 341, gateway 602 (77 live ones skipped);
- the code is `main`'s: only `visual.spec.ts` and the new stylesheet change. The browser suite ran on this code in the cloud on 28 November (316 of 320; the 4 known font and pixel checks);
- the visual tests are the Mac's (their baselines are the Mac's); in the cloud they were rendered with Linux images to check the change, as above.

**On the Mac, after merging this:**
1. Renew the baselines: `pnpm exec playwright test visual --update-snapshots` in `apps/web`. With no value it rewrites only the images that changed (our Playwright's own help).
   - Expect the chart page, the crosshair, the interval menu and the Gestures popup. A row's menu may join them, as its crop on the Mac takes in one device pixel beside it.
   - Look at each: the chart page and the crosshair with the drawings toolbar at the left, Undo and Redo, and the Object tree's button; the popups on a plain background.
2. Push them as for #10.
3. `pnpm verify`: it should pass in full, with the 5 perf tests.

## 2y. Drawing tools, D3c2: groups of drawings, Selected Drawings, the menus as TradingView's (28 November)

**Asked:** on 28 November, "ok whats next?" after D3c1 merged (pull request #26). The first plan listed six unknowns; you sent it back ("DID you not find answers to these questions you have? … FIND OUT DO research"). They were researched again in TradingView's own sources, its blog images downloaded on your YES ("YES download the images and finish the COMPLETE research"), then built ("YES BUILD D3c2 COMPLETELY AND CAREFULLY"). Built on `claude/keen-allen-7wubfe`, restarted from `main` at `3b8df73`, for its own pull request.

**Built** (SPEC §4.27, §5.27, §6.24, §7.8):
- **Groups of drawings, in the Object tree:**
  - "Create a group of drawings" (the tree's toolbar, a folder with a plus, and its menu): the drawings and groups picked, of one pane, go in a new "Group 1", "Group 2"…, where the frontmost of them was (TradingView's old docs: "moves all the shapes to the top one"); it starts picked and open;
  - a group's row: ⌄ or › to fold it (kept in this browser), a folder, its name; each level 36 px further in;
  - picking a group selects every drawing in it on the chart; its row turns the selected blue, the rows inside it a lighter blue (TradingView's blog images, 2021 and 2026). The chart itself selects drawings, never a group;
  - its padlock, eye and trash act on all inside it; partly hidden, its eye stays open and a click hides all (TradingView's 2019 GIF); its menu: Rename / Lock, Hide, Remove / Settings…; Delete removes it whole, its hidden drawings too;
  - dragging: between rows (after a group's last row as deep as the pointer is), or onto a group's row, first inside it; a group moves with all inside it, never into itself; Visual order moves a group as one, and a drawing in a group among the group's own items;
  - new drawings: drawn with the tool taken up while a group was picked, they join it; a paste joins the group picked; a clone joins its original's group at its front (TradingView's Charting Library, v32 and v33);
  - each drawing's groups are kept by the gateway (protocol 18), which keeps a group's drawings together on every save.
- **"Selected Drawings":** Settings for several drawings, or a group's (titled with its name, its pencil renaming it), now have TradingView's three tabs: Style (Line, Background and Text when any has one, a rainbow where they differ), Displacement ("+5", "/2", "*1.5" for the price, "+1" for bars, a bare number setting it; Enter applies, and Ok applies what's typed) and Visibility.
- **As TradingView's images show them:**
  - one drawing's chart menu: Template, Visual order, Visibility on intervals, Object Tree… / Clone (⌘Drag), Copy / a pitchfork's Original, Schiff, Modified Schiff, Inside / Lock, Hide, Remove / Settings…;
  - Visual order's moves in TradingView's order, those that can't change anything greyed out; none for drawings in different groups;
  - the floating toolbar for different tools: background and text colors, a rainbow where they differ, no Templates;
  - the Template menu for several of one tool: no "Save…"; a settings dialog's says "Apply defaults";
  - a drawing hidden on the chart's interval: its row grey with an orange crossed eye, always shown (a group's when all inside it are);
  - the rename field over the row's icon and name, 28 px with a 2 px blue border (TradingView's 2020 GIF).

**Checks (cloud):**
- typecheck and lint clean;
- the unit tests pass: core 450, indicators 78, Pine 457, chart 262, web 341, gateway 602 (77 live ones skipped). D3c2's own are 58 of them (SPEC §9);
- the browser tests:
  - 10 new: 9 in `objectTree.spec.ts` (groups: made, picked, folded, renamed, their eye, padlock and trash, dragged in and out, onto a folded group's row, pastes and clones joining them, Delete, their menu and settings, the orange eye, a pitchfork's kinds, the floating toolbar for different tools) and 1 in `manage.spec.ts` ("Selected Drawings", its rainbow and Displacement);
  - D3a's, D3b's and D3c1's menu tests updated to TradingView's order and words;
  - the suite without its visual and performance tests: 316 of 320 pass. The 4 failures are the cloud's known font and pixel checks, with the same numbers as before;
- every new test was checked failing without what it tests: 34 mutation checks, 33 caught; the one left changes nothing (the core's own check against dropping a group into itself, which the group rules undo anyway; the tree never offers such a drop, and that is tested). Two tests were sharpened on the way, and a redundant branch taken out (SPEC §9);
- found by the browser tests and fixed: a right-click on a drawing shown again after being hidden opened its menu without selecting it on the chart, so Delete then removed nothing;
- the tree compared by eye with TradingView's images (SPEC §7.8), from the real check's screenshots: a group picked and the rows inside it, a group's row with its chevron and folder, the orange eye;
- a real check against our own gateway in the cloud (port 5191, an empty data folder) and the web app, on OKX:BTCUSDT 1h from OKX (1,000 bars):
  - three trend lines drawn by hand; the first and third grouped from the tree's toolbar: stored second and third in "Group 1", the second left at the back, as TradingView's old docs say;
  - folded and opened; renamed "Levels" with F2; a fourth drawn with the group picked, stored in it at its front;
  - the group's eye hid its three (one left on the chart) and showed them; the second dropped onto the group's row went first in it;
  - the group's settings: Style, Displacement and Visibility; "+100" on the price and Ok moved every point of the four by exactly 100;
  - one set to "Current interval and below", the chart on 4h: its row grey with the orange crossed eye (rgb(251, 140, 0)), shown without the pointer;
  - after a reload, all as left, from the gateway; 11 saves, each answered 200; no page errors.

**Not done, and why:**
- **The visual and performance tests, and the real check against your running app,** are the Mac's. D3c2 changes no visual baseline: the tree, the menus and the dialogs aren't in them.
- **Hand checks against TradingView:** on the Mac (§9). Seven details no TradingView source shows, built provisional (SPEC §11, items 201 to 207). A screenshot of each would settle it:
  1. two groups made, "Group 1" removed, another made: its name;
  2. a group with one of its two drawings locked: its padlock;
  3. a rectangle and an arrow grouped, its settings' Template menu;
  4. the pointer on a row's orange crossed eye: its tooltip, if any;
  5. a group with one of its two drawings hidden on this interval: its row;
  6. two trend lines selected on the chart, right-clicked: the menu's order;
  7. a group with a locked drawing removed by its trash: what stays.
- **Also provisional** (SPEC §11, items 208 to 214): Visual order offered only for items of one group (TradingView's menus leave it out otherwise, on two images); how deep a drop after a group's last row goes; Displacement's Enter-and-Ok flow, a bare number setting each point, locked drawings not moved; a Ctrl/⌘ + click inside a group picked; the floating toolbar for different tools; several drawings' Style rows; the dark colors of the rows inside a group picked.
- **Left for D3c3, as planned (its own YES):** "Manage layout drawings" (every symbol's drawings, its sort menu as TradingView's 2025 images show it, "Remove drawings?"), hiding the bars, and the left toolbar's Hide menu.

## 2x. Drawing tools, D3c1: the Object tree, hiding, renaming, Remove objects (27 November)

**Asked:** on 26 November, D3c's research ("Carefully go ahead and start D3c's research CAREFULLY"); on 27 November, a proper study of TradingView's own images rather than asking you for screenshots ("DO PROPER RESEARCH AND FIND OUT"), then D3c1's build as corrected ("YES COMPLETELY BUILD CAREFULLY always."). Built on `claude/keen-allen-7wubfe`, restarted from `main` at `3a6700f`.

**Built** (SPEC §4.27, §5.27, §6.24, §7.8):
- **The Object tree,** from the right toolbar's new button ("Object tree and data window", after Alerts), in the watchlist's place:
  - at its top the switch "Object tree" / "Data window" (the Data window greyed out, a later step), then a toolbar with Clone;
  - the chart's objects in paint order, the top row at the back, as TradingView's own GIF shows (measured, SPEC §4.27): each pane's drawings sent under its series, its series (the symbol's row in bold, then Volume and the other overlays), then the drawings over them; the price pane first, then each indicator's pane;
  - selecting: a click on a row selects the drawing on the chart, and the chart's selection shows in the rows; Ctrl/⌘ + click and Shift + click for several; while Ctrl/⌘ is held, the rows that can't join dim, as TradingView's do;
  - a row's buttons under the pointer: a drawing's padlock, eye (Hide or Show) and trash; an indicator's eye and trash;
  - dragging a drawing's row changes its visual order, across the bars too, as one undo step;
  - renaming: a second click on the selected row, "Rename" in its menu, or F2. The settings dialog's title shows the name, with a pencil that renames it there too;
  - a right-click opens the tree's menu: a drawing's as TradingView's, without its alerts, groups and sync; an indicator's: Source code… (a script's), Hide, Remove, Settings…. A double click opens the settings.
- **Hiding:** a hidden drawing isn't drawn and can't be selected on the chart. Hide is in the drawings' menu too, which now starts with "Object Tree…" and says "Visibility on intervals", as TradingView's does.
- **Remove objects, as TradingView's:** "Remove N drawings", "Remove N indicators", "Remove N drawings & N indicators", and the "Always remove locked drawings" switch, off at first.
- **A drawing's name** is kept by the gateway (protocol 17); an older file's drawings read with none.
- **SPEC §11, item 159, settled:** removing an indicator drops its drawings from every symbol at the gateway (POST `/api/drawings/drop-panes`), so a re-added RSI no longer shows another symbol's old drawings.
- **Caught before any test ran:** the browser tests' fake gateway had no route for the new drop. Without one, the existing tests that remove an indicator would have reached your real gateway when run against `pnpm dev`. `fixtures.ts` fakes it now, and SECURITY.md says so.

**Checks (cloud):**
- typecheck and lint clean;
- the unit tests pass: core 412, indicators 78, Pine 457, chart 262, web 322, gateway 601 (77 live ones skipped). D3c1's own are 31 of them (SPEC §9);
- the browser tests:
  - `objectTree.spec.ts`, 13, all pass;
  - D1's and D3a's tests are updated for the new menus: the drawings' menu starts with "Object Tree…" and has Hide and "Visibility on intervals"; "Remove 2 drawings" is now one of three items;
  - the suite without its visual and performance tests: 306 of 310 pass. The 4 failures are the cloud's known pixel and font checks, with the same numbers as before;
- every new test was checked failing without what it tests: 27 mutation checks, each caught (SPEC §9);
- found on review and fixed: a tree menu whose drawing was deleted while it was open came back on undo; it closes now, and a test checks it;
- the panel's look compared by eye with TradingView's images (SPEC §7.8), from the cloud's screenshots;
- a real check against our own gateway in the cloud (port 5191, an empty data folder) and the web app, on OKX:BTCUSDT 1h from OKX:
  - two trend lines drawn by hand, RSI added, a horizontal line on its pane;
  - the tree's rows: "BTCUSDT · OKX, 1h", "Trendline", "Trendline", "RSI 14 close", "Horizontal line";
  - the first renamed "Neckline" by a second click, the second hidden by its eye, the first dragged above the symbol's row: each stored by the gateway (the name; `hidden`; `below`, drawn under the candles);
  - a horizontal line on RSI's pane for OKX:ETHUSDT too; then RSI removed on BTCUSDT: the gateway answered `{ removed: 2 }`, and both symbols' RSI drawings were gone from `data/drawings.json`;
  - Remove objects read "Remove 2 drawings", "Remove 0 indicators", "Remove 2 drawings & 0 indicators", "Always remove locked drawings";
  - after a reload, the tree as it was left;
  - 8 saves and 1 drop, each answered 200; no page errors.

**Not done, and why:**
- **The visual and performance tests, and the real check against your running app,** are the Mac's. D3c1 changes the chart page's visual baseline: the right toolbar gains the Object tree's button. It's to be renewed on the Mac (§9).
- **Found after the plan, not built: the symbol's row's eye.** I told you TradingView's images show no eye on the symbol's row. Looking again while building, its visual-order GIF shows one on that row as it's dragged, and the Help Center article's title speaks of hiding charts. Hiding the bars from the tree waits for your YES (SPEC §11, item 196).
- **Hand checks against TradingView:** on the Mac (§9). Four by hand:
  1. Hide a drawing, then right-click its row in the tree: does the menu say Show?
  2. Lock a drawing: does the tree's trash remove it?
  3. Select RSI's row in the tree and press Delete: is it removed?
  4. Turn on Hide all drawings: how do the tree's rows look?
- **Provisional** (SPEC §11, items 187 to 200): the tree's dark colors, mapped from TradingView's light images; the panes' order; which row buttons stay without the pointer; selecting the symbol's and indicators' rows; renaming's delay and F2; the tree's menus for an indicator and the symbol; "Object Tree…" first for one drawing; dragging drawings only; Remove objects' counts and switch; the indicators' names in the tree.
- **Your screenshots would settle them:**
  1. TradingView's Object tree in the dark theme, a row hovered and one selected;
  2. the tree with RSI on the chart and a drawing on its pane;
  3. a locked and a hidden drawing's rows, the pointer elsewhere;
  4. a drawing's row being renamed;
  5. the tree's right-click menu on RSI's row and on the symbol's;
  6. a trend line's right-click menu on the chart;
  7. Remove objects with a locked drawing on the chart, the switch off and on.
- **Left for D3c2, as planned:** groups and "Manage layout drawings".

## 2w. Drawing tools, D3b: templates, a tool's last style, favorites (26 November)

**Asked:** on 26 November, D3b's research ("YES GO AHEAD start D3b research CAREFULLY"), then, after the pitchforks' fix merged, its build on your YES ("YES to build D3b. always be careful Make no mistakes"). Built on `claude/keen-allen-7wubfe`, restarted from `main` at `e21bc29`.

**Built** (SPEC §4.27, §5.27, §6.24, §7.8):
- **Drawing templates:** a drawing's style saved under a name for its tool, applied to one drawing or to several of that tool, each keeping its own text:
  - in three places: the settings dialog's **Template** (bottom left; what it applies shows at once and is kept on Ok), the floating toolbar's **Templates** (first after the grip) and the right-click menu's **Template ›** (its first item); the last two only while every drawing selected is of one tool;
  - the menu: "Save drawing template as…", "Apply default drawing template", then the tool's templates by name, each with a ✕ (Delete on its row too);
  - saving asks for a name, and asks before replacing one the tool has (Cancel goes back to the name); removing asks first. Neither is an undo step; applying one is;
  - kept by the gateway in `data/drawing-templates.json` (protocol 16), a new file of yours, now in AGENTS.md's list of files checks never write. Until they load, or after a failure, the menu says so, saving is off, and they're tried again every 3 s.
- **A tool's last style:** a new drawing, and the one being placed, start in the style last given a drawing of its tool, by the floating toolbar, the settings dialog's Ok, a template or Apply default, its text left out; kept in this browser.
- **Favorites:** a ☆ on each drawing tool's row in the toolbar's menus, shown on hover, kept on once starred; the starred tools, in the order starred, on a floating **favorites toolbar**: a click chooses a tool, or puts it down; its grip moves it, and it stays where it's put. At first it sits at the chart's top right, left of the price scale.
- **Found and fixed while checking:**
  - The settings dialog's Template menu covered its own button: kept inside the window, it was pushed up over it, so a second press couldn't close it. A menu under a button with no room below now opens above it.
  - The favorites toolbar, centred at the top, covered the end of the legend's first row (the price change). It now starts at the top right, where autoscale keeps the price pane empty.
- **Changed from D3a:** the right-click menu gains Template › as its first item, so `manage.spec.ts`'s two menu tests list it.

**Checks (cloud):**
- typecheck and lint clean;
- the unit tests pass: core 405, indicators 78, Pine 457, chart 261, web 304, gateway 596 (77 live ones skipped). D3b's own are 39 of them (SPEC §9);
- the browser tests: `templates.spec.ts`, 7, all pass; with D1's, D2's and D3a's drawing tests, 59 of 59. The suite without its visual and performance tests: 292 of 296 pass. The 4 failures are the cloud's known pixel and font checks, with the same numbers as before, the watchlist row menu's among them (D3b changes its menu component, and nothing there moved). The two tests that timed out once in the run before (SPEC §11, item 178) passed the first time;
- every new test was checked failing without what it tests: 17 mutation checks, each caught (SPEC §9);
- a real check against our own gateway in the cloud (port 5191, an empty data folder) and the web app, on OKX:BTCUSDT 1h from OKX:
  - a trend line drawn by hand, set to 4 px from the floating toolbar;
  - saved as "Thick" from its Templates menu: `data/drawing-templates.json` held it at 4 px, without text (version 1);
  - a second trend line by hand came 4 px wide, its last style;
  - Apply default drawing template from its settings dialog, then Ok: stored at 2 px;
  - after a reload, "Thick" in the right-click menu's Template ›;
  - Ray starred, chosen on the favorites toolbar and drawn;
  - five saves, each answered 200; no page errors.

**Not done, and why:**
- **The visual and performance tests, and the real check against your running app,** are the Mac's. D3b changes no visual baseline: the stars show only on hover or once starred, the favorites toolbar only once there's a favorite, and the Template button sits in the settings dialog.
- **Hand checks against TradingView:** on the Mac (§9). Four by hand:
  1. Save a template of a trend line with text, then apply it to another: does the text come?
  2. Change a trend line's color, then draw another: does it come in the new color? And after "Apply default drawing template"?
  3. Is a template's removal asked first?
  4. How do you show and hide the favorites toolbar?
- **Provisional** (SPEC §11, items 179 to 186): what a template keeps; the Template menu's words, order and places, its status lines and the Templates icon; the name dialog and the two questions; which changes set a tool's last style; the star's look (orange once starred, as TradingView's 2023 Masterclass says, though your interval menu's favorite star is white); the favorites toolbar's look and first place; templates in two tabs; a menu opening above its button.
- **Your screenshots would settle them:**
  1. a trend line's settings dialog with one template saved and its Template menu open;
  2. the floating toolbar's Templates menu, and the right-click menu's Template ›;
  3. the trend line tools' menu with one star hovered and one starred;
  4. the favorites toolbar on the chart;
  5. the tooltip of the button with a four-pointed star between two bars, under the emoji button in your screenshot 08.
- **Left for D3c, as planned:** the Object Tree, hiding, renaming and groups.

## 2v. The pitchforks' lines from point 1 (26 November)

**Asked:** on 26 November, with your screenshots of our four pitchforks and TradingView's: "some lines" missing in ours, "WHY IS THIS HAPPENING?"; then the fix on your YES ("YES GO AHEAD fix the pitchforks"). Fixed on `claude/keen-allen-7wubfe`, restarted from `main` at `77c475d`, for its own pull request.

**Why it happened:** TradingView draws lines from point 1 that ours didn't. A Schiff and a Modified Schiff have a line from point 1 to point 2; an Inside has one from point 1 to point 2 and one from that line's middle to point 3. D2 followed the third-party capture, which leaves them out; TradingView's own menu icons showed a line from point 1, which SPEC §11 item 161 recorded as "not drawn", provisional. Your screenshot settled it. The Pitchfork itself has none: its median starts at point 1, and it matched already.

**What was already right,** measured on your TradingView screenshot by fitting each red line to its pixels (SPEC §4.26):

| Pitchfork | Measured |
|---|---|
| Schiff | The median passes 1.5 px from point 1's bar halfway to point 2's price, where ours starts it, and 0.36 px from the middle of points 2 and 3 |
| Modified Schiff | The median meets the line from point 1 to point 2 0.508 of the way along it (ours: its middle, 0.5), and passes 0.30 px from the middle of points 2 and 3 |
| Inside | The median meets the line from point 2 to 3 0.499 of the way along it (ours: its middle), parallel to the second line (76.94° and 76.93°), which meets the line from point 1 to point 2 0.502 of the way along it (ours: its middle) |

**Fixed:** `packages/chart/src/drawings/pitchforks.ts` draws those lines (`pitchforkGuides`), in the median's look, cut at the pane's edge, kept with the median off as the line from point 2 to 3 is, and taking a click as the rest of the drawing does. Nothing else changes.

**Checks (cloud):**
- typecheck and lint clean;
- the unit tests pass: core 397, indicators 78, Pine 457, chart 258, web 286, gateway 586 (77 live ones skipped); the fix's own are 10 of them (SPEC §9);
- the browser tests: `channels.spec.ts`, 13, all pass, its new test among them. The suite without its visual and performance tests: 284 of 290 pass:
  - 4 failures are the cloud's known pixel and font checks, with the same numbers as before;
  - 2 timed out once, at the run's start: the heavy-script alert's worker wasn't made within 5 s, and the Add symbol dialog wasn't ready within 30 s. Neither touches the pitchforks. Each passed on a rerun, and both files passed twice over from a fresh start (16 of 16). Their cause isn't found: an open item (SPEC §11, item 178);
- each new test checked failing without the fix (three mutations, each caught);
- a real check against our own gateway in the cloud (port 5191, an empty data folder) and the web app, on OKX:LTCUSDT 1D: the four pitchforks drawn by hand from the toolbar, points placed as on your screenshot; 2, 3, 3 and 4 lines, each line from point 1 where it should be within 0.5 px; saved, and served back the same after a reload; no page errors.

**Not done, and why:** the hand check against TradingView on the Mac. Still provisional (SPEC §11, item 161): Extend lines carrying a pitchfork's lines back past their start, and the lines from point 1 kept with the median off. A screenshot of each on TradingView would settle them.

## 2u. Drawing tools, D3a: several at once, the drawings' menu, copy and paste (26 November)

**Asked:** on 26 November, after D2 merged (pull request #22): D3's research ("start D3 research CAREFULLY"), then D3a's build on your YES ("YES GO AHEAD build D3a CAREFULLY"). D3 comes in three parts, each its own pull request (SPEC §3): D3a here; D3b, templates, a tool's last style and favorites; D3c, the Object Tree, hiding, renaming and groups. Built on `claude/keen-allen-7wubfe`, restarted from `main` at `df37c72`.

**Built** (SPEC §4.27, §5.27, §6.24, §7.8):
- **Several at once:**
  - ⌘ + click (Ctrl elsewhere) adds a drawing to the selection or takes it out;
  - ⌘ + drag on no drawing draws a box, adding every drawing it touches;
  - those selected move together, by a drag on any of them; ⌘ + drag clones them all; Delete removes them; each is one undo step, and locked ones stay;
  - a plain click on one of several selects it alone.
- **Shift's straight moves:** Shift while dragging holds a drawing, or several, to across or to up and down (D1 had Shift's 45° for a point only).
- **The arrows:** with drawings selected, ← and → move them a bar, ↑ and ↓ a pixel; with none, the chart scrolls as before.
- **The drawings' menu,** from a right-click on a drawing or the floating toolbar's new More (⋯), for every drawing selected:
  - Visual order ›: Bring to front, Bring forward, Send backward, Send to back;
  - Intervals visibility ›: Current interval and above, Current interval and below, Current interval only, All intervals;
  - Clone, Copy (⌘C), Lock or Unlock, Remove, Settings….
  A Mac's Ctrl + click, its right-click, opens it too.
- **Visual order:** Send to back puts a drawing under the candles (protocol 15); Bring to front over everything; the other two one step at a time.
- **Intervals visibility:** each choice sets the Visibility tab from the chart's interval.
- **Clone, Copy and Paste:**
  - Clone puts copies where the drawings are;
  - ⌘C and ⌘V copy and paste, on this symbol or another, at the same times and prices, the copies selected;
  - what's copied is kept in this browser.
- **The floating toolbar for several:** color, thickness, style, lock and remove set every drawing selected; Settings opens their Visibility tab, set for all.
- **Changed from D1:** Remove, in the menu and the floating toolbar, leaves locked drawings, as the Delete key does; D1's toolbar removed them.
- **The menu component** (`PopupMenu`) gained submenus, greyed-out items and keys (↑ ↓ through its items, → into a submenu, ← and Escape out). The watchlist's menus look as before.

**Checks (cloud):**
- typecheck and lint clean;
- the unit tests pass: core 397, indicators 78, Pine 457, chart 248, web 286, gateway 586 (77 live ones skipped). D3a's own are 44 of them (SPEC §9);
- the browser tests: `manage.spec.ts`, 14, all pass. The suite without its visual and performance tests: 285 of 289 pass. The 4 failures are the cloud's known pixel and font checks (§6), the same four with the same numbers as in D2's run; the watchlist row menu's is among them, so its new submenus changed nothing there;
- every new test was checked failing without what it tests: seven mutation checks, each caught (SPEC §9);
- speed: dragging ten selected among a hundred drawings, ten of them filled, the ten spread from the bottom of the pile to its top: no task of the page's over 50 ms in three runs in the cloud (under 100 ms asked);
- a real check against our own gateway in the cloud (port 5191, an empty data folder) and the web app, on OKX:BTCUSDT 1h from OKX itself:
  - two trend lines drawn by hand, selected with Ctrl + click, the floating toolbar showing;
  - dragged together, both moved 10 hours and −312.07;
  - from one's right-click menu (its seven items in order), Send to back and "Current interval only", stored as `below: true` and Hours 1–1 with the minutes off;
  - copied, then pasted on OKX:ETHUSDT after loading it, with the same points and a new id, and selected;
  - after a reload, both served back on BTCUSDT, the first still under the bars;
  - six saves, each answered 200; no page errors.

**Not done, and why:**
- **The visual and performance tests, and the real check against your running app,** are the Mac's. D3a changes no visual baseline: nothing new shows without a selection. D1's renewal still stands.
- **Hand checks against TradingView:** on the Mac (§9).
- **Provisional** (SPEC §11, items 171 to 177):
  - the menu's items, their order, icons and words, which TradingView shows only in screenshots;
  - Send to back going under the candles;
  - the box's rules, and a click narrowing a selection;
  - where a clone and a paste land, and that they're unlocked;
  - Remove leaving locked drawings;
  - the arrows' steps;
  - the floating toolbar and Settings with several selected.
- **Left for D3b and D3c, as planned:** Hide (with the Object Tree, which brings a hidden drawing back), templates, a tool's last style, favorites, renaming and groups. The chart's own right-click menu wasn't asked for; alerts on drawings are D6.

**Screenshots that would settle them:**
1. a trend line's right-click menu, then with Visual order open, then with Intervals visibility open;
2. the floating toolbar with two drawings selected (⌘ + click), and its ⋯ menu;
3. a parallel channel over candles after Send to back;
4. the Settings dialog with two drawings selected.

**And by hand on TradingView:** whether ⌘V on the same chart lands on the original or beside it; how far ↑ moves a selected drawing; whether a locked drawing's trash button deletes it; whether a new trend line takes the last color used (for D3b).

## 2t. Drawing tools, D2: channels and pitchforks (26 November)

**Asked:** on 25 November, after D1 merged (pull request #21): D2's research ("whatever is necessary"), then its build on your YES ("YES to build D2 CAREFULLY"). Built on `claude/keen-allen-7wubfe`, restarted from `main` at `8bb0443`, for its own pull request.

**Built** (SPEC §4.26, §5.27, §6.24, §7.8):
- **The menu's Channels and Pitchforks,** under the Lines, as your screenshot has them: Parallel channel, Regression trend, Flat top/bottom, Disjoint channel; Pitchfork, Schiff, Modified Schiff and Inside pitchfork; their icons traced from the screenshot; the dividers measured; no shortcuts. The toolbar's button remembers any of the 17.
- **Drawing them:** three clicks, or a drag for the first line and a click for the third point; a regression trend's two clicks, on the price pane.
- **Their constructions:**
  - a parallel channel's second line through its third point, its dashed middle level, its background;
  - a flat top/bottom's flat line at the third point's price;
  - a disjoint channel's mirrored second line;
  - each pitchfork's median, its levels at 0.5 and 1 each side, and their bands;
  - a regression trend's least-squares line, its Up and Down lines two sample deviations away, its bands, and Pearson's R.
- **Editing:** each tool's handles (a parallel channel's six: its ends keep its width, its second line's middle sets it, its first's moves it all); a click inside a channel's background takes it; move, clone, delete, lock and undo as D1's.
- **Settings:** each tool's rows as its Help Center page lists them: levels, Background, Extend, Prices, a regression's Inputs, the channels' Text, a pitchfork's Style turning it into another kind on the same points; each tool's Coordinates.
- **Defaults:** TradingView's own, from its Charting Library docs (SPEC §3, 26 November).
- **A regression trend's data:** worked out only from every bar of its range. It asks for the older history it needs and, until it's in, shows only a line between its points.
- **Kept** as D1's drawings (protocol 14); a D1 drawing reads unchanged.
- **Found and fixed while checking:**
  - a regression's request for older bars, asked from inside the chart's `setBars`, was dropped, as the session counts its load done only after: now it's asked once that code has finished;
  - dragging among many filled drawings painted every one of them again at each move: now the still ones are painted once into two bitmaps, under and over the moving one.

**Checks (cloud):**
- typecheck and lint clean;
- the unit tests pass: core 379, indicators 78, Pine 457, chart 233, web 275, gateway 586 (77 live ones skipped). D2's own are 69 of them (SPEC §9);
- the browser tests: `channels.spec.ts`, 12, all pass. The suite without its visual and performance tests: 271 of 275 pass; the 4 failures are the cloud's known pixel and font checks (§6), the same four as in D1's runs;
- a real check against our own gateway in the cloud (port 5191, an empty data folder) and the web app, on OKX:BTCUSDT 1h: a parallel channel by three clicks, saved to `data/drawings.json`; a pitchfork turned Inside in its settings, saved with the same points; a regression trend whose Pearson's R equals one worked out apart over the same 53 closes; all three served back after a reload. On 1m, the regression asked for its history: the chart paged back from 1,000 bars to 8,674 and worked it out over all 3,121 of its minutes, its Pearson's R again equal to one worked out apart;
- every new test was checked failing without what it tests (SPEC §9);
- the Channels and Pitchforks sections against your screenshot: places, dividers and icons as measured (SPEC §9).

**Speed, measured in the cloud's software canvas** (long tasks of the page):

| Scene | Dragging one drawing | Moving the pointer over them |
|---|---|---|
| 100 trend lines | none over 50 ms | none |
| 90 lines, 5 channels, 5 pitchforks (the test's) | at most 78 ms in three runs | — |
| 66 lines, 17 channels, 17 pitchforks | 107 and 113 ms once each run, the rest 52 to 73 | 52 to 73 ms |
| 50 channels, 50 pitchforks | 103 to 119 ms at the drag's start and end; 30 moves in 2.0 s (4.2 s before the bitmaps) | 68 to 136 ms |

The time is the canvas filling the translucent bands, not our code (a profile: about 7 ms of geometry against 720 ms of the browser's own painting). Every full repaint pays it. Your Mac paints canvases on its GPU, where it should be far cheaper: to measure there (SPEC §11, item 168).

**Not done, and why:**
- **The visual and performance tests, and the real check against your running app,** are the Mac's. D2 changes no visual baseline: the visual tests don't open the menu. D1's renewal still stands.
- **Hand checks against TradingView:** on the Mac (§9).
- **Provisional** (SPEC §11, items 161 to 170):
  - the pitchforks' origins, where TradingView's own pages contradict each other;
  - the disjoint channel's mirrored line, against the Help Center's "parallel";
  - the regression's deviation (n − 1), its "use deviation" off, and Pearson's R written with every digit;
  - the handles and what they do; the settings' rows; the floating toolbar coloring the whole drawing;
  - where a channel's text sits; which fills take clicks; a regression on the price pane only, with its 50,000-bar limit.

**Screenshots that would settle them:**
1. the four pitchforks on the same three points, selected;
2. a selected parallel channel, flat top/bottom and disjoint channel;
3. a regression trend over a range you name (say BTCUSDT 1D, 1 to 31 October 2026), selected, with the price axis showing;
4. each tool's settings dialog, Style tab, and the regression's Inputs;
5. the floating toolbar of a selected channel and pitchfork.

## 2s. Drawing tools, D1: the toolbar and the Lines tools (25 November)

**Asked on 25 November:** TradingView's drawing tools, all but the technical ones (Gann and Fibonacci, patterns, forecasting, volume-based), as an exact copy, with your screenshot of TradingView's toolbar and Lines menu. The plan has six milestones, D1 to D6 (SPEC §8); D1 is built on `claude/keen-allen-7wubfe` from `main` at `8dab233`, for its own pull request.

**Built** (SPEC §5.27, §6.24, §7.8):
- **The left toolbar:** the cursors (Cross, Dot, Arrow, Eraser) and the trend line tools, each group's button holding its last choice and a tab opening its menu; the magnet (Weak, Strong); Keep drawing; Lock all drawings; Hide all drawings (⌘⌥H); Remove objects. An arrow at its foot hides it and a tab brings it back.
- **The 9 Lines tools:** Trendline, Ray, Info line, Extended line, Trend angle, Horizontal line, Horizontal ray, Vertical line, Crossline; drawn with clicks or in one stroke; TradingView's ⌥T, ⌥H, ⌥J, ⌥V and ⌥C.
- **Editing:** select; move by the line or a point by its handle, the chart never moving with it; Shift's 45°; Ctrl/⌘ + drag to clone; Delete; the Eraser; locks; double-click for the settings.
- **The floating toolbar** (color, thickness, style, settings, lock, remove) and **the settings dialog** (Style, Text, Coordinates, Visibility).
- **Undo and Redo:** the top bar's two buttons after Alert, ⌘Z and ⇧⌘Z; 100 steps per symbol.
- **Kept** by the gateway, per symbol, in `data/drawings.json` (protocol 13), on every interval; drawings on an indicator's pane go with the indicator.
- **Found and fixed while checking:** the gateway kept a save before writing it, so a failed write would have been served as stored; the app tried a failed save again only at the next edit, and a failed load not at all, and said nothing. Now a failed load or save is tried again every 3 s, the chart says so meanwhile, and a symbol's list not yet saved is what the chart shows on coming back to it. A save asked for just as the one before it ended, which a load answering at that very moment does, was never sent; now the queue starts again for it.

**Checks (cloud):**
- typecheck and lint clean;
- the unit tests pass: core 366, indicators 78, Pine 457, chart 178, web 274, gateway 586 (77 live ones skipped). D1's own are 120 of them (SPEC §9);
- the browser tests: `drawings.spec.ts`, 25, all pass. The suite without its visual and performance tests: 259 of 263 pass; the 4 failures are the cloud's known pixel and font checks (§6), the same four as in the last runs;
- a real check against our own gateway in the cloud (port 5191, an empty data folder) and the web app, on OKX:BTCUSDT 1h: ⌥T and two clicks drew a trend line, saved to `data/drawings.json`; Undo took it out of the file and Redo put it back; a reload and 4h showed it (SPEC §9);
- every new test was checked failing without what it tests (SPEC §9);
- the toolbar and Lines menu against your screenshot: sizes, places and colors as measured; the icons 0.24 to 2.87 gray levels apart on average, the Trend angle's the furthest (SPEC §9);
- dragging among 100 drawings: no task of the page over 100 ms.

**Not done, and why:**
- **The visual and performance tests, and the real check against your running app,** are the Mac's. The 13 visual baselines need renewing there: the drawings toolbar moves the chart 52 px right, and Undo and Redo join the top bar. The layout and reference tests hide the toolbar, as your October screenshots had TradingView's hidden.
- **Hand checks against TradingView:** on the Mac (§9).
- **Provisional:** what TradingView doesn't document or your screenshot doesn't show: handles, the stats, the trend angle, arrowheads, dashes and text placement (from a third-party capture); the floating toolbar, the settings dialog, the cursors, hover colors and the save notice (ours); the toolbar's #0F0F0F against your screenshot's black (SPEC §11, items 155 to 158).
- **Found, not fixed:** a script's drawings between bars (`xloc.bar_time` on another interval) sit at the pane's left edge, Lightweight Charts placing only whole bar indexes; the same fix as the user's drawings', on its own YES (SPEC §11, item 160).
- **A known limitation:** a removed indicator's drawings on another symbol can come back if an indicator with the same id is added before that symbol loads (SPEC §11, item 159); the gateway's cleanup comes with D3.

**In the repo:** `docs/reference/08-drawing-lines-menu.png`, your screenshot of 25 November, as the menu's reference. The repo is public; it shows TradingView's menu over a Nifty 50 chart and nothing personal.

**Lost and rebuilt (25 November):** the usage limit paused the session at 13:14 UTC. While it waited, the cloud replaced the session's container (17:01), and D1, not yet committed, went with it. It was rebuilt exactly from the session's own record of every change: each file write, edit and command, replayed in order on `main` at `8dab233`, with the test runs left out. Checked:
- every file read recorded during the build matched the rebuilt file;
- the change's size is the same as before the loss: 22 files changed, 839 lines added and 40 removed;
- the 26 line counts measured before the loss match;
- your screenshot came back from your own message.

The lesson: in a cloud session, work lives only in its container until it's pushed.

## 2r. The Mac's `pnpm verify` of 18 November, and the alert's chime (18 November)

**The Mac's run:** typecheck, lint and the unit tests passed. Of the browser tests, 250 passed, 1 failed and 5 didn't run (the perf tests, which wait for the others). All 13 visual tests passed, and so did the pixel checks and Symbol Search's Enter tests.

**The failure:** `alerts.spec.ts`, "an alert on a heavy script runs in a worker of its own…": a task of the page's of 277 ms, where 200 ms is the limit. The test found a real fault; it isn't flaky.

**The cause: the alert's chime, not its script.** The script ran in its worker as designed. When the alert triggered, Play sound (on by default, and on in the test) made a new `AudioContext`, and making a browser's first one waits on the computer's audio output, the page with it (SPEC §3, 18 November). Measured in the cloud, the test's steps in a fresh browser each time:

| Run | The chime | Its AudioContext made in | The page's long tasks | Longest |
|---|---|---|---|---|
| 1 | as on `main` | 41 ms | 60, 92 ms | 92 ms |
| 2 | as on `main` | 65 ms | 118 ms | 118 ms |
| 3 | as on `main` | 50 ms | 53, 106 ms | 106 ms |
| 4 | the fix | none made | 50 ms | 50 ms |
| 5 | the fix | none made | 56, 50 ms | 56 ms |
| 6 | the fix | none made | none | 0 ms |

- **A CPU profile of the trigger:** 42 of its 46 ms went on making the AudioContext; the rest was React drawing the pop-up. Under Chrome's tracing the same task took 527 ms.
- **The other long tasks,** up to 56 ms here, are the page drawing after Create and the pop-up, the same with either chime.
- **Not measured:** the Mac, from here. Its 277 ms is most likely the same wait on macOS's audio output, the only part of the task that depends on the machine. If the test fails again, its message lists the page's long tasks, so the run itself says what they were.

**Changed** (`apps/web/src/alerts/alertSound.ts`):
- **The same chime:** 880 Hz, then 1318.5 Hz, with the same rise and fall, worked out as samples at its first play and kept as a WAV in the page's memory (48,554 bytes; nothing leaves the Mac).
- **Played from an audio element,** a new one for each trigger, so two alerts at once chime twice. No AudioContext is made.
- **Its cost:** making the WAV took 1 to 8 ms, once; a play takes 0 to 2 ms of the page's time, its sound starting 4 to 26 ms later.
- **The sound is the same:** against the browser's own Web Audio rendering of the old chime, at most one step of a 16-bit sample apart.
- **A tab you haven't clicked yet keeps it silent,** as before: Chrome's autoplay rule is the same for audio elements and Web Audio, and TradingView's Help Center says the same of its own sound (SPEC §3).

**Tests:**
- **New, `alertSound.test.ts` (7):** the chime's length, pitches, peaks and quiet parts; its WAV's format and every sample; two plays from two audio elements, the WAV made once and no AudioContext; a play the browser refuses, caught; nothing done without audio elements.
- **They fail without the fix:** with `main`'s way of playing, the two play tests fail (two AudioContexts made, no audio element); without the refusal's catch, Vitest fails the run on the unhandled `NotAllowedError`.
- **The heavy-script test** (`alerts.spec.ts`) now also checks that the chime played once from an audio element, 0.55 s long, and that no AudioContext was made. It fails on `main` (one AudioContext, no audio element). If its 200 ms check fails, its message lists the page's long tasks.
- **The five alert tests, 10 runs each:** 50 of 50.

**Checks (cloud):**
- typecheck and lint clean;
- the unit tests pass: core 350, indicators 78, Pine 457, chart 109, web 249, gateway 576 (77 live ones skipped);
- **the browser suite** without its visual and performance tests: 234 of 238 pass. The 4 failures are the cloud's known pixel and font checks (§6), the same four as in the last run.

**What it means for you:** an alert with Play sound no longer holds the page while the computer's audio wakes up, and you hear the same chime.

The real check is the Mac's: `pnpm verify`, and a price alert with Play sound (§9).

## 2q. Symbol Search's Enter, before its results are in (17 November)

The two tests that failed now and then, "Enter adds the top match" and "input.symbol is picked with Symbol Search" (SPEC §11, item 144), came from a real bug in the app, not in the tests or the engine.

**The cause:** Enter took the top of whatever list was on screen, and a list stays on screen until the answer for the new text comes. Typed fast, Enter took the list from before typing. That list has 50 rows, AMEX:SPY on top, with XRPUSDC and LDOUSDT rows further down, out of view. The tests waited for those rows to be "visible", which Playwright counts even when a row is scrolled out of view, so their waits passed on the old list and Enter added or picked SPY. You'd have got the same by typing fast and pressing Enter.

**Changed** (SPEC §3, 17 November; in `SymbolSearchDialog.tsx`):
- **Enter takes the top result for what's typed**, as TradingView documents: "pressing the Enter key without selecting a search result will automatically select the top search result as the input value. If no results are available, pressing Enter will have no effect" (Charting Library docs, Featuresets).
- **An Enter that comes before the results waits for them.** Shift+Enter still adds and closes, once they're in.
- **An Enter is for the text it was pressed on:** more typing, another tab or source, ↑/↓ or a click drops it.
- **A highlighted row counts only on results for what's typed** (the formula's row always is).
- **No results, or a search that failed:** Enter does nothing.
- TradingView doesn't document the waiting, the dropping or the failed search, so those are provisional (SPEC §11, item 144).

**Tests:**
- **New,** in `symbol-search.spec.ts`: "Enter waits for the results for what was typed, then takes their top match; with none it does nothing". It holds each typed search's answer back, presses Enter while it's held, then lets it go.
- **It fails on `main`** (Enter added SPY), and **with each rule taken out:**

| Taken out | What the test saw |
|---|---|
| The whole fix (`main`'s dialog) | AMEX:SPY added from the list before typing |
| Dropping an Enter on more typing | BINANCE:XRPEUR added, typed after the Enter |
| Nothing taken after a failed search | AMEX:SPY added from the old list |
| The waiting Enter's Shift | The dialog stayed open |

- **Proper waits:** "Enter adds the top match…" and the chart's symbol search (`symbol-search.spec.ts`), and "input.symbol is picked with Symbol Search" (`requests.spec.ts`), now wait for the list to read as the answer for what's typed, not for a row to show.
- **The four Enter tests (the new one and the three above), 12 runs each:** 48 of 48 pass.

**Checks (cloud):**
- typecheck and lint clean;
- the unit tests pass: core 350, indicators 78, Pine 457, chart 109, web 242, gateway 576 (77 live ones skipped);
- **the browser suite** without its visual and performance tests: 234 of 238 pass. The 4 failures are the cloud's known pixel and font checks (§6), the same four as in the last two runs; the fifth those runs had, one of the two Enter tests, is gone.

**What it means for you:** type a symbol and press Enter at once, and it adds (or shows) what you typed, never the list from before. Enter waits as long as the search for what you typed takes.

The real check against your running app is the Mac's (§9).

## 2p. Scripts freezing the tab, steps 3b and 3c: a requested context's run kept after live updates, and with requests inside it; a script waiting for its contexts to page back (17 November)

Step 3 (pull request #16) kept only VuManChu B's 8 cheap context runs between loads. Its other 18 have requests inside them, and on a live chart nearly every context has had a live update between two loads (SPEC §11, item 143).

**Changed** (SPEC §3, 17 November; how it's built: §6.18):
- **3b:** a context's run that had live updates since its run afresh is kept at the next load when its code can't tell them from history. The compiler marks the reads that can: a `varip`, five `barstate.*` (`isrealtime`, `ishistory`, `isnew`, `islast`, `islastconfirmedhistory`), `last_bar_index`, `last_bar_time` and `chart.right_visible_bar_time`. A kept run follows its data's live updates, and its warm-up verdict is worked out again.
- **3c:** a context's run with requests inside it is kept when those give what they gave. It records each request its code makes, and asks them again once per load and live update before it's used; they're listed and counted toward Pine's 40 as their calls would be.
- **A request inside another follows its inner context's live updates** on the live bar. Before, it showed the inner value as it was whenever the outer's own bars didn't move (1,142 for 2,000 in a test), on `main` too.
- **Bar times:** a run afresh records its bars' times every time.
- **The corpus tool** now also reloads each script with requests after live updates on its contexts' data, and checks it against a fresh run.
- **A script waits for its contexts to page back** (your second YES, SPEC §11, item 148). When older chart bars come in, the request loader learns the chart's new first bar at once, and its contexts that don't reach back to it start paging. A script in a worker whose contexts are paging back waits: what it drew stays on its bars, and it runs once they're in. Its live bar waits with it.
- **The loader keeps a page that a live update overtook** (it threw it away before), and **a failed page no longer holds the scripts:** it's asked again after 5 s, and the scripts run on what's in meanwhile.

**Found while building it:**
- **Step 3 had a regression, on `main` now:** a kept Renko context carried its old bricks' times after live updates remade its bricks at the same count. The new live-then-reload check found it in 4 of the manual's Renko examples. Fixed, with a test that fails on step 3's engine.
- A context with no live bar (its market closed) whose inner request moved within a load was kept at the next load with the old value (1,500 for 1,800). Fixed before delivery, with a test.
- **The corpus has no script with a request inside a request** (counted with a hook): 3c is held by the unit tests and by your VuManChu B, which has 18 such context runs.
- **Zooming out got slower with 3b and 3c alone,** for a reason in the chart's schedule (below). That's why the wait was built before committing.
- **A context's page was thrown away when a live update came while it loaded.** The gateway forwards every exchange update as it comes, so a busy context could page back slowly. Fixed, with a test that fails on the old loader.

| Measured in the cloud, 17 November, `main` (`1d7cedb`) and this branch taken in turn, three rounds: VuManChu B on 4h with its 1h, 12h and 1D data, a reload as 5,000 older bars come in (7,000 → 12,000) | `main` | 3b and 3c |
|---|---|---|
| Data unchanged, from the listing: the reload (Node) | 2.84–3.02 s (18 context runs afresh) | 1.99–2.24 s (0) |
| Data unchanged, not from the listing, so with warm-up checks | 5.70–6.43 s (18) | 1.90–2.17 s (0) |
| A tick on each context between the loads, as on a live chart | 3.03–3.29 s (26) | 2.79–3.12 s (18) |
| The 1h context paged back between the loads | 2.84–3.07 s (19) | 2.69–2.77 s (7) |
| 300 live updates, one context at a time: median, slowest | 0.52–0.62 ms, 27–44 ms | 0.56–0.68 ms, 20–27 ms |

| In the browser (the browser tests' fake gateway), zooming out on 4h with VuManChu B: `main`, 3b and 3c alone, and 3b and 3c with the wait, taken in turn, three rounds | `main` | 3b and 3c alone | With the wait |
|---|---|---|---|
| **Its values after the last page** | 2.2–2.7 s | 4.1–4.8 s | **1.9–2.0 s** |
| Loads in the worker during the zoom (timed there, two rounds each) | 2 | 3 | 1, as the last page comes |
| The page blocked in all (its own drawing) | 6.6–7.3 s | 6.8–7.6 s | 5.7–6.3 s |

This run was slower overall than the morning's (`main`'s values came 1.4–1.9 s after the last page then), which is why the versions are taken in turn.

**What it means on your charts:**
- **Reloads with the data unchanged are much quicker.** Older chart bars with nothing else changed: about a third quicker from the listing, and about three times quicker where the warm-up checks run.
- **On a live chart:** the 8 cheap contexts are now kept after live updates. The 18 with requests inside them still run again whenever they've had one: a request's value on a live bar isn't the one a fresh run reads there.
- **Zooming out, the values come sooner than on `main`:** 1.9–2.0 s after the last page, against 2.2–2.7 s. With 3b and 3c alone they came later (4.1–4.8 s): the chart ran the script again as soon as its own older bars came, while the 1h context was still paging back, and ran that context 13,000 bars short of its listing, with its warm-up checks (0.7 s for one run, against 0.2 s over all 48,000), then once more. Now the script waits for its contexts and runs once (SPEC §11, item 148).
- **While a script waits, its live bar waits too:** for as long as its contexts take to page back, a second or two in the cloud. Then it runs over everything, the latest tick included.

**Not in this step:**
- a context with requests inside it kept after live updates (item 143);
- Lightweight Charts 5.3.0 (item 139);
- VuManChu B beside TradingView: its inputs outside their range (item 145), its pane's scale labels (item 146), its chained requests (item 111).

**Checks (cloud):**
- typecheck and lint clean;
- the unit tests pass: core 350, indicators 78, Pine 457 (8 new, 2 changed), chart 109, web 242 (3 new), gateway 576 (77 live ones skipped);
- **each part taken out fails its own test:** asking the inner requests again (5 fail), `touch()` on a live update (2), registering them as asked on history (1), keeping runs with requests inside (2), running the live bar again (2), running a kept one afresh (1), marking a closed one not fresh (1), keeping after live updates (5), the live marks (2), recording the bar times (1);
- **the corpus:** every script's outcome is unchanged from `main` (all 1,965: 1,844 run). Every script with requests that runs gives a fresh run's results after live updates and a reload. With the live marks taken out, 2 fail that check: the manual's non-repainting request and a community script with the same pattern;
- **VuManChu B against a fresh run** (Node): its plot values and colors, errors, requested list and plots' starts are the same after older chart bars, after a tick following a kept reload, after live updates and a reload, and after only the 1h context moved;
- **the wait:** the loader's 3 new tests each fail on the loader as it was; the new browser test (a script asking for 4h bars on the daily chart, scrolled back while its context's next page is held: it waits with its 1,000 points kept, then draws all 2,500 days in one run) fails with the whole change out, with the wait out and with `reachBack` out;
- **the browser suite** without its visual and performance tests: 232 of 237, the new test among those that pass.
  - Four failures are the cloud's known pixel and font checks (§6).
  - The fifth, Symbol Search's "Enter adds the top match", is the known flake (SPEC §11, item 144). This time Enter added AMEX:SPY. In the earlier run, `requests.spec.ts`'s "input.symbol is picked with Symbol Search" failed the same way, also on `main` (alone, 3 of 12 runs with `main`'s engine, 1 of 12 with this one). Both take the AMEX:SPY row, so that's where to look.

The real check against your running app is the Mac's (§9).

## 2o. Scripts freezing the tab, step 3: a requested context's run kept when a fresh run would give it again (17 November)

Steps 2 and 2b (pull requests #14 and #15) took scripts and alerts off the page's thread. What was left (SPEC §11, item 138): each page of older chart bars ran a script again over every bar in its worker, and every requested context with it, though their data hadn't changed. On VuManChu B on 4h that was about a third of the worker's time.

**Changed** (SPEC §3, 17 November; how it's built: §6.18):
- a script's run keeps its requested contexts from one load to the next, in the page and in its worker;
- a context's run is kept when a fresh run would give it again:
  - it last ran afresh, and its data hasn't changed since;
  - its code reads no clock (`timenow`, `math.random()` without a seed) and makes no requests of its own (`request.currency_rate()` counts as one);
  - its prices aren't converted to another currency;
  - no run of it stopped on an error;
- any other runs afresh, as before, and a context the load no longer asks for is let go at its end.

**Found while building it:**
- My first build read the plan's rule loosely and kept a context's run after live updates, which shows wrong data. After a live new day, the manual's non-repainting request (`barstate.isrealtime` inside) read 1 on the day that was live, where a fresh run reads 0, and a `varip` counter read 3, not 2. It's now built strictly: a context that had a live update since its run afresh runs afresh at the next load. A test holds it (it fails with the loose rule).
- `request.currency_rate()` inside a context reads other contexts' data, so it counts as a request of its own.
- A run that stopped on an error isn't kept: the 500 ms limit's error can come out otherwise.

| Measured in the cloud, 17 November, `main` and step 3 taken in turn, three rounds: VuManChu B on 4h, a reload as 5,000 older bars load (7,000 → 12,000), with its 1D, 12h, 1h and 4h data | `main` (`609b188`) | Step 3 |
|---|---|---|
| Data unchanged, from the listing: the reload (Node) | 2.78–2.94 s | 2.62–2.88 s |
| Of it, the contexts run afresh | 1.04–1.23 s (26 runs) | 0.98–1.04 s (18 runs) |
| Data unchanged, not from the listing, so with warm-up checks: the reload | 5.37–5.73 s | 5.31–5.42 s |
| Of it, the contexts run afresh | 4.02–4.41 s (26) | 3.88–4.00 s (18) |
| A tick on each context between the loads, as on a live chart: the reload | 2.74–3.01 s (26) | 2.69–2.97 s (26) |
| In the browser (the browser tests' fake gateway), zooming out on 4h: 14 pages of 4h and 1h bars, then its values after the last page | 1.5–1.7 s | 1.4–1.6 s |
| The same zoom: the page blocked (its own drawing) | 5.5–6.1 s | 5.1–6.0 s |

**What it means on your charts: little, so far.** The 8 runs it keeps are VuManChu B's cheap ones, about 0.1–0.3 s of a reload. The 18 that make requests of their own hold about 90% of the contexts' time, and still run again. On a live chart, every context whose live bar moved since its run runs again, and between two loads that's nearly all of them. So older bars get their values about 0.1 s sooner at best, which is within the spread.

The plan's figures for `main` (3.9–4.25 s and 7.1–8.8 s) came from runs not taken in turn. Taken in turn today, they're 2.78–2.94 s and 5.37–5.73 s. The contexts' share the plan gave, about 40% and 75%, holds. What the plan missed is that most of that share is in runs with requests of their own.

What step 3 gives besides is the groundwork for 3b and 3c, and a guard: the corpus now reloads every script and compares it with a fresh run.

**Not in this step:**
- **3b:** keeping a context's run after live updates when its code can't tell them from history, which needs the compiler to mark the few reads that can (SPEC §11, item 143);
- **3c:** keeping a run with requests of its own (18 of VuManChu B's 26);
- Lightweight Charts 5.3.0.

**Checks (cloud):**
- typecheck and lint clean;
- the unit tests pass: core 350, indicators 78, Pine 449 (9 new), chart 109, web 239, gateway 576 (77 live ones skipped);
- the new tests fail without their part: six on `main`'s engine, and each rule taken out in turn fails its own (the loose rule fails two);
- the browser suite without its visual and performance tests: 231 of 236. Four failures are the cloud's known pixel and font checks (§6), which pass on the Mac. The fifth, Symbol Search's "Enter adds the top match", fails now and then on `main` too: alone, 3 of 13 runs with `main`'s engine and 3 of 13 with step 3's. So it isn't this step's; its cause is still to find (SPEC §11, item 144);
- the corpus: every script's outcome unchanged (all 1,965), and every one that runs gives a fresh run's results after its reloads. With a broken keep (kept runs ignoring changed data), 73 of its 180 running request scripts fail that check.

The real check against your running app is the Mac's (§9).

## 2n. Scripts freezing the tab, step 2b: alerts' scripts in workers of their own (16 November)

Step 2 (§2m, merged as pull request #14) took the chart's scripts off the page's thread. Alerts' copies of their scripts still ran on it: an alert on VuManChu B on 4h blocked the page 4.0–4.2 s as it started (at every app start, reconnect or library change), in blocks of up to 2.1 s, and each alert added its own. TradingView runs alerts on its servers: "closing TradingView or leaving the chart page doesn't stop them" (Help Center, Will alerts work if TradingView is not open on the computer?).

**Changed** (SPEC §3, 16 November; how it's built: §6.22, §6.23):
- each alert on a script runs its copy in a worker of its own, on its own symbol and timeframe, as before;
- the page still decides what triggers, with the same rules (`TriggerState`): each live update is checked when its worker answers, in the order the updates went out, on the bars as that update saw them, so `{{close}}` is the tick that triggered it;
- an alert's worker stops when the alert is stopped, removed, edited (its new copy gets a new one) or reset, when an "Only once" alert triggers, and when the app closes;
- without workers, alerts run in the page as before.

| Measured in the cloud: an alert on VuManChu B on 4h (5,000 bars, and its 1D, 12h and 1h data), the chart on XRPUSDT 1D without a script; runs taken in turn on the same machine, 16 November | `main` (`6b6884d`, step 2) | With workers |
|---|---|---|
| The page blocked while the alert starts | 4.02–4.63 s | 0.39–0.62 s |
| Its longest single block | 2.02–2.29 s | 0.12–0.13 s |
| The Pine package's code on the page as it starts | 3.6–4.2 s | 0.16–0.19 s: compiling the script, which the page still does to list its plots and conditions, and taking in its worker's results |
| The same, per live tick | 2.1–2.5 ms | 0.1–0.4 ms |
| The chart showed its bars within 5 s of opening | 4 of 7 runs | 6 of 6 runs |

On `main`, three runs stopped there: the alert's run held the page as the app started, so the chart's own bars came late. The rest of the 0.4–0.6 s with workers is the app opening.

**The same alerts:** each of the alert runner's cases gives the same alerts and messages in the page and through a worker (`alerts.test.ts`): alert() calls by frequency, alertcondition() with placeholders, order fills, errors, a script waiting for another symbol's bars. The corpus, as before (the manual's 1,034 of 1,069, the community's 809 of 854), gives the same results through a worker, alertcondition() values now among them; the corpus tool now counts a script that follows the clock as varying even when two quick runs in the page agree (manual-409 did once).

**Provisional** (SPEC §11, item 142): a tick that comes while an alert's script runs afresh a second time as it starts (its requests' data landing) goes into that run, which doesn't alert, as no run afresh does. In the page such a tick waited and ran after it.

**Not in this step:** alerts with the app closed (TradingView's run on its servers; ours could run on the gateway, your call); step 3; Lightweight Charts 5.3.0.

**Checks (cloud):**
- typecheck and lint clean;
- the unit tests pass: core 350, indicators 78, Pine 440 (3 new), chart 109, web 239 (9 new), gateway 576;
- the two new safeguards' tests fail without them: a message read from the feed's latest bars says `close 112` for the tick at 111, and a waiting script not run afresh never alerts;
- the browser suite without its visual and performance tests: 232 of 236. The 4 failures are the cloud's known pixel and font checks (§6), which pass on the Mac. The new heavy-alert test fails with the alert run in the page;
- the corpus as above.

The real check against your running app is the Mac's (§9).

## 2m. Scripts freezing the tab, step 2: scripts in workers of their own (16 November)

Step 1 (§2l, merged as pull request #13) made scripts run less often. But a script still ran on the page's own thread, the one that draws and answers clicks: zooming out on a long 4h history with VuManChu B still blocked the tab for 23–27 s in all, in blocks of up to 6.5 s. TradingView runs Pine on its servers, so its page never runs one (SPEC §3, 16 November).

**Changed** (SPEC §3, 16 November; how it's built: §6.23):
- every Pine script on the chart runs in a worker of its own (a Web Worker: a thread of the browser's beside the page's). The page sends it the bars and its requests' data, and draws what comes back;
- while a script calculates for the first time, its legend row shows the loading ring where its values go. When older bars load, what it drew stays on its own bars until the run over all of them is in;
- a script whose look alone changed (a color, a hidden plot) keeps its run and is drawn again at once. A script removed while it calculates stops its worker at once;
- a browser without workers would run scripts in the page, as before;
- a fresh run takes its own drawings and trades (before, a reload whose drawings changed as often as the last load's kept the last load's: a label on the last bar stayed where it was before older bars loaded);
- Lightweight Charts 5.2.1 loses the chart's time points when the candles are its only series with data and are set again, and then throws "Value is null" on every frame. Scripts in workers made that likely (their series wait empty while the candles are set). An invisible series on the first bar's time keeps it from happening. 5.3.0, published 10 November, fixes it; the upgrade waits on your YES (SPEC §11, item 139).

| Measured in the cloud, VuManChu B on 4h: 12,000 bars, with 48,000 1h, 4,000 12h and 2,000 daily ones (16 November, three rounds each, taken in turn on the same machine) | `main` (`ca62c84`, step 1) | With workers |
|---|---|---|
| Chart opening, the page blocked | 1.83–2.03 s | 0.52–0.58 s |
| Its longest single block | 1.24–1.39 s | 0.14–0.17 s |
| Zoomed out until its history is in, the page blocked | 26.3–26.8 s | 6.7–7.4 s |
| Its longest single block | 5.2–6.5 s | 0.31–0.46 s |
| The zoom done: all 60 wheel turns taken and the history in | 27 s | 7–8 s |
| The script's values over all 12,000 bars | with each page, the page blocked meanwhile | 3.9–4.4 s after the zoom began, 2.3–2.4 s after the last page |
| A heavy script added from the Pine Editor (4,000 loop steps a bar, 1,000 bars): the page's longest task | 2.1 s | under 0.2 s |

On `main`, two of the three rounds paged back only to 11,000 bars, so its numbers are if anything low.

**What's left of the page's time while zooming** (a Chrome trace and a CPU profile of the same zoom with workers): the script's own 3.9 s are all in its worker now. Of the page's 8.1 s:
- 5.1 s are Chrome drawing the chart's canvases in software, as the cloud has no GPU;
- 1.6 s are JavaScript, nearly all of it Lightweight Charts drawing VuManChu B's 34 lines over 12,000 bars;
- 0.4 s are the canvases copied out for the screen.

With no script, the same zoom has no long task at all. On the Mac the canvases draw on the GPU, so much of the 5.1 s may leave the page's thread there; that's the Mac's to measure (§9).

**The same results:** the corpus, the manual's 1,034 of 1,069 examples and the community's 809 of 854 (as before), gives the same results through a worker's two ends as in the page, but for the 16 whose results differ from one run to the next in the page too (`math.random()`, `timenow`). VuManChu B with data for all four timeframes: the same values through the worker as in the page (hash `fae19f56862687b0` both).

**Not fixed yet:**
- older bars wait for their values while the worker runs the script again over every bar (zooming out on 4h with VuManChu B, 2.3–2.4 s after the last page, in the cloud); keeping a requested context's run when its data didn't change is step 3 (SPEC §11, item 138);
- the page's own drawing of a script's many lines, above;
- alerts' scripts still run in the page: an alert running VuManChu B costs 1.5 s at its start and when its history changes. Moving them to workers is step 2b (item 140);
- a script that runs very long runs on in its worker, the page free, until it's removed; TradingView stops a calculation after 20 to 40 s depending on the plan (item 141).

**Checks (cloud):**
- typecheck and lint clean;
- the unit tests pass: core 350, indicators 78, Pine 437 (23 new), chart 109 (4 new), web 230, gateway 576. The engine's two new tests fail without their fix;
- the corpus as above;
- the browser suite without its visual and performance tests: 231 of 235. The 4 failures are the cloud's known pixel and font checks (§6), which pass on the Mac;
- `workers.spec.ts`'s heavy-script test fails with the script run in the page (one task of 2.1 s). `pine.spec.ts`'s marks test fails without the invisible series (the marks are never drawn).

The real check against your running app is the Mac's (§9).

## 2l. Scripts freezing the tab, step 1 (15 November)

The user's VuManChu B froze the tab ("Page Unresponsive" in the browser), with two copies on XRPUSDT 1D, and lagged badly on 4h. Pine runs on the page's main thread, which also draws and answers clicks. Measured in the cloud (SPEC §9):
- **Every page of history ran each script again from scratch:** the chart's own pages, and every page of a timeframe a script asks for (VuManChu B asks for 1D, 720, 60 and 240), each time over every bar, its main run and three check runs.
- **Its request calls read the same symbol and timeframe texts again on every bar:** 40% of its time.

**Changed** (SPEC §3, 15 November):
- a request reads each symbol and timeframe text once (the keys, the timeframes, the call's own texts, the Heikin Ashi ticker);
- a script waiting on a request's data runs without its check runs (it draws nothing until the data is in);
- it runs again for its requests' data once all of it is in, then once its contexts stop paging back;
- with a script on the chart, a page of older history is the gateway's most, 5,000 bars.

| Measured in the cloud, VuManChu B | Before | After |
|---|---|---|
| One load, 2,800 daily bars (no request data) | 950 ms | 532 ms |
| Chart opening, 2,500 daily bars, 1 copy, blocked (medians of 3) | 1.96 s | 0.99 s |
| The same, 2 copies | 2.33 s | 1.43 s |
| 4h chart of 12,000 bars, opening, blocked | 4.1–5.0 s | 1.5–1.7 s |
| The same, zoomed out until its history is in, blocked | 77–95 s | 23–24 s |
| Its longest single block | 8.1–8.5 s | 4.3–4.4 s |

The values are identical: the corpus's 1,965 scripts' outcomes, and every value of VuManChu B's with data for all four timeframes. **Not fixed yet:** zooming out on a long 4h history still blocks the tab for seconds at a time, since each page of the chart's own history runs the scripts again over every bar. Step 2 took the scripts off the page's thread, into workers of their own (§2m).

**Checks (cloud):** typecheck and lint clean; the unit tests pass (core 350, indicators 78, Pine 414, chart 105, web 230, gateway 576), the new ones failing without their changes; the corpus unchanged; the browser suite without its visual and performance tests 227 of 232, the 5 failures the cloud's known 4 pixel and font checks and Symbol Search's Enter under load (passes 3 of 3 alone).

## 2k. The Mac's performance runs of 10 November

With #11 merged, `pnpm verify` on the Mac passed 248 of its 249 browser tests: the first full run with #9's keys, #10's baselines and the Bitstamp fix. The user then ran the perf tests in windows (`pnpm exec playwright test perf --project=perf --no-deps --headed` in `apps/web`), where the browser draws on the GPU.

| Test | `pnpm verify` (headless) | In windows (GPU) | Asked |
|---|---|---|---|
| Pan and zoom, 20,000 bars | a frame every 16.7 ms | 8.3 ms | under 20 ms |
| The same with Volume and RSI | **33.2 ms** (failed) | 8.3 ms | under 20 ms |
| Slowest switch | 120 ms | 86 ms | under 150 ms |
| Slowest switch, Volume and RSI | 119 ms | **152 ms** (failed) | under 150 ms |

- **Why headless missed:** headless Chromium draws in software unless told otherwise (Chromium's "Using GPU Hardware in Headless Chrome"), and in software RSI's line alone, zoomed out to 2,800 bars that jump at every bar, takes longer to draw than a frame (19 ms, measured in the cloud). On the GPU the same chart draws every 8.3 ms: 120 fps on ProMotion (SPEC §5.6).
- **Why the windows' switch missed:** the five perf tests ran at once, in five windows. The first switch is the slowest in every run; headless, the same test passed at 119 ms.
- **Measured in the cloud** (a CPU profile of the test's own input; scratch, outside the repo): the browser's own drawing, 3.4–3.6 s with no indicators, 3.9 s with Volume, 9.8–10.1 s with RSI: its line +4.1 s, its two gradient fills about +2.6 s, its pane and levels almost nothing. The library's conflation wouldn't help (it would hide peaks, and at 2× it never starts, as our zoom stops at 0.5 px a bar); cheaper ways of drawing the line changed its pixels, so they're out (SPEC §11, item 67).
- **Changed** (SPEC §3, 15 November): the perf project draws on the GPU (`--enable-gpu`), runs one test at a time (`workers: 1`) and prints its renderer; the screenshot tests keep drawing in software. Drawing RSI's gradient fills only where they show is for later (SPEC §11, item 137).

**Checks (cloud):** typecheck and lint clean; the unit tests pass (core 350, indicators 78, Pine 409, chart 100, web 228, gateway 576); the config lists all 249 browser tests; the perf project ran one test at a time and printed its renderer, SwiftShader here, with no GPU, and its drawing budget with Volume and RSI missed there, as it always has in the cloud. Whether the Mac's headless browser takes the GPU this way is for its next `pnpm verify` to show.

## 2j. The Mac's second run of 10 November

With #9 merged, the user signed git in to GitHub (`gh auth login`), renewed the five visual baselines and pushed them as pull request #10, then ran `pnpm verify` and `pnpm test:live`.

| What | Result | Cause | Now |
|---|---|---|---|
| The five new baselines (#10) | Reviewed in the cloud from the branch | The chart page has the Indicators and Alert buttons and the right toolbar; the four element shots hold the same content as before. The Gestures popup's left edge shows a sliver of a red candle: the popup sits at a fractional x (823.84 px) under its button | Merged on 10 November. Corrected on 29 November (§2z): the sliver is Playwright's crop, which takes in the chart beside a popup at a fraction of a pixel. The popup's edge itself is crisp, and moving it by a fraction blurred it |
| `pnpm verify` | Stopped at Bitstamp's "polls the live candle every 30 s"; the browser tests didn't run | The test checked right after moving its fake clock, but the poll's answer comes through promises the fake clock doesn't wait for: on a busy machine a moment later. Reproduced: with the fake Bitstamp answering 20 ms late, the old check fails with the Mac's very message ("expected [] to have a length of 2 but got +0") | Fixed: the test waits for the answer, and passes with the late answer too |
| Live: "typing XRP lists every exchange…" | Timed out at 5 s | Its 30 s wait for six exchanges' lists sat inside the default 5 s limit; Bitstamp's list alone took 2.2 s | Fixed: 60 s |
| Live: Kraken's quote, Bitstamp's weekly bars | "unreachable (fetch failed)" | A passing network hiccup; the gateway didn't ask a dropped connection again, and a chart would have shown the same error | Fixed: a dropped connection is asked again after 0.5 s and 1.5 s, for every exchange (not after a timeout or an answer) |
| Live: Binance COIN-M open interest | Steps of 10 and 15 minutes | Binance's live API left points out; its archive has all 288 a day (6 to 9 November, measured); our series fills them from the archive a day on, at the gateway's next start (SPEC §11, item 136) | Fixed: the test takes whole 5-minute steps |

The other 73 live tests passed, the 30 s outage on all six exchanges among them. The web half of `pnpm test:live` runs after the gateway half passes, so it hasn't run yet.

**Checks (cloud):** typecheck and lint clean; the unit tests pass four times in a row (core 350, indicators 78, Pine 409, chart 100, web 228, gateway 576); the six retry tests (three in `http.test.ts`, two in `binance-rest.test.ts`, and Bybit's outage in `catalog-sources.test.ts`) fail without the retry, and the one for a timeout or an answer fails when every error is asked again. Bybit's outage test was the only one the retry slowed (it sat through the real waits, 2 s); it now runs them on the fake clock, in 8 ms. The live tests can't run in the cloud (Binance's futures API answers 451 there; the spot exchanges aren't allowed): the Mac's next `pnpm test:live` is their check.

## 2i. The Mac's `pnpm verify` of 10 November

The user ran `pnpm verify` on the Mac with price alerts and the gateway's address merged. Typecheck, lint and every unit test passed (verify runs them first). The browser tests: 236 passed, 8 failed, 5 didn't run. None of the failures was the app's.

| What | Tests | Why | Now |
|---|---|---|---|
| Keys | 3: Indicators' "/ opens the dialog…", Pine Logs' "an entry's Scroll to bar… Source code…", the editor's "help while typing" | Written and passed in the cloud with Linux's keys. On a Mac, Ctrl+A goes to the field's start, so "vol" landed before the old text; the code editor's first line is ⌘↑ (⌘Home does nothing); hover help is ⌘K ⌘I, not Ctrl+K Ctrl+I | Fixed: each test presses its platform's keys (AGENTS.md, "Tests"; SPEC §3) |
| Visual | 5: the chart page, a row's menu, the interval menu, the Gestures popup, the custom interval dialog | The chart page's reference is from 24 October, before the Indicators, Alert and Alerts buttons and the right toolbar's 48 px. The other four differ by 9 to 2,893 pixels with code unchanged since 26 October; the cloud's renders of all four show the same content as the Mac's references, so only the drawing of text differs (the Gestures popup now sits at x = 823.84 px under its button, which the new buttons moved) | To renew on the Mac after a look (§9, step 2; SPEC §11, item 134) |
| Speed | 5 didn't run | The performance tests run only after the others pass | §9, step 2 |

**Pushing from the Mac** failed: "Invalid username or token. Password authentication is not supported for Git operations." Git on the Mac isn't signed in to GitHub, which takes a token or the GitHub CLI since 2021; `gh auth login` once (§9). The first try also had nothing to commit, as the images hadn't been renewed yet.

**Checks (cloud), 10 November:**

| Check | Result |
|---|---|
| Typecheck and lint | Clean |
| Unit tests | All pass: core 350, indicators 78, Pine 409, chart 100, web 228, gateway 571 (77 live ones skipped) |
| The three fixed tests, on Linux | Pass |
| The code editor with a Mac user agent (Monaco then takes its Mac keys) | ⌘↓ goes to the last line, ⌘↑ to Line 1, Col 1, ⌘K ⌘I opens the hover help, and ⌘Home does nothing: the Mac's failure, reproduced |
| The browser suite without the visual and performance tests (231) | 227 pass; the 4 failures are the cloud's known pixel and font checks (§6), which pass on the Mac |
| The Pine corpus | Unchanged: the manual's 1,034 of 1,069 examples run, the community's 809 of 854; 33 of the 34 error examples stop (manual-663 runs as v5, as before) |
| UI review: the five visual scenes rendered in the cloud beside the Mac's references | The four element shots hold the same content (labels, values, colors, stars, buttons); the chart page differs by the new buttons and the right toolbar |

## 2h. The gateway's own address (10 November)

Merged on 10 November as pull request #8. Opening http://127.0.0.1:5180 showed `{"message":"Route GET:/ not found",…}` (the user's screenshot): 5180 is the gateway, which only serves the app's data; the app is on 5173. Nothing was broken, but the address was a dead end. Now the gateway's own address sends the browser on to the app with a temporary redirect, keeping the chart in the query (`http://127.0.0.1:5180/?symbol=BINANCE:BTCUSDT&interval=60` opens the app on that chart). The Host and Origin checks still run first, so other websites and DNS rebinding are refused as before (SPEC §3 and §6.9, 10 November; SECURITY.md).

**Checks (cloud):** the gateway's `server.test.ts` (50) passes, and its new test fails without the route; a gateway of our own on port 5191 (a scratch data folder, no keys) answered `302` to `http://127.0.0.1:5173/` and refused a foreign Host, and a real browser opened on its address landed on the app with the asked-for chart.

## 2g. Price alerts (9 November)

The user's YES: "build price alerts (Crossing, Crossing Up, Crossing Down, Greater Than and Less Than a value, on any symbol, triggering Only once or Every time on the live price) in the Create Alert dialog and the alert manager, with tests and the docs updated" (SPEC §3, 9 November; §4.23; §5.26; §6.22; §11 item 135).

- **The dialog** (the top bar's Alert, Alt+A, or the alert manager's +) now starts on the chart symbol's price, as TradingView's does: Condition is the symbol (the chart's scripts come next in the same drop-down), then Crossing, Crossing Up, Crossing Down, Greater Than or Less Than; Value starts at the current price in the symbol's decimals (the arrow keys step it by the tick); Trigger is Only once or Every time; the name and message follow the condition ("XRPUSDT Crossing Up 1.3500") until typed in, with the same placeholders.
- **The alert manager** lists a price alert by its condition and its symbol alone, as it triggers regardless of the interval; Edit keeps it a price alert on its own symbol.
- **How they run:** each active price alert watches its symbol's 1-minute live bars from the gateway while tradingNerd is open, whatever the chart shows. A new high or low since the update before is a price that traded, so a spike through the value inside one update is caught. Crossing Up needs the price below the value and then at it ("drops below … and then rises back to that level"); Greater Than and Less Than need the price past the value, and trigger at once when it already is (provisional: TradingView doesn't say); Every time triggers again at most once a minute; Only once stops it. A stock's pre- and post-market trades count when its chart showed extended hours; a symbol without 1-minute bars (a market cap) is watched on the alert's timeframe.

**Found and fixed on the way:** an edited price alert kept its old message ("XRPUSDT Crossing Up 1.3500" after the value became 1.36); while the message is the condition's own text it now follows the value. And an alert restarted after an error (a stock's before its Alpaca key was added, or a script's) kept showing the old error while running; each start now clears it, for alerts on scripts too. Each fix has a test that fails without it.

**Checks (cloud):** typecheck and lint clean; unit tests all pass (core 350, indicators 78, Pine 409, chart 100, web 228, gateway 570 and 77 live ones skipped); the new `priceAlerts.test.ts` (16) catches a rule broken on purpose (2 of its tests failed with Crossing Up from above wrong). The browser suite without its visual and performance tests: 226 of 231 passed; the 5 failures are the cloud's known 4 pixel and font checks (§6) and Symbol Search's "Enter adds the top match" under load, which passed 3 of 3 alone, as in step 4. `alerts.spec.ts` (4) passes: a price alert starts at the current price, triggers when the live price crosses its value, stops, and edits with its message following; a Greater Than one, Every time, triggers again a minute on. Screenshots of the dialog, its operators, the alert manager, a pop-up and the edit dialog were looked at in the cloud's browser. No live exchange check: the cloud can't reach the exchanges' live streams (§9 has the Mac's).

**Not built** (SPEC §5.26 "Later"): the channel and Moving conditions, alerts on an indicator's plot or a drawing, Expiration. **Provisional** (SPEC §11, item 135): the "already past the value" case, Every time's minute, the default name and message, the dialog's layout.

## 2f. Step 4: alerts, non-standard data, the realtime bar, offsets (9 November)

The last step of making any script run as on TradingView (the user's YES of 8 November), and the two gaps steps 1 to 3 left (SPEC §3, 9 November; §5.24, §5.25; §6.21, §6.22).

- **Alerts on scripts.** The top bar's new **Alert** button (as in TradingView's bar, after Indicators), Alt+A, or the alert manager's + opens **Create alert on SYMBOL**: the script and its condition ("Any alert() function call", each `alertcondition()` title; a strategy's "Order fills and alert() function calls", "Order fills only", "alert() function calls only"), the Trigger for `alertcondition()` alerts (Only once, Once per bar, Once per bar close, Once per minute), Alert name, Message with TradingView's placeholders (`{{close}}`, `{{plot_0}}`, `{{plot("RSI")}}`, `{{ticker}}`, `{{time}}`, `{{strategy.order.action}}` and the rest), Show pop-up and Play sound. The right toolbar's new **Alerts** opens the alert manager in the watchlist's place: each alert's status (Active, Stopped — Triggered, Stopped manually), Stop or Restart, Edit, Remove; and the **Log**.
- **How they run:** each alert keeps a copy of its script, inputs, symbol and timeframe, as TradingView does, and runs it on that symbol's live bars while tradingNerd is open, whatever the chart shows. `alert()` calls trigger by their frequency (each call's first on a bar by default; a strategy's at the bar's close); a strategy's order fills carry their `alert_message`. Kept in this browser; no email or webhook, which would send data off the Mac.
- **Renko, Line Break, Kagi and Point & Figure data:** `ticker.renko()`, `ticker.linebreak()`, `ticker.kagi()` and `ticker.pointfigure()` (and v4's `renko()` and the rest) in `request.security()`, built from the symbol's own bars by TradingView's documented rules: Renko's 2-box reversal and its wicks, Line Break's N-line reversal, Kagi's reversal amount, P&F's columns, ATR and percentage box sizes to the tick.
- **Strategies on the realtime bar:** as TradingView by default, a strategy now calculates on a live bar only when it closes (`calc_on_every_tick` restores every tick), while its stop and limit orders still fill on the bar's prices. A closed market's last bar counts as history.
- **Offsets worked out as the script runs:** `plot(…, offset = shift)` with `shift` from the chart's timeframe (three v3 Ichimokus), and v5's series offset with its last value and a warning, as TradingView does; v6 refuses a series one.

**Found and fixed on the way:** Renko and P&F prices drifted by rounding when adding boxes up, so bars built from two starts never matched (now whole numbers of boxes; settles in 1 to 3 bars on a 2,000-bar walk); a live bar's bricks turning the other way with the same count left the run's state stale (now it runs afresh).

**The corpus now:** the manual's 1,034 of 1,069 examples run (1,023 before step 4): its ten Renko, Line Break, Kagi and Point & Figure examples, the Renko strategy among them (156 of its 160 strategies now), and its v5 offset example; the community's 809 of 854 (806): three v3 Ichimokus with offsets from the timeframe. None that ran before stops now (SPEC §4.17).

**Checks (cloud):** typecheck and lint clean; unit tests all pass (core 350, indicators 78, Pine 409, chart 100, web 212, gateway 570); the browser suite: 224 passed, 18 failed: the cloud's known 17 (pixel baselines and font widths, as on 8 November) and one flake (Symbol Search's Enter, under load; 3 of 3 alone). The new browser tests (alerts ×2, the run-time offset) pass, and the offset one fails with the chart's fix taken out. Screenshots of the Alert button, the dialog, the alert manager and a pop-up were looked at in the cloud's browser.

**Not built** (SPEC §5.25 "Later", §11 items 129 to 133): price, drawing and watchlist alerts; Expiration, email, webhooks; alerts with the app closed; these chart types on the chart itself; `calc_on_order_fills`; a session's last bar is calculated when the next opens. **Provisional:** the non-standard bars' undocumented choices (item 130), the alert UI's look and defaults (items 133 and SPEC §7.7). **On the Mac:** renew the visual baselines for the two new buttons after looking at them (item 134).

## 2c. Pine compatibility with older versions (8 November)

Your VuManChu B Divergences (v4) failed to compile: "Cannot call 'ta.valuewhen' with argument 'condition'='fractalTop'". **The cause:** v4 and v5 let a number stand for a bool wherever a function or variable needs one, and our engine allowed it only in conditions. **Why we missed it:** the corpus had no script that did it, and the version rules were never tested one by one. Both are now fixed: the script compiles and runs, all 34 plots, its 4h, 12h and 1h requests, 1,000 bars in 1.3 s (synthetic bars in the cloud; its values against TradingView's are the Mac's check).

**Then, systematically** (SPEC §3 and §4.17, 8 November):
- **TradingView's reference, all 884 entries:** everything is known but the drawings, the strategies, TradingView's own data, and `bid`/`ask`.
- **The migration guides, rule by rule:** fixed v5's na bools and v4's Monday-to-Friday sessions; constants are plain text as the reference types them (`shape.*`, `location.*`, `size.*`).
- **The corpus, grown from 271 to 854 community scripts:** fixed `fill(hline1, hline2)`, `linktoseries`, a repeated `transp`, `plot(style = dashed)` and `array.new(na)`. 723 run; of the 722 that need neither drawings nor strategies, 683 (94.6%); the rest are mostly the scripts' own mistakes. Known gaps: SPEC §11, item 122.

**Left:** drawings (327 of the corpus's failures), strategies (169), TradingView's own data (no free source), the chart types Renko and the like: the next steps of this work.

## 2e. Pine strategies and the Strategy Tester (8 November)

Step 3: **strategies run as on TradingView**, with its broker emulator, trades marked on the chart and the Strategy Tester (SPEC §5.23, §6.20).

- **The engine:** `strategy()` with all 33 properties at the reference's defaults; `strategy.entry`, `order`, `exit` (take-profit, stop-loss, trailing stops, partial exits), `close`, `close_all`, `cancel`, `cancel_all`, `risk.*`; all 35 `strategy.*` variables and 26 trade functions. The emulator follows the manual's rules: fills from the next bar's open, the open → high → low → close path (or low first), gaps at the open, reversals, pyramiding, FIFO, OCA groups, commission, slippage, margin calls. Each rule is tested against the outcome the manual describes.
- **On the chart:** each fill marked on the candles: blue arrows for long entries, red for short, purple for exits, with the order's name and size; a triangle at the fill price.
- **The Strategy Tester:** below the chart, opening when a strategy is added: Overview (net profit, closed trades, percent profitable, profit factor, max drawdown, average trade and bars, the equity curve with drawdown and buy & hold), Performance Summary (All, Long, Short), List of Trades and Properties. The right toolbar's new button toggles it.
- **Older versions:** v4/v5's `when =`, `strategy.close(id, when)`, a comment first in v5's `strategy.close_all()`, v4's bool `strategy.long`, and v4/v5 `?:` of a bool and a number.

**The corpus now:** the manual's 1,023 of 1,069 examples run (868 before strategies), 155 of its 160 strategies; the community's 806 of 854 (789), 19 of its 20 strategies (SPEC §4.17).

**Not built yet** (SPEC §11, item 129): the settings dialog's Properties tab; recalculating on order fills or every tick (the script runs once per bar, the default); the Bar Magnifier; another account currency; the live bar updates the strategy on each tick, where TradingView waits for its close. **Provisional** (item 128): the intrabar tie rule, quantity rounding, drawdown from highs and lows, the ratios, the markers' look.

## 2d. Pine drawings (8 November)

Step 2 of making any script run as on TradingView: **labels, lines, boxes, tables, polylines and linefills**, in the engine and on the chart (SPEC §5.22, §6.19).

- **In the engine:** every drawing function of the v6 reference, with `chart.point`, their constants, methods and casts. The last 50 of each kind by default and `max_*_count` up to 500 (polylines 100), the oldest going first; one table per position; a live bar's update rolls back what it drew, as TradingView does.
- **On the chart:** where their bars (by index or time, past the last bar too) and prices are, an overlay's on the candles' scale; tables at the pane's corners. Checked in the cloud's browser: a table, label bubbles, an extended line, a box with its text and markers below the bars. That check found that a script without plots placed no prices (the chart library places none on a series without values), fixed.
- **What the drawing scripts found in the engine, all fixed:** screeners' requests in loops and their tuple count, a request's context missing a declaration, one-line functions of several statements, a string wrapped onto the next line, `ta.change()` and `ta.valuewhen()` types, "UTC0", `editable` from an input, v5's `bool == 1`, a `const` label (SPEC §3, 8 November).

**The corpus now:** the manual's 868 of 1,069 examples run (560 before step 1), 310 of its 318 drawing examples; the community's 789 of 854 (723 before), all 65 of its drawing scripts. What's left is strategies (169 scripts), TradingView's own data, published libraries to paste in, and the scripts' own mistakes.

**Checks:** typecheck and lint clean; unit tests all pass (core 350, indicators 78, Pine 342, chart 99, web 202, gateway 570); the new browser test passes in the cloud, and fails with the price fix taken out. The rest of the browser suite, `pnpm verify` and the looks against TradingView are the Mac's (§9).

**Provisional** (SPEC §11, items 123 to 127): the drawings' sizes and padding, a request's tuple count, the wrapped string's join, drawings in a pane without plots, and two manual examples that break v6's own rules.

## 2. The hand-over check of 8 November (pull request #5)

On 8 November the user asked for a complete check and hand-over, without more questions: "do whatever is required to complete this and handover … update the branch and create complete PR". It was done in a cloud session on `claude/keen-allen-7wubfe`, from `main` at `684091e`.

**What the pull request carries:**
- **The docs as merged** (7 November): this file, SPEC §8 and AGENTS.md say P2 and P4 are merged; AGENTS.md lists open interest among the data sources, and says which live tests the cloud can't run.
- **This check** and its evidence: below, and in SPEC §4.20, §8 and §9.
- **One fix the check found:** the settings dialog's text fields, and `input.symbol`'s field, now look like its number fields (6 px corners, no fill); a symbol too long for its field ends in "…" and shows whole on hover (SPEC §3, 8 November). Its browser test failed before the fix and passes after.

**The checks** (the cloud's machine, Node 26):

| Check | Result |
|---|---|
| `pnpm install --frozen-lockfile` | Up to date |
| Typecheck and lint | Clean |
| Unit tests | All pass: core 350, indicators 78, pine 312, chart 91, web 202, gateway 570 (plus 77 live tests, opt-in) |
| The whole browser suite, 237 tests | 220 pass. 17 fail, all known cloud-only ones, which fail on `main` there too: the 13 visual tests (their baselines are the Mac's) and 4 pixel or font-width checks (Sell and Buy's spread, the legend's place, Symbol Search's pixels, the row menu's pixels). The 1 px flick, flaky there, passed this time |
| The browser tests that open the settings dialog, after the fix (`requests`, `indicators`, `pine`) | 44 of 44 pass |
| Live tests for open interest | 3 of 11 pass: OKX's two and Binance's archive. The exchanges refused the other 8: Binance's futures APIs (HTTP 451, a restricted location) and Bybit (HTTP 403, its country block). Nothing was done to get around them |
| The other live tests | Not run: Binance's, Coinbase's, Kraken's and Bitstamp's spot APIs aren't reachable from the cloud |
| The corpus | The same as on 7 November: of the manual's examples, 478 of 481 that need only P2 and 80 of 103 that need requests; of the community scripts, 199 of 199 and 11 of 11; all 34 error examples stop |

**The running app,** read-only, in the cloud: the web app on 5173 and a gateway of our own on 5191, on a scratch copy of `data/` without `secrets.json`, both stopped after.

| What | Result |
|---|---|
| OKX:BTCUSDT 1h | 1,000 real bars from OKX. No live ticks: OKX's stream (`ws.okx.com`) isn't allowed in the cloud |
| The user's OI script ("Custom Open Interest and Volume Oscillator") on it | The ring turned at the end of its legend row while `BINANCE:BTCUSDTPERP_OI` loaded; then its four plots drew, with no error. The legend read "OI_VO BTC Tether 5 20 1000 96392.6 −13608.8 0.0 0.0" |
| Its newest hours | Binance's API refuses the cloud, so the newest open interest is the archive's, to the end of 6 November (its files come a day or more late). The script's request repeats that last value over the hours since, as Pine's `gaps_off` does. On the Mac, Binance's API fills them |
| BINANCE:BTCUSDT.P_OI, 1D | 1,000 daily bars to 6 November, "BTCUSDT Open Interest · 1D · Binance", the scale in thousands (K). Its last close, 96,392.578, is the script's value above |
| RSI with Timeframe 1W, on the 1h chart | 6 weekly values merged onto the hours; its legend "RSI 14 close 1W ∅ ∅" |
| The chart's indicators on the open interest chart | Carried over; RSI 1W drew after 4.1 s, the time its weekly bars took to load, not a stall. It shows 27 weekly values: open interest history doesn't begin at the perpetual's listing (Binance's from September 2020, 322 weeks), so the warm-up rule (SPEC §5.15) leaves RSI's first 294 or so blank (§11, item 65) |
| `input.symbol` | Picked with Symbol Search. After the fix: 34 px high, 6 px corners, no fill, as the number fields; `BINANCE:BTCUSDT.P_OI` ends in "…" and shows whole on hover |
| Errors | Only 502s from `/api/symbols/resolve` for the default watchlist's Binance spot symbols: the gateway can't reach Binance's spot API from the cloud |

**The UI review** (against our other dialogs and SPEC §7; no TradingView screenshot of these pieces exists yet):
- **The legend's ring:** 12 px, turning at the end of the row while a script's data loads, gone when it arrives (SPEC §11, item 107).
- **RSI's Calculation section:** Timeframe and Wait for timeframe closes, after RSI's own inputs, in the dialog's idiom (item 108).
- **The text and symbol fields:** fixed, as above. Their look against TradingView's own is still provisional (item 107).
- **The top bar's symbol pill** cuts a long name: `BTCUSDT.P_OI` needs about 100 px and the formula `TOTAL2/XRPUSD` 117 px, where the pill keeps 84 px (measured in the test browser). Left as it is: TradingView clips long symbols in its watchlist (SPEC §5.3), and how its header shows one isn't measured (SPEC §11, item 118).
- The check's screenshots were sent in the session and aren't committed. The same check can be run on the Mac.

**What the cloud couldn't do,** for the Mac (§9): `pnpm verify` against the Mac's baselines; `pnpm test:live` for Binance's futures APIs, Bybit and the spot exchanges; the running app with live ticks and the user's own `data/`; and values against TradingView's, which need the user's screenshots (SPEC §11, items 113 and 117).

## 3. Merged: P4, other symbols and timeframes (3 to 7 November, pull request #4)

The user said YES to "build P4 as planned: steps 1–7 on `claude/keen-allen-7wubfe`, each step committed after its checks pass, with pushing and the pull request left for their own YES". The design is SPEC §3 (the rows of 3 and 7 November), §4.19, §4.20, §5.20, §5.21 and §6.18. On the user's YES of 7 November it was pushed with P2 and opened as pull request #4 (https://github.com/iamdebasis/TradingNERD/pull/4), which the user merged the same day.

**What it does:**
- **Scripts ask for other symbols and timeframes** as on TradingView: `request.security()` and `request.security_lower_tf()`, `request.currency_rate()`, `indicator(timeframe =)`, ticker ids (`ticker.new` and the rest, Heikin Ashi), dynamic requests and their rules, the 40-request limit.
- **Their data comes from the gateway** like the chart's own, history and live. A script waiting for it draws nothing, with a ring turning in its legend row; a symbol that doesn't exist says so in its row.
- **`input.symbol`** is picked with Symbol Search; **the built-in RSI** has TradingView's Calculation section (Timeframe, Wait for timeframe closes).
- **Open interest symbols:** `BINANCE:BTCUSDT.P_OI` (and the older `BINANCE:BTCUSDTPERP_OI` the user's script uses), every perpetual's on Binance, Bybit and OKX, in the exchange's own unit, from 5 minutes up. History comes from the exchanges' own free APIs and Binance's archive, kept in `data/oi/`; live values every 15 s.

**Measured** (SPEC §4.19, §4.20):

| What | Result |
|---|---|
| The corpus, scripts that need requests | Manual 80 of 103, community 11 of 11. Of the 23 that don't run, 22 need what comes later (financial data, Renko and the like, TradingView's feeds) and one a chart below an hour |
| The corpus, scripts that need only P2 | Still 478 of 481 and 199 of 199; the manual's 34 error examples all stop |
| TradingView's own lower-timeframe values (a public dataset, run locally) | 4 of 4 bars equal |
| The user's OI script on 500 hourly bars of real Binance open interest | Runs; its "Open Interest" plot equals the bars' closes on all 500 |
| Binance's archive for BTCUSDT | From 1 September 2020, every 5 minutes; all 2,258 days in about 2.5 minutes, 6.5 MB kept |
| Open interest history against TradingView's (from February 2020) | Binance's BTCUSDT from September 2020, most other coins from December 2021; OKX's days from January 2024; Bybit not measured (it refuses the cloud) |
| A data fault found | Binance's archive has eight readings of 0 on 15 October (13:40 to 14:40 UTC) between about 93,000 BTC: left out as failed readings |

**Checks in the cloud (7 November):** typecheck and lint clean; every unit test passed (the same counts as in §2); the browser suite 219 passed and 18 failed, the known cloud-only ones; OKX's and the archive's live tests passed. A gateway of our own on 5191 resolved the three symbols and served 40 daily bars of BTCUSDT open interest in 6.4 s on first load, OKX's hourly bars and Binance's weekly ones. For this, the cloud environment's network allows `fapi.binance.com`, `dapi.binance.com`, `data.binance.vision`, `api.bybit.com` and `www.okx.com` (the user approved it on 7 November). In the cloud, Node's `fetch` needs `NODE_USE_ENV_PROXY=1` for the live tests.

**Decisions for the user:**
- **Open interest units** (SPEC §11, item 113): each is in its exchange's own unit; TradingView's are known only for `BINANCE:BTCUSDT.P_OI` (BTC). Screenshots of `BINANCE:BTCUSD.P_OI`, `BYBIT:BTCUSD.P_OI` and `OKX:BTCUSDT.P_OI` on TradingView, with a value at a date, would settle the rest.
- **Older open interest** (item 115): TradingView's goes back to February 2020; the free sources start later. Coinalyze's daily history needs a free key from the user; a paid source (Tardis.dev, CoinGlass) would cost money. Or keep what the exchanges give.

## 4. Under way: M9f, each coin's older days

The user said YES to steps 1–3: the ETH Zurich import, the Live Coin Watch download with its tests, and the accuracy test, stopping to report before anything on the charts changes. The design is SPEC §3 (rows of 26 October), §4.14 and §5.14.

**The state below is as of 26 October.** The download runs on the user's Mac, and the cloud sessions since (I1, P1, P2, P4 and this hand-over) can't see it; read it from the app before planning the next step.

| Step | State |
|---|---|
| 1. ETH Zurich's dataset | In place in `data/cryptocap/older-coins/`: `market_cap_all_daily.csv` and `close_price_all_daily.csv`, the same bytes as Zenodo's, placed by hand because Zenodo turns programs away. 1,211 coins ever in a day's top 200 |
| 2a. Reading Live Coin Watch's list | Paused at 65,900 coins read (about 22,000 kept as candidates) when the user's app stopped on 26 October; it carries on when `pnpm dev` runs again |
| 2b. Each candidate's months | Next, automatically: a request a coin, in groups most likely first, each group given up after 1,000 in a row outside a month's 250 largest. **First check how many requests it will need** (`data/cryptocap/older-coins/index.json`, `listed`; `lookAtGroups` in `olderCoins.ts`) and tell the user before it spends many |
| 2c. Every day of the chosen coins | Then, automatically: each coin among a month's 200 largest (stablecoins, the 60 largest), and each of CoinGecko's coins, 100 days a request. About 2–3 days in all at the free 10,000 requests a day; it waits at the day's end (00:00 UTC) and carries on after restarts |
| 3. The accuracy test | Ready, waiting for the download. See below |
| 4. In the charts | Needs the user's YES after the test. Turn the switch on by default and retire M9e's whole-market days for TOTAL, TOTAL2, TOTAL3 and BTC.D |
| 5. Commit | Needs its own YES |

**Watching it:** `GET http://127.0.0.1:5180/api/older-caps` → `coins` (`state`, `progress`, `message`), or the dialog "Older market caps (Live Coin Watch)…" in the watchlist's ⋯ menu. The key is saved in the app (`data/secrets.json`), so a plain `pnpm dev` is enough.

**The accuracy test** (`tools/accuracy/`):
1. `tools/accuracy/check.sh` starts a gateway of its own on 5191, on a copy of `data/` without `secrets.json`, with `CRYPTOCAP_OLDER_COINS=1`. It has no keys, so it downloads nothing.
2. It reads TradingView's TOTAL2/XRPUSD weekly chart off `docs/reference/tv-total2-xrpusd-1w-2026-10-26.png`, pixel column by pixel column.
3. It compares those columns with our weekly highs drawn into the same columns.

| What | Figures |
|---|---|
| The ruler, validated on our own last year | Median −0.2%; half the columns between −0.3% and +0.1% |
| **Pass mark** | Within ±3% in each year 2019–2024; no step at 7/8 February 2018 or at our first day; a bar every day |
| **Today, M9e (Live Coin Watch's whole market)** | 2018 +20.7%, 2019 +11.7%, 2020 +2.2%, 2021 +5.9%, 2022 +8.3%, 2023 +9.2%, 2024 +9.2%, 2025 +2.3% |
| 2017 | Can't pass: TradingView's own 2017 is smaller than Ethereum's market cap alone (+231%) |

If a year misses, report it with the reasons before changing anything. Likely causes:
- coins missed between monthly looks;
- Live Coin Watch's supply jumps;
- wrapped tokens let through.

## 5. Merged: P1, the Pine Editor (31 October, pull request #3)

Built on the user's YES of 27 October, from `main` at `6c403cb`, and merged on 31 October (pull request #3). The design is SPEC §3 (the rows of 31 October), §4.16, §5.16, §6.17 and §7.5.

**What it does,** on the user's model for a built-in's code (27 October):
- **The right toolbar:** Watchlist and Pine Editor buttons at the window's right edge; the lit one's panel shows on the right.
- **Opening code:** the legend's Source code button (`{}`) on RSI and on every script opens its code; so does the name's menu.
- **A built-in's code** is editable at once, under the banner "Built-in script. Your edits make a copy; the original stays as it is." Reset to original puts it back. The built-in on the chart never changes.
- **Add to chart** (Ctrl/Cmd + Enter), then **Update on chart**; code with errors stays off the chart, and the console lists them.
- **Save script** (Ctrl/Cmd + S) makes it one of My scripts, version 1, and each later save that changes the code the next version (`data/scripts.json`, protocol v11); unsaved code is kept in this browser.
- **A script on the chart** has its legend row, its settings (Inputs and Style), Pine's plot styles, fills, backgrounds, hlines and per-bar colors; a runtime error shows a red "!" in its row.

**Measured** (the cloud's machine, Node 26; SPEC §4.16):

| What | Result |
|---|---|
| RSI's Pine code against the built-in, 20,000 bars, 7 smoothings × 2 sources | Identical on every bar |
| One run over 20,000 bars | 20–35 ms (the built-in: 7 ms); 81–85 ms with the warm-up checks |
| A live tick, with the checks | 6–11 µs |
| The warm-up rule for scripts, against a history 3,000 bars longer | RSI drawn from bar 293 (the built-in: 294), within 5.7 × 10⁻⁹ of the longer history's values |
| Panning and zooming 20,000 bars with Volume and RSI, three runs each | Median frame 2.7–3.1 ms (`main` on the same machine: 2.0–3.0); 95th percentile 13.8–14.5 ms (`main`: 14.4–14.5). The budgets are the Mac's |

**Decisions for the user:**
- The editor's look is provisional until a screenshot of TradingView's editor on code being edited, at full size, and one of its right toolbar (SPEC §11, item 74).
- The built-in RSI's smoothed MA (EMA, SMMA) waits longer than its script needs: 452 and 587 bars, against 314 and 349 for the same accuracy (item 76). Making the built-in follow the measured rule is the user's call.
- A proposal for AGENTS.md, which changes only on the user's word: add `data/scripts.json` to its list of files a live check never changes and checksums.

**Provisional** (SPEC §11, items 75 and 77–81): the warm-up checks' thresholds; a Style tab color against the script's own; Pine defaults TradingView doesn't document; drawing details; a name already taken numbered ("My RSI 2"); `ta.rsi` with no falls.

**I1 (pull request #2)** has decisions of its own: a new chart starts without Volume, unlike TradingView's (§11, item 64), and the warm-up rule leaves the first few hundred bars of RSI blank where a provider's history stops short of the listing (item 65).

## 6. Running and checking

- **Start:** `pnpm dev`, then open http://127.0.0.1:5173 (the gateway's own address, http://127.0.0.1:5180, sends you there too).
- **Keys,** each in its dialog: CoinGecko (coin logos and CRYPTOCAP), Alpaca (US stocks), Live Coin Watch (older market caps).
- **Before every delivery:** `pnpm verify`, then a read-only check against the running app (AGENTS.md).
- **Test counts on 18 November:**
  - core 350, indicators 78, pine 457, chart 109, web 249;
  - gateway 576 (plus 77 that need the live internet);
  - browser 256 (13 visual, 5 performance among them), as the Mac counted them;
  - lint and typecheck clean.
- **Known flaky tests:** none in the unit tests since 13 December. The gateway's RequestPacer test read the real clock and failed under load in the Mac's run of 13 December; it reads a fake clock now (§2aj). Bitstamp's polling test was fixed on 10 November (§2j). In the cloud, the gestures test's 1 px flick now and then, until 24 December: a release that reaches the page more than 50 ms after the last move starts no glide, and on a loaded machine it could (§2at). Since then the test runs on a paused clock, its moves and release 16 ms apart on any machine (§2au; SPEC §11, item 432). Symbol Search's Enter tests failed now and then on a real bug, fixed on 18 November (§2q).
- **The perf tests** draw on the GPU, one at a time, and print the renderer they drew with (§2k). In the cloud they draw in software and miss some budgets, as before.
- **Cloud sessions** (Claude Code on the web): put `/opt/node26/bin` first on PATH (the default `node` there is 22). Typecheck, lint and the unit tests run there; `pnpm test:e2e` doesn't yet, a known gap (AGENTS.md, "Commands"). The real check against the running app happens on the Mac.
  - Live tests there need `NODE_USE_ENV_PROXY=1` (Node's `fetch` doesn't use the session's proxy otherwise), and the hosts allowed in the environment's network settings. Binance's futures APIs and Bybit refuse the cloud's location; the spot exchanges aren't allowed there.
  - The browser tests can be run there by hand without writing anything into the repository: point Playwright at the preinstalled browser through a scratch folder of links (`PLAYWRIGHT_BROWSERS_PATH`, with `chromium-1248` and `chromium_headless_shell-1248` linked to `/opt/pw-browsers/…-1243`) and pass `--update-snapshots=none`. The 13 visual tests fail there (the baselines are the Mac's), and four pixel checks for platform reasons only (font metrics, pixels): `chart.spec.ts` Sell and Buy's spread, `reference.spec.ts` the legend's place, `symbol-search.spec.ts` and `watchlist.spec.ts` pixel checks; `gestures.spec.ts`'s flick now and then. Its performance budgets are the Mac's: the cloud's machine misses some even on `main`, so compare there only against `main` on the same machine.
  - The browser window in the tests is 1,682 px wide: TradingView's 1,634 px reference layout plus the 48 px right toolbar (`playwright.config.ts`).
  - A real check there: a gateway of our own (`GATEWAY_PORT=5191`, `DATA_DIR` a scratch copy of `data/` without `secrets.json`, `NODE_USE_ENV_PROXY=1`) and the web app on 5173 (`GATEWAY_PORT=5191 pnpm exec vite` in `apps/web`; the gateway accepts only that origin), both stopped after.

## 7. Security

Audited on 26 October against the code, the running app and all of git history ([SECURITY.md](SECURITY.md)): every point held.
- **Only providers:** nothing leaves the Mac but what the data providers need.
- **Keys:** owner-only and masked to the browser.
- **Network:** the servers can't be reached from other machines.
- **No telemetry.** The only remote is GitHub (`origin`), and the repository is public, so anything pushed is published.
- **To do:** back up `data/` (encrypted, e.g. Time Machine), above all `data/cryptocap/anchors.json`, whose kept days can't be downloaded again, and `data/oi/`, whose 5-minute recordings from OKX (its API keeps 5 days of them) and Bybit can't be fetched again.

## 8. Open items

The full list is SPEC §11; these are the ones that matter most.

- **Two browser tests timed out once at the start of a cloud run** (26 November): the heavy-script alert and Bitstamp's source filter, both passing on a rerun, and the first time in D3b's full run; their cause isn't found (SPEC §11, item 178). If either fails again, measure its timing first.
- **Making any TradingView script run here:** the roadmap, A to F, in the final hand-over above (SPEC §8, "Any script"; §11, items 149 to 154).
- **Drawing tools (D1 to D5c, typing on lines, the icons, the five fixes):** the looks TradingView doesn't document, or your screenshots don't show, are provisional (SPEC §11, items 155 to 158 for D1, 161 to 170 for D2 (161 settled by your screenshot of 26 November, §2v), 171 to 177 for D3a: the drawings' menu, Send to back under the candles, the selection's rules, where a clone and a paste land, Remove leaving locked drawings, the arrows' steps, several in the floating toolbar and Settings; 179 to 186 for D3b: what a template keeps, the Template menu and its questions, a tool's last style, the star and the favorites toolbar; 187 to 200 for D3c1: the tree's dark look, the panes' order, the row buttons, selecting, renaming, the tree's menus, dragging, Remove objects, the indicators' names; 201 to 214 for D3c2: groups and Selected Drawings; 217 to 228 for D3c3: "Manage layout drawings", hiding the bars, the Hide menu; 229 to 242 for D4a: the Geometric shapes menu, the shapes' handles, fills, text, Shift, axis labels and icons (231 and 232, the curves' handles, settled by your screenshots of 30 November); 244 to 256 for D4b: finishing a path, a stroke's points and handles, the brushes staying chosen, a highlighter's band, the curves' first bends, the icons; 257 to 272 for D4c: the Arrow marker's dialog and toolbar, the end buttons, the Stats drop-down, the marker's and marks' text gaps, the controls' sizes, the dark theme; 273 to 290 for D5a: the Annotation menu and the Anchor, the caret, a blank Text, the selected text's press, a selected Text, wrapping, the sizes, a double-click, the cursor, the icons, and the shapes' floating toolbar as TradingView's (290, settled by §2af); 292 to 297 for §2af: the shapes' settings' line style, the toolbar's icons and color, Add alert, the "Text" checkbox, a rectangle's T, the toolbars no source shows; 299 to 304 for typing on lines (§2ah): Enter and the double-click in a line's text, a vertical line's level text, an info line's toolbar, the channels' and markers' text, on a field's baseline since §2am (302, where TradingView's sits not measured), a typed shape's glyphs cut in D5a's field (303, fixed), a vertical line's Extend checkbox (304, built in §2am), and the typing field off the chart's text at some sizes, D5a's too (305, fixed); 306 to 314 for the icons (§2ai): a shut padlock, the menus' Show eye, the outlined star, a folded section's caret, the color pill for several colors and a transparent one, the dashed and dotted samples, the hover on the darker bar, TradingView's drawings' menu in 2026, the + in Symbol Search and the alerts panel); 316 to 330 and 332 for D5b (§2ak): a Note's box and a Price note's label over the candles, the dark theme's Note and Pin, a Price note's own text (your call, item 318), a Pin's text on hover, the toolbars no image shows, an empty note dropped, several lines, the Pin's dialog, the boxes' fills and borders, the Price note's label, a Note's border, the Flag mark, the seven icons, Shift, the Callout's wrap handle and the handles; 334 to 352 for D5c (§2al): the dark theme's Table and Signpost, Tab and Enter in a cell, rows growing, a corner's scaling, the band, the cursors, a right-click picking a cell, the limits, Text alignment, the Signpost's %, an empty one dropped, its toolbar, its Coordinates tab and its arrow keys, the four icons; 353 and 354 for §2am: the Extend checkbox's label, and the typing field at 10 px on the Mac). The menus' and the floating toolbar's icons are calibrated against TradingView's (§2ai; items 216 and 293, settled). **Found after D3c1's plan, not built:** TradingView's tree has an eye on the symbol's row, hiding the bars (item 196), waiting for your YES. A removed indicator's drawings no longer come back on a re-added one (item 159, settled by D3c1). A script's drawings between bars sit at the pane's left edge (item 160), found, not fixed. D3c2 to D5c, typing on lines and the icons are merged (the tree's eye on the symbol's row came with D3c3), the five fixes are built (§2am), and D5d and D6 are planned (SPEC §8).
- **The view jumped when a page of older bars arrived** (found 6 December, on `main` too, §2ae): with OKX's real data the keyboard, the wheel and a drag alike landed with the first page's oldest bar at the right edge, wherever they were (from 2026-11-19 to 2026-10-21 on 1h). The cause was the order the chart handed Lightweight Charts the older bars (SPEC §11, item 291). Fixed on 6 December (§2af): the view stays on its bars. When Lightweight Charts 5.3.0 comes (item 139), run `chart.spec.ts`'s item 291 tests with it.
- **A browser test that reads a request too soon** (found 6 December, §2af; SPEC §11, item 298): `extended-hours.spec.ts`'s "day charts stay on the regular sessions with extended hours on" read the last bar request once, as soon as the legend said "1D", but the app writes the legend before it asks for the bars. It failed once in the cloud's full run of 6 December, and failed every time when the request was held back 300 ms. Fixed on 6 December (§2ag): the test waits for the "1D" request, then reads its session.
- **A unit test that read the real clock** (found 13 December, §2aj): the gateway's RequestPacer test measured the gaps between requests on the real clock with a 5 ms margin, and failed in the Mac's `pnpm verify` of 13 December under load ("expected 34 to be greater than or equal to 35"), which stopped the run before the browser tests. Fixed on 13 December (pull request #37, merged the same day): it checks the pacer's own slots on a fake clock. The pacer is unchanged; what it does after a held thread is recorded, not changed (SPEC §11, item 315).
- **Two gateway unit tests near Vitest's 5 s limit under load** (found 13 December, §2ak; SPEC §11, item 333): run beside the browser suite's three workers in the cloud, `libraries.test.ts` (5.6 s) and `olderCoins.test.ts` (5.5 s) went past the limit and failed. Alone they take 2.1 and 1.6 s, and `pnpm verify` runs the unit tests before the browser tests, not beside them. A longer limit for those two, or less work in them, is for its own YES. **Fixed 19 December (§2am), by less work:** the libraries' test 21 to 24 ms alone and 43 to 83 ms beside 12 busy loops (743 ms and 2.5 to 2.6 s before), the older coins' 196 ms and 463 to 516 ms (741 ms and 2.1 to 2.6 s).
- **D5a's Text icon is smaller than TradingView's T** (found 13 December, §2ak; SPEC §11, item 331): a mean difference of 10.4% at 2× from its Annotation menu of spring 2026. A T 14 units wide on a 17-unit stem comes within 1.8%. Changing it is for its own YES, with the chart page's visual baseline. **Fixed 19 December (§2am):** a T 14 units wide on a 17-unit stem with flat ends, 0.19% off TradingView's at 2×; the chart page's visual baseline is renewed on the Mac after merging.
- **The typing field at 10 px on the Mac** (found 14 December in the Mac's `pnpm verify`, §2am; SPEC §11, item 354): `lines-text.spec.ts`'s two checks at every text size failed at 10 px alone, on a horizontal line and along a sloped one: the canvas draws "Typed here" 3 device px wider than the typing field over it. Every other size, and the cloud's browser at every size, pass. The font probe sent on 14 December, and its third version sent on 24 December, should find the cause; the fix is for its own YES. On 23 December, after #45, the same two failed by the same 3 px (§2as).
- **Browser tests that check pixels one `expect` at a time** (found 24 December, §2as; SPEC §11, item 430): Playwright records each `expect` as a step, and the Image's picture test, with 21,341 of them, took a minute on the Mac; it now checks once. Two others still check one at a time: the Notes' line-and-dot test (7,033; 12.9 s on the Mac) and the Image's grey-box test (3,492; 5.1 s). Changing them is for their own YES. **Done 24 December (§2at):** both gather theirs too, with 25 and 28 `expect`s, from 6.0 to 3.5 s and from 4.6 to 3.7 s in the cloud; their times on the Mac wait for its next `pnpm verify`.
- **The drawing speed tests run one at a time since D4b** (SPEC §11, item 243, settled): in the cloud's full run of 29 November D3a's saw one task of 113 ms beside a page loading; they now run after the others, one at a time, in their own project (§2ac). Since §2at they also wait for the perf tests, which ran beside them before (SPEC §11, item 431). Both run only when every other browser test passes; while one fails, run them on their own (§9, item 4).
- **Accuracy:**
  - Older years read a few percent high until M9f is switched on (§11, items 58–59).
  - About 24 coins' supply differs from TradingView's, and CoinGecko's figure is shown (item 50).
  - TradingView's own 2017 is incomplete.
- **Depth:**
  - Kraken gives the last 720 bars; its free downloadable OHLCVT files could give the rest (Phase 3).
  - OKX stops at its own cut-offs.
  - US stocks start in 2016 (item 60).
- **Waiting for the user's word:**
  - gold and silver for BTCUSD/XAUUSD and BTCUSD/SILVER;
  - TradingView-style self-widening watchlist columns (item 53);
  - a separate data folder for the browser tests' own gateway (item 57);
  - M7c stock logos.
- **GitHub's merge commits:** merging on GitHub made `9324baa` (pull request #1), `6c403cb` (#2), `4295233` (#3), `684091e` (#4) and every merge since (#5 to #58, `583d519` the latest), with GitHub as committer and +0530, the time zone the 26 October rewrite took out. They're public on `main`, so the identity check (AGENTS.md, "Git") prints a second line, which no push of ours adds. How merges should go is the user's call, from the options given on 26 October: fast-forward `main` from the Mac with a bypass of the ruleset for the user alone, accept GitHub's commits in the docs, or try merging from a browser set to UTC (GitHub doesn't document which time zone it stamps).
- **Free limits that can change:** CoinGecko's 10,000 calls a month, Live Coin Watch's 10,000 requests a day. CoinDesk reportedly ended its free plan in 2026.
- **Indicators (I1):** every look not measured from a screenshot is provisional (SPEC §11, items 62–63 and 70); TradingView's tick volume for TOTAL isn't ours (item 68); the sentence-case title waits on the user (item 73). RSI's Timeframe came with P4 (item 71), the Source code button with P1 (item 72).
- **Pine (P1, P2):** the editor's look is provisional until the screenshots in SPEC §11, item 74; the built-in RSI's smoothed MA waits on the user (item 76); P2's provisional looks are items 89 to 103.
- **Requests and open interest (P4):** open interest's units and history depth wait on the user's word (§3; SPEC §11, items 113 and 115); it isn't listed in Symbol Search yet (item 111); the ring's and the symbol field's look wait on a screenshot (item 107); the top bar's pill cuts names as long as `BTCUSDT.P_OI` (item 118).
- **The Mac's visual baselines:** renewed on the Mac and merged as pull request #10 (§2j); D1's and D3c1's changes to them are renewed after §2z's pull request. A popup's shot took in the chart beside it; its edge never blended (§2z). Since §2z the popups' shots are taken with the app hidden behind them.
- **Pushing from the Mac:** works since 10 November (`gh auth login`); #10 was pushed from it.
- **Performance:** the perf tests now draw on the GPU (§2k); the Mac's headless browser takes it: its run of 28 December named Apple's GPU, and all 5 passed with no trace recorded, as they run now (§2bm). A page of older bars still makes one longer frame (SPEC §11, item 623). Drawing RSI's gradient fills only where they show is for later (SPEC §11, item 137).
- **Scripts on long histories:** since step 2 they run in workers of their own, and the page never waits on them (§2m). What's left:
  - older bars wait for their values while the worker runs the script again over every bar (2.3–2.4 s on 4h with VuManChu B, in the cloud). Steps 3, 3b and 3c keep the requested contexts a fresh run would give again (§2o, §2p). What still runs again at every load: the script itself over every bar, and on a live chart each context with requests inside it that had a live update (SPEC §11, items 138 and 143);
  - the page's own drawing of a script's many lines, 6.7–7.4 s in all while zooming out with VuManChu B in the cloud, in steps under 0.5 s, most of it Chrome drawing in software for want of a GPU; the Mac's numbers are to measure (item 138);
  - alerts' scripts ran in the page until step 2b (§2n; item 140); a tick that comes while an alert's script runs afresh a second time at its start doesn't alert (provisional, item 142);
  - Lightweight Charts 5.3.0 fixes the bug the invisible series works around; the upgrade waits on your YES (item 139).
- **Symbol Search's Enter before its results are in:** fixed (§2q). Its waiting, its dropping on more typing and nothing on a failed search are provisional, as TradingView doesn't document them (SPEC §11, item 144). After a failed search the list before stays on screen without the error, as before.
- **A script waiting for its contexts:** its live bar waits with it while they page back, a second or two in the cloud (provisional, SPEC §11, item 148).
- **Found while checking VuManChu B against your screenshot (17 November), recorded, not built (now in the roadmap's A; item 146 waits on a screenshot):** an input whose default is outside its `minval`/`maxval` is moved into range here and kept as written on TradingView, which changes VuManChu B's RSI line colors (SPEC §11, item 145); a script pane's price-scale labels are whole numbers on TradingView and decimals here (item 146); its chained requests are evaluated as dynamic requests are, where TradingView passes a value in for a v4 script (item 111). Found reading the code: an inner context's warm-up verdict doesn't reach the context that asks for it (item 147).
- **Open interest's archive pass** runs once per gateway start, so points Binance's live API left out fill in at the next start after Binance publishes that day (SPEC §11, item 136).
- **Price alerts:** whether Greater Than and Less Than trigger at once when the price is already past the value, and how often Every time triggers, wait on a check against TradingView (SPEC §11, item 135); the dialog's look waits on a screenshot.
- **Step 4 (alerts, non-standard data):** alerts run only while the app is open and live in this browser (SPEC §11, item 133); the non-standard bars' undocumented choices (item 130); a strategy's last bar of a session closes when the next opens (item 131); the alert UI and its defaults wait on screenshots (item 133, SPEC §7.7).

## 9. Next steps, in order

**1. D9c's pull request** (§2bo), with its docs. The user merges it on GitHub. The research rules merged as #68 on 2 January, D9b as #67 on 30 December (§2bn), the three test fixes as #66 on 28 December (§2bm), D9a as #65 the same day (§2bl). After it, each on its own YES: the market caps' traded volume, so these tools work on TOTAL and BTC.D as on TradingView (SPEC §11, item 660); an indicator's values ahead (SPEC §11, item 79); the user's drawings on whole candles on other intervals (item 593); and, off until switched on, a harmonic pattern's name on an XABCD and a check of the Elliott rules. **Parked, on the user's word of 27 December,** until picked up, each on its own YES: the price scale's round numbers in bold (SPEC §11, item 563), what the chart's selection left for later (items 555 to 558), the ones just below, the visual baselines (step 2.2), and what D7f left for later (SPEC §11, items 536 to 538). The dates after the last candle merged as #64 on 28 December (§2bk), D8c as #63 the same day (§2bj), D8b as #62 the same day (§2bi), D8a as #61 on 27 December (§2bh), commas between thousands as #60 the same day (§2bg), selecting the candles and the indicators as #59 the same day (§2bf), the two safety fixes as #58 the same day (§2be), D7f as #57 on 26 December (§2bd), D7e as #56 the same day (§2bc), D7d as #55 the same day (§2bb), the paint order's second part as #54 the same day (§2ba), its first part as #53 on 25 December (§2az), D7c as #52 the same day (§2ay), D7b as #51 the same day (§2ax), D7a as #50 on 24 December (§2aw), the grid see-through as #49 the same day (§2av), the flick test on a paused clock as #48 the same day (§2au), the timing tests one after another and two pixel tests checked once as #47 the same day (§2at), Version history's diff and the pixel test's minute as #46 the same day, the picture test as #45 on 23 December, D6b as #44 and D6a as #43 the same day: D6 is done, and with it the drawing tools' D1 to D6. Then, each on its own YES: one found in D7c, the ring of a point being dragged, which TradingView hides (SPEC §11, item 474); one found in D7b, a double-click on an alert's row opening its Edit (SPEC §11, item 462); two found in D7a, the small toolbar while a tool is being placed (SPEC §11, item 448) and the other tools' dashes (item 449); the visual baselines renewed on the Mac, as their own pull request, as with #10 (step 2 below); the typing field at 10 px on the Mac, once the font probe's output is in (item 354); Apple's emoji order, read from the Mac's Character Viewer (item 360); the Arrow marker's gap as measured on the Mac (item 261); a rectangle's Text color, once your screenshots settle it (item 296); the color pill for a transparent color and for several colors, once your screenshots settle it (item 310).

**2. On the Mac, after merging it and pulling `main`** (none of this can be done in the cloud):
1. Restart `pnpm dev` if it hasn't been since D9c, which changes the gateway's protocol to 42, the three volume-based tools: the app and the gateway must be the same version (§2bo; protocol 41 before it, the four forecasting tools and the size of a save, §2bn; protocol 40 before it, the two positions and the currencies' rates, §2bl; the three test fixes change nothing in either, §2bm; protocol 39 before it, the three cycles, §2bj; the future dates change only the web app, §2bk; protocol 38 before it, an Elliott wave's degree, §2bi; protocol 37 before it, as a pattern has up to 7 points, §2bh; protocol 36 before it, the safety fixes' drawings change on its own, §2be; the chart's selection and the commas change only the web app, §2bf, §2bg; protocol 35 before it, the Gann tools' own settings, §2bc, which D7f kept, §2bd; protocol 34 before it, D7d's arcs' Full circles and spiral's Counterclockwise, §2bb; protocol 33 before it, a drawing's place among the candles and indicators, §2az; the paint order's second part changes only the web app, §2ba; protocol 32 before it, D7c's fan's time levels, labels' sides and grid, §2ay; protocol 31 before it, a level's text and the Fib tools' settings, §2aw; D7b changes only the web app, §2ax; the grid's step changed one colour of the web app's theme and a browser test, §2av; the flick test's fix only a browser test, §2au; the timing tests' only the browser tests and their config, §2at; Version history's fix only the web app, §2as; the picture test's fix changes only a test, §2ar; D6b keeps protocol 30 and changes nothing in the gateway, §2aq; protocol 30 is a measurer's Extend top and bottom, Border, Label background and Volume stat, §2ap; protocol 29 before it, an Image's picture and box and every drawing's Transparency, §2ao). Pictures pasted or chosen are kept in `data/images/`, beside `drawings.json`. There are no new dependencies since P1; run `pnpm install` first only if it hasn't run since then.
2. Renew the visual baselines, which D1 and D3c1 change and §2z's popup shots retake: `pnpm exec playwright test visual --update-snapshots` in `apps/web`, then look at each new image before keeping it. The chart page and the crosshair should differ from the last only by the drawings toolbar at the chart's left (with D4a's Geometric shapes button, a rectangle, after the Lines tools' button, and D5a's Annotation button, a "T", after that), Undo and Redo after Alert in the top bar, and the Object tree's button (two stacked rhombi) after Alerts on the right toolbar; and, since the icons (§2ai), the left toolbar's Lock all drawings (its shackle swung open) and Remove objects (TradingView's trash); the interval menu and the Gestures popup (perhaps a row's menu) only by the plain background beside them and at their corners, and the interval menu also by its + (bars 1.25 px), its sections' carets and its stars (§2ai). D5b and D5c change none of them (§2ak, §2al); the five fixes change the chart page's again, by the Annotation button's larger T (§2am), and D5d1 by the Icons group's smiley after it (§2an). D5d2 changes none (§2ao). D6a changes the chart page's again: the Forecasting and measurement tools' button (the Price range's icon) after the Trend line tools', and the ruler and the magnifier between separators after the Icons group's smiley (§2ap). D6b, D7b, D7c, D7d, D7e and the paint order's two parts change none: the visual tests show no drawing, drawings' menu, alert or Alerts panel, and the paint order's pictures are the same as before it (§2aq, §2ax, §2ay, §2bb, §2bc, §2az, §2ba). D7f changes the chart page's and the crosshair's again: the gear in the corner under the price scale (§2bd). The safety fixes, the chart's selection and the commas change none (§2be, §2bf, §2bg). The grid's new colour changes none either: the visual tests' tolerance takes its crossings' 12 levels (§2av). D7a changes the chart page's again: the Gann and Fibonacci tools' button (the retracement's icon) right after the Trend line tools', every button under it 38 px lower (§2aw). D8a changes it again (the crosshair's not): the Patterns button (the XABCD's icon) right after the Gann and Fibonacci tools', every button under it 38 px lower (§2bh). D8b, D8c and the future dates change none (§2bi, §2bj, §2bk).
3. The user's VuManChu B, one copy and then two, on XRPUSDT 1D and on a 4h chart, scrolled and zoomed far back: no "Page Unresponsive" and no stops of seconds. While a copy calculates the first time its legend row shows the loading ring, and older bars get its values a few seconds after they appear (§2m), the same values as before step 3 (§2o, §2p), and its last bar's values follow each live tick, but for a second or two while its contexts page back after a zoom (§2p). Then an alert on it (the top bar's Alert, on VuManChu B, one of its conditions): creating it, and opening the app with it, holds the page no more than the chart does, and it triggers as before (§2n). If the chart still stutters while zooming, say how much: in the cloud, drawing its 34 lines in software still blocks the page 7 s in all, in steps under 0.5 s, and the Mac draws on its GPU.
4. `pnpm verify`. It should pass in full, D1's 25 drawing tests, D2's 13, D3a's 14, D3b's 7, D3c1's 13, D3c2's 10, D3c3's 12, D4a's 11, D4b's 7, D4c's 8, D5a's 13, §2af's 6, typing on lines' 16, the icons' 6, D5b's 13, D5c's 19, the five fixes' 4, D5d1's 11, D5d2's 16, D6a's 11, D6b's 4, §2as's 2, the grid's 1, D7a's 13, D7b's 4, D7c's 14, D7d's 20, D7e's 19, D7f's 10, the safety fixes' 24, the paint order's 12, the chart's selection's 16, the commas' 5, D8a's 17, D8b's 16, D8c's 19, the future dates' 10, D9a's 12, D9b's 15 and D9c's 14 among the rest, but for the two typing-field tests at 10 px until their fix (§2am; SPEC §11, item 354). The five perf tests and then the twenty-nine speed tests (the drawings' twenty-eight, D9c's among them, and, since the chart's selection, a pan with an indicator selected, §2bf) run last, one at a time, in their own projects, but only when every other browser test has passed (§2at). While one fails, as the two 10 px tests do until their fix, run them on their own after `pnpm verify`, one at a time: `pnpm exec playwright test --project=perf --project=speed --no-deps --workers=1` in `apps/web` (without `--workers=1`, `--no-deps` runs the two projects side by side). On 28 December all 27 speed tests passed on the Mac, the ones that go past their 100 ms now and then in the cloud among them (SPEC §11, items 370, 388, 483 and 510), and so did the 5 perf tests with no trace recorded, which is how both projects run now (§2bm). On 28 December, after #65, `pnpm verify` passed but for the 4 visual baselines, the two 10 px tests and the waves' label check that §2bm mends. On 28 November it passed but for the 4 visual baselines (§2z), and the perf tests didn't run, as they wait for the others. On 13 December it stopped at the gateway's RequestPacer test, before the browser tests; its fix merged as #37 (§2aj). On 14 December it passed but for the 4 visual baselines and the two 10 px tests, and the speed and perf tests didn't run, as they wait for the others (§2am). On 23 December it stopped at the gateway's picture clean-up test, which a Mac's disk failed because it ignores case, before the web unit tests and the browser tests; its fix merged as #45 (§2ar). On 25 December, before and after #52, it passed but for the 4 visual baselines and the two 10 px tests, and the speed and perf tests didn't run (§2az). After #45, the same day, it passed but for the 4 visual baselines, the two 10 px tests and the script menu's test, which #46 fixed, and the speed and perf tests didn't run (§2as). On 24 December, after #46, it passed but for the 4 visual baselines and the two 10 px tests, and the speed and perf tests didn't run (§2at). Run the font probe's third version, sent on 24 December, too, and send its output. The perf tests draw on the GPU, one at a time, and say so in their "Renderer:" line: on 28 December the Mac's own (Apple's, through ANGLE's Metal renderer). One that fails names what ran in each long frame: send its lines. A visual test that fails: look at its `-diff.png` under `apps/web/test-results/visual-…/` before anything else.
5. `pnpm test:live`: the gateway half, then the web half, which runs only after the gateway half passes. A failure there: send its output.
6. A read-only check against the running app (AGENTS.md): http://127.0.0.1:5180 opens the app (§2h); the user's OI script on BTCUSDT 1h, its values against TradingView's at a few hours. The first daily load of `BINANCE:BTCUSDTPERP_OI` waits about 2.5 minutes while Binance's archive downloads into `data/oi/`; later loads are instant.
7. The hand checks against TradingView: D1's, side by side with TradingView on the same symbol (each Lines tool drawn, moved and edited; the magnet; Shift's 45°; the floating toolbar; the settings dialog's four tabs; text on a line; an Info line's stats; drawings kept after a reload and on another interval); D2's the same way (each channel and pitchfork on the same points as TradingView's, their handles, settings and fills; a regression trend's lines and Pearson's R over the same range; dragging among a chart full of them, to see whether the Mac's GPU paints the bands fast, §2t); D4a's the same way (each of the eight shapes drawn on the same points as TradingView's, with Shift where it has a rule; each handle dragged; each shape's settings tabs; a rectangle's Extend, Middle line and text in each place; a curve bent; a press inside a filled shape and on a line over it; and the checks in §2ab); D4b's the same way (a path and a polyline by clicks, finished by a double-click, Esc and a right-click, a polyline closed on its first point; brush and highlighter strokes, the tool staying on, a right-click leaving it; a stroke's end handle dragged; a curve and a double curve on the same points as TradingView's, their handles on them; each shape's floating toolbar; and the checks in §2ac); D4c's the same way (an Arrow, an Arrow marker and Arrow marks on the same points as TradingView's, with their dialogs; a trend line's ends, Extend, Stats and text alignment; a selected line's axis marks; and the checks in §2ad); D5a's the same way (a Text placed and typed in, Enter, Esc and a click away; a Text left empty; a selected Text typed in again and where its caret goes; "+ Add text" on a rectangle, a circle and an ellipse, and their text typed; the floating toolbar's color and size while typing; undo after typing; Background, Border and Text wrap with its handle; Anchor, then a scroll; a double-click on a Text, selected and not; and the checks in §2ae); §2af's the same way (scrolled back past the first page by the keys, the wheel and a drag: the view stays on its bars; each shape selected, its floating toolbar beside TradingView's, a circle's T before and after typing in it); typing on lines' the same way (each of the eight lines typed on from "+ Add text" beside TradingView's, then typed in again after a click on its text; Enter, and a double-click on a selected line's text; a horizontal line's text in the middle, the line cut round it as it grows; each line's T on its floating toolbar, with text and without; a vertical line's Horizontal orientation at Left, Center and Right, at the pane's top, middle and bottom; a 20 px text's distance from a horizontal and a sloped line, against SPEC §4.33; and the checks in §2ah); the icons' the same way (a curve selected, its floating toolbar beside TradingView's, its shadow on a light and a dark part of the chart; the drawings' menu from More and from a right-click, each icon and ›; a hidden drawing's menu; the interval menu, a section folded and opened, a star added and taken off; the left toolbar's Lock all drawings off and on, and Remove objects; and the checks in §2ai); the notes' the same way (each of the seven placed on the same points as TradingView's; a Note and a Callout typed at once, a Comment's "Text" typed over; a Pin's text set in its settings, shown on hover and while selected, then anchored and the chart scrolled; a Price note's label and its text; a Callout's box dragged, and its Text wrap; each one's floating toolbar and dialog; a Note's box and a Price note's label where a candle crosses them; and the checks in §2ak); the Table's and the Signpost's the same way (a Table placed, typed in cell by cell with Tab and Shift+Tab, Enter in a cell; a column and a row added from the floating toolbar and the right-click menu, with a cell picked and without, and removed; a border and a corner dragged; its dialog's Style tab; anchored, then a scroll; a Signpost placed with two clicks and with a drag, over a bar and under it, its % in its Coordinates tab beside TradingView's for the same height; its label typed, its Font size, Bold and Italic; moved with the arrows; and the checks in §2al); the five fixes' the same way (a circle, an ellipse, a triangle, an arc and a brush selected, their floating toolbars and settings beside TradingView's, with no line style; a vertical line with RSI on, its Extend off and on beside TradingView's; a parallel channel's text, an Arrow marker's and an Arrow mark's beside TradingView's at 16 and 20 px; the left toolbar's Annotation button and menu, the T beside TradingView's; and the checks in §2am); D5d1's the same way (the Icons panel beside TradingView's: its tabs, categories, Recently used and the keys; an emoji and an icon placed, sized and turned by their handle, and moved; their floating toolbars, settings and Object tree rows; an icon's color; a Signpost's Emoji pin ticked, its emoji and plate color changed, over its bar and under it; and the checks in §2an); D5d2's the same way (the Annotation menu's Content section and the Image dialog beside TradingView's; a picture chosen, dropped on the dialog's zone and pasted into it; a Retina screenshot pasted onto the chart and dropped on it as a file, in TradingView and here, their sizes compared (SPEC §11, item 371); a picture over 2 MB and one over 2000 px refused; its corners dragged and the picture moved; under the candles and over the grid, beside TradingView's; Transparency in the dialog and its settings; the picture replaced from the Style tab; pasted text; ⌘C and ⌘V of a drawing with a picture on the clipboard, and the drawings' menu's Copy; the same in Safari and Firefox (item 386); and the checks in §2ao); D6a's the same way (the three ranges beside TradingView's on the same bars, a rise and a fall, their labels' numbers; a Date range with candles across its label; each range's settings: its Stats, Extend, Label background and the Date and price range's Border; Measure by Shift + click and by the ruler, on a rise and a fall, let go by Escape and by a click; Zoom In on an area and Zoom Out back; a range drawn on 1h and seen on 4h, its bars and volume; and the checks in §2ap); D6b's the same way (an alert on each of the eight from the floating toolbar, the right-click menu, ⌥A and the Object tree, its dialog beside TradingView's: the conditions, triggers and message; a price crossing a sloped line, a channel entered and left, a rectangle's Greater Than; Once per bar close with a wick across the line; a vertical line's alert at its time; the clock mark's place and look on a line, a channel, a rectangle and a vertical line, active and stopped, and a click on it; the drawing dragged, removed and brought back with ⌘Z, its alert following; and the checks in §2aq); D3c3's the same way (the checks in §2aa); D3a's the same way (⌘ + click and a ⌘ box; moving, cloning and removing several; the right-click menu and the ⋯ menu, each item; Send to back over candles; Intervals visibility on two intervals; ⌘C and ⌘V on another symbol; the arrows; and the four checks by hand in §2u); D3b's the same way (a template saved, applied, set back to the defaults, replaced and removed, from the settings dialog, the floating toolbar and the right-click menu; on two trend lines at once; a new trend line after changing one's color; a starred tool on the favorites toolbar; and the checks by hand in §2w); D3c2's the same way (groups made, picked, folded, renamed, dragged in and out and onto a group's row beside TradingView's; a group's eye, padlock, trash and menu; a trend line drawn with a group picked; "Selected Drawings" and its Displacement; the menus' order; the seven checks in §2y); D3c1's the same way (the Object tree beside TradingView's with the same drawings and indicators: its rows' order, selecting from it and from the chart, each row button, a drag across the bars, renaming by a second click and from the menu, each menu, Remove objects with a locked drawing, the switch off and on; and the checks by hand in §2x); I1's H1–H7 (SPEC §9, with the screenshots in SPEC §11, item 62); P1's (SPEC §5.16, "Done when": RSI's copy reads as the built-in, a script of the user's runs as on TradingView); P2's 10 scripts, and the user's Ichimoku with `JollyWizard/lib_hlm/1` pasted through "Add library…" (SPEC §5.17); the user's VuManChu B on BTCUSDT 4h (§2c); a drawing script's labels, lines, boxes and tables beside TradingView's (§2d); a strategy's List of Trades and Performance Summary beside TradingView's Strategy Tester on the same symbol and timeframe (§2e); an alert on a script with `alert()` and one with `alertcondition()`, created on both, triggering on the same live bars with the same messages; a Crossing Up price alert just above the live price on both, triggering together, and a Greater Than one made below the price, to see whether TradingView's triggers at once (SPEC §11, item 135); a `request.security(ticker.renko(…))` plot (and Kagi, Line Break, P&F) beside TradingView's (§2f); Symbol Search beside TradingView's, typing a symbol and pressing Enter at once, in the chart's search and in Add symbol: it shows or adds what was typed, and with nothing matching Enter does nothing (§2q); and an alert with Play sound, after a click on the page: it chimes as before, and the chart doesn't stop as it plays (§2r); and the grid (§2av): a screenshot of our chart at 2× in the browser you view TradingView in, sent to be measured: where two grid lines cross it should read 41, as TradingView's in your screenshot 01; 40 would mean that browser draws its canvas in software, and the grid's colour would change to fit it (SPEC §11, item 387); D7a's (§2aw), the three Fib tools side by side with TradingView's on the same points; D7b's (§2ax) and D7c's (§2ay) the same way; the paint order's two parts' (§2az, §2ba); and D7d's (§2bb), each of its four beside TradingView's on the same points, with Shift on the circles, Full circles on the arcs, the wedge before and after squeezing the price scale, and each one's settings and floating toolbar; and D7e's (§2bc), each of the four Gann tools beside TradingView's on the same points, with Reverse on, a Gann box drawn with Shift, a Gann square's point dragged with Shift and its ratio typed, and each one's settings and floating toolbar; and D7f's (§2bd), the gear and its menu, A and L, the logarithmic scale on the same bars, a Fib retracement's levels based on it, and the wheel, a drag and Zoom In over it. And the safety fixes' three, which need no TradingView beside them (§2be): a sideways swipe in Safari and in your own browser over the Chart settings, the top bar and the watchlist; ⌘Q right after drawing a line; and closing the tab with the gateway stopped. And the commas' (§2bg): a chart of Bitcoin beside TradingView's, and a price pasted in an alert's Value. And D8a's (§2bh): each of the six patterns beside TradingView's on the same points, its ratios and labels, a neckline that doesn't meet its leg, its settings and floating toolbar, and a click inside its background.

**3. The drawing tools' next steps** (SPEC §8: D1 to D7f, the grid, the paint order's two parts, D8a to D8c, the dates after the last candle, D9a, §2bl, and D9b, §2bn, are built and merged; D9c, §2bo, is built for its pull request; next, each on its own YES, the typing field at 10 px, item 354, and what's parked, step 1; selecting the candles or an indicator, item 486, is built, §2bf), **and the Pine roadmap, in order** (the final hand-over above; SPEC §8, "Any script", A to F), each researched first and built on its own YES. The roadmap: A, the values that differ from TradingView's (SPEC §11, items 145, 111, 147 and 154); B, TradingView's newer Pine (items 149, 150 and 141); C, the behaviors not built (items 122, 129, 100 and 151); D, data, compared across providers first (item 149); E, built-in indicators (item 152); F, speed after the Mac's numbers: RSI's fills (item 137), long histories (138), Lightweight Charts 5.3.0 with the visual baselines checked on the Mac (139), contexts with requests inside kept after live updates (143). A pane's scale labels (item 146) wait on a screenshot.

**4. Screenshots from TradingView that would settle the provisional looks and units:** for D9c, the one in §2bo (SPEC §11, item 649): the Create alert window on an Anchored VWAP with its bands on; for D9b, the ones in §2bn (SPEC §11, items 627 to 646): a Position forecast selected; one Bars pattern before and after Mirrored; a new Ghost feed's Inputs; for D9a, the ones in §2bl (SPEC §11, items 594 to 622): a Long position whose stop and target are inside one tall candle; a notification from a stop or a target; QTY precision's list open; for the future dates, the ones in §2bk (SPEC §11, items 588 to 592): 1D zoomed all the way out, the last candle at the left edge; for D8c, the ones in §2bj (SPEC §11, items 579 to 587): a Cyclic lines just placed, not selected; the same selected, with its small toolbar; for D8b, the ones in §2bi (SPEC §11, items 572 to 578): an Elliott wave's settings, its Style tab open; a wave at Supermillennium, Cycle, Minute and Micro; for D8a, the ones in §2bh (items 564 to 570); for the commas, TradingView's alert Value after typing 123456 and leaving it, and what "1,5" does there (SPEC §11, item 561); for the chart's selection, your TradingView in the dark theme with the candles, an average and Volume each selected, and one with the pointer on an indicator's row (SPEC §11, items 546 to 554); for the safety fixes, what your TradingView asks when a tab with unsaved changes closes, its autosave off (SPEC §11, item 540); for D7f, the ones in §2bd (SPEC §11, items 525 to 539): the price scale in the dark theme with the pointer on it, A and L showing; the same with its menu open; for D7e, the ones in §2bc (SPEC §11, items 511 to 524): a Gann square, a Gann square fixed and a Gann box with Reverse on; a Gann box drawn with Shift held, its Coordinates tab open; a Gann square selected with its floating toolbar; for D7d, the ones in §2bb (SPEC §11, items 496 to 509): the arcs with Full circles on; the foot of the circles' and the arcs' Style tabs; the circles and the arcs selected with their floating toolbars; a wedge before and after squeezing the price scale; for moving the candles and the indicators, the ones in §2ba (SPEC §11, items 484 to 494): the undo arrow after Send to back on the candles; another symbol with drawings after the candles were stepped behind one; the candles' right-click menu, opened away from the last price; for the paint order, the ones in §2az (SPEC §11, items 476 to 481): the Object tree after adding an indicator to a chart that already has drawings; the same on another symbol with drawings; a Note with candles across its box; for D7c, the ones in §2ay (SPEC §11, items 463 to 472): a Fib time zone drawn from right to left; a Trend-based fib time selected, with its floating toolbar; a fan after Use one color, its grid showing; and any of the four's settings in the dark theme; for D7b, the ones in §2ax (SPEC §11, items 452 to 460): a Fib alert's whole message, one level's and a zone's; the pointer resting on a mark; what a click on the lit alert button opens; an alert whose level was hidden after; the Create alert dialog on a drawing in the dark theme; for D7a and the steps after it, the ones in §2aw (SPEC §11, items 433 to 451): a Fib retracement's Style tab in the dark theme, and a Fib channel drawn from right to left; for D6b, the ones in §2aq (SPEC §11, items 406 to 427): a trend line's, a horizontal line's and a channel's clock mark, active and stopped, at Retina size; the Create alert dialog's list, opened on the price, with two trend lines; a drawing with two alerts, one stopped; the alert manager's row for a drawing's alert; a line's ⋯ menu; what a click on the mark does; and an alert on a trend line that ends before today, on a rectangle drawn in the past and on a vertical line behind; for D6a, the ones in §2ap (SPEC §11, items 389 to 401): a Shift+click measurement on a fall, and a Date and price range with Volume on, in your dark theme; Zoom in halfway through its area; a new Date range with candles across its label; a range drawn on one interval and seen on another; for D5d2, the ones in §2ao (SPEC §11, items 371 to 385): a Retina screenshot pasted onto the chart and dropped on it as a file; a picture dropped where you let it go; the Image dialog in the dark theme, with a picture chosen and with one refused; an Image just placed and selected, with its floating toolbar; one being sized by a corner; its settings' Style tab with its picture replaced; text pasted onto the chart; a picture whose file is gone; for D5d1, the ones in §2an (SPEC §11, items 355 to 364): the left toolbar after placing an icon; the Icons panel in the dark theme; its Icons tab; an emoji just placed and selected; an emoji's and an icon's floating toolbars and settings; a Signpost with its pin in the dark theme; for the five fixes, the ones in §2am (SPEC §11, items 261, 262, 292, 302 and 353): a vertical line's settings, Style tab, the Extend checkbox's whole label; a rotated rectangle's settings; a parallel channel with text, an Arrow marker with text over and beside its tail, and an Arrow mark down with text, on the Mac at 2×; for D5c, the ones in §2al (SPEC §11, items 334 to 352): a table and a Signpost on the dark theme; a cell with two lines of text; a table's border under the pointer, and a corner being dragged; a table with a cell picked, right-clicked; its dialog's Text alignment list open; a Signpost selected, with its floating toolbar; a Signpost's Coordinates and Text tabs; for D5b, the ones in §2ak (SPEC §11, items 316 to 330 and 332): a Note whose box crosses candles; a Note, and a selected Pin with text, on the dark theme; a Price note with text typed in its Text tab; a Pin with the pointer on it, not selected, and one with no text; the Price note, Callout, Comment, Price label and Flag mark, each selected with its floating toolbar; a Note and a Comment with two lines; a Pin's settings, its Style and Text tabs; a Callout with Text wrap on, selected; for the icons, the ones in §2ai (SPEC §11, items 306 to 314): a locked drawing selected, with its floating toolbar, and its right-click menu; the left toolbar with Lock all drawings on; a hidden drawing's right-click menu; the interval menu with a section folded and the pointer on an interval that isn't a favorite; a drawing's floating toolbar with the pointer on a button, and with its Line style menu open; two drawings of different colors selected together, with their floating toolbar; a drawing with a transparent color, selected; Symbol Search and the alerts panel, to measure their +; for typing on lines, the ones in §2ah (SPEC §11, items 299 to 302 and 304): a line's text being typed in on the dark theme, after Enter and after a double-click on it; a vertical line with its Text orientation Horizontal, at Left, Center and Right; an info line selected, with its floating toolbar; a vertical line's settings, Style tab; for §2af (SPEC §11, items 296 and 297), a rectangle and a circle just drawn and selected, and a rotated rectangle, a triangle, an arc, a brush and a polyline selected, each with its floating toolbar; for D5a, the ones in §2ae (SPEC §11, items 273 to 290): today's Annotation menu, an anchored Text's right-click menu, a Text being typed in on the dark theme, a selected Text with Text wrap off, the font size list open, a rectangle's text being typed with the pointer over it, and a rectangle's and a circle's floating toolbar at 1×; for D4c, the ones in §2ad (SPEC §11, items 257 to 272): an Arrow marker's Style and Text tabs, a line's end button open, the Stats drop-down with nothing ticked, a short and a long marker, the marker's and a mark's floating toolbar, TradingView's dialog at 1×; for D4b, the ones in §2ac (SPEC §11, items 244 to 256): a selected highlighter with its axes, a brush stroke's end handle being dragged, a curve and a double curve right after their two clicks; for D4a, the ones in §2ab (SPEC §11, items 229 to 242): the open Geometric shapes menu in the dark theme, a selected rotated rectangle, and a filled shape with a drag starting inside it; for D3c3, the ones in §2aa (SPEC §11, items 217 to 228); for groups, the seven in §2y (SPEC §11, items 201 to 207); for the Object tree, the ones in §2x (SPEC §11, items 187 to 200); for templates, last styles and favorites, the five in §2w (SPEC §11, items 179 to 186); for managing drawings, the four in §2u (SPEC §11, items 171 to 177); for the channels and pitchforks, the five in §2t (SPEC §11, items 161 to 170); for the drawing tools (SPEC §11, items 155 to 158), a selected and a hovered Trendline with its floating toolbar, an Info line, a Trend angle, the settings dialog's four tabs, text on a horizontal line in each alignment, and the cursors; plotshape at each size (SPEC §11, item 89); the Pine Logs pane, the editor at the bottom and Convert code to v6 (items 101 to 103); a script loading another symbol and an `input.symbol` field (item 107); the open interest symbols with a value at a date (item 113), which would also show how TradingView's header fits a long name (item 118); a script's labels, boxes and tables, to measure their sizes and padding (item 123); TradingView's Strategy Tester and a strategy's trade markers in the dark theme (item 128); the Create Alert dialog on a script and on a price, the alert manager with an alert and its log, and an alert's pop-up (items 133 and 135); a Renko, Kagi, Line Break and P&F request plotted on a chart, with the bars' dates (item 130).

**5. M9f** (on the Mac: the download runs on its gateway, and the ruler needs macOS's `sips`):
1. Size step 2b and tell the user how many requests it needs.
2. Let the download finish, then run `tools/accuracy/check.sh`.
3. Report the result year by year, then ask YES to switch M9f on in the charts.
4. Update SPEC (§5.14 status, §8, §11) and this file, then ask YES to commit, and again to push and open a pull request.

**6. Then the plan's next milestones** (SPEC §8): the channel and Moving price conditions, and indicator and watchlist alerts (alerts on drawings came with D6b, §2aq); the chart types themselves (Renko and the rest on the chart); the strategies' Properties tab and `calc_on_order_fills` (SPEC §11, item 129); the open items P2 and P4 left (SPEC §11, items 100, 111 and 122); Phase 3 (Kraken's history files); and the user's list above.
