# Starship Tracker v2: Build plan

Read `guide/README.md` first (the guide, split by topic; it was `V2-GUIDE.md` until 18 Dec). Build **one phase at a time**. At the end of each phase: STOP, send Bernardo the report (format at the bottom), and wait for "go" before the next phase.

Each phase lists: **Goal**, **Do**, **Files**, **Done when** (checks Bernardo can do on his phone), **Do not**.

> **Status at handover (18 Dec 2026)**
>
> | Phase | Status |
> |---|---|
> | Pre-phase B2 (X and xAI keys) | Done 14 Dec. Secrets `X_BEARER_TOKEN` (new X app "Tracker_v2") and `XAI_API_KEY` (new key) are in the repo. |
> | Pre-phase B1 (Firebase v2), B3 (GoatCounter), B4 (candidate accounts), B5 (Flight 15 text) | Not done. B1 is needed before Phase 5. B4: Bernardo kept 14 accounts; candidates not added. |
> | Phase 0 Repo, site, data branch | Done 14 Dec. |
> | Phase 1 Own the core | Done 14 Dec (core README written, engines >= 20.19). |
> | Phase 2 Flight Log | Done 14 Dec, plus a v1 look-and-feel pass. |
> | Phase 3 Checker (no pushes) | Done 14 Dec. Live every 15 min. **Failing since 17 Dec 22:30: X credits depleted (HTTP 402).** |
> | Phase 4 Road, Updates, live upcoming card | Built 14 Dec, then ~8 fix batches (b38 to b42). Accepted by Bernardo on 14 Dec night. |
> | Phase 5 Pushes | Not started. Waits for: X credits, the Part 1 to 3 work in `HANDOVER.md`, and Firebase (B1). |
> | Phases 6 to 8 | Not started. Phase 6 photos: interim placeholders first (see `HANDOVER.md`). |
>
> The work queued for the next session is in `HANDOVER.md` section 5, not here.

---

## Before Phase 0: what Bernardo does (the agent cannot)

| # | Task | When |
|---|---|---|
| B1 | Create a new **Firebase project** `starship-tracker-v2` (Google account). Enable Cloud Messaging + Firestore. Send the agent the web config (apiKey, projectId, appId, messagingSenderId) and the **VAPID key**. Create a **service account key** (JSON) | Before Phase 5 |
| B2 | Add repo secrets in GitHub (Settings → Secrets → Actions): `X_BEARER_TOKEN`, `XAI_API_KEY` (can be the same as v1), `FIREBASE_SERVICE_ACCOUNT` (the v2 JSON) | Before Phase 3 (X, xAI) and Phase 5 (Firebase) |
| B3 | Optional: create a free **GoatCounter** site and give the agent its code | Phase 8 |
| B4 | Decide on candidate accounts ENNEPS and _Testflight_ (`config/sources.json > candidates`) | Any time |
| B5 | Review the Flight 15 headline and story (section Phase 7) | Phase 7 |

---

## Phase 0: Repo, site and tests online

**Goal**: an empty v2 site is live at its own link; the rules and tests from the handover pack are in the repo and green in CI.

**Do**
1. Create the public repo `8costinha8/starship-tracker-v2`. Default branch `main`.
2. Copy the whole handover pack into the repo root as-is: `V2-GUIDE.md`, `BUILD-PLAN.md`, `package.json`, `config/`, `src/core/`, `tests/`, `test/`.
3. Add Vite + React (exact versions), scripts: `dev`, `build`, `test`. Base path `/starship-tracker-v2/`.
4. `src/app/main.jsx`: a dark page (theme colours from `config/theme.json`) saying "Starship Tracker v2 · coming soon".
5. `.github/workflows/deploy.yml`: on push to `main` → `npm ci` → `npm test` → `npm run build` → deploy to GitHub Pages (actions/upload-pages-artifact + actions/deploy-pages). Enable Pages "GitHub Actions" source.
6. Create the `data` branch (orphan) with `data/events.json = {"events":[]}`, `data/state.json = {}`, `data/pushes.json = {"pushes":[]}`, `data/review.json = {}`.
7. Check from a browser console that `fetch("https://raw.githubusercontent.com/8costinha8/starship-tracker-v2/data/data/events.json")` works from the Pages site (CORS). Report the result.

