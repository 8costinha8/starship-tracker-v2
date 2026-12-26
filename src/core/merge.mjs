// Turning drafts (what the AI read from ONE post) into events. Earliest first, best later:
// the first trusted post creates the event; later posts about the same thing add a source, can raise
// the status, sharpen the time, raise certainty and offer a better photo. Wording never changes.
import { statusRank } from "./config.mjs";
import { hoursBetween, vehicleKind } from "./util.mjs";
import { stepStates } from "./steps.mjs";
import { activeVehicles, fleet } from "./fleet.mjs";
import { choosePhoto } from "./photos.mjs";
import { currentPlace, justCaught, repeatArrivalIdx, tidyMove, stepIdxForMove, stepOfMove, absorbMoves, tidyClosurePurpose, followPlace, endsTrip } from "./moves.mjs";

export { currentPlace };

const BY_FLIGHT = new Set(["launch_date", "licence", "mishap_investigation", "launch", "landing"]);
const PRECISION = { by: -1, month: 0, day: 1, hour: 2, minute: 3 };
const PERIOD_HOURS = { month: 31 * 24, day: 24, hour: 1 };

/** Are draft and existing event the same real-world thing? Time windows: config/steps.json > merge.matchHours. */
export function sameEvent(ex, d, cfg) {
  if (ex.type !== d.type) return false;
  if (BY_FLIGHT.has(d.type)) return ex.flight === d.flight && (ex.vehicle || null) === (d.vehicle || null);
  if (d.type === "assignment") return ex.vehicle === d.vehicle && ex.detail.flight === d.detail.flight;
  const vehicleOk = ex.vehicle && d.vehicle ? ex.vehicle === d.vehicle
    : !ex.vehicle && d.vehicle ? (ex.vehicleKind === vehicleKind(d.vehicle)) // an unnamed event can be claimed by a named post
    : !ex.vehicle && !d.vehicle ? (ex.vehicleKind || null) === (d.vehicleKind || null)
    : false;
  if (!vehicleOk) return false;
  // a named move claims a nameless one only within the same site (24 Dec: Booster 24 took over 'a booster to Massey's', likely Booster 25)
  if (d.type === "move" && !ex.vehicle && d.vehicle && ex.place && d.place && cfg && siteOf(cfg, ex.place) !== siteOf(cfg, d.place)) return false;
  const a = ex.detail || {}, b = d.detail || {};
  // closures: a known window decides (a cancelled or lifted closure and a new one for another window are two closures)
  if (d.type === "road_closure" && a.windowStart && b.windowStart) return Math.abs(hoursBetween(a.windowStart, b.windowStart)) <= ((cfg && cfg.merge && cfg.merge.closureWindowHours) || 1);
  // merge.arrivalJoinsTrip: an update or arrival joins the open move to the same place (a barge trip takes days)
  if (d.type === "move" && ["happening", "done"].includes(d.status) && ["planned", "happening"].includes(ex.status) && ex.place && tripPlaceOk(ex.place, d.place, cfg) && cfg && cfg.merge && cfg.merge.arrivalJoinsTrip) {
    const to = cfg.places[d.place];
    const long = to && String(to.site).startsWith("florida"); // the same long-trip rule as the tiles (tracker.mjs)
    // a date-only arrival is dated by its day; the post itself (sent after the 'on its way' post) dates it too
    const gap = Math.min(Math.abs(hoursBetween(ex.at, d.at)), d.source && d.source.postedAt ? Math.abs(hoursBetween(ex.at, d.source.postedAt)) : Infinity);
    return gap <= (long ? cfg.eventTypes.move.longTripExpiresAfterHours : (cfg.merge.matchHours.move ?? 12));
  }
  if (["done", "aborted", "cancelled"].includes(ex.status) && statusRank0(d.status) < 3) return false; // a new plan after a finished event is a new event
  // merge.sameDetail: 'go for launch' is never the same news as yesterday's scrub (21 Dec, a false scrub push an hour before T-0)
  if (((cfg && cfg.merge && cfg.merge.sameDetail && cfg.merge.sameDetail[d.type]) || []).some((k) => (a[k] ?? null) !== (b[k] ?? null))) return false;
  if (d.type === "pad_work" && cfg && cfg.eventTypes.pad_work.differentTasksApart && a.task && b.task && a.task !== b.task && a.task !== "other" && b.task !== "other") return false; // a deluge test is not the mount work of the same day
  if (a.engines && b.engines && a.engines !== b.engines) return false; // single-engine vs six-engine = two firings
  if (a.phase && b.phase && a.phase !== b.phase) return false; // ascent, hot staging, ship in space = three moments of one flight
  if (ex.place && d.place && ex.place !== d.place && d.type !== "move") return false;
  // 'static fire in January' and what happens on the 14th are one plan: a date given only as a month spans that month
  if (ex.status === "planned" && [ex, d].some((x) => x.atPrecision === "month") && String(ex.at).slice(0, 7) === String(d.at).slice(0, 7)) return d.type !== "move" || !ex.place || !d.place || tripPlaceOk(ex.place, d.place, cfg);
  const hours = (cfg && cfg.merge && cfg.merge.matchHours) || { default: 12 };
  return Math.abs(hoursBetween(ex.at, d.at)) <= (hours[d.type] ?? hours.default);
}
const siteOf = (cfg, place) => (cfg.places[place] || {}).site;
const statusRank0 = (s) => ({ planned: 1, happening: 2, done: 3, aborted: 3, cancelled: 3 }[s] || 0);

