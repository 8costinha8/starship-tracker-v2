# 5. Sources and reading

## Accounts (`config/sources.json`)
Chosen from v1's real data (who actually produced updates, photos and pushes):
- **Official** (`factTier: confirmed`): SpaceX (photo rank 1), FAANews (licences), elonmusk (Starship statements only, never photos).
- **Core trackers** (`reported`): RGVaerialphotos (photo 2), StarshipGazer (2), NASASpaceflight (2), LabPadre (3, stream stills), TrackingTheSB (4, road closures and moves).
- **Second line** (`reported`, photo 4, always credit the original): Blobifie, Flight2Starship, efraser77, StarbaseInfos, CSI_Starbase, VickiCocks15.
- **News websites** via the free Spaceflight News API: confirmation and context only; never create cards alone, never photos.
- **Launch Library 2**: official NET, precision, status, pad (`mode=normal`). Normally one call per 15 min (free tier is rate limited), cached in `state.json`; the last known pad is kept when an answer has none. After liftoff it is read every run until both stages have a result (`checker.json > ll2LaunchMinutes`). The detailed record (`apis.launchLibrary.detailUrl`, for the launch-night windows) is read hourly, only before T-30.
- **Launches without "Flight N" in the name** (`core/llmatch.mjs`, `steps.json > flightMatch`, off switch `enabled`): Launch Library names some by payload only ("SpaceX HLS LEO Demo"). One gets a flight number only with proof, in this order: its own mission text says it; it already was that flight and is still first in line; its booster and ship are the pair posts put on that flight (read once a day for the first unnumbered launch); or it is the very next Starship launch, at most `soonDays` away, with a real date and status, no other launch within `apartHours`, and a flight that has not lifted off. A launch that has the number in its name always wins. Without proof it is kept in `state.ll2.unnumbered`, which nothing uses for a date, guard, window or alert. `state.ll2.known` remembers each launch id's flight.
- Sources stay at these accounts; the dropped ones were dropped on purpose.
- Florida photographers: to be added when Booster 24 arrives, from who actually posts it.
- `candidates` (ENNEPS, _Testflight_): NOT read until Bernardo says so.

## Fetch (X recent search)
- `GET https://api.x.com/2/tweets/search/recent`, fields from `sources.json > x.fields`, up to 5 pages of 100. X bills per post returned, not per request.
- The main search is every listed account without a keyword filter: `(from:SpaceX OR from:FAANews OR ...) -is:retweet` (`x.queryTemplate`).
- **elonmusk and Blobifie have their own keyword searches** (`x.filteredSearches`, template `from:{handle} -is:retweet ({words})`), so X only returns, and bills, their Starship posts. Vehicle ids in the word lists (b23, s43…) come from the active fleet at run time; never hand-type them. A scenario test runs the lists against the stored useful posts and must catch all of them.
- **Each search keeps its own `since_id`** (`state.sinceIds`). Keep each query under 512 characters.
- **Reposts are off** (`-is:retweet`, 18 Dec): they cost 55 to 70 reads a day and only 5 of 90 brought the news first. **Quotes and replies are read** (`sources.x.references`): they carry the original's words and are credited and linked to the original poster. Self-thread replies are kept; replies to someone else are read only when the original is known.
- A post from a photo account with no images gets them from X post lookup during a backfill (`backfill.mediaLookupMax`, cached in `state.mediaCache`).
- **First run: do not just remember the newest id** (v1 did, and lost history). History comes in through the backfill ([08-checker-tests.md](08-checker-tests.md)).

## Free filter (`passesFilter()`, no AI)
Generous on purpose. Pass if: official account (Elon only with Starship words) OR a core tracker post with photo/video OR the text matches any pattern/phrase in `config/words.json`. Tested on v1's real Flight 16 posts: 216 of 218 passed; the 2 dropped were a flyover advert and an off-topic post.
- **Daily safety net**: once a day (around 08:30 UK), send all of the day's dropped posts from listed accounts to the AI in ONE batch call: "which of these are Starship progress?". Relevant ones are processed normally (late but not lost). Suggested new words go to `review.json > filterSuggestions`; a human copies good ones into `words.json`.