**Files**: `package.json`, `vite.config.js`, `index.html`, `src/app/main.jsx`, `.github/workflows/deploy.yml`.

**Done when**
- `https://8costinha8.github.io/starship-tracker-v2/` shows the dark "coming soon" page on Bernardo's phone.
- The Actions tab shows a green deploy with `npm test` passing **45 tests**.
- v1 still works at its own link (untouched).

**Do not**: touch v1's repo. Change anything in `src/core` or `config` yet.

---

## Phase 1: Own the rules (already written and tested)

**Goal**: the agent understands the core before building screens on it. No UI yet.

**Do**
1. Read `config/steps.json`, `config/places.json` and `src/core/*.mjs` (each file is short). Run `npm test` (45 passing).
2. The screen helpers are already there in `src/core/views.mjs`: `generalCards()`, `updatesFeed()`, `progressChip()`. Read them; screens in Phase 2 and 4 must use them rather than re-implementing rules.
3. Write `src/core/README.md` (max 40 lines): one line per exported function, what it returns, which screen uses it. This is for future sessions so nobody re-reads the code.
4. If anything in the core contradicts `V2-GUIDE.md`, report it instead of changing it.

**Done when**: `npm test` passes; `src/core/README.md` exists; report lists any contradictions found (or "none").

**Do not**: rename functions or config keys used by tests.

---

## Phase 2: Flight Log page (static data)

**Goal**: v2's first screen looks like v1's Flight Log, faster, with one template for all flights.

**Do**
1. Theme: CSS custom properties from `config/theme.json`; fonts with ONE `<link>` (Manrope + Space Grotesk); PWA basics (manifest, icons copied from v1, `viewport-fit=cover`, safe areas).
2. Header (menu button + two pills, swipe between pages; the Road page can be an empty placeholder).
3. Migrate the flight log: read v1's `FLIGHTS` array in v1 `app.js` (flights 1-15: `n, date, pad, block, booster, ship, outcome, headline, highlights, story, photo{thumb, narrative, gallery}`) into `content/flights/1.json … 15.json`. Copy the images from v1 `images/` (`f{n}-thumb.jpg`, `f{n}-a.jpg`, `f{n}-b.jpg`, `f15-story/*`) into `public/images/`.
4. Past flight card component: ONE template for every flight (collapsed + expanded, section 11.2 of the guide).
5. Upcoming card with a fixture (`src/app/fixtures/upcoming.json`): Flight 16, "NET 16 Dec", Starbase, Booster 23 / Ship 43, next line "→ Booster 23 · Static fire next", chip with 6 dots. Real data arrives in Phase 4.
6. Desktop ≥900 px: two columns (Road column can be empty).

**Files**: `index.html`, `src/app/**`, `content/flights/*.json`, `public/**`.

**Done when** (Bernardo on his phone, side by side with v1):
- The page appears in under ~2.5 s on mobile data (no in-browser Babel).
- Flights 1-15 all use the same card style (older ones may have fewer photos; that is fixed in Phase 7).
- Add to Home Screen works and the app opens full screen with the right icon.
- JS bundle under ~200 KB gzipped (report the number).

**Do not**: copy v1's `app.js` code. Rebuild the components small and clean using the theme tokens.

---

## Phase 3: The checker (no pushes yet)

**Goal**: real events flow into the `data` branch every 15 minutes, seeded with Flight 16/17 history.

**Do**
1. `src/checker/`: small files, one job each:
   - `x.mjs`: one search/recent call (guide 9.2), normalise posts to `{ id, url, handle, authorId, text (note_tweet if longer), createdAt, inReplyToUserId, media[], quoted }`.
   - `ai.mjs`: xAI call with `draftSchema()` + `draftPrompt()`, retries 2, credit-error detection, writes `data/ai-log.json`.
   - `ll2.mjs`, `news.mjs`: Launch Library (max every 15 min, cache in state) and Spaceflight News API (every 30 min).
   - `store.mjs`: read/write the `data` branch files; commit only if changed; pull --rebase + retry.
   - `run.mjs`: the run order in guide section 12. Call `applyPostMediaRule()` on each AI batch before merging. `SEEDING=1` disables pushes.
