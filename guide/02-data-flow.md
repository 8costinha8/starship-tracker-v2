# 2. How data flows, and the file map

## How data flows

```
every 15 min (5 min near a launch, 1 min in launch-night windows)    GitHub Actions: checker
┌──────────────────────────────────────────────────────────────────────────┐
│ 1 FETCH   X search (since_id) + Launch Library + news API                 │
│ 2 FILTER  free word filter (no AI), config/words.json                     │
│ 3 READ    stored AI answers first; ONE batched AI call for new posts      │
│ 4 RESOLVE unnamed vehicles from what the app already knows                │
│ 5 GUARD   reject impossible drafts (outcome before launch, future 'done') │
│ 6 MERGE   same event? add source / raise status / better photo            │
│ 7 PUSH    pushDecision() per changed event -> Firebase (admin phones)     │
│ 8 WRITE   data branch: events.json, pushes.json, state.json, review.json  │
│           commit ONLY if something changed                                │
└──────────────────────────────────────────────────────────────────────────┘
                 │ raw.githubusercontent.com/.../data/data/*.json
                 ▼
App (GitHub Pages, built with Vite) reads data -> src/core views -> screens
```

Liftoff is the exception to step 1's order: Launch Library's In Flight status is merged before X is read, and its push is sent and saved right away, so it goes out on time even if X or the AI is slow or fails ([06-pushes.md](06-pushes.md)).

## File map

```
starship-tracker-v2/
  CLAUDE.md              how to work (loaded automatically)
  HANDOVER.md            current state, work queue, decisions with Bernardo (section 7)
  START-HERE.md          one-screen pointer to the above
  guide/                 this guide, one file per topic (README.md is the index)
  PRODUCT-SPEC.md        plain-language description of the app
  BUILD-PLAN.md          phases, checks, report format
  package.json           exact versions; npm test, npm run build, npm run dev, npm run status
  config/                THE RULES (edit these first)
    steps.json           steps, event types, wording, push levels, next-move rule, dates rule, live flight
    places.json          places, sites, aliases, tracker phrases
    sources.json         accounts, ranks, credit patterns, photo rules, X searches, APIs
    words.json           free filter words, recap titles, fixed readers
    theme.json           v1's look as tokens
    checker.json         the checker's numbers (cadence, AI, keeps, backfill, reading rules, pushes)
    app.json             app wording + where the app reads the data branch
  src/
    core/                PURE rules, shared by app + checker. No network, no DOM, no clock.
      index.mjs          re-exports everything
      util.mjs           ids, ordinals, London time
      config.mjs         makeCfg(), lookups (load-config.node.mjs loads it in Node)
      fleet.mjs          which vehicle flies on which flight
      steps.mjs          step states, cards, dots
      next.mjs           the one 'next' line
      tracker.mjs        'Where they are now' tile
      merge.mjs          drafts -> events, unnamed vehicles, newer values (rev)
      photos.mjs         photo choice (no AI)
      sources.mjs        word filter, credit + rank
      dates.mjs          launch date line, date chip, countdown
      history.mjs        earlier updates (one item's changes over time)
      guards.mjs         sanity guards
      jumps.mjs          old arrivals quoted again; jumps between Texas and Florida
      push.mjs           push decision, push text, trust, 08:45 recap
      live.mjs           live flight alerts: liftoff from Launch Library
      llmatch.mjs        which flight an unnumbered Launch Library launch is
      views.mjs          General card, Updates feed, upcoming-card dots
      readers.mjs        fixed readers: launch days, closures, arrivals, sections (no AI)
      localtime.mjs      corrects the AI from the post's words: times with no zone, pads nobody named
      wording.mjs        record-card text from config patterns only
      moves.mjs          where a vehicle is; repeat arrivals; journeys
      overview.mjs       upcoming overview rows (overviewRows), archivedRoad(), trackerDatesOf()
      cadence.mjs        checker cadence, launch-night fast windows
      extract.mjs        AI schema + prompt (no network)
    app/                 React UI, one component per file. data.js (loader), live.js (one model for
                         every screen), route.js (deep links), notify.js (phone pushes), RoadPage.jsx ...
    checker/             Node scripts run by Actions: run, x, ai, answers, feeds, pipeline, dropped,
                         archive, store, usage, alert, deliver, firebase, backfill, test-push
    status.mjs           npm run status: the checker's health in five lines
  content/
    flights/N.json       CURATED flight log text + photos (humans edit; bot never touches)
    upcoming/N.json      CURATED upcoming-card facts (the rest comes from the record)
  public/                icons, manifest.json, firebase-messaging-sw.js, images/
  tests/scenarios.json   saved scenarios (the tests)
  test/*.test.mjs        test runners
  .github/workflows/     deploy.yml (Pages), checker.yml, keeper.yml, test-push.yml
```

## Branches

- `main`: code, config, content. The coding agent works on a branch and merges to `main` through a PR. Pushing to `main` builds and deploys the site.
- `data`: written ONLY by the checker bot. Holds `data/*.json`. Never deploys anything. The app reads it from `https://raw.githubusercontent.com/8costinha8/starship-tracker-v2/data/data/<file>.json` (cached by GitHub for about 5 minutes; pushes cover the urgent moments).
- Why: in v1 the bot edited `app.js` and committed hundreds of times a day into the same branch as the code. That caused conflicts, noise, and forced in-browser Babel. Never again.

## Files on the `data` branch (all written by the checker)

| File | What |
|---|---|
| `data/events.json` | All events for the next two flights, unassigned vehicles, last 30 days |
| `data/archive/flight-N.json` | Events of a flown flight (moved there 2 h after both stages have a result, or 48 h after liftoff) |
| `data/flights-auto.json` | Facts of flown flights: n, date, vehicles, archived Road, `log` (pad, results, reached space) for the automatic log card |
| `data/pushes.json` | Log of push decisions (eventId, status, rev, level, at, title, body, sent) |
| `data/state.json` | sinceIds, last run, last good Launch Library answer, lastRecapDay, health, media cache |
| `data/review.json` | For Bernardo: newType, unnamed, rejected, photoReview, needsFill, filterSuggestions, conflicts |
| `data/ai-answers.json` | Each post's stored AI drafts (post id + reading-rules version), reused on every run |
| `data/ai-log.json` | Last 50 AI requests/answers (debugging without paying again) |
| `data/reading-changes.json` | Before/after list when the reading rules version is bumped |
| `data/posts.json` | Every post the live checker read (newest 3000). A backfill re-reads these |
| `data/usage.json` | One row per real run (X calls, posts read, AI calls and tokens, Launch Library and news calls) plus UK-day totals |
| `data/fast.json` | Launch-night 1-minute windows, read each minute by `keeper.yml` |

These URLs are public on purpose: other tools of Bernardo's can read `events.json` and `pushes.json`.