/**
 * Merge one draft into the event list. Returns { events, event, prev, created }.
 * `draft.source` = { handle, url, postedAt, credit, creditUrl, media:[{url,width,height,type}], factTier, photoRank }.
 */
export function mergeDraft(events, draft0, cfg, now) {
  const out = mergeDraft0(events, draft0, cfg, now);
  if (!out.event) return out;
  let list = out.events;
  if (out.event.type === "road_closure") tidyClosurePurpose(out.event, list, cfg);
  const n = absorbMoves(list, out.event, cfg);
  if (n !== list) { out.event.photo = choosePhoto(out.event, cfg, now); list = n; }
  return { ...out, events: list };
}

function mergeDraft0(events, draft0, cfg, now) {
  let draft = withMediaRule(draft0);
  const asStep = stepIdxForMove(events, draft, cfg);
  if (asStep !== -1) draft = { ...draft, type: events[asStep].type, detail: { ...(draft.detail || {}) } };
  // a roundup's location fact (readers.sections) is kept only while the vehicle has no known place
  if (draft.recap && draft.detail && draft.detail.locationOnly && draft.type === "move" && draft.vehicle && !currentPlace(events, draft.vehicle)) draft = { ...draft, recap: false };
  if (draft.recap) return mergeRecap(events, draft, now, cfg);
  // A post reporting a done test without saying when (atPrecision 'by') joins the latest one already on record.
  if (draft.atPrecision === "by" && draft.status === "done" && draft.vehicle && !endsTrip(events, draft, (e) => sameEvent(e, draft, cfg))) {
    const k = events.map((e, i) => [e, i]).filter(([e]) => e.vehicle === draft.vehicle && e.type === draft.type && e.status === "done" && Date.parse(e.at) <= Date.parse(draft.at)).sort((a, b) => Date.parse(b[0].at) - Date.parse(a[0].at))[0];
    if (k) return addSource(events, k[1], draft, now, cfg);
  }
  // a landing without a flight number is its vehicle's own flight, so a later post joins the catch on record (21 Dec: B23's catch showed twice)
  if (draft.type === "landing" && draft.flight == null && draft.vehicle && fleet(events)[draft.vehicle]) draft = { ...draft, flight: fleet(events)[draft.vehicle].flight };
  const again = repeatArrivalIdx(events, draft, cfg);
  if (again !== -1) return addSource(events, again, draft, now, cfg);
  const idx = asStep !== -1 ? asStep : closestMatch(events, draft, cfg);
  if (idx === -1) {
    const ev = {
      id: draft.id || makeId(draft, events),
      vehicle: draft.vehicle || null,
      vehicleKind: draft.vehicle ? vehicleKind(draft.vehicle) : draft.vehicleKind || null,
      type: draft.type, status: draft.status, place: draft.place || null,
      at: draft.at, atPrecision: draft.atPrecision || "minute",
      flight: draft.flight ?? (draft.vehicle && fleet(events)[draft.vehicle] ? fleet(events)[draft.vehicle].flight : null) ?? (draft.detail && draft.detail.forFlight) ?? null,
      detail: { ...(draft.detail || {}) },
      certainty: draft.source && draft.source.factTier === "confirmed" ? "confirmed" : "reported",
      sources: draft.source ? [{ ...draft.source, status: draft.status }] : [], photo: null, photoLock: false,
      createdAt: now, updatedAt: now,
    };
    if (cfg.stepById[ev.type] && ev.status === "done" && ev.vehicle) ev.round = events.filter((e) => e.vehicle === ev.vehicle && e.type === ev.type && e.status === "done").length + 1;
    tidyMove(ev);
    ev.photo = choosePhoto(ev, cfg, now);
    keepVersion(ev, null, draft, now, cfg);
    return { events: [...events, ev], event: ev, prev: null, created: true };
  }
  const prev = events[idx];
  const ev = structuredClone(prev);
  if (draft.source && !ev.sources.some((s) => s.url === draft.source.url)) ev.sources.push({ ...draft.source, status: draft.status });
  if (!ev.vehicle && draft.vehicle) { ev.vehicle = draft.vehicle; ev.vehicleKind = vehicleKind(draft.vehicle); }
  if (statusRank(cfg, draft.status) > statusRank(cfg, ev.status) || newestNoticeStatus(prev, draft, cfg)) { ev.status = draft.status; if (draft.at) ev.at = draft.at; if (prev.atPrecision === "month" && draft.at) ev.atPrecision = draft.atPrecision || "minute"; }
  // a more exact time only sharpens the date it already has (within its period), never moves it days later
  if ((PRECISION[draft.atPrecision] ?? 3) > (PRECISION[ev.atPrecision] ?? 3) && draft.status === ev.status && Math.abs(hoursBetween(ev.at, draft.at)) <= (PERIOD_HOURS[ev.atPrecision] ?? 0)) { ev.at = draft.at; ev.atPrecision = draft.atPrecision; }
  // a plan that named no day takes the day a later post gives (its own 'at' was only the post's time)
  if (prev.status === "planned" && ev.status === "planned" && ev.atPrecision === "by" && draft.status === "planned" && draft.at && draft.atPrecision && draft.atPrecision !== "by") { ev.at = draft.at; ev.atPrecision = draft.atPrecision; }
  if (draft.source && draft.source.factTier === "confirmed") ev.certainty = "confirmed";
  for (const [k, v] of Object.entries(draft.detail || {})) if (ev.detail[k] === undefined || ev.detail[k] === null) ev.detail[k] = v;
  if (ev.type === "pad_work" && cfg.eventTypes.pad_work.otherReplacedByNamed && ev.detail.task === "other" && draft.detail && draft.detail.task && draft.detail.task !== "other") ev.detail.task = draft.detail.task;
  applyNewerValues(ev, prev, draft, cfg);
  if (!ev.place && draft.place && ev.type !== "assignment") ev.place = draft.place; // an assignment has no place
  followPlace(ev, prev, draft, cfg);
  // a move that got further says where it really went, not where the plan said (a broader place of the same trip keeps the plan's)
  if (ev.type === "move" && draft.type === "move" && draft.place && statusRank(cfg, ev.status) > statusRank(cfg, prev.status) && !tripPlaceOk(prev.place, draft.place, cfg)) ev.place = draft.place;
  tidyMove(ev);
  const before = ev.photo && ev.photo.url;
  ev.photo = choosePhoto(ev, cfg, now);
  if (ev.photoLock && ev.photo && ev.photo.url !== before) ev.photoLock = false; // SpaceX replaced a hand pick: unlock
  ev.updatedAt = now;
  keepVersion(ev, prev, draft, now, cfg);
  const next = [...events]; next[idx] = ev;
  return { events: next, event: ev, prev, created: false };
}