2. Seed assignments: B23 + S43 → Flight 16, B24 + S44 → Flight 17 (`type: assignment`, `detail.seeded: true`).
3. **Backfill** (one-off script `src/checker/backfill.mjs`, SEEDING=1): run v1's `data/review-sources.json` posts (Flight 16 history, ~218 posts from listed accounts) through filter → AI → resolve → guards → merge. Batches of 25.
4. Port v1's `checker-cadence.js` (5 vs 15 min) and `keeper.yml`. `checker.yml` with `concurrency`.
5. Daily dropped-posts check (guide 9.3) → `review.json > filterSuggestions`.
6. Health in `state.json`; admin alert hook (no-op until Phase 5).

**Done when**
- `data/events.json` on the `data` branch shows Flight 16/17 history. Spot check with Bernardo (current state, 14 Dec): B23 rolled to Pad 2 on 9 Dec and was back in Mega Bay 1 on 12 Dec; S43 had a single-engine and a six-engine static fire on 5 Dec (TWO events, and a weekly roundup never adds a third); B24 arrived in Florida on 12 Dec and is rolling to Gigabay, Florida (a separate place from the Starbase Gigabay).
- Running `trackerTile` on the data gives: B23 "Back in production" (Mega Bay 1), S43 "Back in production", B24 "On the move → Gigabay, Florida".
- The `data` branch gets a commit only when something changed (no commit on quiet runs).
- `review.json` is readable; report what landed in it.
- Report: X calls per run, AI calls per run, average posts per run, and the cost of the backfill.

**Do not**: send pushes. Commit to `main` from the checker.

**Status (14 Dec)**: built and live. Cadence approved by Bernardo (14 Dec): 15 min normally, 5 min from 24 h before launch to 2 h after liftoff and during holds; keeper cron `23 * * * *`; model grok-4.3 (`AI_MODEL` default in `config/checker.json`). Report real X and Grok costs from `data/usage.json` after three days.

---

## Phase 4: Road page, Updates page, live upcoming card

**Goal**: the screens Bernardo approved, on real data.

**Do**
1. App data loader: fetch `events.json` + `state.json` from the `data` branch (guide section 4), refresh every 2 minutes while open and on focus.
2. Road page (guide 11.3): flight switch, "Where they are now" tiles, "Last update Xh ago", one card per vehicle (next on top, newest first, colours, dots, Earlier updates, photos 16:9 cover), removed-vehicle pill, General card. Next flight open by default; later flights closed.
3. Upcoming card goes live: Launch Library line via `launchDateLine()`, `nextMove()` line, `progressChip()`.
4. Updates page `#/updates` with `updatesFeed()`.
5. Deep links: `#/road/16/B23`, `#/updates`.
6. **Upcoming card's Road pill expands in place, in v1's look (Bernardo, 14 Dec):** the down-arrow pill opens the quick overview (one row per key milestone: icon, name, status pill, one line). The Phase 2 stand-in in `src/app/fixtures/upcoming.json` is replaced: the overview, the pill's dots and count, and the Road page all read the SAME data (`progressChip()` and the Road page's record), so they cannot disagree. Each row is a category (Cryo tests, Raptor engines, Static fires, Pad activity, FAA licence, Launch date). **Tapping a category expands it in place to show its milestones** (one line each, per vehicle, with its date, e.g. 'Ship 43 · six-engine static fire · 5 Dec'), from the same record as the Road page. **Tapping a milestone opens the Road page scrolled to that vehicle's card, with that milestone highlighted** (deep link `#/road/16/S43?m=static_fire`) (Bernardo, 14 Dec). The Launch date row's pill shows the date itself (`launchDateRow()`: 'NET 20 Dec' until confirmed, then '20 Dec · 12:30 UK'), not a status word. Both collapsed Road pill looks (upcoming card and past cards) come from `config/theme.json > pills`.
7. **The archived Road is built automatically (Bernardo, 14 Dec):** from Flight 16 on, when a flight launches and its events move to `data/archive/flight-N.json`, a pure core function `archivedRoad(events)` builds the past card's Road pill (dots, "6 of 6 done") and its timeline boxes (vehicle, pill, two short lines, dates only from the record). The checker writes the result into `data/flights-auto.json` once, so the Flight Log needs no event history for old flights. Nothing is copied by hand from Flight 16 on. Flights 14 and 15 keep their hand-copied `road` block in `content/flights/N.json` (static, from v1); Flights 1-13 come from Phase 7 research. A hand-written `road` block is used only when there is no automatic one. Scenario first: a fixture Flight 16 event record gives the expected boxes, and a milestone with no record is left out, never guessed.

