# 1. What the app is, and the golden rules

How to work on this repo (session routine, hard rules, what needs Bernardo's yes) lives in `CLAUDE.md`. This file is the product's foundations.

## What the app is

Starship Tracker is a free, ad-free web app (PWA) for following SpaceX Starship. It is built for Bernardo first: he wants to **know every little thing that happens at Starbase** (via push notifications) while the app itself stays a **clean, calm record** he can come back to: a "safe place" that later could be sold to other fans.

Four jobs, in this order of importance:
1. **Where is everything right now?** Each booster and ship: where it is, its latest test, what's next.
2. **When is the next flight, and how close is it?** The upcoming card and the Road pill.
3. **What just happened?** Latest updates, newest first.
4. **What happened before?** The flight log: one card per past flight, all in the same style.

v2 is the only app in use. Its link: `https://8costinha8.github.io/starship-tracker-v2/`. v1 (`8costinha8/starship-tracker`) was switched off on 18 Dec 2026 (its workflows are disabled; the site stays up, frozen). v1 is still the design reference; never push to it.

## The ten golden rules

1. **Two layers.** The *live layer* holds signals (road closures, "on the move", planned tests). Signals can push but are never archived; they turn into a record entry or expire. The *record* holds outcomes (a test done, a rollout done). The app's cards show the record.
2. **Every post becomes an event record.** One small, fixed-shape object ([03-events-steps.md](03-events-steps.md)). Cards, tracker, dots, the next line, pushes: all are **worked out from events every time**. Nothing is stored twice.
3. **Collecting is separate from showing.** The checker collects events. The app shows them. A change to how something is shown can never break what was collected.
4. **The AI only fills in forms.** One batched AI call per run turns posts into drafts using ONLY ids from the config (steps, places, types). The AI never writes a sentence the user sees; a test fails if AI text reaches a card, line, row or tile.
5. **All sentences come from wording patterns** in config. Same situation, same words, everywhere.
6. **No hedge words. Say it plainly, or say less.** Never "estimated", "unconfirmed", "unofficial", "implied", "likely", "expected". If the app is not sure of a day, it shows the month. A test enforces this.
7. **Earliest first, best later.** The first trusted post creates the card at once. Better sources (SpaceX, photographers) later upgrade its source, photo and time. The sentence does not change.
8. **One push per event per status step up** (planned → happening → done). Never two pushes for the same thing.
9. **Unknown things go to Bernardo, not into the app.** Unknown event types, unclear vehicles that never resolve, rejected drafts: all go to `data/review.json`.
10. **Small, tested, config-driven.** Rules live in config + `src/core` (pure functions) + `tests/scenarios.json`. Everything else is plumbing.

Two more, agreed 14 Dec: **every piece of information has one home and appears once**, and **never blank known information while waiting for new data**. **History never shifts on its own**: stored AI answers are reused ([05-reading.md](05-reading.md)).

## Words used in this guide

- **Event**: one fact (a step or an event type) with status, time, place, sources.
- **Draft**: what the AI reads from one post before guards and merge.
- **Live layer**: planned/happening signals; push, then expire or become a record.
- **Record**: done/aborted outcomes; the cards.
- **Implied / doneBy**: a step proven by a later step; shown as "… by {date}", never pushed.
- **Earlier updates**: how one item changed over time (a date moved, a closure cancelled). Duplicate posts of the same news never show.
- **Next flight**: the lowest flight number that has not launched. **Next two flights**: the app's scope today (grows later).
- **Admin**: Bernardo's devices.
