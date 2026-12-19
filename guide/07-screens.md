# 7. Screens

Match v1's current "energy" look: `config/theme.json` has every colour, font, radius and motion value (dark navy #0D111D, cards #161C2C, ignition orange #FF6A3D, Manrope body, Space Grotesk numbers). Mobile column max 440 px; from 900 px wide two columns (Flight Log left, Road right) like v1. Tap targets 44 px. No text under 11 px. Respect reduced motion. Glows: INSET only (v1 lesson: outer glows spill and get clipped into hard boxes). **Yellow means next.** Lists go **newest first**.

The app reads `events.json`, `state.json` and `flights-auto.json` (refresh every 2 min and on focus). The upcoming card, its pill, the Road page and `#/updates` all read one model (`src/app/live.js`), so each fact has one home.

## Header
Round menu button (left) · two pills: "Starship · Flight Log" and "Road to · Flight 16" (active pill uses `gradients.headerPill`) · swipe between the two pages like v1.

## Flight Log page

### Upcoming card (v1 layout)
- Rows: Date, Site, Vehicle, then the description, then the yellow next line ([03-events-steps.md](03-events-steps.md)), then the Road pill. No "as of" line.
- **Date chip** (top left) and Date row (`dates.chip.hideDateRowWhen`, `core.chipState` / `dateRowShown`):
  - Provisional date: the chip shows "NET 20 Dec" and the Date row is hidden, so the date shows once.
  - **Countdown**: when Launch Library's status is Go or TBC, precision is hour or better, and launch is within 7 days, the chip shows a ticking T– countdown (`countdownChip`, tags in `dates.chip.countdownTags`, statuses in `dates.chip.countdownStatuses`) and the Date row comes back. The same goes for the live and scrubbed states.
  - Once the date is confirmed (Go), the Date row reads "20 Dec · 21:00 UK" ([04-places-wording.md](04-places-wording.md)).
- **Road pill**: "Road to Flight N" + six dots + "X of 6 done" ([03-events-steps.md](03-events-steps.md)). It expands in place into one line per category (icon, title, status chip, one-line summary). Tapping a category opens only that one: v1's vertical rule with vehicle groups, the newest group on top and newest first inside; every earlier update carries its post link. Tapping an entry opens the Road page at that card with a highlight glow.
- **Category status words**: Launch date "Not yet" (empty dot), "NET" (half dot), "Confirmed" (full dot, filled chip; only Go counts). The status is never a date or time, and the chip is outlined unless confirmed. Pad activity "In progress" (half dot) once there's been pad testing, "Complete" once both vehicles have made their final roll-out. The pill's Pad activity row shows site-only pad work, tasks joined naturally (`pad_work.summary`).
- Calmer launch date style (approved 14 Dec) in `styles.css`.