**Done when** (on Bernardo's phone):
- The Road page matches the approved mockup's structure: tracker tiles on top, a separate card per vehicle, next step on top as a dashed card, newest first.
- The upcoming card shows one next line (today: "Booster 23 · Static fire next" unless something changed).
- No hedge words anywhere. Dates show "NET 16 Dec" or "NET December", never "estimated".
- Opening `#/updates` shows the latest record entries grouped by day.
- The upcoming card's pill expands to the overview; its dots, count and rows match the Road page; tapping a category shows its milestones; tapping a milestone lands on that vehicle's card with the milestone highlighted.
- A fixture "launched" Flight 16 produces its past-card Road pill and boxes with no hand-written data.

**Do not**: show live-layer signals (moves, closures) as cards. They belong in tiles, General notices and pushes.

**Status (14 Dec)**: built (one push with the step 1 data fixes). Live data on the upcoming card, overview, Road page and Updates page; deep links with highlight; `archivedRoad` into `flights-auto.json` from Flight 16. Not built here: live countdown (precision is month today), Phase 5 pushes, Phase 6 photo logo badges.
**Clean-up (14 Dec, Bernardo: "Let's pause before phase 5 and do a clean-up pass, with no new features")**: v1-style overview rows, no AI wording on screen, data-rule fixes for every open ⚠ line, launch-date reading fix, backfill live-start fix. Waiting on Bernardo's decision for the Earlier updates drawers, the All updates page, the 'Pad activity' chip name and the two next-line rules. Phase 5 starts only once v2 looks at least as clean as v1.

---

## Phase 5: Pushes (shadow first, then live to Bernardo only)

**Goal**: the right pushes at the right time, proven before they reach a phone.

**Do**
1. Firebase web setup with the v2 project (B1). `public/firebase-messaging-sw.js` initialises Firebase and does NOT call `showNotification()`.
2. Notification card in the menu: on/off. iPhone in Safari → "Add to Home Screen first" instructions. Never ask on the first visit.
3. Subscribers saved as `subscribers/{token}` with `role: "admin"` for Bernardo (a hidden `?admin=1` switch sets it).
4. Checker: `pushDecision()` for every changed event; `recap()` each run.
5. **Shadow mode for 2-3 days**: write every decision into `data/pushes.json` with `sent: false`; send nothing. Bernardo compares with v1's pushes of the same days.
6. Then live: send to `role: "admin"` only. `PUBLIC_PUSHES` stays off.
7. Admin alerts: 3 failed runs in a row, xAI credit problems.

**Done when**
- Shadow log reviewed with Bernardo: no duplicates, nothing important missing, levels look right.
- Live: Bernardo gets pushes on his iPhone (Home Screen app) once each, deep links open the right card, and the 08:45 recap arrives after a night with activity (and not after a quiet one).

**Do not**: send anything to non-admin subscribers. Reuse v1's Firebase project.

---

## Phase 6: Photos, credit and the review page

**Goal**: the best photo on every card, correct credit, no photo rather than a bad one, and a place for Bernardo to fix the rest.

**Do**
1. Photos on cards via `event.photo` (`choosePhoto()`): only SpaceX and rank-2 photographers appear automatically. Cards without a photo keep the same layout with no empty box.
2. "View on X" links to the credited original; the source appears as a small **logo badge** on the photo (bottom right, like v1), never as a name in text. Logos live in `public/images/logos/<handle>.png`.
3. "Needs fill": if a photo cannot fill 16:9 without cutting off the vehicle, flag it in `photoReview` (reason `needs fill`) instead of padding it with flat bars.
4. Review page (menu, `?admin=1`): lists `review.json` sections. `photoReview` (from `photoReviewItem()`) shows each waiting card with its rank 3-4 candidates: Bernardo taps one, or pastes a link. Hand picks are saved in `content/photo-picks.json` on `main` (eventId → url, credit, pickedAt); the checker applies them as `photoLock`. Only a SpaceX photo posted after `pickedAt` can replace a pick.
5. Small dot on the menu button while `photoReview` is not empty.
6. Conflicts and unnamed events visible on the review page.

**Done when**
- No livestream still or relay photo appears on any card unless Bernardo picked it.
- A card that only had a stream still gets RGV's / NSF's / SpaceX's photo automatically once they post, and leaves the review list.
- A hand pick survives later posts from every source except SpaceX; a SpaceX photo posted after the pick replaces it.

---

## Phase 7: Flight log content (consistency)

**Goal**: every past flight looks as good as Flight 15.

**Do**
1. For flights 1-14, fill `content/flights/N.json`: headline (short, one idea), story (2-4 sentences, plain words), 4-10 gallery photos in story order, highlights link. Prefer SpaceX's own photos (check the licence; credit SpaceX).
2. Flight 15: rewrite with Bernardo. Facts to reflect: Ship 42 was the first Starship upper stage caught by the tower after an orbital flight; Booster 22 did not return to the tower (a low-fuel alarm cut its boostback short). Do not claim how the booster ended unless Bernardo confirms the source.
3. Bernardo approves each flight's text before it ships.
4. **Every past flight looks like Flight 15** (Bernardo, 14 Dec): a full moving gallery, highlights, and the Road pill with its timeline boxes. Photos that need fill and missing highlights are fixed here, not before.
5. **Flights 1 to 13 need their Road data researched from trusted sources** (SpaceX, FAA and the other trusted accounts in `config/sources.json`). Only include dates you can confirm, and leave a box out rather than guess. Early flights that don't fit the six milestones just show the ones that apply (the pill's "N of N done" counts only the boxes shown). **Required step, not optional (Bernardo, 14 Dec): every researched date goes to Bernardo first.** For each flight, send him the list (box, date, source link) and wait for his yes on that flight before anything ships. Nothing researched is pushed or shown in the app without it.

