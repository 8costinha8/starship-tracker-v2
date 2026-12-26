// Which flight is a Launch Library launch whose name has no "Flight N" (25 Dec)? Launch Library calls some Starship launches
// by payload only ("SpaceX HLS LEO Demo"). A wrong number would give a flight another launch's date and Liftoff alert,
// so a launch gets a number only from the proofs below, in this order, and otherwise stays unnumbered (no date, no alert).
// Limits and patterns: config/steps.json > flightMatch. Pure, so it can be tested.
import { activeVehicles } from "./fleet.mjs";
import { vehicleKind } from "./util.mjs";

const FINE = ["day", "hour", "minute", "second"];
const fine = (r) => FINE.includes(String(r.precision).toLowerCase());

/** The flight number a name says ("Flight 17"), or null. */
export function namedFlight(name) {
  const m = String(name || "").match(/Flight (\d+)/i);
  return m ? Number(m[1]) : null;
}

/** The booster and ship that posts (never Launch Library itself) put on a flight. */
function postedPair(events, flight) {
  const own = events.filter((e) => !(e.detail && e.detail.launchLibrary));
  const ids = activeVehicles(own, [flight]);
  const one = (kind) => { const v = ids.filter((id) => vehicleKind(id) === kind); return v.length === 1 ? v[0] : null; };
  return { booster: one("booster"), ship: one("ship") };
}

/**
 * @param rows   every launch in the answer: { id, name, rocket, net, precision, status, mission, missionName, vehicles }
 * @param known  state.ll2.known, launch id -> { flight, by, net, status } from earlier answers
 * @param nextFlights  [next, the one after] (last flown + 1, + 2); empty: only names and known ids count
 * @returns { rows (each with flight or null), known }
 */
export function matchFlights(rows, { known = {}, nextFlights = [], events = [], now }, cfg) {
  const M = cfg.raw.steps.flightMatch, lifted = cfg.raw.steps.liveFlight.liftoffStatuses;
  const out = rows.map((r) => ({ ...r, flight: namedFlight(r.name) }));
  const by = new Map(out.filter((r) => r.flight).map((r) => [r, "name"]));
  if (M && M.enabled) {
    const next = nextFlights[0], at = Date.parse(now), hour = 3600000;
    const taken = (n) => out.some((r) => r.flight === n);
    const open = () => out.filter((r) => !r.flight && r.id && r.rocket === M.rocket && Number.isFinite(Date.parse(r.net)));
    const give = (r, n, why) => { r.flight = n; by.set(r, why); };
    /** Gives n to the one launch that fits; two that fit prove nothing. */
    const only = (n, fits, why) => { if (taken(n)) return; const hit = open().filter(fits); if (hit.length === 1) give(hit[0], n, why); };
    const flown = (n) => events.some((e) => e.type === "launch" && e.flight === n && ["happening", "done"].includes(e.status));
    const clash = (r, n) => { const p = postedPair(events, n), v = r.vehicles || {}; return ["booster", "ship"].some((k) => p[k] && v[k] && p[k] !== v[k]); };
    // No other launch comes before it, or so close that the order is unclear. A rough date (month, year) can't hold back an exact one.
    const first = (r, n) => out.every((o) => o === r || (o.flight && o.flight < n) || (fine(r) && !fine(o)) || Date.parse(o.net) > Date.parse(r.net) + M.apartHours * hour);

    // 1. Its own words: "18th test flight of the two-stage Starship launch vehicle"
    const says = (r) => { const m = String(r.mission || "").match(new RegExp(M.descriptionPattern, "i")); return namedFlight(r.missionName) || (m ? Number(m[1]) : null); };
    for (const n of nextFlights) only(n, (r) => says(r) === n, "words");
    const silent = (r, n) => { const s = says(r); return !s || s === n; }; // one that says another number never gets this one
    // 2. The launch that already was this flight, under a new name. Kept through and after its liftoff, else only while it is still first in line.
    for (const r of open()) {
      const k = known[r.id];
      if (k && !taken(k.flight) && silent(r, k.flight) && ((next && k.flight < next) || lifted.includes(r.status) || (first(r, k.flight) && !clash(r, k.flight)))) give(r, k.flight, k.by);
    }
    // From here on the match is new, so never for a flight that has lifted off, or whose own launch just left the list at its T-0
    const free = (n) => !flown(n) && !Object.entries(known).some(([id, k]) => k.flight === n && !out.some((r) => r.id === id) && (lifted.includes(k.status) || !(Date.parse(k.net) > at)));
    const waiting = (r) => !lifted.includes(r.status);
    // 3. Launch Library names the same booster and ship as the posts about that flight
    for (const n of nextFlights) {
      const p = postedPair(events, n);
      if (p.booster && p.ship && free(n)) only(n, (r) => waiting(r) && silent(r, n) && r.vehicles && r.vehicles.booster === p.booster && r.vehicles.ship === p.ship, "vehicles");
    }
    // 4. The very next Starship launch, days away with a real date, is the next flight
    const soon = (r) => { const t = Date.parse(r.net) - at; return t > 0 && t <= M.soonDays * 24 * hour; };
    if (next && free(next)) only(next, (r) => M.soonStatuses.includes(r.status) && fine(r) && soon(r) && silent(r, next) && first(r, next) && !clash(r, next), "next in line");
  }
  // Remember every numbered launch by id; flights long flown are forgotten.
  const keep = Object.entries(known).filter(([id, k]) => !out.some((r) => r.id === id) && !(nextFlights[0] && k.flight < nextFlights[0] - 1));
  const seen = out.filter((r) => r.flight && r.id).map((r) => [r.id, { flight: r.flight, by: by.get(r), net: r.net, status: r.status }]);
  return { rows: out, known: Object.fromEntries([...keep, ...seen]) };
}
