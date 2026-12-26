# src/core: what each function does
Pure rules (no network, no DOM, no clock): pass `cfg` and `now`. Import from `index.mjs`. App: `makeCfg({steps,places,sources,words})`; Node: `loadConfig()`.
## Screens: use these, never re-implement the rules
- trackerTile(events, vehicle, cfg, now) -> {phrase, place, since, name}: "Where they are now" tile (Road). sinceLabel(iso) -> "since 8 Dec". tileLine(tile) -> the tile's white line.
- stepStates(events, vehicle, cfg) -> state per step (done, doneBy, inProgress, planned, notYet, hidden). Base of cards, dots, next.
- vehicleCards(events, vehicle, cfg, next) -> cards newest first, dashed next card on top (Road vehicle section).
- vehicleDots(events, vehicle, cfg) -> {dots, done, total}: dots and "3 of 5" (Road vehicle header).
- stepSentence(event, round, cfg) -> the one sentence for a step event (cards, Updates, pushes).
- nextMove(events, flight, cfg, now) -> {text, vehicle, step, imminent} or null: the one next line (upcoming card).
- vehicleNext(events, vehicle, cfg, now) -> {step, text} or null: one vehicle's own next (tiles, next card).
- candidates(), nextText(): the parts of nextMove; no screen calls them.
- generalCards(events, flight, cfg, now, ll2, trackerDates) -> General card rows (Road).
- updatesFeed(events, flights, cfg, now, dateLog) -> [{day, items}] newest first (#/updates).
- progressChip(events, flight, cfg, dateLine) -> {dots, done, total, label}: six-dot chip (upcoming card).
- launchDateLine(ll2, trackerDates, cfg) -> {text, official, day}: "NET 16 Dec", "NET December" or "No date yet"; once dateConfirmed, "20 Dec · 21:00 UK".
- fleet(events), vehiclesForFlight(events, flight), activeVehicles(events, flights, kind): who flies which flight (Road).
- choosePhoto(ev, cfg, now) -> the card photo (SpaceX and photographers only). photoCandidates(ev, cfg) -> every usable photo.
- photoReviewItem(ev, cfg, now) -> {eventId, candidates} or null: card still without a photo after 24 h (review page).
## Checker (Phase 3+)
- passesFilter(post, cfg) -> {pass, why}: the free word filter. creditOf(post, cfg) -> {credit, creditUrl, photoRank, factTier}.
- draftSchema(cfg), draftPrompt({posts, tracker, nextFlights, cfg}): JSON schema and prompt for the one AI call.
- applyPostMediaRule(drafts): when one post gives several drafts, only photoOfThis drafts keep its photo. Run before merging.
- resolveVehicle(draft, events, flights, cfg) -> vehicle id or null (unnamed). currentPlace(events, vehicle) -> place id.
- fixLocalTimes(post, drafts, cfg, whereIs), fixUnnamedPads(post, drafts, cfg, padOf): correct AI drafts from the post's words before anything else.
- lookBack(draft, {events, lastFlownFlight, flown, cfg, text}) -> the flown flight it looks back at, or null. ownFlight() fixes "B18 flight 2".
- rejectReason(draft, {now, lastFlownFlight, launchHappened, cfg}) -> null or a reason (goes to review.json).
- sameEvent(existing, draft) -> bool. mergeDraft(events, draft, cfg, now) -> {events, event, prev, created}; newerValueWins keys update and raise ev.rev.
- pushDecision(prev, ev, cfg, {now, pushLog, seeding}) -> {level, rev, title, body, link} or null (log rev with the push). pushText(ev, cfg, now) -> {title, body, link}.
- recap(pushLog, now, lastRecapDay) -> {day, push} or null: the 08:45 UK overnight summary.
- ll2Precision(p) -> month, day, hour, minute or second from a Launch Library value.
## Small helpers
- config.mjs: isStep, statusRank, account, configuredPushLevel, wordingOf, milestoneOf, orderOf, purposeOf: lookups in cfg.
- util.mjs ids: normaliseVehicle, vehicleKind, vehicleName, isTestArticle. Text: ordinal, numberWord, fill.
- util.mjs time (London): londonParts, londonToUtc, shortDate, monthName, relativeWhen, hoursBetween. Sorting: byTimeAsc, byTimeDesc.
