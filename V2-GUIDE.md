# Starship Tracker v2: Guide for the coding agent

> **Handover note (18 Dec 2026).** This guide was written on 9 Dec and kept up to date by the previous coding agent (a Grok bot called Scripto) until 14 Dec. From 18 Dec the agent is Claude. Read `CLAUDE.md` and `HANDOVER.md` first: they hold the current state, priorities and the working rules. The change notes at the end of this guide (sections "One home per fact" and b38 to b42) are the newest decisions and **override older text above them** where they differ. Known places where this guide is out of date are listed in `HANDOVER.md` section 6.

**Read this file first in every session. It replaces exploring the code.**
Owner: Bernardo. Written 9 Dec 2026 from a long design session with Bernardo. Every rule here was agreed with him.

---

## 0. How to work on this repo (read before anything else)

You are the coding agent for this repo. Bernardo has a limited usage budget, so **work small and precise**.

**Session routine**
1. Read this guide (this file). Then read `BUILD-PLAN.md` and find the current phase.
2. Open ONLY the files listed for the task (see the file map in section 4). Do not scan the whole repo.
3. Make the change. Run `npm test`. All tests must pass.
4. Commit with a short message (one line, max ~72 characters; optionally 1-3 short lines below). No essays.
5. At the end of a phase: STOP and report to Bernardo using the report format in `BUILD-PLAN.md`.

**Hard rules for you**
- MUST: change behaviour through the config files (`config/*.json`) whenever possible, not through new code.
- MUST: every bug fix starts with a new scenario in `tests/scenarios.json` that fails. Then fix. Then it passes. Name scenarios by behaviour ("next: imminent beats important"), never by date.
- MUST NOT: write special-case code for one post, one vehicle or one day. If a real post is handled wrongly, the fix is a config row, a wording pattern, a filter word or a general rule.
- MUST NOT: run reviewer-agent loops or "live checks" that re-read the whole repo. `npm test` is the check.
- MUST NOT: let the checker (GitHub Actions bot) edit code. The bot only writes to the `data` branch.
- MUST: keep each source file under ~300 lines. Split when it grows.
- MUST: pin dependency versions in `package.json` (exact versions, no `^`).
- MUST: British spelling in everything users see.
- If something in this guide is unclear or seems wrong: ask Bernardo in one short message. Do not guess.

---

## 1. What the app is

Starship Tracker is a free, ad-free web app (PWA) for following SpaceX Starship. It is built for Bernardo first: he wants to **know every little thing that happens at Starbase** (via push notifications) while the app itself stays a **clean, calm record** he can come back to: a "safe place" that later could be sold to other fans.

Four jobs, in this order of importance:
1. **Where is everything right now?** Each booster and ship: where it is, its latest test, what's next.
2. **When is the next flight, and how close is it?** The upcoming card and the progress dots.
3. **What just happened?** Latest updates, newest first.
4. **What happened before?** The flight log: one card per past flight, all in the same style.

v1 (`8costinha8/starship-tracker`) stays frozen and running. v2 is this repo, with its own link: `https://8costinha8.github.io/starship-tracker-v2/`.

---

## 2. The ten golden rules

1. **Two layers.** The *live layer* holds signals (road closures, "on the move", planned tests). Signals can push but are never archived; they turn into a record entry or expire. The *record* holds outcomes (a test done, a rollout done). The app's cards show the record.
2. **Every post becomes an event record.** One small, fixed-shape object (section 5). Cards, tracker, dots, "next" line, pushes: all are **worked out from events every time**. Nothing is stored twice.
3. **Collecting is separate from showing.** The checker collects events. The app shows them. A change to how something is shown can never break what was collected.
4. **The AI only fills in forms.** One batched AI call per run turns posts into drafts using ONLY ids from the config (steps, places, types). The AI never writes a sentence the user sees.
5. **All sentences come from wording patterns** in `config/steps.json`. Same situation, same words, everywhere.
6. **No hedge words. Say it plainly, or say less.** Never "estimated", "unconfirmed", "unofficial", "implied", "likely", "expected". If the app is not sure of a day, it shows the month. A test enforces this.
7. **Earliest first, best later.** The first trusted post creates the card at once. Better sources (SpaceX, photographers) later upgrade its source, photo and time. The sentence does not change.
8. **One push per event per status step up** (planned → happening → done). Never two pushes for the same thing.
9. **Unknown things go to Bernardo, not into the app.** Unknown event types, unclear vehicles that never resolve, rejected drafts: all go to `data/review.json`.
10. **Small, tested, config-driven.** Rules live in config + `src/core` (pure functions) + `tests/scenarios.json`. Everything else is plumbing.

---

## 3. How data flows

```
every 15 min (every 5 min near a launch)          GitHub Actions: checker
┌──────────────────────────────────────────────────────────────────────────┐
│ 1 FETCH   X search (ONE call, since_id) + Launch Library + news API       │
│ 2 FILTER  free word filter (no AI), config/words.json                     │
│ 3 READ    ONE batched AI call -> drafts (ids from config only)            │
│ 4 RESOLVE unnamed vehicles from what the app already knows                │
│ 5 GUARD   reject impossible drafts (outcome before launch, future 'done') │
│ 6 MERGE   same event? add source / raise status / better photo            │
│ 7 PUSH    pushDecision() per changed event -> Firebase                    │
│ 8 WRITE   data branch: events.json, pushes.json, state.json, review.json  │
│           commit ONLY if something changed                                │
└──────────────────────────────────────────────────────────────────────────┘
                 │ raw.githubusercontent.com/.../data/data/*.json
                 ▼
App (GitHub Pages, built with Vite) reads data -> src/core views -> screens
```

---

## 4. Repo layout (file map)