/** merge.keepVersions: each change to the listed keys is stored on the event with when it changed (the post's time). */
function keepVersion(ev, prev, draft, now, cfg) {
  const K = cfg.merge && cfg.merge.keepVersions;
  if (!K || !K.types.includes(ev.type)) return;
  const get = (o, k) => k.split(".").reduce((x, p) => (x == null ? x : x[p]), o);
  if (prev && prev.versions && K.keys.every((k) => get(prev, k) === get(ev, k))) return;
  const snap = { changedAt: (draft.source && draft.source.postedAt) || now, post: (draft.source && draft.source.url) || null };
  for (const k of K.keys) snap[k.split(".").pop()] = get(ev, k) ?? null;
  ev.versions = [...((prev && prev.versions) || []), snap].slice(-K.max);
}

/**
 * A roundup / recap post restates events from earlier days (its time is the post time, not the event time). It may only add
 * its source to an event that is already recorded (the closest one of the same vehicle, type, place and engines, any time).
 * It never creates an event and never changes a date, status or photo. No match -> skipped (the checker lists it for review).
 */
function mergeRecap(events, draft, now, cfg) {
  let idx = -1, best = Infinity;
  events.forEach((e, i) => {
    if (!sameEvent(e, { ...draft, at: e.at }, cfg)) return;
    const gap = Math.abs(hoursBetween(e.at, draft.at));
    if (gap < best) { best = gap; idx = i; }
  });
  if (idx === -1) return { events, event: null, prev: null, created: false, skipped: "recap" };
  const prev = events[idx], ev = structuredClone(prev);
  if (draft.source && !ev.sources.some((s) => s.url === draft.source.url)) { ev.sources.push({ ...draft.source, media: [] }); ev.updatedAt = now; }
  const next = [...events]; next[idx] = ev;
  return { events: next, event: ev, prev, created: false };
}

