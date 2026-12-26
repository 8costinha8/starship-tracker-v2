# 4. Places, tracker tiles and wording

## Places

`config/places.json`: every place has `id`, `name`, `site`, `kind`, `aliases`, `tracker` phrase.
- `site` groups places: a move between two places of the SAME site (Mega Bay 2 → Gigabay) is a shuffle: tracker only, **silent**.
- `kind`: `production`, `test`, `pad`, `transit`, `sea`, `display`. KSC is a transit place, not a pad.
- `variants`: a place becomes its variant when the vehicle is already at that site (`localisePlace()`): Gigabay for a vehicle in Florida is `gigabay_florida`.
- `regions`: Texas and Florida, days apart by barge. A vehicle changes region only when it was last at a port or on the barge, a trip there is under way, or SpaceX, FAA, Elon or a core tracker says so; other posts go to the review list (`steps.json > placeJumps`, `core/jumps.mjs`; off switch `enabled`).
- An arrival told only by an older post that the new one quotes, and already on record from that time, is not a new arrival (`steps.json > staleNews.quotedArrival`). `node scripts/fold-quoted-arrivals.mjs <data dir>` corrects stored ones (dry run first, then `--apply`; no X or AI calls).
- `siteName` ("Gigabay, Starbase" / "Gigabay, Florida") shows only on moves between sites. `tileName` ("Gigabay, Florida") is used on tiles when set.
- `production_site` is "vague": the tile shows the building a post named for the same stay, never "Production site" when a post names it.
- **Florida** needs no special code: the barge, Port Canaveral and LC-39A are just places. `to_pad` at LC-39A is the same step as at Pad 2. Florida is a launch base, so vehicles there don't expire from the tracker.
- **Each flight's site comes from the data** (`steps.flightSite`, from Launch Library's pad name via place aliases), never hand-written. With no source it says "To come" beside the label Site. An unknown pad name shows Launch Library's own pad and location. Flight 16 is from Pad 2 at Starbase; Flight 17 is expected from LC-39A.

## Tracker tiles ("Where they are now", `trackerTile()`)

Three lines: the vehicle name; the place in white ("Mega Bay 1 · since 12 Dec"; from liftoff the flight instead: just "In flight", then "Caught by the tower", `tileLine`); the next step in yellow ("Next → Roll to the pad for stacking / testing", see [03-events-steps.md](03-events-steps.md)).

The place phrase is fixed, first match wins:
Scrapped / Lost / Retired → landing result ("Caught by the tower", "Splashed down", "Lost") → "In flight" (launch done or happening, no landing yet) → live move ("Shipping to Florida" if the destination is in Florida, else "On the move → Pad 2") → "Stacked on Pad 2" → "Preparing for launch" (`trackerStates.launchPrep`) → "Testing at Massey's" (test happening) → "Back in production" (in production after visiting a test site or pad) → the place's own phrase ("On the pad", "At Massey's", "In production").
- A move only counts as "arrived" when its status is `done`. A short move expires after 36 h; a trip to Florida after 14 days.
- `readers.arrival`: "has arrived at X" gives a finished move when the AI read nothing; an unnamed vehicle is resolved by its open trip to the same site.
- `readers.sections`: "Ship 44's A2:4 section rolled into MB2" is a location fact, kept from a roundup only while the vehicle has no known place.
- Never blank a known place: a backfill keeps a vehicle's last sourced arrival when the rebuild finds none (`keepKnownPlaces`).
- The page shows "Last update 2h ago" from `state.lastRunAt`. This proves the app is alive.

## Wording

All user-facing text comes from patterns in `config/steps.json` (`wording`) and `config/places.json` (`tracker`). Tokens: `{vehicle} {place} {when} {date} {ordinal} {engineCount} {engines} {flight}`.

| Situation | On screen / in the push |
|---|---|
| Done | "Fired all six engines in a full-duration static fire", date top right "5 Dec" |
| Worked out from a later step | "Raptors installed by 5 Dec" |
| Repeat, one so far | "Completed a cryo test at Massey's" |
| Repeat, two or more | "Completed its first…", "Completed its second…" (`wording.doneNth`, `ordinalWords`). Never "Round 2" or "(2nd round)" |
| Next | "Next → Roll to the pad for stacking / testing" |
| Live | "Ship 43 is on the move to Pad 2" |
| Launch date, provisional | "NET 20 Dec" |
| Launch date, confirmed | "20 Dec · 21:00 UK" (`dates.overviewRow.confirmed`) |
| Launch date, only the month known | "NET December" |
| No date | "Not yet" |

**Rich wording** (`steps.json > richWording`) is ON, approved by Bernardo on 14 Dec at 19:12: richer fixed patterns filled from fields already read (place, forStep, engines, windowStart); a missing field falls back to the plain sentence. The `_about` text inside `steps.json` still says "off until Bernardo approves"; that line is stale (fix it after the freeze).

**Labels instead of AI words**: pad work tasks and return-for-work reasons are ids the AI picks from config lists (`eventTypes.pad_work.tasks`, `return_for_work.reasons`), shown with config labels (`src/core/wording.mjs`). Task "other" is read from the post's words by `pad_work.taskPatterns`; a later post naming the task replaces "other" on the same event. A sentence with a missing piece (e.g. "{task} at Pad 2") is never shown or sent.

**Say it plainly, or say less** (`launchDateLine()`): a specific day is shown when Launch Library has day precision or better, OR at least 2 trusted accounts name the same day. Otherwise the month. A single account, or someone reposting an old date, doesn't count. Each launch-date source counts only for the day it named, and a draft whose day the post does not name is dropped (`readers.keepNamedDays`: "mid-December" never becomes NET 15 Dec). Once the date is **confirmed** (Launch Library status Go, hour precision or better) the line drops "NET" and shows the date and UK time. A date from trackers only is shown but never pushed.

**Launch date history** (`core.launchDateHistory`, `eventTypes.launch_date.history` patterns): the first date announced and every move, each with when it happened and a link. The headline is the date only; the history lines carry the UK time and keep "NET", since they record what was said at the time. Closure and test history can't be rebuilt yet (per-source window/status not stored).

**When sources disagree on an outcome** (v1 example: Flight 15's Booster 22 "splashed down" vs "destroyed just above the water"): keep the higher-tier source's version; if equal tiers disagree, show the less specific true sentence and add the conflict to `review.json > conflicts` for Bernardo.

Banned words (test-enforced): estimated, unconfirmed, unofficial, implied, likely, reportedly, rumour, possibly, apparently, expected, TBD.

**Rules carried over from v1 (Bernardo's, never break):**
- Card sentences and pushes **never name sources** ("NSF", X accounts). The source shows only as a small **logo badge** on the photo and the "View on X" link.
- Satellites are "deployed", never "released" (test-enforced).
- Every flight card has a highlights block.
- No "Test flight mission" line.