**Done when**: Bernardo scrolls the whole log and every card has the same structure and quality: gallery, highlights, and a Road pill with only confirmed boxes. Every researched box that ships has Bernardo's yes logged (his words and the date).

**Do not**: ship any researched date before Bernardo has approved that flight's list.

---

## Phase 8: Ready for people

**Do**: GoatCounter (B3) with `?ref=` support; Open Graph tags for the v2 URL; performance check (first render, bundle size); accessibility pass (44 px taps, 11 px minimum, contrast, reduced motion); desktop two-column polish; "Big only / Everything" push choice (hidden until `PUBLIC_PUSHES`).

**Then**: run v1 and v2 side by side through at least one launch. Bernardo decides the switch-over (for example: v1's page redirects to v2, v1's subscribers are invited to re-subscribe on v2). Nothing about v1 changes without his explicit go.

---

## Report format (send this at the end of every phase)

```
PHASE N DONE: <one-line summary>
Link: https://8costinha8.github.io/starship-tracker-v2/<page>
Check on your phone:
  1. ...
  2. ...
Tests: <count> passing (<new> new)
Numbers: <bundle size / calls per run / cost, when relevant>
Decisions I need from you: <none | 1-3 short questions>
Next: Phase N+1 (<name>). Reply "go" to start.
```

- 14 Dec 2026: one-home-per-fact pass (Bernardo's five points + decide answers A no, B yes, C v1 name, D yes, E 'Closures for a launch on {date}'). Phase 5 waits for Bernardo's confirmation.

- 14 Dec b38: date row/chip, launch-date history, Road label/count tidy, Raptors glow, S45 merge, pad row now, arrival reader. richWording held (off).
- 14 Dec b38b: reposts/quotes/replies, N updates, building names, launch prep, engines by roll-out, bay stacking = location, ended test rounds, stored versions, rich wording on.
- 14 Dec b39: NET/Confirmed pill, date-only headline, final roll-out rule, Pad activity + General Pad row, journeys, yellow next lines, site from Launch Library, whole story in open pills.
- 14 Dec b40: keep known values, v1 records + photo lookup in the backfill, photo badge/needs fill, renumbering repeats, newest-first pill groups, pad activity rules, by-dates, siteName, journey stages.
- 14 Dec b41: next step by post time, one card per category, date dot status, site-only pill pad activity, pad task patterns, named-day launch dates, Road site line, tile site names, calmer launch date style; plus b40b (newest-first photo lookup, barge name, ended tests count, earlier-update link under its text).
- 14 Dec b42: data rollback to d996f7a; stored AI answers reused, rules-version gate with before/after list.
