// Where a vehicle is, and the move rules that use it (live layer: moves feed the tiles, never the Updates list).

/** Latest known place id of a vehicle (done/happening events with a place; a move counts once done). */
export function currentPlace(events, vehicle, asOf = null) {
  const e = events.filter((x) => x.vehicle === vehicle && x.place && x.type !== "assignment" && (!asOf || Date.parse(x.at) <= Date.parse(asOf)) && (x.type === "move" ? x.status === "done" : x.status === "done" || x.status === "happening")).sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || (b.type === "move") - (a.type === "move"))[0]; // same minute: the move is where it went next
  return e ? e.place : null;
}

/**
 * A move to where the vehicle already is repeats its arrival (a late post, or a later 'on its way' after it got there).
 * The same goes for a step that is itself an arrival (merge.moveIsStep: the roll-out), once it is under way or done.
 * Returns the index of that arrival (the latest finished move or roll-out to that place), or -1.
 */
export function repeatArrivalIdx(events, d, cfg) {
  const arrivalStep = Boolean(cfg && cfg.merge && (cfg.merge.moveIsStep || {})[d.type]) && ["happening", "done"].includes(d.status);
  if ((d.type !== "move" && !arrivalStep) || !d.vehicle || !d.place || d.recap) return -1;
  if (currentPlace(events, d.vehicle, d.at) !== d.place) return -1;
  let idx = -1;
  events.forEach((e, i) => {
    if (e.vehicle !== d.vehicle || e.place !== d.place || e.status !== "done" || !["move", "to_pad"].includes(e.type)) return;
    if (Date.parse(e.at) > Date.parse(d.at)) return; // only an arrival before this post
    if (idx === -1 || Date.parse(e.at) > Date.parse(events[idx].at)) idx = i;
  });
  // it has been somewhere else since that arrival (a visit days ago to the same pad): this is a new trip
  if (idx !== -1 && arrivalStep && events.some((e) => e.vehicle === d.vehicle && e.type !== "assignment" && e.place && e.place !== d.place && ["happening", "done"].includes(e.status) && Date.parse(e.at) > Date.parse(events[idx].at) && Date.parse(e.at) <= Date.parse(d.at))) return -1;
  // set off again since that arrival (an open trip elsewhere): this is a new arrival, not a repeat
  if (idx !== -1 && events.some((e) => e.vehicle === d.vehicle && e.type === "move" && ["planned", "happening"].includes(e.status) && e.place !== d.place && Date.parse(e.at) > Date.parse(events[idx].at) && Date.parse(e.at) <= Date.parse(d.at))) return -1;
  // a roll-out it is on again since then is a new one
  if (idx !== -1 && arrivalStep && events.some((e) => e.vehicle === d.vehicle && e.type === d.type && e.status === "happening" && Date.parse(e.at) > Date.parse(events[idx].at) && Date.parse(e.at) <= Date.parse(d.at))) return -1;
  return idx;
}

/** The record without roll-outs told twice: a vehicle that never left the pad did not roll out to it again (Booster 24, 17 and 18 Dec). */
export function dropRepeatArrivals(events) {
  const done = events.filter((e) => e.vehicle && e.place && e.status === "done" && ["to_pad", "move"].includes(e.type)).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const at = {}, twice = new Set();
  for (const e of done) { if (e.type === "to_pad" && at[e.vehicle] === e.place) twice.add(e); at[e.vehicle] = e.place; }
  return twice.size ? events.filter((e) => !twice.has(e)) : events;
}

/** The landings of the last merge.afterCatch.hours, from flights already filed in the archive (that happens 2 h after the last catch, while the
 * ship still stands on the pad). Without them the app no longer knows where a caught vehicle is, or that it exists. */
export function filedLandings(archive, cfg, now) {
  const C = cfg.merge.afterCatch;
  if (!C) return [];
  return Object.values(archive || {}).flatMap((a) => a.events || []).filter((e) => e.type === "landing" && e.status === "done" && e.vehicle && onPad(e, cfg) && Date.parse(e.at) <= Date.parse(now) && hrs(e.at, now) <= C.hours);
}

/** Vehicles caught at a pad within merge.afterCatch.hours before this time, wherever they have gone since. */
export function justCaught(events, kind, at, cfg) {
  const C = cfg.merge.afterCatch;
  if (!C || !at) return [];
  return [...new Set(events.filter((e) => e.type === "landing" && e.status === "done" && e.vehicle && (!kind || e.vehicleKind === kind) && onPad(e, cfg) && Date.parse(e.at) <= Date.parse(at) && hrs(e.at, at) <= C.hours).map((e) => e.vehicle))];
}

/**
 * merge.afterCatch: the caught vehicle a roll-out or stacking post is really about ('Booster is now being lowered into the launch mount!'
 * after Booster 23's catch), or null. A move counts when it ends on that same pad ('Ship 43 is being lowered on Pad 2'). It landed at a pad within `hours` and has not left; the post names it, or only its kind.
 */
