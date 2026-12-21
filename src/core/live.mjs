// Live flight alerts (Bernardo, 18 Dec). Launch Library's status is the official word that a flight lifted off,
// so liftoff never waits for a post. Results and the ship's heads-up come from posts through the normal rules (push.mjs).
// Numbers and statuses: config/steps.json > liveFlight. Pure, so it can be tested.
import { activeVehicles } from "./fleet.mjs";
import { vehicleKind } from "./util.mjs";

/**
 * Launch drafts for the next flight once Launch Library says it has lifted off: one per vehicle flying on it
 * that has no done liftoff on record yet. They go through the same merge and push rules as a post.
 * @param ll2Launches state.ll2.launches ([{ flight, net, status }])
 */
export function liftoffDrafts(events, ll2Launches, flight, cfg, now) {
  const L = cfg.raw.steps.liveFlight;
  const l = (ll2Launches || []).find((x) => x.flight === flight);
  if (!l || !l.net || !L.liftoffStatuses.includes(l.status)) return [];
  // Only a done liftoff counts: a post read as "happening" is raised to done by this draft, so the mission can end (archive, log card, story)
  const flown = (v) => events.some((e) => e.type === "launch" && e.flight === flight && e.vehicle === v && e.status === "done");
  const vehicles = activeVehicles(events, [flight]).filter((v) => !flown(v));
  const source = { handle: L.source.handle, url: L.source.url, postedAt: now, credit: L.source.credit, creditUrl: null, media: [], factTier: "confirmed", photoRank: 99 };
  return vehicles.map((v) => ({ vehicle: v, vehicleKind: vehicleKind(v), type: "launch", status: "done", place: null, at: l.net, atPrecision: "minute", flight, detail: {}, source }));
}

/** A step result is trusted when one confirmed source says it, or enough different core accounts agree (steps.json > pushTrust). */
export function trustedResult(ev, cfg) {
  if (!ev) return false;
  const T = cfg.raw.steps.pushTrust;
  const acct = (s) => cfg.accounts[String(s.handle || "").replace(/^@/, "").toLowerCase()];
  const all = ev.sources || [];
  if (!all.some((s) => s.status)) { if (ev.certainty === "confirmed") return true; } // older records: no status on their sources
  const own = all.filter((s) => !s.status || s.status === ev.status); // only sources that reported this status
  if (own.some((s) => s.factTier === "confirmed" || (acct(s) && acct(s).factTier === "confirmed"))) return true;
  const handles = new Set(own.filter((s) => acct(s) && T.reportedRoles.includes(acct(s).role)).map((s) => String(s.handle).toLowerCase()));
  return handles.size >= T.reportedMin;
}

/**
 * 21 Dec: Launch Library's In Flight is not final until the flight is. If it goes back to a pre-launch status
 * (liveFlight.retract.statuses) with a NET still to come, its liftoff is taken back: an event only it gave is removed,
 * an event posts also gave loses its source and goes back to planned at the new NET, and the flight's Liftoff push
 * leaves the push log, so the real one can still go out (pushOncePerFlight). Returns null when there is nothing to take back.
 */
export function liftoffTakeBack(events, pushLog, ll2Launches, flight, cfg, now) {
  const L = cfg.raw.steps.liveFlight, R = L.retract;
  const l = (ll2Launches || []).find((x) => x.flight === flight);
  if (!R || !l || !R.statuses.includes(l.status) || !(Date.parse(l.net) > Date.parse(now))) return null;
  const fromLL = (s) => s.handle === L.source.handle;
  const hit = events.filter((e) => e.type === "launch" && e.flight === flight && (e.sources || []).some(fromLL));
  if (!hit.length) return null;
  const ids = new Set(hit.map((e) => e.id));
  const kept = events.flatMap((e) => {
    if (!ids.has(e.id)) return [e];
    const others = e.sources.filter((s) => !fromLL(s));
    return others.length ? [{ ...e, sources: others, status: "planned", at: l.net, atPrecision: "minute" }] : [];
  });
  const pushes = (pushLog || []).filter((p) => !(ids.has(p.eventId) || (p.type === "launch" && p.flight === flight)));
  const alert = R.alert.replace("{flight}", flight).replace("{status}", l.status).replace("{net}", l.net);
  return { events: kept, pushes, removed: [...ids], alert };
}
