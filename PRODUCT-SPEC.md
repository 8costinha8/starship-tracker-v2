# Starship Tracker: Product spec (v2, updated 18 Dec 2026)

Plain-language description of what the app is and how it behaves. The technical detail is in `guide/` (index: `guide/README.md`); the newest decisions are in `HANDOVER.md` section 7.

## 1. What it is
A free, ad-free mobile web app that shows exactly where SpaceX's Starship programme stands: where every booster and ship is right now, what's next for each, when the next flight is, and the story of every flight so far. It updates itself from trusted sources and sends a push when something happens.

**Who it's for**
- **The owner first:** a fan who wants every detail as it happens, in a calm, clean place.
- **Starship fans** who follow every test and launch.
- **Space enthusiasts later**, who want the big moments without the noise.

**The promise:** fast, accurate and calm. Know what happened minutes after it happens, in plain words.

## 2. How people use it
- **A normal morning:** an 08:45 recap of anything that happened overnight, then a glance at where the vehicles are.
- **A test week:** pushes when a test completes or a vehicle moves between sites. The "next" line shows what's coming.
- **Launch night:** a countdown, pushes for liftoff, each stage's result and the catch, and a reminder 10 minutes before the ship's catch. The flight log fills in afterwards.
- **Back after a week away:** the Updates page shows everything newest first, grouped by day.

## 3. Screens

### Flight Log
- **Upcoming flight card**
  - Top-left chip: "NET 20 Dec" while the date is provisional, or a countdown once SpaceX has a target time within 7 days. The date appears once: when the chip shows the date, the Date row is hidden.
  - Site, vehicles and the mission goal: a short, plain story of the flight ("The booster comes home minutes after launch. The ship follows a day later. The tower will try to catch them both."). It is worked out again from the current plan on every update, follows the landings, and is left out while the plan is unknown.
  - A yellow "next" line, e.g. "Next → Both vehicles · Roll to the pad for stacking / testing".
- **The Road pill**
  - Six dots and "N of 6 done": cryo tests, Raptor engines, static fires, pad activity, FAA licence, launch date.
  - It opens to one line per category, and tapping a category shows its story, newest first and grouped by vehicle.
  - Tapping an entry opens that card on the Road page.
- **"N days since the last flight".**
- **Past flights:** one card style for every flight, with a thumbnail, outcome, date and vehicles. Opening one shows the headline, story, a moving photo gallery, highlights and the archived Road pill.

### Road to Flight N (the next two flights)
- **A flight switch** ("Flight 16" | "Flight 17").
- **"Where they are now" tiles:** the vehicle, its place and since when (white), and the next step (yellow).
- **One card per vehicle**, showing "N updates".
  - The dashed next step sits on top.
  - Below it, one card per category, newest first. Each shows the latest update with its photo and View on X.
  - Older updates in the same category sit underneath as earlier updates, each with its own link.
- **The General card:**
  - Launch date (with its full history)
  - FAA licence
  - Airspace (latest notice only)
  - Pad activity: work at this flight's own launch site that doesn't involve a vehicle
- **"All updates"** opens the Updates page.

### Updates
Completed milestones only, newest first, grouped by day. No moves, road closures or notices.

### Review (owner only, from Phase 6)
Cards waiting for a photo, things the app couldn't understand, and conflicts between sources.

## 4. How progress is understood
- **Every post becomes facts:** which vehicle, what happened, where, when, and how far along (planned, happening, done, stopped, cancelled).
- **Every screen is worked out from these facts**, so nothing is stored twice.
- **A post is read once and the answer is kept**, so history never shifts by itself.
- **Fixed steps per vehicle:** cryo, Raptors, static fire, final roll-out to the pad, stacking, launch, landing.
- **Optional steps** (wet dress rehearsal, spin prime) appear only once announced or done.
- **Steps nobody announces** are worked out from later steps, e.g. "Raptors installed by 9 Dec".
- **Repeats renumber themselves:** "its first cryo test", then "its second cryo test".
- **A stopped attempt** never undoes a completed step.
- **The "next" line:**
  - Imminent beats important, and it never points backwards.
  - It fits where the vehicle is now.
  - Engine installs are never "next".
- **Moves:**
  - Every move updates the tile.
  - A move for a milestone is a notification only, and the milestone tells the story.
  - A move for pad testing with no milestone is kept as Pad activity.
  - Long trips between sites are condensed into one journey card.
- **Each flight has its own launch site** (Starbase Pad 2, Kennedy LC-39A, and so on), taken from the data.

## 5. Notifications (Phase 5)
- **Big, at any hour:** a static fire done, a launch date set or moved, the FAA licence, liftoff, a catch or loss, a scrub, a vehicle scrapped or swapped.
- **Normal:** milestones done, moves between sites, road closures for a roll-out, aborted tests.
- **Never:** shuffles inside one site, repeat posts, steps that were only worked out, anything stale.
- **One push per event.** A second only if it moves forward (on the move → arrived).
- **An 08:45 UK recap** of the night, only if something happened.
- **During the build, pushes go to the owner only.**

## 6. Sources and photos
- **A fixed list of trusted accounts:**
  - Official: SpaceX, FAA, and Elon Musk for Starship statements only.
  - Core trackers and photographers.
  - Second-line accounts, always credited to the original poster.
  - Launch Library for dates. News sites are for confirmation only.
- **A free word filter** drops irrelevant posts before any AI is used.
- **The AI only extracts facts.** It never writes the words on screen.
- **Earliest first, best later:** the first trusted post creates the card, and better sources upgrade its link and photo.
- **Photos:**
  - Only SpaceX and the top photographers may appear automatically, and no photo is better than a bad one.
  - Until the photo rules are proven, cards show placeholders, and the owner picks which cards get hand-picked photos.
  - Photos never have flat bars.
  - Tapping a photo opens its post.

## 7. Content rules
- **All sentences come from fixed patterns:** same situation, same words.
- **No hedge words.** Say it plainly, or say less.
- **Status words:**
  - Launch date: "Not yet", "NET", "Confirmed".
  - Categories: "Not yet", "In progress", "Complete".
- **Yellow means next.**
- **No source names in text.** Use a logo badge on photos and a "View on X" link instead.
- **British spelling.**

## 8. Quality bar
- Loads in about 2.5 seconds on a phone, installs to the Home Screen and shows two columns on desktop.
- Free hosting. The only running costs are X reads and AI calls, kept small and measured daily.
- It checks itself, and must alert the owner when it stops working.
- Every rule has a test, and two refreshes in a row give identical results.

## 9. Not now
- More than two upcoming flights.
- Other rockets and companies.
- Accounts and languages.
- Paid extras.
- A public launch, until v2 has run alongside v1 through at least one launch.