## AI read (`draftSchema()` + `draftPrompt()`, ONE call per run)
- xAI Responses API `POST https://api.x.ai/v1/responses`, `text.format = { type: "json_schema", strict: true }`, temperature 0, schema from `draftSchema(cfg)` (objects at top level; arrays wrapped in `{ drafts: [...] }`, v1 learned this).
- Only posts with no stored answer are sent (below). Batch all posts that passed the filter (max 25 per call; more → a second call).
- Each draft carries `photoOfThis`: true only if the post's photo/video shows THAT event. Before merging, run `applyPostMediaRule()` on the batch: a post with one draft keeps its photo; a post with several drafts gives its photo only to drafts marked true (none marked → no card gets it).
- The prompt includes the current tracker state so the AI reasons like the app ("only one booster is at the Gigabay").
- Model name lives in an env var `AI_MODEL` (default: the model v1 runs, `grok-4.3`). Try a cheaper fast Grok model later ONLY after it passes the same fixture posts.
- On credit/quota errors (HTTP 401/402/403, "credits", "spending limit"): stop the run and send Bernardo an admin push once.
- Log request + answer into `data/ai-log.json` (last 50).

## Stored AI answers (`src/checker/answers.mjs`)
- `data/ai-answers.json` keeps each post's AI drafts (post id + reading-rules version). Every refresh and backfill reuses them; only posts never read go to the AI. This is why **history never shifts on its own** and two refreshes in a row give identical output.
- Old posts are re-read only when `checker.readingRules.version` is bumped, and only after Bernardo has seen a before and after list. The run writes `data/reading-changes.json` (before/after of what the app shows). A visible change is not applied (status "waiting for yes") unless `APPLY_READING=1`; invisible differences are applied. `DRY_RUN=1` writes the list and changes nothing.
- An empty store is seeded from the AI log (`checker.readingRules.seedFromLogAt`).

## Fixed readers (no AI, `src/core/readers.mjs`, patterns in `words.json > readers`)
Read from the post's own words: launch days ("NET December 20", a NOTAM's start date, never another NOTAM date, never a day in a sentence about another rocket such as New Glenn or Falcon 9 unless it also names Starship or a flight number: `words.json > readers.launchDate.otherRockets`; after changing that rule, `node scripts/reread-launch-days.mjs <data dir>` lists what changes in stored launch dates and `--apply` writes it), closure notices (status, window), structured "New NOTAM" notices, arrivals and sections ([04-places-wording.md](04-places-wording.md)). Closures with a known window are one closure per window; the newest notice sets the status.

