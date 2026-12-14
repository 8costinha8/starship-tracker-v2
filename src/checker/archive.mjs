// After a confirmed launch (archiveAfterHours later) the flight's events move to data/archive/flight-N.json.
// Moved, never deleted. archivedRoad() builds the past card's Road once, into flights-auto.json.
import { hoursBetween } from "../core/util.mjs";
import { vehiclesForFlight } from "../core/fleet.mjs";
import { archivedRoad } from "../core/overview.mjs";

export function archiveFlown(d, cfg, now) {
  const launches = d.events.filter((e) => e.type === "launch" && e.status === "done" && e.certainty === "confirmed" && e.flight && hoursBetween(e.at, now) >= cfg.checker.archiveAfterHours);
  const done = [];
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
    d.flightsAuto.flights.push({ flight: l.flight, launchedAt: l.at, vehicles, road });
    done.push(l.flight);
  }
  return done;
}