```
starship-tracker-v2/
  V2-GUIDE.md            this guide
  BUILD-PLAN.md          phases, checks, report format
  package.json           exact versions; "npm test", "npm run build", "npm run dev"
  config/                THE RULES (edit these first)
    steps.json           steps, event types, wording, push levels, next-move rule, dates rule
    places.json          places, sites, aliases, tracker phrases
    sources.json         accounts, ranks, credit patterns, photo rules, APIs
    words.json           free filter words
    theme.json           v1's look as tokens
    checker.json         the checker's numbers (cadence, AI, keeps, backfill window)
    app.json             app wording + where the app reads the data branch (Phase 4)
  src/
    core/                PURE rules, shared by app + checker. No network, no DOM, no clock.
      index.mjs          re-exports everything
      util.mjs           ids, ordinals, London time
      config.mjs         makeCfg(), lookups
      fleet.mjs          which vehicle flies on which flight
      steps.mjs          step states, cards, dots
      next.mjs           the one 'next' line
      tracker.mjs        'Where they are now' tile
      merge.mjs          drafts -> events, unnamed vehicles
      photos.mjs         photo choice (no AI)
      sources.mjs        word filter, credit + rank
      dates.mjs          launch date line
      guards.mjs         sanity guards
      push.mjs           push decision, push text, 08:45 recap
      views.mjs          General card, Updates feed, upcoming-card dots
      readers.mjs        fixed readers: launch days and closure notices from a post's words (no AI)
      wording.mjs        record-card text from config patterns only
      moves.mjs          where a vehicle is; repeat arrivals; tidy moves
      overview.mjs       upcoming overview rows + milestone lines (overviewRows), archivedRoad(), trackerDatesOf()
      cadence.mjs        checker cadence
      extract.mjs        AI schema + prompt (no network)
    app/                 React UI (Phase 2+). Components small, one per file. Phase 4: data.js (loader), live.js (one model for every screen), route.js (deep links), RoadPage.jsx, RoadCards.jsx, road.css
    checker/             Node scripts run by Actions (Phase 3+): fetch, ai, firebase, write.
  content/
    flights/16.json ...  CURATED flight log text + photos (humans edit; bot never touches)
    upcoming/16.json     CURATED upcoming-card facts: site, vehicle label, mission note (the rest comes from the record)
  public/                icons, manifest.json, firebase-messaging-sw.js, images/
  tests/scenarios.json   saved scenarios (the tests)
  test/*.test.mjs        test runners
  .github/workflows/     deploy.yml (Pages), checker.yml, keeper.yml
```

**Branches**
- `main`: code, config, content. You (the coding agent) work here. Pushing to `main` builds and deploys the site.
- `data`: written ONLY by the checker bot. Holds `data/*.json`. Never deploys anything. The app reads it from `https://raw.githubusercontent.com/8costinha8/starship-tracker-v2/data/data/<file>.json` (cached by GitHub for about 5 minutes; pushes cover the urgent moments).
- Why: in v1 the bot edited `app.js` and committed hundreds of times a day into the same branch as the code. That caused conflicts, noise, and forced in-browser Babel. Never again.

**Files on the `data` branch**
| File | What | Who writes |
|---|---|---|
| `data/events.json` | All events for the next two flights, unassigned vehicles, last 30 days | checker |
| `data/archive/flight-N.json` | Events of a flown flight (moved there after landing) | checker |
| `data/flights-auto.json` | Facts of flown flights: n, date, pad, vehicles, results | checker |
| `data/pushes.json` | Log of push decisions (eventId, status, rev, level, at, title, body, sent). Until Phase 5 every record has sent: false | checker |
| `data/state.json` | sinceId, last run, last good Launch Library answer, lastRecapDay, health | checker |
| `data/review.json` | For Bernardo: newType, unnamed, rejected, photoReview, filterSuggestions, conflicts | checker |
| `data/ai-log.json` | Last 50 AI requests/answers (debugging without paying again) | checker |
| `data/posts.json` | Every post the live checker read (newest 3000). A rebuild (backfill) re-reads these, so it never loses a live-found post | checker |
| `data/usage.json` | One row per real checker run (X calls, posts read, Grok calls, input/output/reasoning tokens, Launch Library and news calls) plus UK-day totals | checker |

These URLs are public on purpose: Bernardo's social-media bot (Sasha) can read `events.json` and `pushes.json`.

---

## 5. The event record

Every fact in the app is one of these. Shape (stored in `data/events.json` as `{ "events": [...] }`):

```json
{
  "id": "ev_1k2j3h",
  "vehicle": "B23",
  "vehicleKind": "booster",
  "type": "static_fire",
  "status": "done",
  "place": "pad_2",
  "at": "2026-12-10T20:00:00Z",
  "atPrecision": "minute",
  "flight": 16,
  "detail": { "engines": 33, "allEngines": true },
  "certainty": "confirmed",
  "round": 1,
  "sources": [
    { "handle": "TrackingTheSB", "url": "https://x.com/TrackingTheSB/status/1", "postedAt": "2026-12-10T20:05:00Z",
      "credit": "TrackingTheSB", "creditUrl": "https://x.com/TrackingTheSB/status/1", "factTier": "reported", "photoRank": 4,
      "media": [ { "url": "https://pbs.twimg.com/...", "width": 1600, "height": 900, "type": "photo" } ] },
    { "handle": "SpaceX", "url": "https://x.com/SpaceX/status/2", "postedAt": "2026-12-10T23:00:00Z",
      "credit": "SpaceX", "creditUrl": "https://x.com/SpaceX/status/2", "factTier": "confirmed", "photoRank": 1, "media": [ ... ] }
  ],
  "photo": { "url": "...", "rank": 1, "postedAt": "...", "credit": "SpaceX", "creditUrl": "..." },
  "photoLock": false,
  "createdAt": "2026-12-10T20:06:00Z",
  "updatedAt": "2026-12-10T23:01:00Z"
}
```

| Field | Meaning |
|---|---|
| `vehicle` | `B23`, `S43`, reflights `B14-2`, test articles `S43.1`. `null` = unnamed (waits for a named post) |
| `type` | a step id (`cryo`, `engines`, `static_fire`, `to_pad`, `stacked`, `wdr`, `spin_prime`, `tanking_test`, `payload_loading`, `launch`, `landing`) or an event type (`move`, `road_closure`, `airspace_notice`, `assignment`, `return_for_work`, `scrapped`, `retired`, `lost_on_ground`, `mishap_investigation`, `licence`, `launch_date`, `launch_status`, `flight_event`, `pad_work`, `mission_plan`, `test_article`) |
| `status` | `planned` / `happening` / `done` / `aborted` / `cancelled` |
| `place` | an id from `config/places.json`. For a `move`: the destination; `detail.from` = origin |
| `at` | when it happened (or is planned). UTC ISO. Displayed in Europe/London |
| `certainty` | `confirmed` / `reported` (internal only, NEVER displayed) |
| `round` | for repeatable steps: 1st, 2nd, 3rd done round |
| `rev` | how many times a value in the type's `newerValueWins` changed (a moved official launch date). Missing = 0 |
| `detail` | small structured extras: `engines`, `allEngines`, `fullDuration`, `result` (caught/splashdown/lost), `from`, `via`, `forStep`, `forVehicle`, `windowStart`, `windowEnd`, `reason`, `what`, `notable`, `net`, `official`, `state`, `phase`, `flight` (assignment), `replaces`, `seeded` |

