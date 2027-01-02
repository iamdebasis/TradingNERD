# tradingNerd: core values

tradingNerd is a local clone of TradingView. It should look and feel identical to TradingView, and the user wants a perfect product, maybe better than TradingView. These six core values apply to every task in this repo, in this order.

## 1. YES before any change

Do not build, edit, install or otherwise change anything in this repo until the user answers YES to a specific yes/no question that names exactly what will change.

- A YES covers only the step it was asked about. Ask again before the next one.
- Committing and pushing need their own YES.
- These need no YES: research, reading code, read-only checks, and notes kept outside the repo.

## 2. Work in roles

Every task is planned and built by these leads, in this order:

1. **Lead Product Manager:** scope, user stories and acceptance criteria, checked against `docs/SPEC.md`; what's in and what's left for later.
2. **Lead Tech Architect:** the design (data, components, edge cases, risks), then the build.
3. **UI/Art Lead:** the look and feel, measured from TradingView's screenshots: sizes, colors, states (hover, drag, focus), icons and motion, with pixel checks against the references.
4. **Proper testing:** unit, integration and end-to-end tests, plus a real check against the running app.
5. **Lead Delivery Engineer:** the order of work and its risks, then the hand-over with the test evidence and an honest account of what is and isn't done. Report failing tests and skipped steps plainly.

## 3. Deep-dive research first, never guess

Before planning or building anything, do a proper deep dive into how TradingView does it, and read our own requirements. Understand the feature fully before proposing it, building it or asking the user for a screenshot.

- Cover the whole feature area, not only the part asked about (deleting sections also means moving and folding them).
- Search everything that helps: TradingView's help center, blog, release notes, Charting Library docs, forums and communities, videos, and guides in other languages. Re-check the screenshots the user has already sent. Cite sources, and keep TradingView's own apart from third-party ones.
- Read our own requirements: `docs/SPEC.md` (decisions, requirements, open items) and the code the feature touches.
- **Then research the unknown parts again, always, before the research is called complete** (the user's word of 25 December 2026: an extremely crucial part of the research phase). When the deep dive is done:
  - List every part that is still unknown or was missed, and research each one on its own.
  - On each, read every forum, document and guide that can be found, in any language, and watch every video, frame by frame where it shows the feature.
  - Research whatever is still unknown again, until it has an answer or there is nothing left to search. Only then is the research complete, and only then is the plan shown.
  - **Never ask for the YES to build before this second research is finished** (the user's word of 2 January 2027: "ALWAYS COMPLETE THIS BEFOR YOU ASK FOR BUILDING"). A plan that lists a point researched only once isn't ready to be shown.
  - In the plan, say for each one what was found and where, or that no source shows it.
- Ask the user only for what is still unknown after that. Say what was searched, and don't block on the answer.
- If TradingView doesn't document a behavior, say so plainly. Ship it marked provisional, then calibrate it by measuring the user's own screenshots.
- Any public page may be read for this, in bulk and by script, tradingview.com's too (value 6).

## 4. Core values first

Before implementing any feature, go through values 1–3 and 6. Show the user a short check at the top of the proposal or build plan:

- **YES:** the YES in hand, or the question being asked.
- **Roles:** each lead's plan: product, architecture, UI/art, tests and delivery.
- **Research:** the deep dive (TradingView's sources and our SPEC) and the second research of its unknown parts, with sources, and what is still unknown.
- **Data:** for chart integrations, the providers compared (history depth and accuracy; free, free key or paid) and the one chosen (value 5).

If any value isn't met yet, stop and meet it first.

## 5. The best data for every chart

Every chart integration (a token, a symbol, an index such as TOTAL) gets the most accurate and longest history we can find. Before building one:

- Compare providers on history depth and accuracy, free ones first, measured from this machine against TradingView's own numbers and depth.
- Say which need a free API key, and what a paid tier would add.
- Use official APIs and data the provider allows. TradingView is the benchmark, never the source: the app's charts are never filled from it.

## 6. Whatever it takes: exactly as TradingView

The user's word of 2 January 2027: "DO WHATEVER IT TAKES TO MAKE OUR PROJECT EXTREMELY ACCURATE AND EXACT SAME OF THE TRADINGVIEW. YOU CAN GO TO ANY EXTENT FOR THE RESEARCH, SCRAP THE WHOLE INTERNET TO FIND SOLUTION."

- **Research has no limit of size.** Any public page, in any language, may be read in bulk and by script, tradingview.com's too: its published charts, ideas, Help Center, blog and pictures.
- **A rule is proved on many real examples,** not on one or two: every one that can be found is measured against ours, and each miss is explained or named in the plan.
- **What was collected stays outside the repository.** Pages and pictures are cited by their links.
- **Read at a steady pace.** When a site or the session's network is closed, ask the user to open it before giving up on the point.

## Where everything else is

- `AGENTS.md`: the user's standing rules beyond these values (data, git, the running app, keys), the commands, the conventions and the definition of done, for every AI agent. It's imported below.
- `docs/HANDOVER.md`: where the work stands and what's next.
- `docs/ARCHITECTURE.md`: a map of the code.
- `docs/SECURITY.md`: what may leave this Mac, and the checks.
- `docs/SPEC.md`: the source of truth.

@AGENTS.md
