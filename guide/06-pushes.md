# 6. Pushes

## Levels (from `config/steps.json > push`, plus the rules in `pushDecision()`)
| Level | Examples | Rule |
|---|---|---|
| **Big** | launch date announced or moved (official), licence granted, scrub, liftoff, catch / splashdown / loss, static fire completed, vehicle lost or scrapped, mishap investigation opened or closed, a vehicle swapped onto the next flight | Always, immediately, any hour |
| **Normal** | step completed (cryo, to the pad, stacked), moves between sites, road closure for a known purpose, aborted tests, new vehicle lined up | Immediately, one per event |
| **Silent** | shuffles inside one site, repeat posts about the same event, test articles (unless notable), tracker-only dates, implied steps, anything stale | Never pushed |

**One push per event per status step up.** A second push for the same event only when its status rises (happening → done), or when a `newerValueWins` value changes (`rev` goes up: an official launch date moves, Big push "Flight 16 moved to NET 20 Dec"). An arrival push is skipped if the "on the move" push went out under 2 hours earlier. Stale events (e.g. a `done` older than 24 h, a `happening` older than 6 h) never push: this also makes backfills silent.

**One push per piece of news, not per event** (19 Dec, after Ship 43's roll to Pad 2 pushed three times: once from a `move` event, once from the `to_pad` step, once on arrival). Each push log line carries a `news` key: the group, vehicle and the group's key fields (`steps.json > pushDedupe`; `move` and `to_pad` are one `travel` group keyed on vehicle and place; everything else on vehicle, flight and round). Within `windowHours` (12) a push is skipped when the same news already went out at the same or a higher status from any event, or when the exact same sentence was already sent. In the travel group the arrival is silent if the "on the move" push went out under 2 hours before (`quietArrivalHours`). A correction of the same event still goes out. **A scrub is one push** (20 Dec, Flight 16 pushed "Loading test stopped early" beside "Flight 16 scrubbed for today"): the `scrub` group joins a launch_status scrub and a stopped propellant load (`tanking_test` aborted) on the flight; any push of it counts, and the scrub is the `lead`, so while its event is on record the stopped load stays silent. **Quoted old news never pushes** (21 Dec 09:50, a Flight2Starship post quoting last night's abort pushed it again): when every source for the event's status is a post quoting another post, and that quoted post is already a source of the same news at the same status on another event, there is no push (`push.mjs > quotesOldNews`). `test/replay.test.mjs` replays Flight 15's launch night on Flight 16 through the whole checker and must give exactly liftoff, booster result, ship heads-up and catch: run it before every launch.

**A landing is told once per vehicle and flight, with no time limit** (23 Dec, `pushDedupe.groups.landing.oncePerFlight`). SpaceX posted its Flight 16 catch videos after the flight was archived; with the landings gone from the live record they became new ones, and the 12-hour window had passed, so both catches pushed again. A "Correction" still goes out while the landing is on the live record; once the flight is archived, a different result is not pushed. `test/late-catch.test.mjs` replays the real posts.

**Old news is not sent as new** (22 Dec, from the first weekly check; `steps.json > staleNews`):
- A plan that names no day never says "today". Nothing is pushed until a post gives the day, then that day is pushed once.
- A hold is not pushed once a trusted scrub came after it for the same flight.
- Launch closures being lifted is not news once that flight has lifted off.

**Refinements from Flight 16's week (22 Dec, `test/flight16-week.test.mjs`).** One trip is one piece of news per vehicle and site, however the place is worded. Calling something off pushes only when its plan was told (`pushDedupe.cancelNeedsTold`). A stacking plan is silent. On the same day a launch time must move `dateChange.minMinutes` (15) to push.

## Format (like v1)
Title: `{milestone icon} {milestone label} · Flight {n}` e.g. `💥 Static fires · Flight 16`; flight news itself is just `🚀 Flight 16` (`milestones.flight.pushTitle`). Body: the card sentence with the vehicle, e.g. `Ship 43: Fired all six engines in a full-duration static fire`. Link: `#/road/16/S43` or `#/updates`.

## The 08:45 recap
At the first checker run at or after **08:45 Europe/London** (DST-aware; `recap()`), send ONE push summing up every Big/Normal push sent since 23:00 the evening before: `☀️ Overnight at Starbase`, up to 3 items + "and N more", opening `#/updates`. Each piece of news is listed once, by its latest sentence (same `news` key). The recap and any "more updates" push are logged in `pushes.json` (`type: "recap"` / `"more"`, no `eventId`) and never feed the dedupe or the next recap. Nothing overnight → no recap. Once per day (`state.lastRecapDay`). Cut-off 12:00 Europe/London: if no run reaches it before 12:00 (for example the checker was down), there is no recap that day. Pushes during the night still go out as they happen; the recap is extra.

Two refinements from Phase 5: more than `checker.json > pushes.maxPerRun` (3) news pushes in one run (a catch-up after a blind spell) fold the rest into one "more updates" push; and an alert goes out only from the run that raised it, never a stale one.

**Every push says who, in plain words.** A step, a move, or a vehicle record (back for work, scrapped, retired, lost) names its vehicle ("Booster 24: Back at Gigabay for engine work"); with no vehicle the title names the flight; with neither it is not sent (`steps.json > pushWho`). Record pushes use the same config labels as their cards (`recordText`), and `complete()` refuses a body with a leftover `{slot}`, a double space or a raw id like `engine_work`. Pad work is silent.

## Launch date moves (21 Dec)
When Launch Library moves the next flight's date or time, one Big push gives the new line in UK time, the same as the Launch date row: "Flight 16 moved to 21 Dec · 21:00 UK" (also brought forward, set for a first day, confirmed for a first confirmed time). Free: it uses the Launch Library list the checker already reads (`src/core/datenews.mjs`, called in `run.mjs` before X, so X being down can't stop it). Every change of the shown date or time pushes, kept calm: at most one per `checker.json > pushes.dateChange.calmHours` (3) per flight, and a change inside that gap waits and the latest date goes out when it is up (Bernardo's plan card, 21 Dec). No wobbles: the new value must show on two Launch Library reads in a row, a new next flight starts quietly, and nothing from liftoff on. The last told value and time are `state.dateNews`. Off switch `dateChange.enabled: false`.

## Live flight alerts (18 Dec, for Flight 16)

Built from a review of v1's Flight 15 push log, not copied. Config: `steps.json > liveFlight`, `launch.pushOncePerFlight`, `pushTrust`; code: `src/core/live.mjs`, `push.mjs`.
- **Liftoff** comes from Launch Library's In Flight status, merged before X is read and sent and saved at once (`deliverEarly`, off switch `checker.json > pushes.earlyLiftoff`), so a slow, stuck or failing X or AI can't delay it, and a run that later fails never sends it twice. Once per flight. It also raises a liftoff that a post reported as "happening" to done, because the mission end (archive, log card, photo story) needs a done launch; the replay test checks Flight 16 is archived 2 hours after the catch.
- **Launch night is quiet** (`steps.json > launchNight`, off switch `enabled`): from 3 hours before Launch Library's NET until 2 hours after it, only liftoff, landing results and launch status push, and a scrub or hold needs a trusted source. The same applies from `shipHours` before the ship's deorbit and landing windows until `shipHours` after them. Launch date pushes are separate. The rest still shows in the app.
- **A 1-minute window closes only on a trusted result** (the one that pushes), so a lone early report can't slow the checks.
- **Liftoff from posts is guarded**: a post read as liftoff for the next flight is not merged more than `liveFlight.earlyMinutes` before Launch Library's NET, nor after a scrub, hold or recycle (`liveFlight.stoppedBy`) until a go comes after it or the NET moves more than `countsFromHours` past the stop. Once Launch Library's liftoff is on record, posts merge again.
- **"Coming home" waits for the deorbit burn** (`guards.mjs > comingHomeTooSoon`): a ship landing under way is merged only when the post says the burn is done (`words.json > readers.deorbitBurn`), so "go for return" and "preparing for its burn" send nothing. From `liveFlight.comingHomeAnyWordsAfterMinutes` after the planned burn other words count too, unless they say it is still ahead or delayed. Never more than `comingHomeEarlyMinutes` before the burn on Launch Library's timeline.
- **A taken-back In Flight is undone**: if Launch Library goes back to a pre-launch status (`liveFlight.retract.statuses`) with a future NET, its liftoff leaves the record and the push log (`liftoffTakeBack`), so the real Liftoff can still push, and Bernardo gets one admin alert.
- **Each stage's result** (caught, splashed down, lost) pushes once per vehicle, only when trusted: SpaceX, FAA or Elon, or two core trackers agreeing (`pushTrust`). Trust counts only sources that reported the current status (sources carry `status`). A later SpaceX/FAA/Elon post with a different result sends one "Correction" push. Filling in the first result after the heads-up is not a correction.
- **The ship's return pushes only its result from posts** (Bernardo, 22 Dec): coming home is silent for both stages, and around the return only `launchNight.shipTypes` push. The timed reminders (5 minutes before the burn, 10 before the catch) come from the mission timeline.
- Flight phases (hot staging, orbit) don't push. There is no separate "Flight complete" push. A splashdown with no place named says "Splashed down".
- After liftoff the checker runs every 5 minutes until both stages have a result, for at most 48 h (`checker.json > cadence.untilHomeMaxHours`), plus 1-minute windows on launch night ([08-checker-tests.md](08-checker-tests.md)).

## Flight reminders (22 Dec)
A push shortly before a planned moment of the flight, so it isn't missed live: 10 minutes before the ship's catch, "Ship 43 catch at about 19:46 UK. Watch live" (splashdown or landing when that is the plan). The list is `checker.json > pushes.reminders`; code: `src/core/reminders.mjs`, called in `run.mjs` just before `deliver`.
- **The burn:** 5 minutes before the deorbit burn, "Ship 43 deorbit burn at about 18:49 UK. Watch live". Not sent once the burn is reported, or while SpaceX's newest word is that the return is delayed (`reminders.delay`).
- **When:** Launch Library's liftoff plus the mission's timeline (`momentDue` in `cadence.mjs`), never the typical minutes: no timeline, no reminder. A run starts seconds after its minute, so it may go up to `earlySeconds` early.
- **X posts correct the time** (`postTime`): a planned ship landing whose post states that clock time, from SpaceX, FAA or Elon, or two core trackers within `agreeMinutes`. "In ~60 minutes" never counts. It also moves the 1-minute checks. Uses posts already read, no extra cost.
- **Not sent** before the ship is reported coming home by a trusted source (if X can't be read, the plan counts), nor once it is home or lost.
- Once per flight, again only if the time moves by `againAfterMinutes` or more. Never folded into "more updates", never in the 08:45 recap.

## Phone delivery (Phase 5, live since 18 Dec)

- **Firebase project `starship-tracker-v2`** (not v1's), Firestore in europe-west2, rules in `firestore.rules`. Secret `FIREBASE_SERVICE_ACCOUNT` in GitHub.
- **News is saved before it is sent** (22 Dec): a run with alerts commits the data first, so an app opened from the alert already shows the news. A failed save never stops the alert. Liftoff still goes out before everything (`deliverEarly`).
- `src/checker/deliver.mjs` sends each run's push decisions, the recap and admin alerts; `firebase.mjs` talks to FCM. `checker.json > pushes.send`: `"off"` records only, `"admin"` sends to `role: "admin"` phones only. **Public pushes stay off** (`PUBLIC_PUSHES`) until Bernardo says otherwise.
- Firestore `subscribers/{token}`: `{ createdAt, platform, role: "admin" | "user", level: "all" | "big" }`. Delete a token only on `messaging/registration-token-not-registered` or `messaging/invalid-registration-token`, or after 3 failed sends in a row.
- **Admin switch:** five taps on "Version 2" in the menu turns on admin mode (the iPhone Home Screen app keeps its own storage); `?admin=1` still works in a browser. Admin mode shows the notification card and Review.
- **Test push:** Actions → "Test push" (`test-push.yml`, `src/checker/test-push.mjs`) sends one push to admin phones by the same path as live pushes and writes no data.
- **Service worker: do NOT call `showNotification()` yourself.** Firebase already shows notification pushes; doing both showed every push twice in v1.
- iPhone: web push only works from the Home Screen app (iOS 16.4+). In Safari (not standalone) the notification card explains "Add to Home Screen first". Don't ask for permission on the first visit.
- Firestore `feedback` collection: anyone can add, nobody can read.
