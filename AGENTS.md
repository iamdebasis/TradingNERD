# AGENTS.md: tradingNerd

Instructions for AI coding agents working in this repository (Claude Code, Codex, Cursor, Copilot, Gemini CLI and the like). They apply to every task. The user's own words in the chat override them.

## Read first, in this order

1. **This file:** the rules and how to work with the user.
2. **[CLAUDE.md](CLAUDE.md):** the user's five core values. They're copied below.
3. **[docs/HANDOVER.md](docs/HANDOVER.md):** where the work stands, what's under way, and what's next.
4. **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md):** how the code fits together.
5. **[docs/SECURITY.md](docs/SECURITY.md):** read it before touching keys, network calls or `data/`.
6. **[docs/SPEC.md](docs/SPEC.md):** the source of truth, found by its sections:
   - §3: decisions, with their reasons and dates
   - §4: research
   - §5: requirements
   - §6: architecture in detail
   - §7: the visual spec
   - §8: the delivery plan
   - §9: tests
   - §11: open questions and provisional choices
   - §12: references

## The project

tradingNerd is a local clone of TradingView's chart page, for one user on their own Mac: a chart, a watchlist, symbol search and TradingView's gestures.
- **Goal:** it looks and feels identical to TradingView, or better.
- **Data:**
  - free public exchange APIs: Binance, Bybit, OKX, Coinbase, Kraken and Bitstamp;
  - US stocks from Alpaca (the user's free key);
  - coin logos and market caps from CoinGecko (the user's free key);
  - older market caps from Live Coin Watch (the user's free key) and ETH Zurich's dataset;
  - open interest from the exchanges' own futures APIs (Binance, Bybit, OKX) and Binance's archive (data.binance.vision), no key.
- **Nothing is hosted.** A local gateway (Node) serves a local web app (React). Both listen on 127.0.0.1 only.

## Core values (binding)

Copied word for word from [CLAUDE.md](CLAUDE.md), which is the original. Change both together, and only with the user's YES.

> tradingNerd is a local clone of TradingView. It should look and feel identical to TradingView, and the user wants a perfect product, maybe better than TradingView. These five core values apply to every task in this repo, in this order.
>
> ### 1. YES before any change
>
> Do not build, edit, install or otherwise change anything in this repo until the user answers YES to a specific yes/no question that names exactly what will change.
>
> - A YES covers only the step it was asked about. Ask again before the next one.
> - Committing and pushing need their own YES.
> - These need no YES: research, reading code, read-only checks, and notes kept outside the repo.
>
> ### 2. Work in roles
>
> Every task is planned and built by these leads, in this order:
>
> 1. **Lead Product Manager:** scope, user stories and acceptance criteria, checked against `docs/SPEC.md`; what's in and what's left for later.
> 2. **Lead Tech Architect:** the design (data, components, edge cases, risks), then the build.
> 3. **UI/Art Lead:** the look and feel, measured from TradingView's screenshots: sizes, colors, states (hover, drag, focus), icons and motion, with pixel checks against the references.
> 4. **Proper testing:** unit, integration and end-to-end tests, plus a real check against the running app.
> 5. **Lead Delivery Engineer:** the order of work and its risks, then the hand-over with the test evidence and an honest account of what is and isn't done. Report failing tests and skipped steps plainly.
>
> ### 3. Deep-dive research first, never guess
>
> Before planning or building anything, do a proper deep dive into how TradingView does it, and read our own requirements. Understand the feature fully before proposing it, building it or asking the user for a screenshot.
>
> - Cover the whole feature area, not only the part asked about (deleting sections also means moving and folding them).
> - Search everything that helps: TradingView's help center, blog, release notes, Charting Library docs, forums and communities, videos, and guides in other languages. Re-check the screenshots the user has already sent. Cite sources, and keep TradingView's own apart from third-party ones.
> - Read our own requirements: `docs/SPEC.md` (decisions, requirements, open items) and the code the feature touches.
> - **Then research the unknown parts again, always, before the research is called complete** (the user's word of 25 December 2026: an extremely crucial part of the research phase). When the deep dive is done:
>   - List every part that is still unknown or was missed, and research each one on its own.
>   - On each, read every forum, document and guide that can be found, in any language, and watch every video, frame by frame where it shows the feature.
>   - Research whatever is still unknown again, until it has an answer or there is nothing left to search. Only then is the research complete, and only then is the plan shown.
>   - In the plan, say for each one what was found and where, or that no source shows it.
> - Ask the user only for what is still unknown after that. Say what was searched, and don't block on the answer.
> - If TradingView doesn't document a behavior, say so plainly. Ship it marked provisional, then calibrate it by measuring the user's own screenshots.
> - Read TradingView's public pages, but never script or automate tradingview.com.
>
> ### 4. Core values first
>
> Before implementing any feature, go through values 1–3. Show the user a short check at the top of the proposal or build plan:
>
> - **YES:** the YES in hand, or the question being asked.
> - **Roles:** each lead's plan: product, architecture, UI/art, tests and delivery.
> - **Research:** the deep dive (TradingView's sources and our SPEC) and the second research of its unknown parts, with sources, and what is still unknown.
> - **Data:** for chart integrations, the providers compared (history depth and accuracy; free, free key or paid) and the one chosen (value 5).
>
> If any value isn't met yet, stop and meet it first.
>
> ### 5. The best data for every chart
>
> Every chart integration (a token, a symbol, an index such as TOTAL) gets the most accurate and longest history we can find. Before building one:
>
> - Compare providers on history depth and accuracy, free ones first, measured from this machine against TradingView's own numbers and depth.
> - Say which need a free API key, and what a paid tier would add.
> - Use official APIs and data the provider allows. TradingView is the benchmark, never the source (value 3).

## The user's standing rules

The user gave these during the work; they bind as the core values do.

### Data on the charts

- **Never show wrong data.** When ours differs from TradingView's, fix the cause (the source, the definition or the method), not the number. A3 tried hiding unchecked coins instead and was taken out.
- **Never hide data.** Every chart shows everything its providers give, over its whole history, at every interval. Nothing is cut to a date it was checked from.
- **When a provider's own figure differs from TradingView's,** raise it with the user rather than choosing between the two rules alone. An example is CoinGecko's HYPE supply, 12% below TradingView's.
- **"Minor data glitches are fine"** was the user's word on 26 October 2026 for Live Coin Watch's older totals (M9e). It isn't a general licence.
- **Measure, don't guess.** TradingView's undocumented behavior ships marked provisional (SPEC §11), then gets calibrated from the user's screenshots, which are Display P3. Say exactly what was compared, and over which dates.
- **TradingView is the benchmark, never the source.** Never script or automate tradingview.com, and never use its "export chart data". Its public pages may be read.
- **Don't get around blocks or bot checks.** Zenodo turns programs from this network away, so ETH Zurich's files were placed by hand.
- **Downloads for research need no YES of their own:** the user's word of 5 December 2026, "you always can download whatever needed for the research purposes- YES" (SPEC §3). They're kept outside the repository, as research notes are (core value 1). tradingview.com is still never scripted, and no block is got around (above).

### Working with the user

- **Work as Lead Architect and Lead Delivery Engineer.** Decide with reasons, own the design and the delivery, and don't make the user repeat themselves.
- **Plans and build reports start with the core-values check** (YES, Roles, Research, Data) and end with **one specific YES question** that names exactly what will change.
- **Write in plain words:** short sentences, tables for numbers, what was measured and how. The user replies briefly ("YES GO AHEAD"). Say plainly what failed, what was skipped and what's provisional.
- **Hand-overs** carry the test evidence and an honest status. The user often asks for "the update": answer with what's done, what's running and what's next.

### Git

- **Work comes as pull requests.** Each task is done on a `claude/…` branch, pushed, and opened as a pull request into `main`; the user merges it on GitHub. `main` is protected by a ruleset, so nothing is pushed to it directly. `m7-us-stocks` is kept as a historical branch; no new work happens there.
- **Commit only on a YES, and push and open the pull request only on their own YES.** The repository's home is https://github.com/iamdebasis/TradingNERD, and it's public: anything pushed is published.
- **Commit as the project's identity only:** `Debasis <30506767+iamdebasis@users.noreply.github.com>`, GitHub's private address. Never use a personal email, and never set an identity without asking.
  - **On the Mac,** it's set in this repository's `.git/config`.
  - **In a cloud session,** the tradingNerd environment sets `GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`, `GIT_COMMITTER_NAME`, `GIT_COMMITTER_EMAIL` and `TZ=UTC`, which take priority over any git config (checked 26 October 2026). `git var GIT_AUTHOR_IDENT` and `git var GIT_COMMITTER_IDENT` show what a commit will carry.
  - **If those variables are missing,** commit with `TZ=UTC git -c user.name=Debasis -c user.email=30506767+iamdebasis@users.noreply.github.com commit …`.
  - **Watch out:** the cloud container's own `~/.gitconfig` sets `Claude <noreply@anthropic.com>`. Without the variables or `-c`, a plain `git commit` carries that identity.
- **Commit times in UTC:** commit with `TZ=UTC` (`TZ=UTC git commit …`), so no commit carries the local time zone.
- **Before every push,** on the Mac or in a cloud session, check that `git log --all --format='%an <%ae> %ad|%cn <%ce> %cd' --date=format:%z | sort -u` shows only that identity and +0000, as author and as committer.
- **Commit messages:** a subject naming the milestones ("M9e, A2, A6: older market caps back, OTHERS as TradingView's, formula weeks from days"), a blank line, then dash bullets of what changed and why, then your tool's co-author trailer, if it uses one.

### The user's running app

- **The user runs `pnpm dev`:** the gateway on 127.0.0.1:5180 under `node --watch`, and the web app on 127.0.0.1:5173.
  - **Never stop or kill it.**
  - **Editing a gateway source file restarts it,** and long downloads carry on from their last save. While one runs, batch your gateway edits.
  - **Servers you start yourself stop with your session,** so the user should start `pnpm dev` themselves.
- **Live checks against the user's app are read-only:**
  - GET requests only; writes are intercepted (watchlists, flags, drawings, keys, logo syncing).
  - Never modify `data/watchlist.json`, `data/watchlists.json`, `data/flags.json`, `data/drawings.json`, `data/drawing-templates.json` or `data/secrets.json`.
  - Checksum them before and after (`shasum`).
- **The browser tests fake every write route,** and take what a page sends as it closes on a server of their own (`closing.ts`), so running them against the user's dev servers is safe. When `pnpm dev` isn't running, Playwright starts its own gateway on the real `data/`. The exchanges are pointed nowhere, but logo syncing uses the user's CoinGecko key (SPEC §11, item 57).
- **For a check that needs other settings,** start a gateway of your own:
  - on another port (`GATEWAY_PORT=5191`);
  - with `DATA_DIR` set to a copy of `data/` made without `secrets.json`;
  - and stop it after.

### Keys and personal data

Everything is in [docs/SECURITY.md](docs/SECURITY.md). In short:
- **Where keys live:** only in `data/secrets.json` (owner-only), or in the environment variables `COINGECKO_API_KEY`, `APCA_API_KEY_ID`, `APCA_API_SECRET_KEY` and `LIVECOINWATCH_API_KEY`.
- **Never** print, log, commit or copy a key, not even its masked last four characters. Never send one to the browser, which sees them masked.
- **Don't read `secrets.json`.** The user's Live Coin Watch key is also in `~/.tradingnerd-lcw-key`, for research; read it only inside a script and never print it.
- **No personal data leaves the user's Mac** except what each provider needs to answer (see SECURITY.md). Publish nothing: no pages, documents or uploads.

## Commands

| Command | What it does |
|---|---|
| `pnpm install` | Installs the dependencies (pnpm workspace; Node 26, see `.nvmrc`) |
| `pnpm dev` | Gateway on 127.0.0.1:5180 (its own address sends a browser on to the app), web app on http://127.0.0.1:5173 |
| `pnpm typecheck` · `pnpm lint` · `pnpm test` · `pnpm test:e2e` | Each check on its own |
| `pnpm format` | Biome: formats and applies safe fixes |
| `pnpm verify` | Every check above: run it before every delivery |
| `pnpm test:live` | Opt-in checks against the real exchanges |
| `pnpm --filter @tradingnerd/gateway exec vitest run test/<file>` | One gateway test file |
| `pnpm --filter @tradingnerd/web exec playwright test tests/e2e/<file>` | One browser test file |
| `pnpm exec playwright test visual --update-snapshots` (in `apps/web`) | New visual baselines after an intended change: look at them first |
| `pnpm exec playwright test --project=perf --project=speed --no-deps --workers=1` (in `apps/web`) | The perf and drawing speed tests alone, one at a time: in `pnpm verify` they run only when every other browser test passes |

**In a cloud session** (Claude Code on the web, Linux):
- Put `/opt/node26/bin` first on PATH; the default `node` there is 22.
- `pnpm install`, `pnpm typecheck`, `pnpm lint` and `pnpm test` run as on the Mac.
- `pnpm test:e2e`, and so `pnpm verify`, don't run there yet, a known gap (the user's call, 26 October 2026):
  - the visual baselines are the Mac's (`*-darwin.png`), and Playwright would write Linux ones into the repository;
  - the browser installed there belongs to another Playwright version than ours.
- Report e2e as not run. The browser tests and the real check against the running app happen on the Mac.
- `pnpm test:live` there needs `NODE_USE_ENV_PROXY=1` (Node's `fetch` doesn't use the session's proxy otherwise) and its hosts allowed in the environment's network settings. Binance's futures APIs (HTTP 451) and Bybit (HTTP 403) refuse the cloud's location (measured 7 November 2026): their live tests are the Mac's.

## Code conventions

- **TypeScript everywhere.** The gateway runs as TypeScript directly on Node 26, with no build step; imports name their `.ts` files. Biome formats and lints: 2 spaces, single quotes, 100 columns.
- **Comments are plain English.** They say what something is and why, cite measurements with their dates ("measured 2026-10-25") and SPEC sections, and use TradingView's own terms (Chg%, sections, flags). Match the comment density of the code around you.
- **Tests:**
  - Vitest next to each package's code (`apps/gateway/test/`, `packages/*/src/*.test.ts`), named as sentences of behavior.
  - Playwright in `apps/web/tests/e2e/`, against a fake gateway (`fixtures.ts`).
  - Fakes live in `apps/gateway/test/helpers/`.
  - A regression test must fail without its fix: check that it does.
  - A test of timing reads a fake clock (`vi.useFakeTimers`), never the real one with a margin: a busy machine can hold the thread longer than any margin (the gateway's RequestPacer test, 13 December; SPEC §9). In the browser tests, the fixtures pin the page's clock at `NOW`; a test of timing pauses it there (`page.clock.pauseAt(NOW)`) and moves it on with `runFor`, as the flick test does since 24 December (SPEC §11, item 432).
  - A test that writes files never gives two of them names that differ only by case: a Mac's disk ignores case by default, so the two are one file there. The gateway's picture clean-up test wrote its picture's name in capitals beside it, and failed on the Mac (23 December; SPEC §9).
  - A browser test that checks thousands of pixels gathers the ones that fail and checks once, its message counting them and naming the first few: Playwright records each `expect` as a step, and the Image's picture test, an `expect` per device pixel, took a minute on the Mac (`images.spec.ts`, 23 December; SPEC §9).
  - A project of timing tests waits for the last timing project, never only for `chromium`: Playwright runs two projects that wait for the same one side by side, and until 24 December the speed tests ran beside the perf tests (SPEC §11, item 431). `perf` waits for `chromium`, and `speed` for `perf`. They run only when every test before them passes; `--no-deps --workers=1` runs them alone, one at a time.
  - Playwright's routes don't see what a page sends as it closes, and since 27 December the app saves there: every page a browser test or a live check opens needs `takeClosing` (`apps/web/tests/e2e/closing.ts`; the fixtures' `market` gives it to its page), or a run beside the user's `pnpm dev` writes into their `data/` (SPEC §4.51).
  - Shortcuts press each platform's own keys, as the user's Mac runs the browser tests too: `ControlOrMeta` for a shortcut that is ⌘ on a Mac and Ctrl elsewhere (⌘A, ⌘K ⌘I), and `CODE_TOP` and `CODE_END` from `fixtures.ts` for the code editor's first and last line (⌘↑ and ⌘↓ on a Mac, Ctrl+Home and Ctrl+End elsewhere).
- **Data files** are written whole or not at all (`storage/jsonFile.ts`). One that can't be read is moved aside, never overwritten silently.
- **UI text** uses TradingView's wording. Measurements of TradingView's look are in SPEC §7, with its tokens.

## Definition of done

1. `pnpm verify` passes (in a cloud session, every check but e2e: see "Commands"). A test that fails now and then gets its cause found and fixed, not a rerun: Bitstamp's "polls the live candle every 30 s" checked before the poll's answer had come, and was fixed on 10 November (SPEC §9); the gateway's RequestPacer test read the real clock with a 5 ms margin, failed under load on the Mac, and reads a fake one since 13 December (HANDOVER §2aj).
2. A real check against the user's running app, read-only, with the numbers compared to TradingView's.
3. `docs/SPEC.md` updated: decision rows, research, requirements, architecture, tests, plan and open items.
4. `docs/HANDOVER.md` updated with the state and next steps.
5. The hand-over to the user, then a YES question to commit, and another to push and open the pull request.

## Where the work stands

See [docs/HANDOVER.md](docs/HANDOVER.md), its final hand-over first. As of 27 December 2026:
- **Merged on GitHub:** M0–M9e, A1, A2, A6, I1 (indicators), P1 (the Pine Editor), P2 (real Pine scripts, the editor as TradingView's) and P4 (other symbols and timeframes, open interest), the hand-over of 8 November (pull request #5), M9f's checkpoint, switched off in the charts, Pine like TradingView's for any script (pull request #6, 9 November: compatibility with older versions, drawings, strategies with the Strategy Tester, alerts on scripts, Renko, Line Break, Kagi and Point & Figure data), price alerts (pull request #7), the gateway's own address sending a browser on to the app (pull request #8), the hand-over after the Mac's first `pnpm verify`, with three browser tests pressing the Mac's keys (pull request #9), the Mac's five renewed visual baselines (pull request #10), the fixes after the Mac's second run (pull request #11, all five 10 November), the perf tests drawing on the GPU, one at a time (pull request #12, 15 November), scripts freezing the tab, step 1: request texts read once, scripts run again once per history load rather than per page (pull request #13, 16 November), step 2: Pine scripts on the chart in workers of their own (pull request #14, 16 November), step 2b: alerts' scripts in workers of their own (pull request #15, 16 November), step 3: a requested context's run kept from one load to the next when a fresh run would give it again (pull request #16, 17 November), and steps 3b and 3c: a requested context's run kept after live updates when its code can't tell them from history, and one with requests inside it kept when they give what they gave, with a script waiting for its contexts to page back to the chart's older bars (pull request #17, 17 November), and Symbol Search's Enter before its results are in (pull request #18, 18 November), and the final hand-over: the Pine engine checked against TradingView (general, not built for one script; 1,844 of the corpus's 1,965 run), and what still stops a TradingView script here, in order (pull request #19, 18 November; HANDOVER, final hand-over; SPEC §4.24, §8 "Any script", §11 items 149 to 154), and the alert chime's fix: the same chime, played from an audio element, with no AudioContext (pull request #20, 19 November; HANDOVER §2r), and the drawing tools' first milestone, D1: the left toolbar, the cursors, the 9 Lines tools, editing, the magnet, undo and redo, the floating toolbar and settings dialog, drawings kept per symbol by the gateway in `data/drawings.json` (pull request #21, 25 November; HANDOVER §2s), and the second, D2: channels and pitchforks, with their levels, fills, handles and settings, a regression trend worked out only from every bar of its range (pull request #22, 26 November; HANDOVER §2t), and D3a, the first of D3's three parts: several drawings at once, the drawings' menu (Visual order, under the bars too, Intervals visibility, Clone, Copy, Lock, Remove, Settings), ⌘C and ⌘V, the arrows (pull request #23, 26 November; HANDOVER §2u), and the pitchforks' lines from point 1, as the user's screenshot of TradingView's four pitchforks shows them (pull request #24, 26 November; HANDOVER §2v), and D3b, the second of D3's parts: drawing templates in the settings dialog, the floating toolbar and the right-click menu, kept by the gateway in `data/drawing-templates.json`, a tool's next drawing in its last style, favorites with the favorites toolbar (pull request #25, 26 November; HANDOVER §2w). and D3c1, the first half of D3c: the Object tree in the right panel, Hide and "Object Tree…" in the drawings' menu, Remove objects as TradingView's, a drawing's name (protocol 17), and a removed indicator's drawings dropped for every symbol (pull request #26, 27 November; HANDOVER §2x), and D3c2, the second half of D3c: groups of drawings in the Object tree, "Selected Drawings" for several and a group, the menus as TradingView's own images show them (pull request #27, 28 November; HANDOVER §2y), and the visual tests' four popup shots taken with the app hidden behind them, with the Mac's run of 28 November recorded (pull request #28, 29 November; HANDOVER §2z), and D3c3, the last part of D3c: "Manage layout drawings" (every symbol's drawings, removed by symbol or one, sorted by name or last change; a last-change time on each drawing, protocol 19), hiding the bars from the Object tree and the legend, and the left toolbar's Hide menu (pull request #29, 29 November; HANDOVER §2aa), and D4a, the first of D4's three parts: the left toolbar's Geometric shapes group and its menu, and its first eight shapes (Rectangle, Rotated rectangle, Circle, Ellipse, Triangle, Arc, Curve, Double curve), with their handles, settings and TradingView's defaults (protocol 20) (pull request #30, 30 November; HANDOVER §2ab), and D4b, the second: the Path, Polyline, Brush and Highlighter, with any number of points (2 to 1,000) and a polyline's `closed` (protocol 21), the curves' handles on them as the user's screenshots of TradingView's show, every shape's line on the floating toolbar, the drawing speed tests one at a time in Playwright's `speed` project (pull request #31, 30 November; HANDOVER §2ac), and D4c, the last: the Arrows (Arrow marker, Arrow, Arrow mark up and down; protocol 22), the line tools' Style and Text tabs as TradingView's, a selected drawing's axis marks in TradingView's blue, the middle point a ring while selected, an extended line's arrow kept, a horizontal line's text on it (pull request #32, 5 December; HANDOVER §2ad), and D5a, the first of D5's four parts: the left toolbar's Annotation group with the Text (its box's Background, Border and Text wrap; Anchor; protocol 23), and typing on the chart, in a field laid over the drawing's text, in a Text, a rectangle, a circle and an ellipse ("+ Add text"), with the view kept on its bars when a page of older bars arrives and the shapes' floating toolbar as TradingView's (pull request #33, 6 December; HANDOVER §2ae, §2af), and the extended-hours browser test waiting for its bar request rather than reading it once (pull request #34, 6 December; HANDOVER §2ag), and typing on lines: the trend line, ray, info line, extended line, horizontal line, horizontal ray, vertical line and Arrow typed on, on the chart, their text drawn where the typing field puts it, the T on their floating toolbars, a vertical line's Text orientation (protocol 24), and the typing field on the chart's own baseline at every size (pull request #35, 7 December; HANDOVER §2ah), and the icons, calibrated against TradingView's: the floating toolbar's bar (#131313), shadow, grip and icons, its thickness button 65.5 px in any font, and the favorites toolbar's look; the drawings' and the Object tree's menus' icons, ✓ and ›; the interval menu's +, section carets and star; the left toolbar's Lock all drawings and Remove objects; the user's screenshots 16 and 17 kept as `docs/reference/09` and `10`; `icons.spec.ts`, 6 pixel tests (pull request #36, 13 December; SPEC §4.34, §7.8 "The icons", §11 items 216, 293 and 306 to 314; HANDOVER §2ai), and the gateway's RequestPacer test on a fake clock: two tests for the one that failed under load in the Mac's `pnpm verify` of 13 December, the pacer unchanged (pull request #37, 13 December; SPEC §3, §9, §11 item 315; HANDOVER §2aj), and D5b, the notes: the Note, Price note, Pin, Callout, Comment, Price label and Flag mark, with their dialogs, floating toolbars, handles and icons, a Note's and a Price note's line and dot under the candles, a Pin anchored (protocol 25) (pull request #38, 13 December; SPEC §4.35, §11 items 316 to 333; HANDOVER §2ak), and D5c, the Table and the Signpost: a Table's cells typed on the chart with Tab and Shift+Tab, its rows and columns added and removed, its borders and corners dragged, its floating toolbar and dialog, anchored; a Signpost placed by its bar and a height, its label typed on, moved along the bars with the arrows (protocol 26) (pull request #39, 14 December; SPEC §4.36, §11 items 334 to 352; HANDOVER §2al), and five fixes from SPEC §11: no line style for a circle, ellipse, triangle, arc or brush (item 292), a vertical line's Extend (item 304, protocol 27), a channel's, Arrow marker's and Arrow mark's text on a text field's baseline (item 302), the Text's icon as TradingView's T (item 331), two slow gateway tests doing less work (item 333) (pull request #40, 19 December; SPEC §4.37; HANDOVER §2am), and D5d1, the first half of D5d: the left toolbar's Icons group and its panel, 1,738 emojis drawn with Twemoji 13.0.2's pictures (served by the app) and 196 Font Awesome icons, with Recently used and the Emojis and Icons tabs; emojis and icons placed, then sized and turned by their handle; a Signpost's Emoji pin (protocol 28); about 3.3 MB of artwork, credited in the README and `NOTICE` (pull request #41, 20 December; SPEC §4.38, §11 items 355 to 368; HANDOVER §2an), and D5d2, the second half of D5d: the Image, from the Annotation group's Content section, a picture of one's own chosen in its dialog, pasted or dropped on the chart, sized by its corners, at its Transparency; its pictures kept by the gateway in `data/images/`, owner-only, with a 30-day clean-up; ⌘C and ⌘V on the browser's copy and paste events, pasted text becoming a Text; the drawings under the bars and the indicators' fills painted over the grid (protocol 29) (pull request #42, 23 December; SPEC §4.39, §11 items 371 to 388; HANDOVER §2ao), and D6a, the first of D6's two parts: the left toolbar's Forecasting and measurement tools with its Measurers (the Price range, the Date range and the Date and price range), their labels' words as TradingView's images write them; Measure from Shift + click or the ruler; Zoom In on an area dragged and Zoom Out back (protocol 30) (pull request #43, 23 December; SPEC §4.40, §11 items 389 to 404; HANDOVER §2ap), and D6b, the second: alerts on the trend line, ray, extended line, horizontal line, horizontal ray, vertical line, parallel channel and rectangle, from the floating toolbar's Add Alert, the drawings' and the Object tree's menus, ⌥A and the Create alert dialog's third drop-down; their conditions as TradingView's Help Center defines them; each alert following its drawing; the clock mark beside it on the chart; the alert store saving each change before its listeners hear of it; no gateway or protocol change (pull request #44, 23 December; SPEC §4.41, §11 items 406 to 427; HANDOVER §2aq). With D6b, the drawing tools' D1 to D6 are all merged. Then the picture test on a Mac's disk: the gateway's picture clean-up test with its stray name in capitals another picture's, so a disk that ignores case can't take it for the picture's file; no product change (pull request #45, 23 December; SPEC §3, §9, §11 item 428; HANDOVER §2ar). Then Version history's diff and the pixel test's minute: Version history keeping its diff's view model itself and disposing it before its documents, so a diff still waiting on Monaco's worker is let go quietly, with two browser tests that hold the worker's answers; the Image's picture test checking its pixels once (pull request #46, 24 December; SPEC §3, §9, §11 items 429 and 430; HANDOVER §2as). Then the timing tests one after another, and two pixel tests checked once: the drawing speed tests waiting for the perf tests, which ran beside them; the Notes' line-and-dot test and the Image's grey-box test checking their pixels once; no product change (pull request #47, 24 December; SPEC §3, §9, §11 items 430 and 431; HANDOVER §2at). Then the flick test on Playwright's paused clock: the cloud's full run of 24 December found why it failed now and then, a release more than 50 ms after the last move starting no glide; it now pauses the page's clock and runs it 16 ms between its moves, so a busy machine can't fail it; no product change (pull request #48, 24 December; SPEC §3, §9, §11 item 432; HANDOVER §2au). Then the grid see-through as TradingView's: `bright` at 6% in place of an opaque #1C1C1C, its crossings 41 as in the user's screenshots where the browser draws its canvas on the GPU, 40 in the browser tests, which draw in software; the pre- and post-market shading showing through its lines; a browser test against screenshot 01; no visual baseline changes (pull request #49, 24 December; SPEC §3, §4.42, §9, §11 item 387; HANDOVER §2av). Then D7a, the first of six steps (D7a to D7f) for TradingView's Gann and Fibonacci tools: the left toolbar's group after the Trend line tools, with the Fib retracement (⌥F), the Trend-based fib extension and the Fib channel, their 24 levels, bands, labels, settings and floating toolbars, and typing on a level (protocol 31); every drawing tools' menu with TradingView's 5 px pad and #F2F2F2 star (pull request #50, 24 December; SPEC §3, §4.43, §5.27, §7.8, §9, §11 items 433 to 451; HANDOVER §2aw). Then D7b, the second of D7's six steps: alerts on a Fib retracement's and a Trend-based fib extension's levels, one or the zone between two, following the drawing and its settings; the clock mark as TradingView's, a double-click on it opening its alert; the lit alert button; one Fib level removed with ⌘ and the Eraser or the wheel's click; core value 3's second search of every unknown part; no protocol change (pull request #51, 25 December; SPEC §3, §4.44, §5.27, §6.25, §7.8, §9, §11 items 452 to 462; HANDOVER §2ax). Then D7c, the third of D7's six steps: the Fib time zone, the Fib speed resistance fan, the Trend-based fib time and the Pitchfan, with their levels on whole bars, bands, labels, settings, icons and floating toolbars (protocol 32); the gateway's template saves up to 4 MiB (pull request #52, 25 December; SPEC §3, §4.45, §5.27, §6.24, §7.8, §9, §11 items 463 to 475; HANDOVER §2ay). Then the paint order as TradingView's: on each pane the candles, the drawings and the indicators in one stack, the candles in front, a new drawing just in front of the frontmost drawing, a new indicator at the very back; what the pointer is on, and what's selected, lifted over them; the Object tree front first, a drawing dropped between two indicators, Visual order past them; the drawings made before moved behind the candles once (protocol 33) (pull request #53, 25 December; SPEC §3, §4.46, §5.27, §6.26, §9, §11 items 473 and 476 to 483; HANDOVER §2az). Then the paint order's second part: the candles and the indicators themselves moved, by Visual order on their own menus (the legend's new "…", a right-click on them in the chart, their rows in the Object tree) and by dragging their rows; the candles' place kept in the browser, one for every symbol; each move an undo step; the title's box under the pointer; no protocol change (pull request #54, 26 December; SPEC §3, §4.47, §5.27, §6.27, §7.8, §9, §11 items 482 and 484 to 495; HANDOVER §2ba). Then D7d, the fourth of D7's six steps: the Fib circles, the Fib spiral, the Fib speed resistance arcs and the Fib wedge, with their rings, arcs and curve worked out as TradingView's own images have them, their bands, labels, settings, icons and floating toolbars; the arcs' Full circles and the spiral's Counterclockwise (protocol 34) (pull request #55, 26 December; SPEC §3, §4.48, §5.27, §6.24, §7.8, §9, §11 items 496 to 510; HANDOVER §2bb). Then D7e, the fifth of D7's six steps: the menu's Gann section, with the Gann box, the Gann square fixed, the Gann square and the Gann fan, their levels, fans, arcs, bands and labels where TradingView's own images have them, their settings, icons and floating toolbars; a square's ratio kept with Shift and typed (protocol 35) (pull request #56, 26 December; SPEC §3, §4.49, §5.27, §6.24, §7.8, §9, §11 items 511 to 524; HANDOVER §2bc). Then D7f, the last of D7's six steps: a logarithmic price scale, with the gear under it, its menu, A and L while the pointer is on it, and ⌥L; our gestures on it; "Fib levels based on log scale" on the Fib retracement and the Trend-based fib extension, and alerts on those levels; no protocol change (pull request #57, 26 December; SPEC §3, §4.50, §5.28, §6.28, §7.8, §9, §11 items 525 to 539; HANDOVER §2bd). Then two safety fixes: an edit kept when exchanges don't answer or the page closes, what waits for exchanges sharing five of the browser's six connections, what isn't saved yet going as the page closes, the browser asking "Leave site?" only when something would be lost; and a sideways swipe staying in the app over every surface (protocol 36) (pull request #58, 27 December; SPEC §3, §4.51, §5.29, §6.29, §9, §11 items 475, 495 and 540 to 545; HANDOVER §2be). Then selecting the candles and the indicators on the chart: a press selects one, with TradingView's rings on it and its legend row in a blue box; Delete, the mouse wheel's click and a double-click; undo for a removed indicator, with its settings and its pane's drawings; no protocol change (pull request #59, 27 December; SPEC §3, §4.52, §5.30, §6.30, §7.8, §9, §11 items 486, 487 and 546 to 559; HANDOVER §2bf). Then commas between thousands: every price from 1,000 on written with them, as TradingView's, not the watchlist's alone; an alert's Value reading "77,000" as seventy-seven thousand; no protocol change (pull request #60, 27 December; SPEC §3, §4.53, §5.31, §6.31, §9, §11 items 26, 461 and 560 to 563; HANDOVER §2bg). Then D8a, the first of three steps (D8a to D8c) for TradingView's chart patterns, Elliott waves and cycles: the left toolbar's Patterns group after the Gann and Fibonacci tools, with the XABCD, Cypher, Head and shoulders, ABCD, Triangle and Three drives patterns, their ratios, labels, backgrounds, settings, icons and floating toolbars (protocol 37) (pull request #61, 27 December; SPEC §3, §4.54, §5.32, §6.32, §7.8, §9, §11 items 564 to 571; HANDOVER §2bh). `main` is at `7127006`, public.
- **The Mac's `pnpm verify` of 28 November:** typecheck, lint and the unit tests passed, and 329 of the 338 browser tests. The 4 failures were visual baselines that D1 and D3c1 change; the 5 perf tests wait for the others (HANDOVER §2z).
- **The Mac's `pnpm verify` of 13 December,** after #36: typecheck, lint and every unit test but one passed. The gateway's RequestPacer test failed under load (34 ms for at least 35), so the browser tests didn't run (HANDOVER §2aj); the test is on a fake clock since #37.
- **The Mac's `pnpm verify` of 14 December,** after #39: typecheck, lint and the unit tests passed; the browser tests 441 passed, 6 failed and 16 didn't run (the speed and perf tests wait for the others). Four failures are the known visual baselines; two are new and the Mac's alone, the typing field at 10 px (SPEC §11, item 354; HANDOVER §2am). A font probe sent that day will find their cause.
- **The Mac's `pnpm verify` of 23 December,** after #44: typecheck, lint and the unit tests of core, indicators, Pine and chart passed. The gateway's picture clean-up test failed: a Mac's disk ignores case, so its stray name in capitals was the picture's own file there. The web unit tests were cut short, and the browser tests didn't run (HANDOVER §2ar).
- **The Mac's `pnpm verify` of 23 December,** after #45: typecheck, lint and every unit test passed, the gateway's 636 with the picture test. The browser tests: 489 passed, 7 failed and 20 didn't run (the speed and perf tests wait for the others). Four failures are the known visual baselines and two the typing field at 10 px (SPEC §11, item 354); the seventh, the script menu's test, was a page error from Version history's diff (item 429). The Image's picture test passed, in a minute (item 430) (HANDOVER §2as).
- **The Mac's `pnpm verify` of 24 December,** after #46: typecheck, lint and every unit test passed. The browser tests, 518 on 5 workers in 6.1 min: 492 passed, 6 failed and 20 didn't run. Four failures are the known visual baselines and two the typing field at 10 px (SPEC §11, item 354). #46's fixes held: the script menu's test and Version history's two new tests passed, and the Image's picture test took 5.3 s. The 20 are the speed and perf tests, which run only when every other browser test passes; the hand-over of 23 December had said they would run after the others (HANDOVER §2at).
- **The Mac's two `pnpm verify` runs of 25 December,** before and after #52: typecheck, lint and every unit test passed. The browser tests after it, 552: 524 passed, 6 failed and 22 didn't run. The 6 are the known ones in both runs, four visual baselines and the typing field's two at 10 px (SPEC §11, item 354); the 22 are the speed and perf tests, which run only when every other browser test passes. D7c's 14 new tests passed there (HANDOVER §2az).
- **Under way:** D8b, the second of D8's three steps: the Patterns menu's Elliott waves section, with the impulse, correction, triangle, double combo and triple combo waves in TradingView's 15 degrees, each degree's labels, circles and sizes, the start's 0 on hover and selection, Wave on or off, settings, icons and floating toolbars (protocol 38) (SPEC §3, §4.55, §5.33, §6.33, §7.8, §9, §11 items 572 to 578; HANDOVER §2bi). On `claude/keen-allen-7wubfe`, from `main`'s `7127006`, for its own pull request.
- **Under way:** M9f's download (it pauses while the app is stopped). Its accuracy test waits for it.
- **Left for the Mac:** the visual baselines renewed (the chart page, with D4a's Geometric shapes button and D5a's Annotation button too, the icons' Lock all drawings and Remove objects, the Text's new T, D5d1's Icons button, D6a's measurers' button, Measure and Zoom In, D7a's Gann and Fibonacci button, D7f's gear under the price scale, and D8a's Patterns button; the crosshair; the interval menu, with the icons' +, carets and stars; and the Gestures popup, perhaps a row's menu: HANDOVER §2z, §2ab, §2ae, §2ai, §2am, §2an, §2ap, §2aw, §2bd, §2bh; D5b, D5c, D5d2, D6b, D7b, D7c, D7d, D7e, the paint order's two parts, the safety fixes, the chart's selection, the commas and D8b change none, §2ak, §2al, §2ao, §2aq, §2ax, §2ay, §2bb, §2bc, §2az, §2ba, §2be, §2bf, §2bg, §2bi), then `pnpm verify` in full (on 25 December, after #52, it passed but for those baselines and the two typing-field tests at 10 px, HANDOVER §2az; it should pass but for those two until their fix), then the speed and perf tests on their own, one at a time, as they run only when every other browser test passes (`pnpm exec playwright test --project=perf --project=speed --no-deps --workers=1` in `apps/web`: the perf tests' "Renderer:" line should name the Mac's GPU; the speed tests run there for the first time, the Table's typing test failing in the cloud on `main` too, SPEC §11, item 370, the Image's taking 100 ms once in the cloud, item 388, and D7c's fan and D7d's circles going past it there now and then, items 483 and 510; HANDOVER §9), the font probe's output, its third version sent on 24 December (SPEC §11, item 354), D1's to D7f's and the paint order's two parts' (§2az, §2ba) hand checks against TradingView, with HANDOVER §2af's, typing on lines' (§2ah), the icons' (§2ai), the notes' (§2ak), the Table's and Signpost's (§2al), the five fixes' (§2am), D5d1's (§2an), D5d2's (§2ao, with ⌘C and ⌘V in Safari and Firefox, item 386), D6a's (§2ap), D6b's (§2aq), D7a's (§2aw), D7b's (§2ax), D7c's (§2ay), D7d's (§2bb), D7e's (§2bc), D7f's (§2bd), the safety fixes' three (§2be: a swipe in Safari, ⌘Q right after drawing, closing with the gateway stopped), the chart's selection's (§2bf), the commas' (§2bg), D8a's (§2bh) and D8b's (§2bi), and the screenshots SPEC §11 items 161 to 578 ask for (D8b's first: an Elliott wave's settings with its Style tab open), a screenshot of our chart in the browser the user views TradingView in, for the grid's crossings (item 387), Apple's emoji order read on the Mac on its own YES (item 360), a price alert with Play sound, the user's VuManChu B on 1D and 4h, `pnpm test:live` and the other hand checks (HANDOVER §9).
