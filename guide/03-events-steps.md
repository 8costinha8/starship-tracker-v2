# 3. The event record and steps

## The event record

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

More fields, added 14 Dec:
- `atPrecision: "by"`: a post reports a done test without a date. It joins the one on record, or reads "by {date}" (the post's date). Never use the post date as the event date, or the vehicle's current place.
- **Versions** (`merge.keepVersions`): events store their versions (status, at, window, when changed). The launch date history is built from them ([04-places-wording.md](04-places-wording.md)).

## Who flies which flight (`fleet()`)
A flight's booster and ship come from `assignment` events: a post ("Booster 25 for Flight 18"), a seed (`checker.json > seeds`), or, when neither has paired them, Launch Library. Outside the launch window the checker reads one next flight's detailed record at most every `llVehiclesEveryHours` (`feeds.mjs > refreshVehicles`) and keeps one silent assignment per flight and kind (`ll-f<flight>-<kind>`, `detail.launchLibrary`, `fleet.mjs > llAssignments`). `fleet()` ignores it once a post or seed names that vehicle, or that flight's booster or ship. Unnamed posts ("the booster") then resolve through `resolveVehicle()`.

## Steps: the heart of the app

`config/steps.json` lists every step a vehicle goes through. Each step has:

| Property | What it does |
|---|---|
| `kind` | `core` (every flight) or `optional` (sometimes) |
| `order` | position in the sequence, per vehicle kind |
| `importance` | for the 'next' line: launch 100, static fire 80, stacking 70, wet dress rehearsal 70, spin prime 60, to the pad 50, payload loading 45, cryo 30, Raptors 10 |
| `canBeNext` | `true`, `false` (Raptors: never "next", nobody announces it) or `"onlyIfAnnounced"` (optional steps) |
| `canRepeat` | repeat rounds (cryo, static fires...) |
| `impliedBy` | per vehicle kind: later steps that prove this one happened |
| `needsPlaceKind` | where the vehicle must be for this step (stacking needs a pad) |
| `typicalPlaces` | where it usually happens (helps resolve unnamed vehicles) |
| `push` | push level per status: `big` / `normal` / `silent` |
| `wording` | every sentence for this step ([04-places-wording.md](04-places-wording.md)) |

**Step states** (computed by `stepStates()`):
- `done`: at least one done event. `rounds` = how many.
- `doneBy`: no done event, but a later step proves it. Card text uses `wording.doneBy` ("Raptors installed by 5 Dec"). Never pushed.
- `inProgress` / `planned` / `notYet`.
- `hidden`: optional step with no event at all.

**Rules agreed with Bernardo**
- **To the pad** is a milestone only for the **final roll-out for stacking and launch**, for both booster and ship (`to_pad.countsOnlyAfter`: cryo and static fire first; booster order 45). A booster static fire at the pad does not imply it. Earlier trips to the pad are moves (below).
- **Engine installs** are worked out from the earliest later step that needs engines (`steps.engines.impliedBy`, `to_pad` first): "Raptors installed by 9 Dec". Never "next".
- An **aborted** attempt always shows as a card in that vehicle's section ("Static fire attempt stopped"). If the step was never completed it stays open (can be "next"). If it was completed before, it **stays done**.
- **Repeats** are one card per category: the latest round heads the card and older rounds are its earlier updates ([07-screens.md](07-screens.md)). Repeat wording renumbers itself ([04-places-wording.md](04-places-wording.md)). A repeat test that started and ended when the vehicle left is its own round, dated when it started (`endedTests`).
- **Optional steps** (wet dress rehearsal, spin prime, extra rounds, loading tests, payload loading) count once they are announced or have happened. They can only become "next" when announced.

## Moves

Every move updates the vehicle's tile. Whether it also becomes a card:
- A move **for a milestone** (to Massey's for cryo, to the pad for a static fire) is a notification candidate only, because the milestone card tells that story (`merge.moveIsStep`: the final move to a pad is the roll-out card).
- A move **for something with no milestone** (chopstick tests, pusher tests, fit checks) is kept as **Pad activity** on that vehicle's card (`pad_work`, `detail.forStep` empty).
- A move **with no known purpose** is a notification candidate only.
- **Long journeys** (e.g. B24 from Starbase to Florida, `steps.journey`) are one Pad activity card with 3 to 5 real stages as earlier updates. Road stops like Highway 4 are notifications only. `merge.arrivalJoinsTrip`: one voyage, one entry.
- A move to where the vehicle already is joins its arrival; a move never starts where it ends; a move needs a destination and a vehicle (or ship/booster).
- **Stacked away from a pad** (`stacked.awayFromPlace: "move"`) becomes a finished move there (`guards.reshapeAway`).

## The one 'next' line (`nextMove()`)

1. Candidates: each active vehicle's first open core step **after its furthest done step** (never points backwards), plus announced optional steps. A done repeatable step is next again only when a post announcing it was posted after the last done round.
2. **Next fits where the vehicle is now** (`needsPlaceKind` + `nextMove.goTo`): back in a Mega Bay means "Roll to the pad" next.
3. **Imminent beats important**: a candidate with a planned/happening event within 48 h, or a live signal for it (road closure / airspace notice / move to a pad) in the last 24 h, wins. Earliest first. A signal for one flight never counts for another flight's vehicles. A planned or started step older than `nextMove.staleAfterHours` no longer counts.
4. Otherwise highest importance. Tie: earlier planned time, then booster before ship.
5. Text (`steps.nextLine`, `wording.nextLine`), yellow: "Next → Both vehicles · Roll to the pad for stacking / testing". It says "for stacking / testing" until a post states the purpose. It shows under each tile and under the upcoming card's description, and as the dashed card on top of the Road page vehicle card (same words as the tile).

## Counts and dots

- **Road page vehicle card:** "N updates" (`steps.json > roadCount`, `core.updateCount`): the cards shown, not counting the next step. No dots and no "3 of 5".
- **Upcoming card pill** ("Road to Flight 16" + six dots + "X of 6 done"): v1's six categories (cryo, Raptors, static fire, pad, licence, launch date). A vehicle milestone is full when every active vehicle has it, half when one does. The pad dot says where vehicles are now (`progressChip.overview.byMilestone.pad.now`, `onlyWhileAt: "pad"`). Launch date: empty dot = Not yet, half = NET, full = Confirmed. The pad dot counts a vehicle only while it is at the pad (`onlyWhileAt`), or for good once it has flown.