**Implied steps are NOT stored as events.** They are worked out at display time (`stepStates()` → state `doneBy`).

---

## 6. Steps: the heart of the app

`config/steps.json` lists every step a vehicle goes through. Each step has:

| Property | What it does |
|---|---|
| `kind` | `core` (every flight) or `optional` (sometimes) |
| `order` | position in the sequence. **Can differ per vehicle kind**: boosters roll to the pad BEFORE their static fire (they fire at the pad); ships static fire at Massey's THEN roll to the pad |
| `importance` | for the 'next' line: launch 100, static fire 80, stacking 70, wet dress rehearsal 70, spin prime 60, to the pad 50, payload loading 45, cryo 30, Raptors 10 |
| `canBeNext` | `true`, `false` (Raptors: never "next", nobody announces it) or `"onlyIfAnnounced"` (optional steps) |
| `canRepeat` | repeat rounds (cryo, static fires...) |
| `impliedBy` | per vehicle kind: later steps that prove this one happened (Raptors ← static fire). Booster `to_pad` ← static fire only if that static fire was AT a pad |
| `typicalPlaces` | where it usually happens (helps resolve unnamed vehicles) |
| `push` | push level per status: `big` / `normal` / `silent` |
| `wording` | every sentence for this step (section 8) |

**Step states** (computed by `stepStates()`):
- `done`: at least one done event. `rounds` = how many.
- `doneBy`: no done event, but a later step proves it. Card text uses `wording.doneBy` ("Raptors installed by 5 Dec"). Never pushed.
- `inProgress` / `planned` / `notYet`.
- `hidden`: optional step with no event at all. Never in the dots.

**Rules agreed with Bernardo**
- An **aborted** attempt always shows as a card in that vehicle's section ("Static fire attempt stopped"). If the step was never completed it stays open (can be "next"). If it was completed before, it **stays done** (never downgraded to in progress).
- **Repeat rounds** read: "Completed a 3rd round of cryo tests", date small in the top right. Static fires with engine detail use the detail sentence instead ("Fired all six engines in a full-duration static fire").
- **Optional steps** (wet dress rehearsal, spin prime, extra rounds, loading tests, payload loading) appear in the dots once they are announced or have happened: a planned wet dress rehearsal shows as an empty dot. They can only become "next" when announced.
- **Moves are never cards.** A move updates the tracker and can push. A card appears only when a move completes a step (arriving at a pad completes `to_pad`: ONE card, "Rolled out to Pad 2").

**The one 'next' line** (on the upcoming card; `nextMove()`):
1. Candidates: each active vehicle's first open core step **after its furthest done step** (never points backwards), plus announced optional steps.
2. **Imminent beats important**: a candidate with a planned/happening event within 48 h, or a live signal for it (road closure / airspace notice / move to a pad) in the last 24 h, wins. Earliest first. A signal for one flight never counts for another flight's vehicles.
3. Otherwise highest importance. Tie: earlier planned time, then booster before ship.
4. Text: `"Booster 23 · Static fire next"`, `"Ship 43 · Roll to the pad tomorrow"`, `"Launch next"`.
5. Flights without an upcoming card (Flight 17 today) show each vehicle's own next inside its tracker tile instead.

**Dots**
- Per vehicle section: the pre-launch core steps in that vehicle's order + optional steps that are announced or happened. Full = done/doneBy, half = in progress, hollow = not yet. Label "3 of 5".
- Upcoming card chip ("Road to Flight 16 · ●●◐◐○◐ · 2 of 6 done"): keeps v1's six dots (cryo, Raptors, static fire, pad, licence, launch date). A vehicle milestone is full when every active vehicle has it, half when one does.

---

## 7. Places and the tracker

`config/places.json`: every place has `id`, `name`, `site`, `kind`, `aliases`, `tracker` phrase.
- `site` groups places: a move between two places of the SAME site (Mega Bay 2 → Gigabay) is a shuffle: tracker only, **silent**.
- `kind`: `production`, `test`, `pad`, `transit`, `sea`, `display`.

**Tracker tile** (`trackerTile()`), fixed phrases only, first match wins:
Scrapped / Lost / Retired → landing result ("Caught by the tower", "Splashed down", "Lost") → "In flight" → live move ("Shipping to Florida" if the destination is in Florida, else "On the move → Pad 2") → "Stacked on Pad 2" → "Testing at Massey's" (test happening) → "Back in production" (in production after visiting a test site or pad) → the place's own phrase ("On the pad", "At Massey's", "In production").
- A move only counts as "arrived" when its status is `done`. A short move expires after 36 h; a trip to Florida after 14 days.
- Tile shows: vehicle name (muted), status dot + phrase (bold), place, "since 8 Dec", and for later flights the vehicle's own next.
- Page shows "Last update 2h ago" from `state.lastRunAt`. This proves the app is alive.

**Florida** needs no special code: the barge, Port Canaveral and LC-39A are just places. `to_pad` at LC-39A is the same step as at Pad 2.

---

## 8. Wording

All user-facing text comes from patterns in `config/steps.json` (`wording`) and `config/places.json` (`tracker`). Tokens: `{vehicle} {place} {when} {date} {ordinal} {engineCount} {engines} {flight}`.

| Situation | On screen / in the push |
|---|---|
| Done (confirmed or reported) | "Fired all six engines in a full-duration static fire", date top right "5 Dec" |
| Worked out from a later step | "Raptors installed by 5 Dec" |
| Repeat | "Completed a 3rd round of cryo tests" |
| Next | "Static fire next" / "Roll to the pad tomorrow" |
| Live | "Ship 43 is on the move to Pad 2" |
| Launch date, day known | "NET 16 Dec" |
| Launch date, only the month known | "NET December" |
| No date | "No date yet" |