/** The open trip's place, or (merge.arrivalJoinsTripFrom) a broader place of the same site: Kennedy Space Center for the Gigabay. */
function tripPlaceOk(tripPlace, place, cfg) {
  if (tripPlace === place) return true;
  const a = cfg.places[tripPlace], b = cfg.places[place], kinds = (cfg.merge && cfg.merge.arrivalJoinsTripFrom) || [];
  return Boolean(a && b && kinds.includes(b.kind) && a.site === b.site);
}

/** eventTypes.<type>.latestNoticeWins: the newest notice read from the post itself sets the status (a closure re-listed after a cancel, then lifted). */
function newestNoticeStatus(prev, draft, cfg) {
  const def = cfg.eventTypes[draft.type];
  if (!def || !def.latestNoticeWins || !draft.detail || draft.detail.statusFrom !== "post" || !draft.source) return false;
  return (prev.sources || []).every((s) => Date.parse(s.postedAt) <= Date.parse(draft.source.postedAt));
}

/** A repeat report (a move to where the vehicle already is): its source joins that arrival; nothing else changes. */
function addSource(events, idx, draft, now, cfg) {
  const prev = events[idx], ev = structuredClone(prev);
  followPlace(ev, prev, draft, cfg);
  if (draft.source && !ev.sources.some((s) => s.url === draft.source.url)) { ev.sources.push(draft.source); ev.photo = choosePhoto(ev, cfg, now); ev.updatedAt = now; }
  const next = [...events]; next[idx] = ev;
  return { events: next, event: ev, prev, created: false };
}

const TIER = { reported: 1, confirmed: 2 };
/** Keys in the type's newerValueWins (e.g. a launch date's net): a newer post from an equal or better source replaces them and raises ev.rev. */
function applyNewerValues(ev, prev, draft, cfg) {
  const keys = (cfg.stepById[ev.type] || cfg.eventTypes[ev.type] || {}).newerValueWins || [];
  if (!keys.length || !draft.at || Date.parse(draft.at) <= Date.parse(prev.at)) return;
  if ((TIER[draft.source && draft.source.factTier] || 1) < (TIER[prev.certainty] || 1)) return;
  const need = (cfg.stepById[ev.type] || cfg.eventTypes[ev.type] || {}).newerValueNeedsTier; // a landing result is corrected only by SpaceX, FAA or Elon
  if (need && (!draft.source || draft.source.factTier !== need)) return;
  const d = draft.detail || {};
  const changed = keys.filter((k) => d[k] !== undefined && d[k] !== null && prev.detail[k] != null && d[k] !== prev.detail[k]); // a first value fills in, it does not correct
  if (!changed.length) return;
  for (const k of changed) ev.detail[k] = d[k];
  ev.at = draft.at;
  ev.rev = (prev.rev || 0) + 1;
}

/** The matching event closest in time (two events of one kind can both be inside the window). -1 = none. */
function closestMatch(events, draft, cfg) {
  let idx = -1, best = Infinity;
  events.forEach((e, i) => {
    if (!sameEvent(e, draft, cfg)) return;
    const gap = Math.abs(hoursBetween(e.at, draft.at));
    if (gap < best) { best = gap; idx = i; }
  });
  return idx;
}

/** Stable id, set once when the event is created: type, vehicle, flight, hour, engines, place, status; a clash gets -2, -3 ... */
function makeId(d, events = []) {
  const base = `${d.type}|${d.vehicle || d.vehicleKind || "x"}|${d.flight ?? ""}|${String(d.at).slice(0, 13)}|${(d.detail && d.detail.engines) || ""}|${d.place || ""}|${d.status || ""}`;
  let h = 0; for (const c of base) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const id = `ev_${h.toString(36)}`, taken = new Set(events.map((e) => e.id));
  let n = 1, out = id;
  while (taken.has(out)) out = `${id}-${++n}`;
  return out;
}

