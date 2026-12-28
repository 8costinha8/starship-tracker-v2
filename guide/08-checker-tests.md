# 8. The checker and tests

## The checker (GitHub Actions)

- `checker.yml` runs `node src/checker/run.mjs`. `concurrency: { group: checker, cancel-in-progress: false }`.
- `keeper.yml`: GitHub's own cron is often late or skipped, so the keeper is one long job that dispatches a checker tick on every 5-minute slot and re-dispatches itself; the hourly cron is only a revival fallback. On 18 Dec every gap was 5.0 min and runs took 19 s median, so no other trigger is needed.
- **Cadence** (`src/core/cadence.mjs`, numbers in `config/checker.json > cadence`) decides which ticks run: every 15 min; every 5 min from 24 h before the target launch, and after liftoff until both stages have a result (max 48 h), or while a hold is active.
- **Launch-night 1-minute windows** (`cadence.fast`, `fastWindows`): written to `data/fast.json` and read each minute by `keeper.yml`. Timings come from Launch Library's detailed record. For Flight 16: liftoff, the ship's deorbit burn and the catch. Each window stays open until its result.
- **No one-off cron lines.** Cron has no year field: v1's "14 Nov" Flight 15 alerts would fire again every 14 November. Timed things (recap, launch windows) are decided in code from `now`.
- **Steps per run** (`run.mjs`): load state → Launch Library live status (liftoff) → fetch (X since_ids; Launch Library if due; news API if 30 min passed) → filter → stored answers / AI → resolve → guards → merge → push and deliver → archive flights whose mission ended (booster and ship both have a done landing, then `archiveAfterHours`; or `cadence.untilHomeMaxHours` after liftoff; PR 22) → flight photo story (own try/catch: a failure is only a note, so it never stops the windows, pushes or commit) → write files → commit to `data` **only if any file changed** (`git pull --rebase` + retry up to 3 times).
- Files in `src/checker/`: `run.mjs`, `x.mjs`, `ai.mjs`, `answers.mjs`, `feeds.mjs` (Launch Library + news), `pipeline.mjs`, `dropped.mjs`, `archive.mjs`, `story.mjs`, `store.mjs`, `usage.mjs`, `alert.mjs`, `deliver.mjs`, `firebase.mjs`, `backfill.mjs`, `test-push.mjs`.
- **Quiet runs commit nothing**: their run time and usage row wait in the Actions cache and are written with the next real change, or after an hour at most. A run that fails keeps its since_ids, so the same posts are read again.
- Secrets: `X_BEARER_TOKEN`, `XAI_API_KEY`, `FIREBASE_SERVICE_ACCOUNT`, `NOTION_FEED_TOKEN` (optional, only for the Map feed). Never print them. Never put them in files.
- Health: `state.health` = last run, last success, failures in a row, posts read, drafts, rejects. 3 failures in a row → one admin push "Checker failing: <reason>". X returns HTTP 402 "credits depleted" when Bernardo's X credits run out; only he can top up.
- **Map feed** (`src/checker/map-feed.mjs`, `checker.json > mapFeed`): the step after Run in `checker.yml`. After every real check, also a quiet one, it writes the Tracker's numbers to one line of Bernardo's "Map feed" list in Notion, which his Map reads. No secret `NOTION_FEED_TOKEN`: nothing is sent. `continue-on-error`, so a Notion fault never marks a check as failed.
- **Watchdog** (`watchdog.yml`, `src/checker/watchdog.mjs`, `checker.json > watchdog`): its own loop, apart from the checker and the keeper. Every 2 minutes it looks up the last good Checker run; after 20 minutes without one (10 in a launch-night window) it sends one push, "Checker stopped", and one when checks are back. It catches a crash at start (22 Dec), a dead keeper and a stuck queue. It does not catch GitHub Actions itself being down, because it runs there too. A fault the checker told itself (X credits) is not told twice.
- **`npm run status`** (`src/status.mjs`) answers "is the checker working?" in five lines: health, today's X and AI calls, the next launch. Use it instead of reading workflow logs.
- Manual runs: Actions → Checker → Run workflow (`mode: backfill` or `force`). Seeding mode (`SEEDING=1`) processes posts without sending any push.

## Backfill (rebuild)

`mode=backfill` rebuilds the history from scratch (seeds kept), so a re-run never doubles it. It reads v1's review-sources posts, v1's `vehicles.json` and `road.json` posts that review-sources lacks, `data/posts.json`, and X recent search from `state.liveSince` (when live checking began, at most 7 days; found from the usage log if state has none). One copy per post, through the same rules as live posts, using stored AI answers. Stale events never push, so backfills are silent.

## Tests

- `npm test` runs `test/*.test.mjs` with fake APIs, no network (183 passing on 18 Dec). `tests/scenarios.json` holds the scenarios: real situations with the expected result (tracker phrases, cards, next line, merges, photos, credits, filter, pushes, recap, dates, guards, fleet, live alerts).
- Config tests: no banned words, every wording key present, every place exists, the AI schema only offers ids that exist, no AI text on screen.
- To add a test: add a scenario to the JSON. Only add a new runner `fn` when a new kind of check is needed. Every bug fix starts with a failing scenario, named by behaviour.
- CI: `deploy.yml` runs `npm test` before building; a failing test blocks the deploy. Checker runs do not run the tests, so slow tests never delay an alert.
- When you change a rule, the scenarios tell you what else changed. If a scenario breaks and the new behaviour is what Bernardo wants, update the scenario's expected result and say so in your report.
- **Notifications rehearsal** (22 Dec): `node scripts/rehearse.mjs --from 2026-12-18T14:00 --to 2026-12-22T20:30` plays that stretch of real posts, AI readings, run times and Launch Library answers (all from the data branch's history) through today's checker and lists every push it would send. Free, nothing is sent, about 40 s for four days. `--fixture <file>` saves a small copy as a test.
- **The Flight 16 week** (`test/flight16-week.test.mjs`, 5 s): its 28 pushes, in order. The rules of that week gave 42. Run the rehearsal after any change to reading, merging or pushes, and explain every line that differs.
- **Flight replay** (18 Dec): Flight 15's launch-night posts were replayed through `runChecker` every 5 min with fake X, Launch Library and AI to check alert timing. What it found became scenarios; the replay script itself is not in the repo (results in `HANDOVER.md` section 5).