export function caughtHere(d, events, cfg) {
  const C = cfg.merge.afterCatch;
  if (!C || !(C.types.includes(d.type) || (d.type === "move" && d.place)) || !["happening", "done"].includes(d.status) || !d.at) return null;
  const before = (e) => Date.parse(e.at) <= Date.parse(d.at);
  const hit = events.filter((e) => e.type === "landing" && e.status === "done" && e.vehicle && before(e) && hrs(e.at, d.at) <= C.hours
    && (d.vehicle ? e.vehicle === d.vehicle : d.vehicleKind && e.vehicleKind === d.vehicleKind)
    && onPad(e, cfg) && (!d.place || d.place === e.place)
    && !events.some((m) => m.type === "move" && m.vehicle === e.vehicle && ["happening", "done"].includes(m.status) && before(m) && Date.parse(m.at) > Date.parse(e.at)));
  return hit.length === 1 ? hit[0].vehicle : null;
}

/**
 * Where a trip goes: what posts report beats what was planned, and a building beats a place that names none (places.json 'vague').
 * Booster 23's plan said Mega Bay 2, the trackers followed it to Mega Bay 1 (22 Dec). Same site only.
 */
export function followPlace(ev, prev, draft, cfg) {
  if (ev.type !== "move" || draft.type !== "move" || !["happening", "done"].includes(draft.status) || !draft.place || draft.place === ev.place) return;
  const was = cfg.places[ev.place], to = cfg.places[draft.place];
  if (!was || !to || was.site !== to.site || ((cfg.merge && cfg.merge.arrivalJoinsTripFrom) || []).includes(to.kind)) return;
  if (prev.status === "planned" || (was.vague && !to.vague)) ev.place = draft.place;
}

/** Is this vehicle on a trip now that this 'it is back' post ends? Then the post is that arrival, not a repeat of an earlier one. */
export const endsTrip = (events, d, same) => d.type === "move" && events.some((e) => e.type === "move" && e.status === "happening" && e.vehicle === d.vehicle && same(e));

/** After any merge: a move never starts where it ends (the start was misread; keep the destination). */
export function tidyMove(ev) {
  if (ev.type === "move" && ev.detail && ev.detail.from && ev.detail.from === ev.place) delete ev.detail.from;
  return ev;
}

const onPad = (e, cfg) => (cfg.places[e.place] || {}).kind === "pad";
const hrs = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 3600000;
/** The step a move to this place is (merge.moveIsStep: a move to a pad is the roll-out), or null. */
export const stepOfMove = (cfg, place) => { const k = cfg.places[place] && cfg.places[place].kind; return Object.entries((cfg.merge && cfg.merge.moveIsStep) || {}).find(([, kind]) => kind === k)?.[0] || null; };

/**
 * merge.moveIsStep: a move to a pad (on its way or arrived) is the roll-out. Returns the index of the vehicle's matching step event
 * (same place or no place yet, within matchHours of the step), or -1.
 */
export function stepIdxForMove(events, d, cfg) {
  if (d.type !== "move" || d.status === "cancelled" || !d.vehicle || !d.place || d.recap) return -1;
  const step = stepOfMove(cfg, d.place);
  if (!step) return -1;
  const win = (cfg.merge.matchHours || {})[step] ?? 48;
  let idx = -1;
  events.forEach((e, i) => {
    if (e.vehicle !== d.vehicle || e.type !== step || (e.place && e.place !== d.place) || e.status === "cancelled" || hrs(e.at, d.at) > win) return;
    if (idx === -1 || hrs(e.at, d.at) < hrs(events[idx].at, d.at)) idx = i;
  });
  return idx;
}

/** The other way round: moves (any status but cancelled) to the place of this step event (same vehicle, within the window) fold into it. Returns the new list. */
export function absorbMoves(events, ev, cfg) {
  if (!ev || !ev.vehicle || !ev.place || stepOfMove(cfg, ev.place) !== ev.type) return events;
  const win = (cfg.merge.matchHours || {})[ev.type] ?? 48;
  const gone = events.filter((e) => e.type === "move" && e.status !== "cancelled" && e.vehicle === ev.vehicle && e.place === ev.place && hrs(e.at, ev.at) <= win);
  if (!gone.length) return events;
  for (const g of gone) for (const s of g.sources || []) if (!ev.sources.some((x) => x.url === s.url)) ev.sources.push(s);
  return events.filter((e) => !gone.includes(e));
}

/** merge.closurePurposeNeedsOpenStep: a closure starting after its vehicle finished the step (no newer plan) is not for that step. */
export function tidyClosurePurpose(ev, events, cfg) {
  const d = ev.detail || {};
  if (ev.type !== "road_closure" || !(cfg.merge && cfg.merge.closurePurposeNeedsOpenStep) || !d.forVehicle || !d.forStep || !cfg.stepById[d.forStep]) return ev;
  const start = Date.parse(d.windowStart || ev.at);
  const evs = events.filter((e) => e.vehicle === d.forVehicle && e.type === d.forStep);
  const lastDone = Math.max(0, ...evs.filter((e) => e.status === "done").map((e) => Date.parse(e.at)));
  if (!lastDone || lastDone >= start) return ev;
  if (evs.some((e) => ["planned", "happening"].includes(e.status) && Date.parse(e.at) > lastDone)) return ev;
  delete d.forVehicle; delete d.forStep;
  return ev;
}
