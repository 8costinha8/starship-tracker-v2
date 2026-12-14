// Which vehicles fly on which flight, worked out from assignment events (never hard-coded).
import { byTimeAsc, vehicleKind } from "./util.mjs";

const REMOVED = { scrapped: "scrapped", lost_on_ground: "lost", retired: "retired" };

/** { vehicleId: { flight, removed: null|'scrapped'|'lost'|'retired', replaces } } from the latest assignment per vehicle. */
export function fleet(events) {
  const out = {};
  for (const e of [...events].filter((x) => x.type === "assignment" && x.status === "done" && x.vehicle).sort(byTimeAsc)) {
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