### Below the upcoming card
1. "24 days since the last flight" connector.
2. **Past flight cards, ONE template for all flights** (v1 problem: flights 1-12 look older than 13-15). Collapsed: thumbnail, "FLIGHT 15", outcome pill (success / partial / failure colours from theme), date, pad, "V3 · B22 / S42". Expanded: headline, story, photo gallery (swipe; narrative order like Flight 15's), highlights link, the archived Road pill ("Road to Flight 15 · 6 of 6 done") that opens the timeline boxes. **From Flight 16 on this pill and its boxes are built automatically from the event record when the flight launches** (`archivedRoad(events)`, written once into `data/flights-auto.json`, `checker.json > archivedRoadFrom`); only Flights 1-15 use hand-copied `road` blocks in `content/flights/N.json`. The collapsed pills use two looks from `config/theme.json > pills` (upcoming card: outlined, past cards: soft). **Automatic log card (19 Dec, PR 23):** once the checker archives a flight at mission end, its log card is built from `flights-auto.json > flights[].log` with fixed wording (`config/cards.json > autoLog`, `src/core/autolog.mjs`) and the upcoming card moves to the next flight at once. Outcome: ship lost after reaching space = partial, on the way up = failure, no ship result = no pill; ship home = success, or partial if the booster was lost. Thumbnail = first filled photo story slot in `thumbSlots`, else an empty box. A missing `content/upcoming/N.json` falls back to `autoLog.upcoming`. A hand-written `content/flights/N.json` or `content/upcoming/N.json` still wins. Off switch: `autoLog.enabled: false`.
   Data = `content/flights/N.json` (curated by humans: headline, story, photos, highlights) merged with `data/flights-auto.json` (facts from the checker). The bot never writes `content/`.
3. **Flight photo story** (Bernardo, 19 Dec 2026; rules and switch in `config/cards.json > flightStory`). From Flight 16 on, each flown flight gets eight slots in this order: Rollout, Liftoff, Climbing, Hot staging, Booster return, Ship in space, Reentry, Landing. They sit in the flight's existing photo carousel and its sliding animation, no new layout: only on the flight's log card (in place of its gallery), never on the upcoming card (Bernardo, 19 Dec). The checker collects photos from liftoff so the slots are ready when the log card appears. Only new X photos fill a slot; a slot with none is an empty dashed box with its name, never a standard photo.
   - A photo reaches a slot only through an event it shows (`photoOfThis`) that matches the slot's `match` list (event type, flight phase, vehicle kind), posted from `beforeHours` before liftoff (Rollout: 10 days) to `openHours` (72 h) after it. Climbing is the `ascent` phase of `flight_event`.
   - Any source with a `photoRank` can fill a slot. Lower rank wins (SpaceX replaces any lower-ranked photo); equal rank goes to the larger landscape photo (no AI looks at images, so size stands in for "cleaner"); a tie keeps the photo in place. A photo never fills two slots, and a filled slot is never emptied. After `openHours` the story is frozen.
   - Built by `src/core/story.mjs` (`buildStories`, `storySlots`) in the checker's own step (`src/checker/story.mjs`) into `data/flights-auto.json > stories`. **Switch off:** set `flightStory.enabled` to `false` and push to `main`; the checker stops filling and the app hides the strip.

## Road page

1. **Flight switch**: one segment per upcoming flight, labelled just "Flight N" (today "Flight 16" | "Flight 17").
2. **Site line**: shown only for flights not on the upcoming card (`model.flights[0]` is hidden, since the upcoming card already shows it).
3. **"WHERE THEY ARE NOW"**: tiles in a 2-column grid, one per active vehicle on the selected flight ([04-places-wording.md](04-places-wording.md)). Below: "Last update 2h ago".
4. **One card per vehicle** (booster first): header = name + "N updates" + chevron (no dots). Open: the **next step on top as a dashed card**, in the same words as the tile, then **one card per category** (`steps.oneCardPerCategory`), ordered by latest update, newest first. The latest update is the card: milestone label + icon (top left, milestone colour), date (top right, small), sentence, "View on X" link (credited original), photo (16:9, cover, source logo badge bottom right, never padded with flat bars). Older updates of that category are its **earlier updates**, each with its own View on X, showing how one item changed over time; an earlier update identical to the headline is dropped, duplicate posts never show, and an empty drawer is never shown.
   **Card photos and categories (18 Dec, `config/cards.json`, `core/cards.mjs`; display only, the record and the pill are untouched).** Every card starts from its category's standard photo, chosen by vehicle type (B = booster, S = ship), so no card is empty: cryo (booster B23, ship S44), static fire (booster B23, ship S43), pad activity (booster: Bernardo's chopsticks photo, ship: S43 on the pad). A stored photo replaces the standard only when its source rank is in `realPhotoRanks` (now `[1]`, SpaceX; photographers within 48 h come later), so a booster's pad card uses SpaceX's own post when there is one. Pad activity has `useVehiclePhoto`: when the card's own update has no allowed photo, the vehicle's newest allowed pad photo (even from a roll-out post that is no card, `displayCards(..., events)`) still beats the standard. The booster standard is Bernardo's booster-on-the-pad photo. A standard photo's badge shows who took the photo (its `credit`), but tapping it opens the card's own milestone post, the same post as View on X (Bernardo, 19 Dec); once a real photo replaces it, badge and link both open that photo's post. A category with no standard photo for that vehicle type shows a dashed box "{label} photo to come". Moves show no photo. Raptor, Stacking, and Launch and Landing (`show: false`) leave the vehicle cards; Stacking (`home: general`) joins the General card inside the Pad activity card (`cards.json > general.joins`), each line naming its vehicle ("Booster 23: Stacked on Pad 2"); Launch and Landing photos belong to the flight log. The dashed next card always stays. New vehicles and flights follow this with no code change; to change a photo, edit the file name in config and add the image under `public/images/standard/`.
   - A vehicle's pad work with no milestone is its own Pad activity card; pad work for a milestone is that card's earlier update (`pad_work.detail.forStep`). Long journeys are one card ([03-events-steps.md](03-events-steps.md)).
   - Done card: 1 px border in the milestone colour (~60%), background tint (~8%), optional inset glow. Next card: dashed border.
   - Removed vehicle (scrapped/lost/retired): stays in its flight, pill next to its name ("Scrapped"), card moved to the bottom and closed; the replacement appears as a normal vehicle card.
5. **General card**: four rows, Pad activity first (Bernardo, 19 Dec; `cards.json > general.order`), then Launch date, FAA licence, Airspace.
   - **Launch date**, with the launch date history in its drawer.
   - **FAA licence** ("No Flight 16 licence yet" / "FAA licence granted…").
   - **Airspace**: the newest posted notice only ("Closures for a launch on 21 Dec").
   - **Pad activity**: only work with no vehicle (deluge, tower work, chopsticks alone), and only at that flight's own pad (`flightPad`: Pad 2 for Flight 16, LC-39A for Flight 17). Always one card: the newest of that pad work and the vehicles' Stacking is the headline, everything else its earlier updates, newest first (`cards.mjs > generalSection`). The merged card shows no photo.
6. Default: every card of the NEXT flight open; later flights closed. Each card is its own box with clear spacing (Bernardo: must not read as one long list).
7. Deep links: `#/road/16/S43?m=static_fire&e=<event id>` opens the Road page at that card and lights it up (v1's highlight).

## Updates page (`#/updates`)
Completed milestones only (`steps.json > updates`), for vehicles on the shown flights, newest first, grouped by London day. Each row: milestone colour chip, vehicle, sentence, time, credited link. The 08:45 recap opens here.

## Menu
Notifications (on/off; later "Big only" / "Everything"), About, Feedback, and in admin mode (five taps on "Version 2", or `?admin=1`, remembered in localStorage inside try/catch) the push card and **Review**: shows `data/review.json` so Bernardo can act on new types, unnamed events, rejected drafts, photo reviews, filter suggestions and conflicts. The menu shows a small dot while the photo review list is not empty.

## Small things v1 taught us
- Load fonts with one `<link>` in `index.html` (an `@import` blocked v1's whole stylesheet).
- `viewport-fit=cover` + safe-area insets for the iPhone Home Screen app; status-bar style black-translucent.
- Visitor counter: GoatCounter script with `?ref=` support (Bernardo creates the GoatCounter code; leave a placeholder). Links shared on X use `?ref=x`.
- Link preview (Open Graph) tags like v1, pointing at the v2 URL.

