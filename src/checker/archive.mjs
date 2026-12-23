// When a flight's mission ends, its events move to data/archive/flight-N.json. Moved, never deleted.
// Bernardo, 19 Dec: the mission ends when the booster AND the ship both have a result (caught, splashed down or lost),
// then archiveAfterHours more for late corrections; or untilHomeMaxHours after liftoff if a result never comes. archivedRoad() builds the past card's Road once, into flights-auto.json.
import { hoursBetween } from "../core/util.mjs";
import { flightVersion } from "../core/version.mjs";
import { vehiclesForFlight } from "../core/fleet.mjs";
import { archivedRoad } from "../core/overview.mjs";
import { logFacts } from "../core/autolog.mjs";

/** When the flight's mission ended (ISO), or null while it is still flying. */
export function missionEndAt(events, launch) {
  const home = ["booster", "ship"].map((k) => events.find((e) => e.type === "landing" && e.flight === launch.flight && e.status === "done" && e.vehicleKind === k));
  if (home.every(Boolean)) return home.map((e) => e.at).sort().pop();
  return null;
}

export function archiveFlown(d, cfg, now) {
  const due = (l) => {
    if (hoursBetween(l.at, now) >= cfg.checker.cadence.untilHomeMaxHours) return true;
    const end = missionEndAt(d.events, l);
    return Boolean(end) && hoursBetween(end, now) >= cfg.checker.archiveAfterHours;
  };
  const launches = d.events.filter((e) => e.type === "launch" && e.status === "done" && e.certainty === "confirmed" && e.flight && due(e));
  const done = [];
  // A card filed with no pad gets it from its own record; a known pad never changes
  for (const f of d.flightsAuto.flights) {
    const kept = d.archive["flight-" + f.flight + ".json"];
    if (kept && f.log && !f.log.pad) f.log.pad = logFacts(kept.events || [], f.flight, cfg, null).pad;
    // A Road filed with a pad box per vehicle is rebuilt once with the single Full stack box
    if (kept && f.road && f.road.boxes.filter((b) => b.milestone === "pad").length > 1) f.road = archivedRoad(kept.events || [], f.flight, cfg);
  }
  for (const l of launches) {
    if (d.flightsAuto.flights.some((f) => f.flight === l.flight)) continue;
    const vehicles = vehiclesForFlight(d.events, l.flight).map((v) => v.id);
    const moved = d.events.filter((e) => e.flight === l.flight || (e.vehicle && vehicles.includes(e.vehicle)));
    const name = "flight-" + l.flight + ".json";
    const old = (d.archive[name] && d.archive[name].events) || [];
    d.archive[name] = { flight: l.flight, archivedAt: now, events: [...old, ...moved] };
    d.events = d.events.filter((e) => !moved.includes(e));
    // From Flight 16 on the past card's Road is built from the record (Flights 1-15 keep content/flights road blocks)
    const road = l.flight >= cfg.checker.archivedRoadFrom ? archivedRoad(moved, l.flight, cfg) : null;
    // log: what the automatic log card is built from (config/cards.json > autoLog)
    const ll = ((d.state && d.state.ll2 && d.state.ll2.launches) || []).find((x) => x.flight === l.flight);
    // version: fixed once at archive time, so history never shifts (config/cards.json > versions)
    const kept = d.state && d.state.ll2 && d.state.ll2.versions && d.state.ll2.versions[l.flight];
    const version = flightVersion(ll && ll.version ? ll : kept ? { version: kept } : null, vehicles, cfg);
    d.flightsAuto.flights.push({ flight: l.flight, launchedAt: l.at, vehicles, version, road, log: logFacts(moved, l.flight, cfg, ll) });
    done.push(l.flight);
  }
  return done;
}
