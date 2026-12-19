// Which vehicles fly on which flight, worked out from assignment events (never hard-coded).
import { byTimeAsc, vehicleKind } from "./util.mjs";

const REMOVED = { scrapped: "scrapped", lost_on_ground: "lost", retired: "retired" };

/** { vehicleId: { flight, removed: null|'scrapped'|'lost'|'retired', replaces } } from the latest assignment per vehicle. */
export function fleet(events) {
  const out = {};
  const all = events.filter((x) => x.type === "assignment" && x.status === "done" && x.vehicle);
  const posted = all.filter((e) => !isLl(e));
  // Launch Library's pair is only a fallback: a post (or seed) about that vehicle, or about that flight's booster/ship, always wins
  const ll = all.filter((e) => isLl(e) && !posted.some((p) => p.vehicle === e.vehicle || ((p.detail || {}).flight === e.detail.flight && vehicleKind(p.vehicle) === vehicleKind(e.vehicle))));
  for (const e of [...posted, ...ll].sort(byTimeAsc)) {
    out[e.vehicle] = { flight: e.detail && e.detail.flight, removed: null, replaces: (e.detail && e.detail.replaces) || null };
  }
  for (const e of events) {
    if (REMOVED[e.type] && e.status === "done" && e.vehicle && out[e.vehicle]) out[e.vehicle].removed = REMOVED[e.type];
  }
  return out;
}

/** Vehicles for one flight: active first (booster before ship), removed last. */
export function vehiclesForFlight(events, flight) {
  const f = fleet(events);
  const ids = Object.keys(f).filter((id) => f[id].flight === flight);
  const rank = (id) => (f[id].removed ? 10 : 0) + (vehicleKind(id) === "booster" ? 0 : 1);
  return ids.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).map((id) => ({ id, ...f[id] }));
}

/** Active (not removed) vehicles on the given flights, optionally of one kind. */
export function activeVehicles(events, flights, kind = null) {
  const f = fleet(events);
  return Object.keys(f).filter((id) => flights.includes(f[id].flight) && !f[id].removed && (!kind || vehicleKind(id) === kind));
}

const isLl = (e) => Boolean(e.detail && e.detail.launchLibrary);

/**
 * Launch Library names a flight's booster and ship (launches[].vehicles). When no post has paired them, keep one assignment
 * per flight and kind (id ll-f<flight>-<kind>) so unnamed posts ('the booster') find their vehicle. Silent: never pushed.
 * Returns the number of events added or changed.
 */
export function llAssignments(events, launches, flights, now) {
  let n = 0;
  for (const l of launches || []) {
    if (!flights.includes(l.flight) || !l.vehicles) continue;
    for (const kind of ["booster", "ship"]) {
      const vehicle = l.vehicles[kind];
      if (!vehicle) continue;
      const id = `ll-f${l.flight}-${kind}`, ev = events.find((e) => e.id === id);
      if (ev && ev.vehicle === vehicle) continue;
      if (ev) { ev.vehicle = vehicle; ev.updatedAt = now; n++; continue; }
      events.push({ id, vehicle, vehicleKind: kind, type: "assignment", status: "done", place: null, at: now, atPrecision: "day", flight: l.flight, detail: { flight: l.flight, launchLibrary: true }, certainty: "confirmed", sources: [], photo: null, photoLock: false, createdAt: now, updatedAt: now });
      n++;
    }
  }
  return n;
}
