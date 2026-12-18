// Live flight alerts (Bernardo, 18 Dec). Launch Library's status is the official word that a flight lifted off,
// so liftoff never waits for a post. Results and the ship's heads-up come from posts through the normal rules (push.mjs).
// Numbers and statuses: config/steps.json > liveFlight. Pure, so it can be tested.
import { activeVehicles } from "./fleet.mjs";
import { vehicleKind } from "./util.mjs";

/**
 * Launch drafts for the next flight once Launch Library says it has lifted off: one per vehicle flying on it
 * that has no liftoff on record yet. They go through the same merge and push rules as a post.
 * @param ll2Launches state.ll2.launches ([{ flight, net, status }])
 */
export function liftoffDrafts(events, ll2Launches, flight, cfg, now) {
  const L = cfg.raw.steps.liveFlight;
  const l = (ll2Launches || []).find((x) => x.flight === flight);
  if (!l || !l.net || !L.liftoffStatuses.includes(l.status)) return [];
  const flown = (v) => events.some((e) => e.type === "launch" && e.flight === flight && e.vehicle === v && (e.status === "happening" || e.status === "done"));
  const vehicles = activeVehicles(events, [flight]).filter((v) => !flown(v));
  const source = { handle: L.source.handle, url: L.source.url, postedAt: now, credit: L.source.credit, creditUrl: null, media: [], factTier: "confirmed", photoRank: 99 };
  return vehicles.map((v) => ({ vehicle: v, vehicleKind: vehicleKind(v), type: "launch", status: "done", place: null, at: l.net, atPrecision: "minute", flight, detail: {}, source }));
}

/** A step result is trusted when one confirmed source says it, or enough different core accounts agree (steps.json > pushTrust). */
export function trustedResult(ev, cfg) {
  if (!ev) return false;
  if (ev.certainty === "confirmed") return true;
  const T = cfg.raw.steps.pushTrust;
  const handles = new Set((ev.sources || []).filter((s) => {
    const a = cfg.accounts[String(s.handle || "").replace(/^@/, "").toLowerCase()];
    return a && T.reportedRoles.includes(a.role);
  }).map((s) => String(s.handle).toLowerCase()));
  return handles.size >= T.reportedMin;
}