**Corrections to the AI's reading** (`src/core/localtime.mjs`, `words.json > readers.localTime`; the stored answers never change):
- A planned time with no time zone ("between 03:00 and 08:00 tomorrow morning") is the site's own wall time (Texas, or Florida for Florida places), and today, tonight and tomorrow count from the day it is there. A time with Central or Eastern named after it on its line is read in that zone; one whose zone is another, or stands elsewhere in the post, is left alone, and so is launch news. A plan with a day but no time counts from the day there too, unless the post names the date (SpaceX's "return to Starbase tomorrow", late on 21 Dec in Texas, was 22 Dec).
- A post that names a flight but no pad ("moved to the pad ahead of Flight 16") means the pad that flight launches from (Launch Library), never a guess.
- "In January" is the month, never the 1st (`fixMonthOnly()`): such a plan stays good until the month ends, is never "tomorrow", and joins the news that dates it.
- A day named without a year gets the year from `readers.yearTurn` ("Dec 30" in a January post is last year's). A launch day already over when the post went up is skipped, so "slipped from December 28 to January 10" reads as the 10th.
- Central and Eastern times follow the real US clock changes (`localTime.zoneNames`).
- A lifted airspace notice is dated by the window it was for ("Was: Dec 23, 19:08 → 22:29 UTC", `readers.notam.wasWindow`).

## Roundups
A roundup or recap post (the AI's `recap` flag, or a title in `words.json > recapPosts`; a pattern match beats the AI's "false") can only add a source to an event already recorded. It never creates an event or moves a date; if nothing matches it goes to `review.json > rejected`.

## Unnamed vehicles (`resolveVehicle()`)
A post that names its flight only considers that flight's vehicles. A landing goes to the one vehicle of that kind that has lifted off, and otherwise ('Mechazilla catches Starship!') to the landing on record within `steps.json > merge.unnamedLandingHours` (0.5) with no conflicting result. If that leaves none or both stages, the post is rejected, so a nameless landing is never stored, shown or pushed; without a flight number it takes its vehicle's flight, so it joins the landing on record.

"Super Heavy rolled out", "the ship is on the move": the AI returns `vehicle: null` + `vehicleKind`. The app picks the only plausible active vehicle using where vehicles are and which steps are open (`detail.from` = Gigabay → only Booster 24 is there). If two fit, the event is stored unnamed and is **claimed later** by the first named post about the same thing (`sameEvent()` allows an unnamed event to merge with a named draft). Unnamed after 72 h → `review.json > unnamed`.

When a post names its flight and also says booster or ship, it is that flight's one booster or ship, wherever it already is.

A post about a roll-out or stacking that names no vehicle first joins that step on record when its flight's vehicle has done it and still stands there (`merge.repeatOnRecord`, `stepOnRecord()`). After a catch, "being lowered into the launch mount" is about the caught vehicle, not a roll-out (`merge.afterCatch`, `caughtHere()`), and is not merged; nor is a move ending on the pad it was caught at.

A flight is archived 2 h after its last catch, while the ship still stands on the pad. So for `afterCatch.hours` the checker also looks at the archived landings (`filedLandings()`), and a nameless move can be the caught vehicle's ("Ship due to head back to the barn"). A vehicle already in a building of the production site is not going "back to the production site". If two vehicles still fit, it waits for a post with a name, and alerts then.

"Ship 43-2" (the trackers' name after a first flight) is Ship 43: `normaliseVehicle()` drops the count, so a vehicle keeps one id for life. Hand-written log cards may still show `B14-2`.

## Where a trip ends (`followPlace()` in `moves.mjs`)
What posts report beats what was planned (Booster 23's plan said Mega Bay 2; it went to Mega Bay 1), and a named building beats "production site". An arrival with no time ends the trip under way, never an older one.

## Guards (`rejectReason()`)
Rejected drafts go to `review.json > rejected` with the reason. Never merged:
- outcome (landing / flight_event) for a flight that has not launched (v1 once wrote "Booster 23 caught after Flight 16" before Flight 16 flew)
- a `done` event dated in the future
- a test article (`S43.1`) filed as a flight vehicle
- unknown type / status / place
- an assignment with no vehicle or flight, or a move whose start and end are the same place
- a landing whose vehicle can't be told
- propellant loading on launch day read as a cryo or loading test (`launchNight.notTests`); an aborted load still counts
- a step away from the place it needs (`needsPlaceKind`)
- a step or move for a vehicle that flew long ago ("Ship 24" for Booster 24; `steps.json > staleNews.flewLongAgoBehind`)
- a plan that names no day, for a step its vehicle has just finished where it still is (`staleNews.undatedPlanAfterDone`)
- news about a flight whose log card is written by hand, Flights 1 to 15 (`steps.json > flownFlights`, `core/flown.mjs`)

## Merge (`mergeDraft()`): earliest first, best later
- Same event = same type + same vehicle (or unnamed of the same kind) + within the type's time window + no conflicting detail (a 1-engine and a 6-engine static fire on the same day are TWO firings; v1 merged them and swallowed the big push).
- Same-event windows are in `steps.json > merge.matchHours` (test steps 48 h); the closest match wins. A different engine count, place or flight phase (`detail.phase`: ascent, hot staging, ship in space…) is always a different event (so is a different launch state: `merge.sameDetail`, a go never joins a scrub), so each phase keeps its own slot in the log card's photo story. Ids include place and status, and a clash gets `-2`. A closure's purpose counts only for an open step (`merge.closurePurposeNeedsOpenStep`).
- A late "moving to the pad" post about a vehicle already standing there joins that roll-out; once it has been anywhere else since, it is a new one. A finished move says where the arrival post says, not where the plan said. A plan that named no day takes the day a later post gives.
- A backfill rebuild that lands on the same event keeps its first-seen stamps, so a re-run writes the same bytes.
- On merge: add the source (dedupe by URL), raise the status if higher, take a more precise time, raise certainty if a confirmed source arrives, recompute the photo. The sentence never changes.

## Credit and photos (no AI looks at images)
- Credit (`creditOf()`): 1) quoted post's author; 2) credit text in the post (`📸 @x`, `via @x`, `credit: @x`, `photo by @x`); 3) the poster. Link goes to the original. On screen the credit is a small **logo badge** of the source (bottom right of the photo, like v1), never the name in text.
- Photo rank = the better of the original's rank and the poster's rank (Blobifie relaying an RGV photo counts as rank 2).
- **A photo belongs only to the event it shows.** A later post that merely mentions an earlier step ("Ship 43 rolled back to Mega Bay 2 after completing its cryo test" + a photo of the rollback) adds its link to the cryo card but never its photo. The cryo card keeps the ship during the test. Enforced by `photoOfThis` + `mergeDraft()` (tested).
- **Only the top sources show photos automatically**: SpaceX (rank 1) and the photographers (rank 2: RGVaerialphotos, StarshipGazer, NASASpaceflight). A card with **no photo is better** than a dark, confusing or mid-move one (Bernardo, 13 Dec). Livestream stills and tracker/relay photos (ranks 3-4) are kept as candidates, never shown unless Bernardo picks one.
- Choice (`choosePhoto()`): lower rank wins; **SpaceX replaces at any time**; a rank-2 photo replaces only within 48 h of the event; a card with **no** photo takes the first rank 1-2 photo whenever it arrives; same rank → **newest post wins** (later shots are often better); skip images under 1000 px wide or portrait.
- **Hand picks** (`photoLock`, with `pickedAt`) stay forever, with one exception: a SpaceX photo of the same milestone posted **after** the pick replaces it (newest SpaceX shot) and the lock is released. A hand-picked SpaceX photo never changes. A SpaceX photo posted before the pick never overrides Bernardo's choice.
- **Flag for Bernardo** (`photoReviewItem()`): a record card still without a photo 24 h after the event goes into `review.json > photoReview` with its rank 3-4 candidates. The menu shows a small dot while that list is not empty. The item clears itself when a top-source photo arrives. On the review page Bernardo can pick a candidate or paste a link (saved as a hand pick, `photoLock` + `pickedAt`).
- What the Road page shows is decided by the display rules in `config/cards.json` (see `07-screens.md`, Card photos): the photo stored here is shown only when its rank is in `realPhotoRanks`; otherwise the category's standard photo or a labelled placeholder.
- **Never flat bars.** Photos fill 16:9 with cover cropping. If cropping would cut off the vehicle, the photo is listed in `review.json > needsFill`; Bernardo approves any AI-extended version before it ships. A test checks that no card image is padded with flat colour unless it is flagged.

## Pad work tasks (21 Dec)
- `pad_work.wordsRequired`: a chopstick test stands only when the post's own words say test or cycling next to chopsticks, even if the AI picked it. "Chopsticks are now in the launch and catch position" becomes unnamed work, which is never shown.
- `pad_work.wordsWin`: exact patterns (quick disconnect test, suppression test, service structure removed) name the task whatever the AI picked. Only the post's own words count, never a quoted post's.
- `pad_work.differentTasksApart`: two different named tasks are never one event, so a deluge test can't disappear into the mount work of the same day.
- After changing these rules, `node scripts/reread-pad-tasks.mjs <data dir>` re-reads the stored records from stored text (dry run first, then `--apply`; no X or AI calls).
