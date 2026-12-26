# HANDOVER: Starship Tracker v2 (18 Dec 2026)

This file brings a new coding agent (Claude) up to speed. Read it once fully, then use it as a reference. `CLAUDE.md` holds the day-to-day working rules.

Sections 4 and 5 are the living part: update them at the end of every session. The Notion **Start here** page holds the short version for Bernardo and the decisions waiting for him.

---

## 1. The project in one minute

- **What it is:** a free mobile web app that tracks SpaceX's Starship programme: where every booster and ship is, what's next for each, the next launch date, and the story of every past flight. It updates itself from trusted X accounts and Launch Library, and (from Phase 5) sends push notifications.
- **v1** (https://8costinha8.github.io/starship-tracker/, repo `8costinha8/starship-tracker`) is live with real users and still sends pushes. It is **frozen: never change it**. It is the design reference and a data source for history.
- **v2** (https://8costinha8.github.io/starship-tracker-v2/, repo `8costinha8/starship-tracker-v2`, public) is a rebuild of the engine behind the same look. It started because v1's pipeline had become a single 494 KB file of patches. No users have it yet, and it sends no pushes.
- **Stack:**
  - Vite and React on GitHub Pages.
  - The checker is a Node script in GitHub Actions, running every 15 minutes, and every 5 minutes around launches.
  - Data is plain JSON on the `data` branch, which the app reads from raw.githubusercontent.com.
  - The rules are pure functions in `src/core`, driven by `config/*.json`.
  - The app's reading AI is **Grok via the xAI API** (`grok-4.3`). That is separate from you, the coding agent.

## 2. People and tools

- **Bernardo:** the owner. He decides everything visible. See `CLAUDE.md` for how he likes to work.
- **Scripto:** the previous coding agent, a Grok bot. It built Phases 0 to 4 on 14 Dec. It is being retired from this repo, and from now on **you are the only agent pushing to it**.
- **Other Grok bots** (Tusk, Cypher, Sasha, DaVinci, Scribe) belong to Bernardo's wider setup. None of them work on this repo, so ignore any mention of them.

## 3. How we got here

- **9 to 13 Dec:** design sessions with Bernardo, then a handover pack: the guide, the build plan, config, a tested core of 45 tests and the scenarios.
- **14 Dec:** Phases 0 to 4 were built in one day, followed by about eight fix batches (b38 to b42) after Bernardo reviewed the live app. Most of the product decisions in section 7 were made that day. By the evening Bernardo was happy with the screens. The last commit is `1860504` (b42: stored AI answers).
- **15 to 18 Dec:** no code changes. Three tasks were written for Scripto but never done; they are now yours (section 5).

## 4. Current state (18 Dec, 20:30 UK)

- 26 Dec: a watchdog tells Bernardo's phone when no check has finished for 20 minutes (10 in a launch-night window), and once more when checks are back (PR 122, Bernardo's card; guide 08). Off switch `checker.json > watchdog.enabled`. It runs on GitHub, so it can't see GitHub itself being down.
- 25 Dec: Launch Library launches without "Flight N" in the name (after Flight 17 the list has only "SpaceX HLS LEO Demo", "Superbird-9" and "Starlab") are no longer dropped. One becomes Flight N only with proof, otherwise it stays unnumbered: no date, guard, windows or alert (`steps.json > flightMatch`, guide 05). Today nothing changes on screen: Flight 17 has its number and the others are too far off to match. First real test: Flight 18.
- 25 Dec: Booster 24 showed at "Mega Bay 1, since 24 Dec" (Texas) while it was in the Florida Gigabay. A Blobifie reply had quoted a post from 24 Nov, read as a new arrival. Now an old arrival quoted again is not news, and a jump between Texas and Florida needs a trip on record or a trusted account (guide 04 > Places). The stored record was corrected with `scripts/fold-quoted-arrivals.mjs` on 26 Dec (data commit 7e770b6).
- 25 Dec, overnight: posts looking back at flown flights no longer push, and "B18 flight 2" is no longer read as Starship Flight 2 (`steps.json > flownFlights`, `core/flown.mjs`, guide 06). Replaying every stored post since 14 Dec gave the same alerts and records as before. A late static fire video is held back only when the post names the flown flight; one naming no flight can still push. Off switch `flownFlights.enabled`.
- 25 Dec: three mix-ups after Ship 43's catch, from the Flight 16 scorecard. "Ship due to head back to the barn" went to Ship 44, "being lowered on Pad 2" was told as a trip there, and "Ship 43-2" became a new ship. Cause of the first two: Flight 16 was archived 2 h after the catch, so the app forgot Ship 43 was on the pad (now `filedLandings`, guide 05). A nameless plan now also alerts once a post names the vehicle. Replayed from the real posts: `test/after-ship-catch.test.mjs`. Not changed: the wrong records already stored (ev_2wkjxi, ev_1v57xay, ev_8qvohq).
- 25 Dec: both Flight 16 catches pushed twice (again on 23 Dec, 16:40 and 16:55 UK), because SpaceX's catch videos came after the flight was archived (22 Dec, 21:55 UK) and the 12-hour repeat rule had run out. A landing now pushes once per vehicle and flight, whenever a post comes (`steps.json > pushDedupe.groups.landing`, guide 06). Not changed: the two late landings are still on the live record (ev_19m6zxz, ev_14ryvir), and old flight-prep posts (a late static fire video) can still count as new after an archive.
- 23 Dec: past Road cards built automatically (Flight 16 on) show the pad as one Full stack box, like Flight 15's, not one box per vehicle (PR 115, Bernardo's card). No stacking post: "Stacked by" the liftoff day. The checker rebuilt Flight 16's filed card once from its archive.
- 23 Dec: the app is now called "Starship Tracker" everywhere users see its name: browser tab, install name and Home Screen label (PR 114, Bernardo's card: full name under the icon, even if iPhone cuts it). Repo name, web address and the "Version 2" menu line are unchanged. An iPhone icon added earlier keeps the old name until it is added again, which also needs a new alert sign-up.
- 22 Dec, 20:00 UK: the ship catch pushed a second time as "Caught by the tower". SpaceX's "Mechazilla catches Starship!" names no vehicle, so it became a second landing. A nameless landing post now joins the landing on record within `steps.json > merge.unnamedLandingHours` (0.5), or is rejected to the review list (PR 112). The duplicate record (ev_tjog4l) is folded into Ship 43's catch (ev_5ig0r6).
- 22 Dec, evening: "Ship 43 is coming home" went out at 17:50 UK on SpaceX's "go for return", an hour before the burn. Bernardo wants only timed pushes and the result for the ship's return: 5 minutes before the burn, 10 before the catch (`checker.json > pushes.reminders`), then the result. The post-triggered push is gone, and the record says coming home only once a post says the burn is done (`words.json > readers.deorbitBurn`). No timeline on Launch Library means no reminders.
- **Reminder before the ship's catch (22 Dec, PR 109, Bernardo's card: wording A).** Ten minutes before the planned catch: "Ship 43 catch at about 19:46 UK. Watch live". From Launch Library's mission timeline, corrected by a clock time in X posts; guide 06 > Flight reminders. Off switch `checker.json > pushes.reminders.enabled`. First real test: the next flight with a ship return.
- 22 Dec, 19:46 UK: Ship 43 caught; the push went out once, 30 s after the first post. "Coming home" had gone out at 17:50 on SpaceX's "go for return", an hour before the burn (own threads: its timing, and a reminder before the catch). The pill fell to 4 of 5 when the flown B23 left the pad: the pad dot now stays full for a vehicle that has flown.
- 22 Dec: alert accuracy, from the first weekly check (Notion > Weekly check). Eight wrong pushes of 18 to 22 Dec came from six causes: a guessed pad, an old plan quoted again, a typo for a ship that flew long ago, a hold sent with its scrub, closures "lifted" after liftoff, and a Texas time read as UTC. Rules: `steps.json > staleNews`, `words.json > readers.localTime`, `src/core/localtime.mjs`. Replaying every stored post since 17 Dec in order changed only wrong or repeated pushes.
- 22 Dec, 08:05 UK: false "Ship 43 is coming home" push, 11 h early. A repost quoting SpaceX's "on track for a return to Starbase tomorrow" was read as the landing under way, which also used up the evening's push and closed the deorbit checks. Now rejected until `steps.json > liveFlight.comingHomeEarlyMinutes` (120) before the deorbit burn on Launch Library's timeline. The record (ev_5ig0r6) and its push entry were reset at 12:05 UK (457abe4, Bernardo's card). PR 107 itself crashed every checker run from 12:05 UK until its fix (a const below `main()`); `test/run-script.test.mjs` now starts the checker as GitHub does. Also 22 Dec: S44's false roll-out (ev_1nb1ofs) corrected (f728a01).
- 21 Dec, 22:31 UK, mid-flight: the T+ clock vanished, the date went back to "NET 21 Dec" and the pill to 4 of 5, because Launch Library moved from In Flight to Deployed, a status the app did not know. Added to all four liftoff lists; `test/after-liftoff.test.mjs` checks every Launch Library status is in them. Same PR: a post naming its flight never lands on another flight's vehicle (S44 showed "In flight"), and a later catch post joins the catch on record (B23's showed twice). Both wrong records were corrected in the data (55483de, Bernardo's card).
- 21 Dec, after the catch (Bernardo's card): Flight 16 lifted off about 21:14 UK and Booster 23 was caught about 21:21; one push each. The 1-minute checks now end only on a trusted result, `launchNight` also covers the ship's return on 22 Dec, and the two false cryo records (S43, B23) were removed from the data. Still open: launch-day frost posts are still read as a cryo test (no push, but they'd show in the app).
- 21 Dec: false "Ship 43 is in a cryo test" push at 20:50 UK (frost from the launch-day propellant load). Added `steps.json > launchNight` (only launch news pushes from T-3 h to T+2 h, scrubs and holds need trust) and `liveFlight.earlyMinutes` went from 20 to 1.
- 21 Dec: false "Flight 16 scrubbed" push at 20:15 UK. An NSF "60 minutes to launch" post (read correctly as go) was merged into the 20 Dec scrub, whose retry time was an hour away. Fixed with `steps.json > merge.sameDetail` (launch_status must have the same state). Data repaired by hand (384bd53): the scrub is back to 20 Dec, the go is its own event, the push entry is removed.
- 19 Dec: PR 17 merged and live: booster Pad activity uses the vehicle's SpaceX roll-out photo (B24 now), new booster-on-pad fallback photo. B23's SpaceX post ("Super Heavy moved to the pad", no number) is not tied to B23 by the checker; a reading fix after Flight 16.

**Working**
- The Flight Log, with the upcoming Flight 16 card, the Road pill and past flights 1 to 15 copied from v1.
- The Road page for Flights 16 and 17, the Updates page, and the General card with Launch date, FAA licence, Airspace and Pad activity rows.
- The data is stable: AI answers are stored per post, and two refreshes in a row give identical output.
- 183 tests are passing (`npm test`, checked 18 Dec).
- `npm run status` shows the checker's health, today's X and AI calls and the next launch in five lines (added 18 Dec). The 14:00 run on 18 Dec succeeded after the X top-up.
- Ways of working to save Claude usage (short threads, model per task) are in `CLAUDE.md`.
- **Live flight alerts (18 Dec, PR 7, merged).** Built from a review of v1's Flight 15 push log, not copied. Liftoff comes from Launch Library's In Flight status (`core/live.mjs`, merged before X is read, so it still goes out if X or the AI fails), once per flight (`steps.json > launch.pushOncePerFlight`). Each stage's result (landing done) pushes once, only when SpaceX/FAA/Elon or two core trackers agree (`steps.json > pushTrust`); a later SpaceX/FAA/Elon post with a different result sends one "Correction" push. The ship gets one heads-up when its deorbit burn is reported ("Ship 43 is coming home. Watch live"); the booster's is silent. Flight phases (hot staging, orbit) no longer push. After liftoff the checker stays on 5 minutes until both stages have a result, max 48 h (`checker.json > cadence.untilHomeMaxHours`), and reads Launch Library every run then (`ll2LaunchMinutes`). Bernardo chose all three on 18 Dec: 5 min until home, deorbit heads-up, no separate "Flight complete" push. A splashdown with no place named now says "Splashed down" instead of being dropped as a broken sentence.

- **Flight photo story (19 Dec, Bernardo's card yes to push straight live).** Eight slots per flown flight (Rollout to Landing) in the existing photo carousel: only on the flight's log card (Bernardo, 19 Dec: never on the upcoming card); photos are collected from liftoff. Only new X photos from ranked sources, lowest rank wins, empty dashed box otherwise. No extra X reads (uses media already returned). New AI phase `ascent` (shows "Climbing after liftoff" on the flight record). Checker step in its own try/catch after the main run. Off switch: `config/cards.json > flightStory.enabled: false`. Rules in `guide/07-screens.md`. After Flight 16, check its log card appears by itself about 2 h after the catch, with the strip.
- **Mission end (19 Dec, PR 22 and 23, Bernardo's cards).** A flight is archived 2 h after the booster and the ship both have a result (or 48 h after liftoff), so the ship's heads-up and catch still push (Flight 15 replay: before, both were blocked by a 2-hour archive). Then the log card builds itself from the record (`cards.json > autoLog`, guide 07) and the upcoming card moves to the next flight at once, so `content/flights/16.json` is no longer needed. Off switch `autoLog.enabled: false`.
- **Docs (18 Dec):** the technical guide is split into `guide/` by topic and brought up to date (section 6).
- **Duplicate pushes fixed (19 Dec, Bernardo asked to push straight away).** Ship 43's roll to Pad 2 pushed three times overnight (a `move` event, then the `to_pad` step, then the arrival 90 min later) and the 08:45 recap repeated all three; the recap was also not logged. Now one push per piece of news across events and sources (`steps.json > pushDedupe`, guide 06), the recap lists each piece once and is logged in `pushes.json`. The Flight 15 launch night replay is now a permanent test (`test/replay.test.mjs`): liftoff, booster result, ship heads-up and catch, once each.

- **Stuck flight fix (19 Dec, PR 36, Bernardo's card: merge now).** If a post reported liftoff as "happening" before Launch Library, the launch never became done, so no archive, log card or photo story. Launch Library's In Flight now raises it to done (`core/live.mjs`). The Flight 15 replay also checks Flight 16 is archived 2 h after the catch. Gap 2 (upcoming card during flight) is fixed by PR 45; gap 3 (flight phases merging) is still open, for after Flight 16.

- **T+ timer from liftoff (19 Dec, PR 45, Bernardo's card: merge now, verified live with a mock In Flight state).** From liftoff the upcoming card's chip counts up T+ from the liftoff time (Launch Library's net once In Flight, else the launch on record; `dates.mjs > liftoffTime`, `steps.json > dates.chip.elapsedStates`). Liftoff statuses count as a confirmed date, so the Date row shows the liftoff time and the date dot stays full. Road tiles say "In flight · since …" from liftoff until landing. This closes gap 2 of the flight journey page. On launch night, check the chip flips to T+ within a minute of Launch Library's In Flight.

- **Earlier updates timeline (19 Dec, PR 58, Bernardo asked to build and push, verified live).** Every Earlier updates drawer is a compact timeline: date over UK time on the left, a dot on a line, the sentence, an arrow at the right edge; no boxes or row lines; the whole row opens its post. Time only for hour/minute precision (history items now carry `at` and `prec`; launch date rows use the post time). Rows ~43 px instead of ~95. Prototypes in /mnt/project-files/earlier-updates/.
- **Slim cards without photos (19 Dec, PR 59, Bernardo asked, verified live).** The standard card layout from now on: chip top left; post date or "Earlier updates ⌄" top right (under the text only if a card has both); the sentence below, 4 px in from the pill edge; a plain arrow at the right edge instead of "View on X"; the list opens below. Photo-less cards are 83 px instead of 130 (`.post-slim` in road.css). Airspace now uses Raptor silver and always glows (`cardGlow` in config/steps.json), so yellow only means next. Prototypes in /mnt/project-files/slim-cards/.
- **Airspace glows only once closures are posted (19 Dec, PR 63, Bernardo's card: merge now).** PR 59's `cardGlow` made Airspace always glow, so Flight 17 glowed on "No closures posted yet". Now every General card glows only once its news is in (`confirmed` from `generalCards`: date confirmed, licence granted, notice posted); `cardGlow` removed.

- **Launch dates said about another rocket never count (19 Dec, PR 60, Bernardo's card: merge and correct now, verified live).** An NSF post about New Glenn ("delayed to NET February 10 ... Starship Flight 16 remains targeted for December 20") showed as Flight 16 "Moved to NET 10 Feb". The day reader now skips a sentence naming another rocket (`words.json > readers.launchDate.otherRockets`) unless it names Starship or a flight number, and "NG-4.1" no longer splits a sentence. The stored row was corrected with `scripts/reread-launch-days.mjs` (re-reads stored launch date sources from stored text; dry run first, then `--apply`); 1 of 827 posts changed.
- **Every page opens folded (19 Dec, PR 64 and 66, Bernardo asked, verified in phone and desktop browsers).** Phone: once Road covers the log, the log's open flight card, Road pill and drawers fold; leaving Road folds its tiles, sections and Earlier updates and returns to the first flight tab. Switching flight tab or going between Road and All updates folds everything. Desktop: the log folds whenever you go to the Road column. Milestone links still open and highlight their card (`foldLog` in App.jsx, `fold` in RoadPage.jsx).

- **Liftoff first (20 Dec, Bernardo: test and merge).** Launch Library's Liftoff push is now sent and saved before X and the AI are read (`deliverEarly` in `src/checker/deliver.mjs`), so a slow or stuck X or Grok can't delay it, and a run that later fails never sends it twice. Off switch `checker.json > pushes.earlyLiftoff: false`. Stage results still need X posts, so they go out at the end of the run as before. Same day's launch-day audit: X credits are the top risk (only Bernardo sees the balance); after Flight 16, fix 3 reading slips: a Florida "Ship 24" post pushed 3 times, "January" read as "1 Jan", 4 stacking pushes for one stack.

- **Flight 16 scrubbed 20 Dec; new try 21 Dec 21:00 UK. Second false liftoff fixed (21 Dec, PR 76 and 80, Bernardo: fix everything before the launch).** At 20:01 UK a Flight2Starship "T-1 hour 10 minutes" post naming S43/B23 but no flight number pushed "Liftoff!"; PR 74's guard needed a flight number. That false liftoff let a Blobifie joke ("B23 ... chunks of metal rain") in as B23 lost, and it blocked tonight's Liftoff push (once per flight) and anchored the 1-minute windows to 20 Dec. PR 76: the early-liftoff guard also covers drafts with no flight. PR 80: a flight phase for the next flight is rejected before liftoff, as landings were. Data branch 8e6b3a5: the two launch events back to planned, the false push removed, the two joke events removed. Checked on the next live run: windows 21 Dec 20:55-21:36, 22 Dec 18:30-19:05 and 19:22-20:32 UTC. Report: https://claude.ai/artifact/UPZHhCDKgfQ1VLpzfNPq9s. Scrub pushes, raw ids and wording: PR 77-79 (own threads).

- **App shows new data within a minute (21 Dec, PR 90, Bernardo's card: merge before the launch, verified live).** raw.githubusercontent.com caches branch files for 5 minutes and ignores `?t=`, so the app could trail a push by up to 7 minutes. The app now asks `api.github.com` for the data branch's newest commit (ETag, 304 is free) and reads the files at that commit, every minute and on return to the front; falls back to the branch URL (`src/app/head.mjs`, `config/app.json > data.headUrl`). Measured: post to push median 2.3 min (worst 9). Findings and ranked fixes: https://claude.ai/artifact/5sqmmwwkhpiN6pXNNsTEJS.
- **Watch live button (21 Dec, PR 92, Bernardo's card: merge now, verified live).** v2 never had v1's button, so it was missing at T-50 on 20 Dec. Now top right of the upcoming card: red from 2 h before T-0, opening this flight's stream from Launch Library (`vid_urls`): NSF until SpaceX's own is live (20 Dec: NSF 17:04 UTC, SpaceX only 20:28), then SpaceX's; scrubbed-day streams ignored; fallback x.com/SpaceX. Phone reads Launch Library every 5 min while red (guide 07). At 14:20 UK Launch Library listed only 20 Dec streams, so it falls back until tonight's are added.

- **Tiles follow the flight (21 Dec, Bernardo asked).** After the catch, Booster 23's Road tile still said "Pad 2 · since 21 Dec". From liftoff a tile now says just "In flight", then just the landing result ("Caught by the tower"); parked vehicles keep "place · since" (`tileLine` in `core/tracker.mjs`, guide 04). Known: a landed vehicle keeps that line until its flight is archived, even if it is rolled away first.

- **Pad activity ends as the full stack (21 Dec, Bernardo asked to push).** "Tank farm work at Pad 2" (a launch-day post) had replaced the full stack as headline and photo, and "chopsticks in launch position" posts were read as chopstick tests. Now the stacked ship stays the headline with the full-stack photo (`cards.json > general.finalStack`), only pad work on `steps.json > pad_work.cardTasks` shows, a chopstick test needs the post to say test (`wordsRequired`), and different tasks never merge (`differentTasksApart`). Guide 05 and 07. Stored records are corrected with `scripts/reread-pad-tasks.mjs` (9 events corrected 21 Dec 22:35 UK on Bernardo's yes, data commit 42593ae). Follow-up the same evening, on his feedback: the final title is "Starship fully stacked on Pad 2" (card and pill), and named pad work is back under earlier updates. The ship's own stacking keeps its row there (PR 98, 99, 102).

- **Mission goal on the upcoming card (21 Dec, Bernardo picked "How it unfolds": push and merge).** A short story replaces "Nth test flight of…", worked out on every refresh from Launch Library's current mission description, so it changes with the plan and after each landing; no sentence when the plan is unknown (`core/mission.mjs`, `cards.json > mission`, off switch `enabled: false`, guide 07). Known: SpaceX posts about the plan are not read for it, so it follows Launch Library's timing; a new kind of goal needs a new story in config. Prototypes: project files `mission-goal/`.
- **Satellites in the mission story (22 Dec, Bernardo picked "One more sentence").** Between the booster catch and the ship's landing the upcoming card adds "All 24 satellites are in orbit." once Launch Library says Deployed or Success; the number comes from its mission description, and without one the sentence is left out (`cards.json > mission.deployedStatuses`, guide 07). No push, no Road card.

**Broken or not right**
1. ~~The checker was blind from 17 Dec 22:30.~~ **Fixed 18 Dec:** Bernardo topped up X credits; the 14:00 run read the 148 missed posts and merged 42 events. Alerts still don't reach him until Phase 5. X returns HTTP 402 "credits depleted", and v1 is hit the same way because the credit balance is shared across Bernardo's X account. Only Bernardo can fix this by topping up. The v2 health alert is recorded with `sent: false`, because alerts only go out from Phase 5, so nobody was told. **Flight 16 is NET 20 Dec, 21:00 UTC** (Launch Library status Go as of 18 Dec), so this matters now.
2. ~~The countdown rule is too strict.~~ **Fixed 18 Dec (PR #1):** the chip counts down on Go or TBC at hour precision or better within 7 days; Confirmed still needs Go. **18 Dec follow-up:** PR #1 only changed the rule; the chip still printed the date. The chip now shows the ticking countdown (`countdownChip`, tags in `steps.json > dates.chip.countdownTags`).
3. ~~Photos on Road cards are not reliable.~~ **Photo rules PR 1 merged 19 Dec (PR 15, Bernardo's card yes), verified live:** every Road card starts from its category's standard photo (`config/cards.json`), only SpaceX photos replace it for now, categories with no standard photo show "{label} photo to come", moves have no photo, Raptor/Stacking/Launch and Landing left the vehicle cards and Stacking joined the General card. Rules in `guide/07-screens.md` (Card photos). Raptor is still a dot on the Road pill (left for the next batch, changes the "N of 6" count).
4. Some small wording issues (Part 3).
6. **Standard photo dot (19 Dec, PR 27, Bernardo's card yes, verified live).** The dot on a standard photo shows who took it, and tapping it opens the card's own milestone post (same as View on X); a real photo's dot opens its own post. The booster-on-pad standard has no known photographer, so no dot; ship cryo is v1's clean NSF still (`s44-cryo-nsf-grok-fill.jpg`).
7. **General card: one Pad activity card on top (19 Dec, PR 29, Bernardo's yes, verified live).** Pad activity is the first General row and the only pad card: Stacking folds into it, the newest is the headline, the rest earlier updates (`cards.json > general`, guide 07).
5. **Confirmed date still said NET (18 Dec, PR 9, merged, verified live).** `launchDateLine` now uses `dates.overviewRow.confirmed` ("20 Dec · 21:00 UK") once `dateConfirmed` is true (Go, hour or better). Launch date history lines keep NET, since they record what was said at the time.
7. **Confirmed launch date glows (19 Dec, PR 30, Bernardo asked, verified live).** Once `dateConfirmed` is true, General's Launch date card gets the same done glow as the FAA licence card, in the date yellow (`generalCards` sets `confirmed`; `RoadPost` treats it as done).

8. **Road tiles open the vehicle cards (19 Dec, PR 33, Bernardo's card: push live now, verified live).** Tapping a "Where they are now" tile grows that vehicle's cards out in one panel below; tapping the other switches; everything, General included, starts closed; deep links open what they name (`src/app/panels.js`, `VehicleMorph.jsx`, guide 07 items 3, 4, 6). Checked at iPhone size in Chromium only; Bernardo to check in Safari.

9. **Raptor removed from the app (19 Dec, PR 38, Bernardo: merge).** `cards.json categories.engines.removed` plus the dot gone from `steps.json progressChip.dots`: no Raptor dot or overview row (pill reads 5 of 5), no Raptor boxes on past Road cards (`shownRoad`, Flights 1-15 too), no Updates line, and its push is silent. The step stays for implied logic.

10. **Flights with no vehicle posts (19 Dec, Bernardo's yes: push now).** When no post or seed pairs a next flight's booster and ship, the checker fills them from Launch Library's detailed record (once a day per flight, outside the launch window, silent; a post always wins). Unnamed posts then find their vehicle. See `guide/03-events-steps.md` > Who flies which flight. Flights 16 and 17 already match the seeds, so nothing visible changed.

11. **Vehicle version recognised automatically (19 Dec, PR 43, Bernardo chose option A, then: merge).** The log and upcoming cards no longer copy "V3" from the card before. `core/version.mjs`: Launch Library's variant for the flight (already in the list fetch, kept in `state.ll2.versions` after the flight leaves the list, fixed on the flights-auto entry at archive), else `config/cards.json > versions.table` (V1 B7/S24, V2 B14/S33, V3 B18/S39, reflights keep their version), else no version. A Launch Library version missing from the table sends one admin alert: then add its first booster and ship numbers to the table. Options page: https://claude.ai/artifact/BrPFacpJPqnRJztpHDvjYV
12. **Best frame for every new video post and flight log story slot (19 Dec, PR 49, Bernardo: merge now).** The checker now keeps each video post's 720p link (free with the read); an hourly `frames.yml` job, apart from the checker and never in a launch-night window, picks the frame (flame for static fires and launches, clear otherwise) into `data/frames/` + `data/frames.json`, and the app swaps it in (guide 07). The 22 stored video posts have no link yet (rank 2, not shown today); Bernardo chose not to re-read them (new posts only).

12. **Flight phases stay apart (19 Dec, PR 42, Bernardo: merge now, before Flight 16, so its post-launch photos fill every stage).** `sameEvent` merged every flight_event within 3 h, so ship in space and payload deploy joined hot staging and the Ship in space story slot stayed empty (and a ship lost after orbit would read Failure, not Partial). A different `detail.phase` is now a different event. Phases still never push and never make a Road card (Bernardo, 19 Dec: in-flight events are notifications only, the story lives on the log card). F15 replay: still 4 pushes; phases on record went from hot staging, reentry to hot staging, ship in space, payload deploy, reentry.

13. **Stacking is the last yellow next (19 Dec, PR 50, Bernardo: merge).** `steps.json > nextMove.lastStep: "stacked"`: a stacked vehicle has no next line, and launch or wet dress rehearsal are never next (tiles, vehicle cards, upcoming card). Also stops a later "stacking" post re-announcing a vehicle already stacked.

14. **Press glow fills the whole box (19 Dec, PR 52, Bernardo: merge).** Flight cards now shrink and tint as a whole (closed; open cards tint a top band, no scale), and Road section headers reach the section's edges so its rounded clip shapes the tint. CSS only (`styles.css`, `road.css` tail).
15. **Slim Road header pill (19 Dec, PR 55, Bernardo chose "A with E button" from 5 prototypes).** Road section headers are 52px (was 76px), title 16px, and the Open/Close word is replaced by a chevron in a small round button. Prototypes: `pill-slim/variations.png` in project files.
16. **Slim Updates rows and glowing button (19 Dec, Bernardo chose 2b from prototypes).** The Updates page shows each update as a slim row: a coloured left edge for the category, the category word (no emoji, normal case) lined up with the text, then time and View on X on the right. The Road to Flight / All updates button has a soft blue glow so it reads as a button. CSS only, `src/app/road.css` (`.upd-row`, `.all-upd`). Prototypes in project files `road-pill/`.

17. **Stacked photo and photographers' stills (20 Dec, PR 69 live, PR 70).** A Stacked headline on the General card shows the full-stack photo (`images/standard/stack-general.jpg`, NSF via Flight2Starship, Bernardo picked it). PR 70: `realPhotoRanks` `[1, 2]` with `stillsOnlyRanks: [2]` (photographers' video frames stay out until a fog/darkness score exists; frames.json stores no score yet); lower rank wins, also against the pad look-back. Explainer: https://claude.ai/artifact/RxsqnBSbBAyGZcKfm4ZGQq.
- **Tap anywhere on a card (20 Dec, PR 71, Bernardo's card: merge now, verified live).** A Road or Updates card with Earlier updates opens or closes them on a tap anywhere; one without opens its post; each Earlier updates row and View on X keep their own link (`cardTap` in RoadCards.jsx). Tap areas: project files `card-tap/tap-areas.png`.
- **No early liftoff (20 Dec, PR 74, Bernardo's card: merge and repair).** At 17:05 UK an NSF livestream title ("SpaceX launches Starship Flight 16") was read as liftoff and pushed "Liftoff!" 4 h early (not PR 73). Guard: a launch happening/done post for the next flight is rejected more than `steps.json > liveFlight.earlyMinutes` (20) before Launch Library's NET. Data repaired on the data branch (131f2bc): Flight 16 launch event back to planned, false push removed, so the once-per-flight Liftoff push and the 1-minute windows work.
- **Pushes say who, in plain words (21 Dec, PR 78, Bernardo's card: merge now).** "Back at Gigabay for engine_work" went out on 20 Dec with a raw reason id and no vehicle. Vehicle pushes now name the vehicle, ids become their config words, and a push naming no vehicle or flight is skipped (`steps.json > pushWho`, guide 06). Re-rendering all stored pushes changed 5 bodies (preview: project files `push-wording/before-after.jpg`).
- **Airspace push order and month-only dates (21 Dec, PR 77, Bernardo's card: merge now).** Airspace push now reads "Airspace closures posted for a launch tomorrow" (timed from the notice window). A date given only as a month stays a month: "Ship 24 static fire in January", not "on 1 Jan"; Earlier updates rows show "Jan"; a month-only plan is never imminent (`util.mjs dayLabel/relativeWhen`). Preview: project files `airspace-month/before-after.jpg`.
- **One push per scrub (21 Dec, PR 79, Bernardo's card: merge now).** Flight 16's scrub on 20 Dec pushed "Loading test stopped early" beside "Flight 16 scrubbed for today", then again at 09:50 on 21 Dec from a Flight2Starship post quoting the abort. A stopped propellant load and the scrub are now one piece of news per flight (`steps.json > pushDedupe.groups.scrub`, the scrub leads), and a post that only quotes another post never pushes news that quoted post already gave another event (`push.mjs > quotesOldNews`). Checked on the stored events: one push at 21:30, none at 09:50. Guide 06.
- **Launch date moves push (21 Dec, PR 83, Bernardo's card: merge now).** The scrub moved Flight 16 to 21 Dec 21:00 UK and no push said so (date pushes needed an official post). Now Launch Library's own date for the next flight drives one Big push in UK time, as the Launch date row shows it ("Flight 16 moved to 21 Dec · 21:00 UK"; also brought forward, set for, confirmed for). Free, runs before X. Every change pushes, at most one per 3 h per flight (`calmHours`, Bernardo's plan card; the latest date goes out when the gap is up), two Launch Library reads must agree, a new next flight starts quietly, nothing from liftoff on. Last told value in `state.dateNews`. Off switch `checker.json > pushes.dateChange.enabled`. Guide 06.
- **Liftoff after a scrub, and a taken-back In Flight (21 Dec, PR 87, Bernardo's card: merge now).** Predicted risks 1 and 2 from the 21 Dec forward audit (https://claude.ai/artifact/3StTCR7nEvsJHK3iADoe8X). (1) After a scrub, hold or recycle, a post read as liftoff for the next flight is not merged until a go comes after it or Launch Library's NET moves more than 12 h past the stop; before, the early guard opened once the old NET passed. The stop's time is its newest post (a scrub's `at` is the new date). Yesterday's scrub does not block tonight (checked on live data). Launch Library's own liftoff is not affected and posts merge again once it is on record (`steps.json > liveFlight.stoppedBy`, `guards.mjs countdownStopped`). (2) If Launch Library goes back from In Flight to Go/TBD/TBC/Hold with a future NET, its liftoff leaves events and the push log, so the real Liftoff can push, and one admin alert goes out (`liveFlight.retract`, `live.mjs liftoffTakeBack`). Guide 06. The site deploy for the merge failed twice on a GitHub Pages artifact error (checker unaffected; the site code is unchanged); the next push to main redeploys.
- **Green T+ tag (21 Dec, Bernardo picked H and said push).** The T+ tag is jade (#4C7C67) while the clock counts up from liftoff; T– is unchanged (`.cd-elapsed` in `styles.css`).

## 5. What to do next, in order

**Updates page and alerts, option 1A, 2A and 3A of the 21 Dec plan (PR 124, live 26 Dec, Bernardo's cards).** (1) Alert titles say who, then the news (`core/headline.mjs`, guide 06). (2) The scrub alert carries the next try, and the date alert stays quiet about it (`core/nexttry.mjs`): in the Flight 16 week replay one alert replaces three. (3) Updates is one stream with launch news, scrubs join the Launch date card, "2nd try" on the upcoming card, a short Pad activity line (`core/stream.mjs`, guide 07). The two Flight 18 tab fixes from 20 Dec have been live since 22 Dec (900ffe1).
**Link preview (25 Dec).** Shared links showed no picture: v1's preview tags were never carried over. `index.html` now has them, with v1's latest picture (`public/images/og-image-v20261114c.png`). Live 26 Dec, on Bernardo's card (PR 123).

**Dates around New Year (25 Dec).** Three reading bugs fixed: December dates in January posts got next year, "in January" counted as 1 January, and US clock changes were judged by month. No stored post reads differently. Tests: `test/new-year-dates.test.mjs`; rules: `guide/05-reading.md`.

**Flight log photos (23 Dec).** Flight 16's log kept webcast frames after SpaceX posted its photos: at equal rank a 4K video frame counted as "larger", and "Catching Starship 43" and "returning to the pad for catch" were not in the slot words. Now a photo beats a video frame, those words count, and Bernardo's picks (`cards.json > flightStory.picks`) are final, also after the freeze. The video frame picker (`best-frame.mjs`) now passes over dark and split-screen webcast frames when the video has a better one (26 Dec); a video that is split-screen throughout still gives a split-screen frame.
**Pad on the flight's log card (22 Dec).** Flight 16's card said "succeeds from Pad to come": Launch Library had dropped the flight before it was filed. The pad now falls back to where the flight's vehicles last rolled out, and the filed card fills itself on the next run.
**Flight 16 lessons (22 Dec, Bernardo: put both live).** The real week of 18 to 22 Dec was replayed through the checker: 42 pushes under the old rules, 34 with the alert accuracy fix (its own commit, built on here), 28 with this update. Also in it: news saved before its alert, the app refreshes when an alert arrives and no longer runs out of GitHub's 60 checks an hour, Texas clock times, trips that end where posts say, no roll-out from a caught booster, the push title "🚀 Flight 16" instead of "🚀 Flight · Flight 16" (the rest of the look already is v1's), a roll-out shown once in Updates, "To come" lines on a flight with no site or vehicles, and a photo story that fills liftoff, hot staging and reentry. Details in guide 05 to 08. Flight 16's own photo story refills by itself until it freezes on 24 Dec 21:14 UK (`flightStory.openHours`).

**Then, need Bernardo's yes or their own thread:** a check from outside GitHub, for when GitHub itself stops (the watchdog, guide 08, covers a stopped checker but runs on GitHub too; free route: a small script in Bernardo's own Google account that emails); X reads every 5 min on normal days (cost); a fog and darkness score for photographers' video frames; NSF's 814 px stills are under `photos.minWidth` 1000.

**Photo rules, next PRs** (spec https://claude.ai/artifact/BGdsUKTW6V19VvRtY1zzNn): photographers' photos within 48 h (`cards.json > realPhotoRanks` to `[1, 2]` plus the window), chopsticks variant for booster pad cards, Raptor dot off the pill (needs a before and after), static fire best frame (B23 done 19 Dec, PR 41: `scripts/best-frame.mjs` + `cards.json > videoFrames`; next, in its own thread after Flight 16: checker asks X for `media.fields=variants` and runs the picker on new video posts; the 22 stored rank 2 video posts need about 22 paid X reads, ask first), flight log 8-photo story (done 19 Dec). After Flight 16 no log file is needed (PR 23). Display-only ones may ship before Flight 16; checker-touching ones wait until Monday.

**Phase 5 (18 Dec):** Bernardo created the v2 Firebase project (B1: starship-tracker-v2, Firestore europe-west2, rules from `firestore.rules` published) and added `FIREBASE_SERVICE_ACCOUNT` (B2). The PR "Phase 5: pushes to Bernardo's phone only" adds sending (`src/checker/deliver.mjs`, `firebase.mjs`, `config/checker.json > pushes`), the menu card (`?admin=1`), and a rule that never sends a sentence with a missing piece (11 of the 39 recorded pushes were broken, e.g. "{task} at Pad 2"). Merged 18 Dec 14:28 and live: Bernardo's iPhone is signed up (the Home Screen app keeps its own storage, so the admin switch is five taps on "Version 2" in the menu; `?admin=1` still works in a browser). 6 pushes delivered 15:00 to 18:45. Follow-ups merged: PR 5 and 8 (admin switch from inside the app), PR 10 (an alert goes out only from the run that raised it). For Part 3: some pushes read thin with no vehicle ("Stacking today", "At Pad 1 by 18 Dec"). X filter: about 24 posts read 14:02 to 19:00; confirm the daily drop on 19 Dec. **Flight 15 rehearsal (18 Dec evening, PR 12).** Flight 15's 63 launch-night posts (25 real SpaceX posts from v1's `fixtures/story`, 38 tracker posts with v1's one-line readings as text, as the raw text was not stored) were replayed through `runChecker` every 5 min with fake X, Launch Library and AI. The AI readings were hand-written from the prompt rules (no Grok calls). Result: 4 pushes. Liftoff 22:50 (+2 min), Booster 22 splashdown 23:00 (+5 min after SpaceX's post), Ship 42 coming home 19:25 on 14 Nov (an hour before the deorbit burn, from StarshipGazer's "is returning for catch attempt"; 20:25 if that is read as planned), Ship 42 caught 21:25 (+4 min). One tracker's "aborted" or "lost" never pushed. Fixed in PR 12: the catch was titled "Correction" because filling in the first result after the heads-up raised `rev` (`merge.mjs > applyNewerValues`). PR 12 also adds a hand-run "Test push" workflow. Checker gaps on 18 Dec: 238 dispatches, every gap 5.0 min, runs finish in 19 s median (3 min max), so no backup trigger is needed. Bernardo then chose (cards, 18 Dec): the ship heads-up needs the same trust as a result, and trust counts only sources that reported the current status (sources now carry `status`); and three 1-minute windows on launch night (`checker.json > cadence.fast`, `core/cadence.mjs > fastWindows`, written to `data/fast.json`, read each minute by `keeper.yml`). Timings come from Launch Library's detailed record (`sources.json > apis.launchLibrary.detailUrl`, hourly, only before T-30). Flight 16 per Launch Library: booster lands T+6.5 min, deorbit burn T+21 h 36 min (21 Dec about 18:36 UK), catch T+22 h 32 min (about 19:32 UK). Windows: 20 Dec 20:55 to 21:36, 21 Dec 18:30 to 19:05 and 19:22 to 20:32 (each stays open until its result). Replay after: liftoff 22:49, booster 22:56, heads-up 20:26, catch 21:22. All in PR 12, merged 18 Dec. Run the "Test push" workflow once if it has not been run yet. **Next:** Flight 16 watch (NET 20 Dec, 21:00 UK). On 20 Dec morning, check the 08:45 recap shows in `pushes.json` as `type: "recap"`. On the night, compare each alert's time with the event, and check no result went out on one tracker's word. Monday about 21:30 UK (2 h after the catch): check Flight 16 moved into the log by itself and Flight 17 is the upcoming card. Work runs as one short thread per task in the Claude "Starship Project".

**Launch plan (Bernardo, 18 Dec: "I like the plan").** Flight 16 (NET 20 Dec) is v2's live test. v1 was switched off on 18 Dec at 14:32 UK (its workflows disabled, site left up frozen), so v2 is the only app for Flight 16.
- Before the launch, in this order: Part 1 (countdown), Part 1b (X filter), then Phase 5 live to **Bernardo's phone only**. `PUBLIC_PUSHES` stays off. Firebase (B1) has to exist first. Shadow mode can be cut down to a dry run on stored data.
- No refactors or risky changes until after the launch. During the launch, check the live app and report anything wrong.
- After the launch, compare v2 with v1 using the checks below, and Bernardo decides whether to switch v1 off. If v2 does the same as or worse than v1, v1 stays.
- Proposed checks, which Bernardo can change: every push v1 sent on launch night also arrived from v2; no duplicates; nothing wrong or stale; each one arrived within about 5 minutes of v1's; and the app showed the right state after each milestone.

**Part 1: countdown: DONE 18 Dec (PR #1)**
- **Countdown:** when Launch Library has hour, minute or second precision, the status is Go or TBC, and the launch is within 7 days. The top-left chip becomes the countdown, and the Date row comes back in v1's position, so the date still shows once.
- **"Confirmed"** (full dot, filled chip) only when the status is Go. Otherwise the status stays "NET" with a half dot, even while counting down.
- Config is in `steps.json > dates.chip.countdownStatuses` and `dates.overviewRow.confirmedStatuses`.
- Add tests for TBC + minute (countdown, NET), Go + minute (countdown, Confirmed) and day precision (no countdown).
- Report with screenshots.

**Part 2: photos, placeholders for now**
- Stop showing automatic photos on Road cards. Every card shows a clean placeholder in its own style, with no flat bars.
- Keep the photo machinery and credits running in the background, just not displayed.
- Past flight galleries in `content/flights` stay as they are.
- From v1's `road-media.json` (27 hand picks, with cleaned images in v1's `images/` and credits in `data/photo-credits.json`) and v1's default images (e.g. `images/booster-raptor-default.jpg`), prepare a list mapping each v1 pick to the v2 card it belongs to (vehicle, category, date), and note which v2 cards have no pick.
- Show none of it yet. Bernardo will decide which cards are hand-picked (e.g. Raptor cards use a fixed default) and which come from posts.

**Part 3: review and simplify, as a senior engineer** (after the launch)
- First send Bernardo a short written review, then work in small steps. Cover:
  - special cases that should be general rules, and rules that contradict each other
  - dead code, unused config and leftovers from dropped approaches
  - logic that belongs in config, or the other way round
  - whether tests check behaviour rather than wording, and whether every 14 Dec regression has a test
  - whether the guide (`guide/`, brought up to date 18 Dec) still matches the code
  - costs and reliability: X reads, AI calls, Launch Library limits, and what happens when a source fails. Include an alert route that reaches Bernardo before Phase 5.
- Refactor with **no visible change**: all tests passing, identical refresh output and identical screens.
- Two small fixes to include:
  - The dashed "next" card on the Road page must use the same words as the tile ("Roll to the pad for stacking / testing").
  - B24's journey card headline must not repeat its newest earlier update.

**Part 1b: X read filter and reposts: DONE 18 Dec (PR #2).** Reposts off; elonmusk and Blobifie have keyword searches (`sources.json > x.filteredSearches`), each search keeps its own since_id (`state.sinceIds`). Watch the next days' usage to confirm the drop. Bernardo said yes on 18 Dec ("Okay. Yes. Yeah. Makes sense."). Do it after Part 1, inside the freeze if there's time, because launch days read the most posts.
- **Reposts off:** go back to quotes and replies only (`-is:retweet`). Reposts cost 55 to 70 reads a day, and only 5 of 90 brought the news first.
- **elonmusk and Blobifie get their own keyword searches,** so X only returns, and bills, their Starship posts. The other 12 accounts stay unfiltered, and they also relay what Elon says, which works as a safety net.
- **Tested on 18 Dec against every stored post:** all 58 known-useful posts from these two accounts are still caught (56 Blobifie, 2 Elon, from v2's events and v1's review-sources). Posts paid for but never used drop from 331 to 41: Elon from 187 to 7, Blobifie from 144 to 34.
- **Two searches cost nothing extra.** X bills per post returned, not per request. Each search keeps its own `since_id`.
- **Under 512 characters each** (X's limit for pay-per-use recent search): Elon 408, Blobifie 484.
- **Vehicle ids** (b23, s43, …) come from the app's active fleet at run time. Never hand-type them.
- **Keep the word lists in `config/sources.json`.** Add a scenario test that runs them against the stored useful posts and must catch all of them.
- The queries as tested:
  - `from:elonmusk -is:retweet (starship OR "super heavy" OR superheavy OR booster OR boosters OR ship OR ships OR raptor OR raptors OR starbase OR mechazilla OR chopsticks OR tower OR catch OR caught OR flight OR launch OR liftoff OR "static fire" OR orbit OR orbital OR mars OR moon OR hls OR propellant OR refilling OR "heat shield" OR tiles OR v3 OR pad OR "full stack" OR stacked OR b23 OR b24 OR s43 OR s44)`
  - `from:Blobifie -is:retweet (starship OR "super heavy" OR booster OR ship OR raptor OR starbase OR gigabay OR megabay OR massey OR masseys OR "static fire" OR cryo OR tanking OR pad OR 39a OR kennedy OR ksc OR barge OR marmac OR roll OR rolled OR rolling OR rollout OR stack OR stacked OR catch OR tower OR chopsticks OR launch OR flight OR "test article" OR "build site" OR deluge OR tiles OR sections OR payload OR propellant OR hls OR nosecone OR orbital OR b23 OR b24 OR s43 OR s44)`

**After the launch, for Bernardo: v1's X reads.** v1 is about 75% of the X bill: about 600 to 680 billed posts a day before v2 started, and $60 over the last 30 days in total. It reads elonmusk too. Changing v1 needs his explicit yes. The options are the same filter in v1, or switching v1's checker off once v2 takes over.

**Phase 5** is now part of the launch plan above: live to Bernardo only, before Flight 16. It needs his Firebase v2 project (BUILD-PLAN B1).

## 6. The technical guide

`V2-GUIDE.md` was split into `guide/` (one file per topic, index `guide/README.md`) on 18 Dec, and the out-of-date parts listed here before were fixed in place: "N updates" instead of dots, one card per category, earlier updates as one item's changes, "Flight N" only, the countdown rule, the move rules, rich wording on, the final roll-out rule, the four General rows, the hidden Site line, plus Phase 5, live flight alerts, launch-night windows, reposts off and v1 switched off. The b38 to b42 change notes were folded into the topic files. One known leftover outside the guide: the `_about` text of `richWording` in `config/steps.json` still says "off until Bernardo approves" (fix after the freeze, as it touches config).

## 7. Decisions made with Bernardo (14 Dec): the source of truth

**Layout and information**
- Every piece of information has one home and appears once. Never blank known information while waiting for new data.
- **The upcoming card:**
  - The chip shows "NET 20 Dec" while the date is provisional, and the Date row is hidden then. When the chip shows a countdown, live or scrubbed state, the Date row comes back.
  - A yellow "next" line sits under the description, e.g. "Next → Both vehicles · Roll to the pad for stacking / testing".
- **The Road pill** opens to one line per category, and tapping a category expands it. Inside, vehicles are grouped and ordered newest first, so a group with a new update moves to the top. Tapping a milestone opens the Road page at that card, with a highlight glow.
- **Status words for each category:**
  - Launch date: "Not yet" (empty dot), "NET" (half dot), "Confirmed" (full dot). Only "Go" counts as confirmed. The status is never a date or a time.
  - Pad activity: "In progress" (half dot) once there's been pad testing, and "Complete" once both vehicles have made their final roll-out.
- **The launch date history** lists the first date announced and every move, each with when it happened and a link. It shows in the General card's Launch date row and in the pill's Launch date category. Times go in the history, and the headline is just the date. A date needs two sources, or Launch Library day precision. A single account, or someone reposting an old date, doesn't count.
- **"Where they are now" tiles** show three lines:
  - the vehicle name
  - the place in white, e.g. "Mega Bay 1 · since 12 Dec" (the actual building, never "Production site" when a post names it; the full site name when away from Starbase, e.g. "Gigabay, Florida")
  - the next step in yellow, e.g. "Next → Roll to the pad for stacking / testing". While the purpose isn't known, it says "for stacking / testing". Once a post says which, it switches to that one.
- **Road page:**
  - The flight switch says just "Flight N".
  - The Site line is shown only for flights not on the upcoming card.
  - Each vehicle card shows "N updates" (the cards shown, not counting the next step).
  - One card per category per vehicle. The latest update is the card, with its photo and View on X, and older ones are earlier updates, each with View on X. Never show an empty earlier-updates drawer.
- **Repeat wording renumbers itself.** With one test: "Completed a cryo test at Massey's". Once there's a second: "Completed its first…" and "Completed its second…". Never write "Round 2" plus "(2nd round)".
- **Engine installs** are worked out from the earliest later step that needs engines (e.g. "Raptors installed by 9 Dec"). They are never shown as "next".

**Moves and pad activity**
- Every move updates the vehicle's tile.
- A move for a milestone (to Massey's for cryo, to the pad for a static fire) is a notification only, because the milestone card tells that story.
- A move for something with no milestone (chopstick tests, pusher tests, fit checks) is kept as Pad activity.
- A move with no known purpose is a notification only.
- "To the pad" is a milestone only for the final roll-out for stacking and launch, for both booster and ship.
- **Pad activity involving a vehicle** goes on that vehicle's Road card. Pad activity with no vehicle (deluge, tower work, chopsticks alone) goes in the General card's "Pad activity" row, and only for that flight's own launch site (Pad 2 for Flight 16, LC-39A for Flight 17). The upcoming card's pill shows site-only pad activity.
- **Long journeys** (e.g. B24 from Starbase to Florida) are one card with 3 to 5 real stages as earlier updates: left the Gigabay, Starbase · loaded onto the barge You'll Thank Me Later at the Port of Brownsville · departed · arrived at Port Canaveral · arrived at the Gigabay, Florida. Road stops like Highway 4 are notifications only.
- Flights launch from different sites now. Flight 16 is from Pad 2 at Starbase; Flight 17 is expected from LC-39A at Kennedy. Each flight's site comes from the data, never assumed. Florida is a launch base, so vehicles there don't "expire" from the tracker.

**Reading and data**
- Reposts, quotes and replies by tracked accounts are read and credited to the original poster (reposts are under review; see section 5).
- When a post reports something that already happened, use the date it happened, or "by [post date]" if it doesn't say. Never use the post date, or the vehicle's current place.
- History before v2 started comes from v1's `data/vehicles.json` and `road.json`, through the same rules.
- Sources stay at 14 accounts (section 10). The dropped ones were dropped on purpose.
- Pushes, when they come, keep the guide's rules (Big, Normal or Silent, one per event, the 08:45 UK recap).

## 8. Where the data lives

Everything is in the repo as JSON. There is no database.

- **`data` branch** (written only by the checker):
  - `posts.json`: raw posts.
  - `ai-answers.json`: stored AI reads per post.
  - `events.json`: the facts. Every screen is worked out from this.
  - `state.json`: the checker's memory, Launch Library data and health.
  - `pushes.json`: the shadow pushes.
  - `review.json`: things it couldn't understand.
  - `usage.json` and `ai-log.json`: costs.
  - `flights-auto.json`: the archived Road records for flights after they launch.
  - `reading-changes.json`: the before and after list when the reading rules change.
- **`main` branch:**
  - `config/`: rules, places, sources, words, theme, app settings and the checker settings.
  - `content/flights/N.json`: curated past flights. Humans write these; the checker never does.
  - `src/core` (pure rules), `src/checker` (the Actions script), `src/app` (React).
  - `tests/scenarios.json` and `test/*.test.mjs`.

## 9. Costs (real numbers, 15 to 17 Dec)

- About 96 checker runs a day, each making one X search.
- About 160 to 180 X posts read a day, plus 55 to 70 repost reads.
- 31 to 59 Grok calls a day, using 90k to 190k input tokens.
- About 60 Launch Library calls a day.
- On launch days the checker runs every 5 minutes, so expect about 3 times that.
- GitHub Actions minutes are free, because the repo is public.
- The X credit pool is shared with v1, which ran out on 6 Dec and again on 17 Dec. Treat X reads as the scarcest resource.

## 10. Accounts, secrets and services

- **GitHub repo secrets:**
  - `X_BEARER_TOKEN`: from the X developer app "Tracker_v2", created 14 Dec. It shares the credit balance with v1's app.
  - `XAI_API_KEY`: a dedicated v2 key.
  - `FIREBASE_SERVICE_ACCOUNT`: not created yet (Phase 5).
  - Never print or move secrets.
- **Sources (14):**
  - Official: SpaceX, FAANews, elonmusk (Starship statements only).
  - Core: RGVaerialphotos, StarshipGazer, NASASpaceflight, LabPadre, TrackingTheSB.
  - Second line: Blobifie, Flight2Starship, efraser77, StarbaseInfos, CSI_Starbase, VickiCocks15.
- **Photo ranks:** only rank 1 (SpaceX) and rank 2 (top photographers) may ever appear automatically.
- **Launch Library 2** (`ll.thespacedevs.com/2.3.0`): free tier, rate-limited. It refused requests on 14 Dec.

## 11. Left behind from the Grok setup (ignore)

- Scripto's Grok profile, memory rules and Notion page (`Scripto-instructions.md`). That approval rule is carried over in `CLAUDE.md`.
- The original `START-HERE.md` Phase 0 message, and the 13 Dec zip. The repo supersedes both.
- Notes about Tusk briefs and Grok usage limits.
- Grok routines (a Thursday cost report, a v1 health watch and a paused weekly review). These ran in Grok, not in the repo. Bernardo decides whether to recreate any of them as Claude scheduled tasks.
- The app's own AI staying on Grok/xAI is **not** a leftover. It's a product decision. Switching it is an "always ask" change, and would mean a controlled re-read of the stored answers with a before and after list.