**Say it plainly, or say less** (`launchDateLine()`): a specific day is shown when Launch Library has day precision or better, OR at least 2 trusted accounts name the same day. Otherwise the month. Never "estimated". A date from trackers only is shown but never pushed.

**When sources disagree on an outcome** (v1 example: Flight 15's Booster 22 "splashed down" vs "destroyed just above the water"): keep the higher-tier source's version; if equal tiers disagree, show the less specific true sentence and add the conflict to `review.json > conflicts` for Bernardo.

Banned words (test-enforced): estimated, unconfirmed, unofficial, implied, likely, reportedly, rumour, possibly, apparently, expected, TBD.

**Tracker rules carried over from v1 (Bernardo's, never break):**
- Card sentences and pushes **never name sources** ("NSF", X accounts). The source shows only as a small **logo badge** on the photo and the "View on X" link.
- Satellites are "deployed", never "released" (test-enforced).
- Every flight card has a highlights block.
- No "Test flight mission" line.

---

## 9. Sources and reading

### 9.1 Accounts (`config/sources.json`)
Chosen from v1's real data (who actually produced updates, photos and pushes):
- **Official** (`factTier: confirmed`): SpaceX (photo rank 1), FAANews (licences), elonmusk (Starship statements only, never photos).
- **Core trackers** (`reported`): RGVaerialphotos (photo 2), StarshipGazer (2), NASASpaceflight (2), LabPadre (3, stream stills), TrackingTheSB (4, road closures and moves).
- **Second line** (`reported`, photo 4, always credit the original): Blobifie, Flight2Starship, efraser77, StarbaseInfos, CSI_Starbase, VickiCocks15.
- **News websites** via the free Spaceflight News API: confirmation and context only; never create cards alone, never photos.
- **Launch Library 2**: official NET, precision, status. Max one call per 15 min (free tier is rate limited); cache in `state.json`.
- Florida photographers: to be added when Booster 24 arrives, from who actually posts it.
- `candidates` (ENNEPS, _Testflight_): NOT read until Bernardo says so.

### 9.2 Fetch (one X call per run)
- `GET https://api.x.com/2/tweets/search/recent` with query `(from:SpaceX OR from:FAANews OR ...) -is:retweet`, `since_id` from `state.json`, fields from `sources.json > x.fields`, up to 5 pages of 100.
- Keep replies only when `in_reply_to_user_id == author_id` (self-threads: trackers continue stories in replies). Drop replies to others.
- Quoted posts: expansions give the quoted post's author, which the credit rule uses.
- Keep the query under 512 characters.
- **First run: do not just remember the newest id** (v1 did, and lost history). Phase 3 seeds history from v1 (see BUILD-PLAN).

### 9.3 Free filter (`passesFilter()`, no AI)
Generous on purpose. Pass if: official account (Elon only with Starship words) OR a core tracker post with photo/video OR the text matches any pattern/phrase in `config/words.json`. Tested on v1's real Flight 16 posts: 216 of 218 passed; the 2 dropped were a flyover advert and an off-topic post.
- **Daily safety net**: once a day (around 08:30 UK), send all of the day's dropped posts from listed accounts to the AI in ONE batch call: "which of these are Starship progress?". Relevant ones are processed normally (late but not lost). Suggested new words go to `review.json > filterSuggestions`; a human copies good ones into `words.json`.

### 9.4 AI read (`draftSchema()` + `draftPrompt()`, ONE call per run)
- xAI Responses API `POST https://api.x.ai/v1/responses`, `text.format = { type: "json_schema", strict: true }`, temperature 0, schema from `draftSchema(cfg)` (objects at top level; arrays wrapped in `{ drafts: [...] }`, v1 learned this).
- Batch all posts that passed the filter (max 25 per call; more → a second call).
- Each draft carries `photoOfThis`: true only if the post's photo/video shows THAT event. Before merging, run `applyPostMediaRule()` on the batch: a post with one draft keeps its photo; a post with several drafts gives its photo only to drafts marked true (none marked → no card gets it).
- The prompt includes the current tracker state so the AI reasons like the app ("only one booster is at the Gigabay").
- Model name lives in an env var `AI_MODEL` (default: the model v1 runs, `grok-4.3`). Try a cheaper fast Grok model later ONLY after it passes the same fixture posts.
- On credit/quota errors (HTTP 401/402/403, "credits", "spending limit"): stop the run and send Bernardo an admin push once.
- Log request + answer into `data/ai-log.json` (last 50).

### 9.5 Unnamed vehicles (`resolveVehicle()`)
"Super Heavy rolled out", "the ship is on the move": the AI returns `vehicle: null` + `vehicleKind`. The app picks the only plausible active vehicle using where vehicles are and which steps are open (`detail.from` = Gigabay → only Booster 24 is there). If two fit, the event is stored unnamed and is **claimed later** by the first named post about the same thing (`sameEvent()` allows an unnamed event to merge with a named draft). Unnamed after 72 h → `review.json > unnamed`.

### 9.6 Guards (`rejectReason()`)
Rejected drafts go to `review.json > rejected` with the reason. Never merged:
- outcome (landing / flight_event) for a flight that has not launched (v1 once wrote "Booster 23 caught after Flight 16" before Flight 16 flew)
- a `done` event dated in the future
- a test article (`S43.1`) filed as a flight vehicle
- unknown type / status / place

### 9.7 Merge (`mergeDraft()`): earliest first, best later
- Same event = same type + same vehicle (or unnamed of the same kind) + within the type's time window + no conflicting detail (a 1-engine and a 6-engine static fire on the same day are TWO firings; v1 merged them and swallowed the big push).
- On merge: add the source (dedupe by URL), raise the status if higher, take a more precise time, raise certainty if a confirmed source arrives, recompute the photo. The sentence never changes.

### 9.8 Credit and photos (no AI looks at images)
- Credit (`creditOf()`): 1) quoted post's author; 2) credit text in the post (`📸 @x`, `via @x`, `credit: @x`, `photo by @x`); 3) the poster. Link goes to the original. On screen the credit is a small **logo badge** of the source (bottom right of the photo, like v1), never the name in text.
- Photo rank = the better of the original's rank and the poster's rank (Blobifie relaying an RGV photo counts as rank 2).
- **A photo belongs only to the event it shows.** A later post that merely mentions an earlier step ("Ship 43 rolled back to Mega Bay 2 after completing its cryo test" + a photo of the rollback) adds its link to the cryo card but never its photo. The cryo card keeps the ship during the test. Enforced by `photoOfThis` + `mergeDraft()` (tested).
- **Only the top sources show photos automatically**: SpaceX (rank 1) and the photographers (rank 2: RGVaerialphotos, StarshipGazer, NASASpaceflight). A card with **no photo is better** than a dark, confusing or mid-move one (Bernardo, 13 Dec). Livestream stills and tracker/relay photos (ranks 3-4) are kept as candidates, never shown unless Bernardo picks one.
- Choice (`choosePhoto()`): lower rank wins; **SpaceX replaces at any time**; a rank-2 photo replaces only within 48 h of the event; a card with **no** photo takes the first rank 1-2 photo whenever it arrives; same rank → **newest post wins** (later shots are often better); skip images under 1000 px wide or portrait.
- **Hand picks** (`photoLock`, with `pickedAt`) stay forever, with one exception: a SpaceX photo of the same milestone posted **after** the pick replaces it (newest SpaceX shot) and the lock is released. A hand-picked SpaceX photo never changes. A SpaceX photo posted before the pick never overrides Bernardo's choice.
- **Flag for Bernardo** (`photoReviewItem()`): a record card still without a photo 24 h after the event goes into `review.json > photoReview` with its rank 3-4 candidates. The menu shows a small dot while that list is not empty. The item clears itself when a top-source photo arrives. On the review page Bernardo can pick a candidate or paste a link (saved as a hand pick, `photoLock` + `pickedAt`).
- A card without a photo must look intentional: same card, no empty image box, no placeholder art.
- **Never flat bars.** Photos fill 16:9 with cover cropping. If cropping would cut off the vehicle, the card is flagged `needs fill` in `review.json > photoReview`; Bernardo approves any AI-extended version before it ships. A test checks that no card image is padded with flat colour unless it is flagged.

---

## 10. Pushes

### 10.1 Levels (from `config/steps.json > push`, plus the rules in `pushDecision()`)
| Level | Examples | Rule |
|---|---|---|
| **Big** | launch date announced or moved (official), licence granted, scrub, liftoff, catch / splashdown / loss, static fire completed, vehicle lost or scrapped, mishap investigation opened or closed, a vehicle swapped onto the next flight | Always, immediately, any hour |
| **Normal** | step completed (cryo, to the pad, stacked), moves between sites, road closure for a known purpose, aborted tests, new vehicle lined up | Immediately, one per event |
| **Silent** | shuffles inside one site, repeat posts about the same event, test articles (unless notable), tracker-only dates, implied steps, anything stale | Never pushed |

**One push per event per status step up.** A second push for the same event only when its status rises (happening → done), or when a `newerValueWins` value changes (`rev` goes up: an official launch date moves, Big push "Flight 16 moved to NET 20 Dec"). An arrival push is skipped if the "on the move" push went out under 2 hours earlier. Stale events (e.g. a `done` older than 24 h, a `happening` older than 6 h) never push: this also makes backfills silent.

### 10.2 Format (like v1)
Title: `{milestone icon} {milestone label} · Flight {n}` e.g. `💥 Static fires · Flight 16`. Body: the card sentence with the vehicle, e.g. `Ship 43: Fired all six engines in a full-duration static fire`. Link: `#/road/16/S43` or `#/updates`.

### 10.3 The 08:45 recap
At the first checker run at or after **08:45 Europe/London** (DST-aware; `recap()`), send ONE push summing up every Big/Normal push sent since 23:00 the evening before: `☀️ Overnight at Starbase`, up to 3 items + "and N more", opening `#/updates`. Nothing overnight → no recap. Once per day (`state.lastRecapDay`). Cut-off 12:00 Europe/London: if no run reaches it before 12:00 (for example the checker was down), there is no recap that day. Pushes during the night still go out as they happen; the recap is extra.

### 10.4 Firebase (new project for v2)
- New Firebase project (not v1's), so v1 subscribers never get v2 test pushes.
- Firestore `subscribers/{token}`: `{ createdAt, platform, role: "admin" | "user", level: "all" | "big" }`. While building, only `role: "admin"` (Bernardo's devices) receive pushes. Env `PUBLIC_PUSHES=true` opens them to everyone later.
- Send with `firebase-admin` `sendEachForMulticast`, `webpush.fcmOptions.link` for the deep link.
- Delete a token only on `messaging/registration-token-not-registered` or `messaging/invalid-registration-token`, or after 3 failed sends in a row (v1's `fcm-send.js` logic is good; port it).
- **Service worker: do NOT call `showNotification()` yourself.** Firebase already shows notification pushes; doing both showed every push twice in v1.
- iPhone: web push only works from the Home Screen app (iOS 16.4+). If the page runs in Safari (not standalone), the notification card explains "Add to Home Screen first". Do not ask for permission on the first visit; ask after the second visit or after the user scrolls to the flight log.
- Firestore `feedback` collection: anyone can add, nobody can read (port v1's rules).

---

## 11. Screens

Match v1's current "energy" look: `config/theme.json` has every colour, font, radius and motion value (dark navy #0D111D, cards #161C2C, ignition orange #FF6A3D, Manrope body, Space Grotesk numbers). Mobile column max 440 px; from 900 px wide two columns (Flight Log left, Road right) like v1. Tap targets 44 px. No text under 11 px. Respect reduced motion. Glows: INSET only (v1 lesson: outer glows spill and get clipped into hard boxes).

### 11.1 Header
Round menu button (left) · two pills: "Starship · Flight Log" and "Road to · Flight 16" (active pill uses `gradients.headerPill`) · swipe between the two pages like v1.

### 11.2 Flight Log page
1. **Upcoming card** (keep v1's layout): date badge ("NET 16 Dec"), "STARSHIP FLIGHT" label in amber, big flight number (Space Grotesk), rows Date / Site / Vehicle, "as of 16:45 UK". **New: the 'next' line** under the rows, amber, e.g. `→ Booster 23 · Static fire next`. Road pill with the six dots + "2 of 6 done" and a down arrow: it expands in place (v1's look) into one overview row per key milestone, filled from the same data as the Road page; tapping a row opens the Road page at that vehicle's card with the milestone highlighted. Live countdown only when Launch Library precision is hour or better and launch is within 7 days.
2. "24 days since the last flight" connector.
3. **Past flight cards, ONE template for all flights** (v1 problem: flights 1-12 look older than 13-15). Collapsed: thumbnail, "FLIGHT 15", outcome pill (success / partial / failure colours from theme), date, pad, "V3 · B22 / S42". Expanded: headline, story, photo gallery (swipe; narrative order like Flight 15's), highlights link, the archived Road pill ("Road to Flight 15 · 6 of 6 done") that opens the timeline boxes. **From Flight 16 on this pill and its boxes are built automatically from the event record when the flight launches** (`archivedRoad(events)`, written into `data/flights-auto.json` by the checker); only Flights 1-15 use hand-copied or researched `road` blocks in `content/flights/N.json`. The collapsed pills use two looks from `config/theme.json > pills` (upcoming card: outlined, past cards: soft; swapped 14 Dec 2026).
   Data = `content/flights/N.json` (curated by humans: headline, story, photos, highlights) merged with `data/flights-auto.json` (facts from the checker). The bot never writes `content/`.

### 11.3 Road page (Bernardo approved this mockup on 9 Dec)
1. **Flight switch**: one segment per upcoming flight (today: "Flight 16 · NET 16 Dec" | "Flight 17"). Supports more flights later without redesign.
2. **"WHERE THEY ARE NOW"**: tiles in a 2-column grid, one per active vehicle on the selected flight (section 7). Below: "Last update 2h ago".
3. **One card per vehicle** (booster first): header = name + dots + "3 of 5" + chevron. Open: the **next step on top as a dashed card**, in the same words as the tile (`Static fire tomorrow`), then record cards **newest first**: milestone label + icon (top left, milestone colour), date (top right, small), sentence, "View on X" link (credited original), photo (16:9, cover, source logo badge bottom right, never padded with flat bars), "Earlier updates" (the event's other sources, newest first).
   - Done card: 1 px border in the milestone colour (~60%), background tint (~8%), optional inset glow. Next card: dashed border. Not-yet: plain line border.
   - Removed vehicle (scrapped/lost/retired): stays in its flight, pill next to its name ("Scrapped"), card moved to the bottom and closed; the replacement appears as a normal vehicle card.
4. **General card**: launch date line, FAA licence ("No Flight 16 licence yet" / "FAA licence granted…"), mishap investigation, pad work, mission plan, current airspace notices (live, until expired).
5. Default: every card of the NEXT flight open; later flights closed. Each card is its own box with clear spacing (Bernardo: must not read as one long list). Later: remember what the user opened.

### 11.4 Updates page (`#/updates`)
All record entries (done / aborted steps and record-layer event types) for the shown flights, newest first, grouped by London day. Each row: milestone colour chip, vehicle, sentence, time, credited link. The 08:45 recap opens here.

### 11.5 Menu
Notifications (on/off; later: "Big only" / "Everything"), About, Feedback, and **Review** (only with `?admin=1`, remembered in localStorage inside try/catch): shows `data/review.json` so Bernardo can act on new types, unnamed events, rejected drafts, photo reviews, filter suggestions and conflicts.

### 11.6 Small things v1 taught us
- Load fonts with one `<link>` in `index.html` (an `@import` blocked v1's whole stylesheet).
- `viewport-fit=cover` + safe-area insets for the iPhone Home Screen app; status-bar style black-translucent.
- Visitor counter: GoatCounter script with `?ref=` support (Bernardo creates the GoatCounter code; leave a placeholder). Links shared on X use `?ref=x`.
- Link preview (Open Graph) tags like v1, pointing at the v2 URL.

---

## 12. The checker (GitHub Actions)

- `checker.yml`: runs `node src/checker/run.mjs`. Cadence like v1: every 15 min; every 5 min from 24 h before the target launch until 2 h after liftoff, or while a hold is active (port v1's `checker-cadence.js`, it is pure and tested). `concurrency: { group: checker, cancel-in-progress: false }`.
- `keeper.yml`: GitHub's own cron is often late or skipped. Port v1's keeper (one long job that dispatches the checker on every 5-minute slot and re-dispatches itself; the cadence decides which ticks run). Keep the hourly cron only as a revival fallback.
- **No one-off cron lines.** Cron has no year field: v1's "14 Nov" Flight 15 alerts will fire again every 14 November. Timed things (recap, launch windows) are decided in code from `now`.
- Steps per run: load state → fetch (X since_id; Launch Library if 15 min passed; news API if 30 min passed) → filter → AI → resolve → guards → merge → push → archive flown flights → write files → commit to `data` **only if any file changed** (`git pull --rebase` + retry up to 3 times).
- Secrets: `X_BEARER_TOKEN`, `XAI_API_KEY`, `FIREBASE_SERVICE_ACCOUNT` (v2 project). Never print them. Never put them in files.
- Health: `state.health` = last run, last success, failures in a row, posts read, drafts, rejects. 3 failures in a row → one admin push "Checker failing: <reason>".
- Seeding mode (`SEEDING=1`): process posts without sending any push (used for backfills).
- **As built (Phase 3, 14 Dec):** files in `src/checker/`: `run.mjs` (order above), `x.mjs`, `ai.mjs`, `feeds.mjs` (Launch Library + news), `pipeline.mjs`, `dropped.mjs`, `archive.mjs`, `store.mjs`, `usage.mjs`, `alert.mjs` (no-op until Phase 5), `backfill.mjs`. Numbers live in `config/checker.json`; cadence logic in `src/core/cadence.mjs`. The keeper dispatches a tick every 5 min and the cadence decides whether it runs. Quiet runs commit nothing: their run time and usage row wait in the Actions cache and are written with the next real change, or after an hour at most. A run that fails keeps `sinceId`, so the same posts are read again. Manual runs: Actions → Checker → Run workflow (`mode: backfill` or `force`).
- **Roundups and places (14 Dec):** a roundup or recap post (the AI's `recap` flag, or a title in `config/words.json > recapPosts`) can only add a source to an event already recorded: it never creates an event or moves a date; if nothing matches it is listed in `review.json > rejected`. A place with `variants` in `places.json` becomes the variant when the vehicle is already at that site (`localisePlace()`): Gigabay for a vehicle in Florida is `gigabay_florida`. `mode=backfill` rebuilds the history from scratch (seeds kept), so a re-run never doubles it.
- **Rebuilds and merge rules (14 Dec, Phase 4 step 1):** the backfill is a full rebuild: v1's review-sources posts + `data/posts.json` + X recent search from `state.liveSince` (when live checking began, at most 7 days), one copy per post, nothing else kept. Same-event windows are in `steps.json > merge.matchHours` (test steps 48 h); the closest match wins. News headlines that sum up earlier milestones are recaps (`words.json > recapPosts`, a pattern match beats the AI's 'false'). Ids include place and status, and a clash gets `-2`. Guards reject assignments with no vehicle or flight and moves whose start and end are the same place. A planned or started step older than `nextMove.staleAfterHours` no longer makes the next line.
- **Phase 4 (14 Dec):** the app reads `events.json`, `state.json` and `flights-auto.json` (refresh every 2 min and on focus). The upcoming card, its overview (`overviewRows`), the Road page and `#/updates` all read one model (`src/app/live.js`). Deep links: `#/road/16/S43?m=static_fire&e=<event id>` opens the Road page at that card and lights it up (v1's highlight). From Flight 16 on, archiving writes `archivedRoad()` into `flights-auto.json` once (`checker.json > archivedRoadFrom`).
- **Clean-up pass (14 Dec, before Phase 5):** no AI words on screen: pad work and return-for-work reasons are ids the AI picks from config lists (`eventTypes.pad_work.tasks`, `return_for_work.reasons`), shown with config labels (`src/core/wording.mjs`); a test fails if any AI text reaches a card, line, row or tile. Overview rows are back to v1's style from fixed patterns (`progressChip.overview.byMilestone`). Fixed readers (`src/core/readers.mjs`, patterns in `words.json > readers`) read launch days ('NET December 20', a NOTAM's start date, never another NOTAM date), closure notices (status, window) and structured 'New NOTAM' notices from the post itself; each launch-date source counts only for the day it named. Moves: a move to where the vehicle already is joins its arrival; a move never starts where it ends; a move needs a destination and a vehicle (or ship/booster). Closures with a known window are one closure per window, newest notice sets the status. The backfill finds when live checking began from the usage log if state has none.

---

## 13. Tests

- `npm test` runs `test/*.test.mjs` (45 tests at handover). `tests/scenarios.json` holds the scenarios: real Flight 16 situations with the expected result (tracker phrases, cards, next line, merges, photos, credits, filter, pushes, recap, dates, guards, fleet).
- Config tests: no banned words, every wording key present, every place exists, the AI schema only offers ids that exist.
- To add a test: add a scenario to the JSON. Only add a new runner `fn` when a new kind of check is needed.
- CI: `deploy.yml` runs `npm test` before building; a failing test blocks the deploy. The checker runs `npm test` at the start of each run (fast, no network); if it fails, the run stops and alerts Bernardo.
- When you change a rule: the scenarios tell you what else changed. If a scenario breaks and the new behaviour is what Bernardo wants, update the scenario's expected result and say so in your report.

---

## 14. Lessons from v1 (do NOT repeat)

| v1 problem | v2 rule |
|---|---|
| Bot edited `app.js` → in-browser Babel, 6-11 s blank screen on phones, merge conflicts | Bot writes only to the `data` branch. App is built once with Vite. |
| ~29,000 lines of special rules for wording variants ("rolled" vs "preparing to roll") | AI fills fixed ids; sentences come from patterns; fixes go into config |
| Same fact stored in feed items, card histories, mission updates, pushes, registry → drift + "missing row" self-check flags | One `events.json`; everything else is computed |
| Day-based push dedupe swallowed the six-engine static fire because a single-engine one happened earlier that day | Dedupe per event + status; different engine counts are different events |
| "Booster 23 caught after Flight 16" written before Flight 16 flew | Guard: no outcomes before launch |
| Road screen opened on October cards; newest news buried | Newest first everywhere; next step on top |
| "unofficial", "(unconfirmed)", brackets in pushes | No hedge words, test-enforced; say less instead |
| Many reviewer agents re-reading the whole repo | This guide + scenarios + `npm test` |
| Hundreds of automatic commits a day mixed with code | Data commits only on change, on their own branch |
| One-off cron for 14 Nov repeats every year | No dated cron; decide in code |
| Service worker showed every push twice | Never call `showNotification()` with FCM notification messages |
| Flight cards 1-12 older style | One template; content files per flight |

---

## 15. Words used in this guide

- **Event**: one fact (a step or an event type) with status, time, place, sources.
- **Draft**: what the AI reads from one post before guards and merge.
- **Live layer**: planned/happening signals; push, then expire or become a record.
- **Record**: done/aborted outcomes; the cards.
- **Implied / doneBy**: a step proven by a later step; shown as "… by {date}", never pushed.
- **Next flight**: the lowest flight number that has not launched. **Next two flights**: the app's scope today (grows later).
- **Admin**: Bernardo's devices.

---

## One home per fact (Bernardo, 14 Dec 2026, 17:34 UK)

"Every piece of information has one home and appears once."
- Upcoming card (v1 layout): Date, Site, Vehicle, description, then the 'Road to Flight N' pill (dots + 'X of 6 done'). Open: six categories (icon, title, status chip, one-line summary). Tapping one opens only that one: v1's vertical rule with each vehicle's sub-cards (ship first, newest first, 'Round N · date' + sentence). Tapping a sub-card opens that Road card. No next line, no 'as of' line on the card.
- Road page vehicle cards: the next step (dashed), then one card per done milestone, newest first (date, sentence, photo, View on X). No Earlier updates drawers. A real repeat is its own card (static_fire.wording.repeatRound). Since b41 (14 Dec): one card per category per vehicle (steps.oneCardPerCategory); the latest update heads the card, older updates of that category are its earlier updates, each with its own View on X; an earlier update identical to the headline is dropped.
- Next fits where the vehicle is now: steps.<id>.needsPlaceKind + nextMove.goTo (stacking needs a pad; back in a Mega Bay -> roll to the pad next).
- General card: exactly three rows: launch date, FAA licence, airspace (newest posted notice only: 'Closures for a launch on 21 Dec').
- Updates page: completed milestones only (steps.json > updates), vehicles on the shown flights only.
- Merge: merge.moveIsStep (a move to a pad is the roll-out), merge.arrivalJoinsTrip (one voyage, one entry), merge.closurePurposeNeedsOpenStep. Guard: a step away from the place it needs is rejected.

### b38 (14 Dec): date chip, history, arrivals
- Date row: dates.chip.hideDateRowWhen (core.chipState/dateRowShown). NET -> chip only; countdown/live/scrubbed -> row back.
- Earlier updates = one item's changes over time: core.launchDateHistory (eventTypes.launch_date.history patterns), shown in the General launch-date drawer and the pill's Launch date category. Closure/test history can't be rebuilt yet (per-source window/status not stored).
- Pad row/dot say where vehicles are now (progressChip.overview.byMilestone.pad.now, dot onlyWhileAt "pad").
- readers.arrival: "has arrived at X" gives a finished move when the AI read nothing; unnamed vehicle resolved by its open trip to the same site. KSC is a transit place, not a pad.
- richWording (config/steps.json) is OFF until Bernardo approves the wording.

### b38b (14 Dec, evening)
- Reposts, quotes, replies: sources.x.references. Reposts are fetched (no -is:retweet), read as the original and credited/linked to the original poster; quotes and replies carry the original's words (join). Replies to someone else are read when the original is known.
- Vehicle card count: steps.json roadCount ("N updates"), core.updateCount.
- Where now: places.json production_site 'vague' -> the building a post named for the same stay; trackerStates.launchPrep ("Preparing for launch").
- Engines: steps.engines.impliedBy is the list of steps that need engines (to_pad first).
- Stacked away from a pad (stacked.awayFromPlace 'move'): becomes a finished move there (guards.reshapeAway). readers.sections: "Ship 44's A2:4 section rolled into MB2" -> location fact, kept from a roundup only while the vehicle has no known place.
- endedTests: a repeat test that started and ended when the vehicle left is its own round, dated when it started.
- merge.keepVersions: events store versions (status, at, window, when changed). Not shown yet.
- richWording is ON (approved 14 Dec 19:12).

### b39 (14 Dec, night)
- Launch date: chip countdown and the "Confirmed" pill only when SpaceX confirms date and time (Launch Library status Go + minute precision: dates.chip.countdownStatuses, dates.overviewRow.confirmedStatuses); otherwise the pill says "NET" and the Date row stays hidden while the chip shows the date. Headline is the date only; earlier updates carry the UK time (launch_date.history *At patterns).
- To the pad (to_pad.countsOnlyAfter cryo + static fire, booster order 45): only the final roll-out for stacking and launch. A booster static fire no longer implies it.
- Pad activity: vehicle pad work with no milestone gets its own card; pad work for a milestone is that card's earlier update (pad_work detail.forStep). Site-wide pad work is the General card's fourth row, Pad. Moves for a milestone or with no reason stay notification candidates (nothing sends).
- Journey (steps.journey): a transport leg between sites is condensed into 3 to 5 earlier updates on one Pad activity card.
- Next line (steps.nextLine, wording.nextLine): yellow, under the tile and under the upcoming card's description; "stacking / testing" until a post states the purpose.
- Site (steps.flightSite): from Launch Library's pad name via places aliases; "Site to come" with no source. Never hand-written.
- Open pill category: each card's earlier updates follow it (the whole story, newest first).


### b40 (14 Dec, night)
- Never blank known information: Launch Library (now mode=normal, which carries the pad) keeps the last known pad when an answer has none; a backfill keeps a vehicle's last sourced arrival when the rebuild finds none (keepKnownPlaces). Unknown pad names show Launch Library's own pad and location.
- Backfill also reads v1's vehicles.json and road.json posts (url, time, text, photo) that review-sources lacks, through the same rules. Posts from photo accounts with no images get them from X post lookup (backfill.mediaLookupMax, cached in state.mediaCache).
- Photos: cover the 16:9 frame (never bars), logo badge of the credited source (public/icons/avatars), too-square photos listed in review.needsFill.
- Repeat wording renumbers itself (wording.doneNth, ordinalWords). No round labels.
- Open pill: vehicle groups, newest group on top, newest first inside; every earlier update carries its post link.
- Pad activity: a vehicle's pad work is its own card; the pill row is in progress once there is pad work and describes it by vehicle; the General row shows only no-vehicle work at the flight's own pad (flightPad).
- atPrecision 'by': a post reporting a done test without a date joins the one on record, or reads 'by {date}'.
- Places: siteName ('Gigabay, Starbase' / 'Gigabay, Florida') only on moves between sites. Journeys show real stages only (journey patterns, vessel from the post).


## b41 (14 Dec 2026)
- Next step: a done repeatable step is next again only when a post announcing it was posted after the last done round (next.mjs uses the latest source postedAt).
- Launch date status everywhere: Not yet = empty dot, NET = half dot, Confirmed = full dot; the status chip is outlined unless confirmed. No date at all reads 'Not yet'.
- Launch date history: a launch_date draft whose day the post does not name is dropped (readers.keepNamedDays), e.g. 'mid-December' never becomes NET 15 Dec.
- Pad work: task 'other' is read from the post's words by steps.pad_work.taskPatterns; a later post naming the task replaces 'other' on the same event (merge, otherReplacedByNamed).
- Pill Pad activity: site pad work only, tasks joined naturally (pad_work.summary).
- Road page: the site line is hidden for the flight on the upcoming card (model.flights[0]).
- Tiles: places.<id>.tileName when set ('Gigabay, Florida').
- Calmer launch date style (approved 14 Dec) in styles.css.

## b42 (14 Dec 2026): stored AI answers
- data/ai-answers.json keeps each post's AI drafts (post id + reading-rules version). Every refresh and backfill reuses them; only posts never read go to the AI.
- An empty store is seeded from the AI log: the b40 backfill's calls (checker.readingRules.seedFromLogAt), then later calls for posts it did not read.
- Old posts are re-read only when checker.readingRules.version is bumped. The run writes data/reading-changes.json (before/after of what the app shows). A visible change is not applied (status "waiting for yes") unless APPLY_READING=1; invisible differences are applied. DRY_RUN=1 writes the list and changes nothing.
- A backfill rebuild that lands on the same event keeps its first-seen stamps, so a re-run writes the same bytes.