/**
 * Place variants (config/places.json > variants): 'Gigabay' for a vehicle that is already in Florida is Gigabay, Florida.
 * The vehicle's site comes from where it was last placed, or from the draft's own 'from' place.
 */
export function localisePlace(draft, events, cfg) {
  const place = draft.place || null, def = place && cfg.places[place];
  if (!def || !def.variants) return place;
  const at = draft.vehicle ? currentPlace(events, draft.vehicle, draft.at) : null; // where it was at the time of the post, not now
  const from = draft.detail && draft.detail.from;
  const sites = [at, from].filter((p) => p && cfg.places[p]).map((p) => cfg.places[p].site);
  const v = def.variants.find((x) => sites.some((s) => x.whenVehicleAtSite.includes(s)));
  return v ? v.use : place;
}

/** 22 Dec: 'Mechazilla catches Starship!' names no vehicle. It is about the landing already on record within merge.unnamedLandingHours,
 * unless both stages have one that close, or the results differ. Returns the vehicle id, or null. */
function landingOnRecord(draft, events, kind, cfg) {
  const result = draft.detail && draft.detail.result, hours = cfg.merge.unnamedLandingHours;
  const near = events.filter((e) => e.type === "landing" && e.vehicle && ["happening", "done"].includes(e.status)
    && (!kind || e.vehicleKind === kind) && (draft.flight == null || e.flight === draft.flight)
    && (!result || !(e.detail && e.detail.result) || e.detail.result === result)
    && Math.abs(hoursBetween(e.at, draft.at)) <= hours);
  const vehicles = [...new Set(near.map((e) => e.vehicle))];
  return vehicles.length === 1 ? vehicles[0] : null;
}

/** 22 Dec: a post naming no vehicle that repeats something its flight's vehicle has already done and still stands by (merge.repeatOnRecord):
 * 'Super Heavy moved to the pad ahead of Flight 16', 'Starship stacked for flight!', or a late 'moving to the pad' quoting yesterday's post.
 * Returns what is on record ({ vehicle, place, status, at, atPrecision }), so the post joins it as one more source, or null.
 * With no flight named either, only a step done at a pad (stacking) can be told, and only while no other vehicle of that kind is at one.
 * The place on record stands ('the pad' was read as Pad 1) unless the post itself names another one. */
export function stepOnRecord(draft, events, flights, cfg, text = "") {
  const types = (cfg.merge.repeatOnRecord || {}).types || [], type = draft.type === "move" ? stepOfMove(cfg, draft.place) : draft.type;
  if (draft.vehicle || draft.recap || !types.includes(type) || !["planned", "happening", "done"].includes(draft.status)) return null;
  const step = cfg.stepById[type], kind = draft.vehicleKind || step.unnamedKind || null, hours = (cfg.merge.matchHours || {})[type] ?? cfg.merge.matchHours.default;
  const cands = activeVehicles(events, draft.flight ? flights.filter((f) => f === draft.flight) : flights, kind);
  const near = events.filter((e) => e.type === type && e.status === "done" && cands.includes(e.vehicle) && currentPlace(events, e.vehicle) === e.place && Math.abs(hoursBetween(e.at, draft.at)) <= hours);
  if (new Set(near.map((e) => e.vehicle)).size !== 1) return null;
  const on = near.sort((a, b) => Math.abs(hoursBetween(a.at, draft.at)) - Math.abs(hoursBetween(b.at, draft.at)))[0];
  const atPad = (v) => (cfg.places[currentPlace(events, v)] || {}).kind === step.needsPlaceKind;
  if (!draft.flight && (!step.needsPlaceKind || cands.some((v) => v !== on.vehicle && atPad(v)))) return null;
  if (draft.place && on.place && draft.place !== on.place && namesPlace(text, draft.place, cfg)) return null;
  return { vehicle: on.vehicle, place: on.place, status: on.status, at: on.at, atPrecision: on.atPrecision };
}

/** The text uses one of the place's own names (places.json > aliases). */
function namesPlace(text, id, cfg) {
  const t = String(text || "").toLowerCase();
  return ((cfg.places[id] || {}).aliases || []).some((a) => new RegExp("(^|[^a-z0-9])" + a.replace(/[.*+?^$()|[\]\\]/g, "\\$&") + "($|[^a-z0-9])").test(t));
}

/** Already there: a building of the site a vague place names ('back to the production site' is not about a ship in Mega Bay 2). */
function withinPlace(at, place, cfg) {
  const a = cfg.places[at], p = cfg.places[place];
  return Boolean(a && p && p.vague && a.site === p.site);
}

/**
 * Unnamed vehicle ('Super Heavy rolled out...'): pick the only plausible vehicle using what the app already knows.
 * Returns the vehicle id, or null (the event then waits as unnamed until a named post claims it).
 */
export function resolveVehicle(draft, events, flights, cfg) {
  if (draft.vehicle) return draft.vehicle;
  const kind = draft.vehicleKind || (cfg.stepById[draft.type] || {}).unnamedKind || null;
  // a post that names its flight is about that flight's vehicles only (21 Dec: 'Liftoff of Starship Flight 16!' went to Ship 44)
  let cands = activeVehicles(events, draft.flight ? flights.filter((f) => f === draft.flight) : flights, kind);
  // a landing belongs to the one vehicle of that kind that has lifted off; without a kind ('caught!') it could be either stage
  if (draft.type === "landing") {
    const up = kind ? cands.filter((v) => events.some((e) => e.type === "launch" && e.vehicle === v && e.status === "done")) : [];
    return up.length === 1 ? up[0] : landingOnRecord(draft, events, kind, cfg);
  }
  // a flight has one booster and one ship: a post naming its flight and the kind is about that one, wherever it already is
  if (draft.flight && kind && cands.length === 1) return cands[0];
  // a ship caught in the last days moves too, though its flight is over (23 Dec: 'Ship due to head back to the barn' was Ship 43, not Ship 44)
  if (draft.type === "move" && !draft.flight) cands = [...new Set([...cands, ...justCaught(events, kind, draft.at, cfg)])];
  const where = (v) => currentPlace(events, v);
  const from = draft.detail && draft.detail.from;
  if (from) cands = cands.filter((v) => where(v) === from);
  if (draft.type === "move" && draft.place) cands = cands.filter((v) => where(v) !== draft.place && !withinPlace(where(v), draft.place, cfg));
  // an unnamed arrival: the one vehicle whose open trip is heading to that site
  if (draft.type === "move" && draft.status === "done" && draft.place && cands.length > 1 && cfg.places[draft.place]) {
    const site = cfg.places[draft.place].site;
    const trip = cands.filter((v) => events.some((e) => e.vehicle === v && e.type === "move" && ["planned", "happening"].includes(e.status) && cfg.places[e.place] && cfg.places[e.place].site === site));
    if (trip.length === 1) cands = trip;
  }
  const step = cfg.stepById[draft.type];
  if (step) {
    cands = cands.filter((v) => {
      const st = stepStates(events, v, cfg)[step.id];
      if (!st) return false;
      if (!step.canRepeat && (st.state === "done" || st.state === "doneBy")) return false;
      if (draft.place && ["happening", "done"].includes(draft.status) && step.id !== "to_pad") return where(v) === draft.place || !where(v);
      if (step.id === "to_pad") return cfg.places[where(v)] ? cfg.places[where(v)].kind !== "pad" : true;
      return true;
    });
  }
  return cands.length === 1 ? cands[0] : null;
}


/**
 * A post's photo belongs ONLY to the event it shows (agreed 13 Dec). Example: 'Ship 43 rolled back after its cryo test'
 * + a rollback photo confirms the cryo test (the source is added) but must never change the cryo card's photo.
 * photoOfThis === false -> the source keeps its link and credit but loses its media.
 */
function withMediaRule(d) {
  if (!d.source || d.photoOfThis !== false) return d;
  return { ...d, source: { ...d.source, media: [] } };
}

/**
 * Safety net for one post that produced several drafts (run before merging a post's drafts).
 * One draft: its photoOfThis stays as the AI set it (missing = true).
 * Several drafts: only drafts the AI explicitly marked photoOfThis=true keep the media. If the AI marked none,
 * no draft gets the media (a missing photo is better than a wrong one).
 */
export function applyPostMediaRule(drafts) {
  const byPost = {};
  for (const d of drafts) (byPost[d.post] = byPost[d.post] || []).push(d);
  return drafts.map((d) => {
    const siblings = byPost[d.post] || [d];
    if (siblings.length === 1) return d.photoOfThis === undefined ? { ...d, photoOfThis: true } : d;
    return { ...d, photoOfThis: d.photoOfThis === true };
  });
}
