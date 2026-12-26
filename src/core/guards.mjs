// Sanity guards: a draft that fails one is NOT merged; it goes to data/review.json > rejected with the reason.
// Each guard exists because v1 got it wrong once.
import { hoursBetween, isTestArticle } from "./util.mjs";
import { burnReported, dayGone } from "./readers.mjs";
import { trustedResult } from "./live.mjs";
import { activeVehicles } from "./fleet.mjs";
import { currentPlace } from "./moves.mjs";
import { impossibleJump, quotedArrival } from "./jumps.mjs";

/**
 * @param ctx { now, lastFlownFlight, cfg, text } text = the post's words
 * @returns null if OK, or a short reason string
 */
export function rejectReason(d, ctx) {
  const { now, lastFlownFlight, cfg } = ctx;
  if (!cfg.stepById[d.type] && !cfg.eventTypes[d.type]) return "unknown type (review as newType)";
  if (d.type === "unknown") return "unknown type (review as newType)";
  if (!cfg.statuses[d.status]) return "unknown status";
  if (d.place && !cfg.places[d.place]) return "unknown place (add it to places.json first)";
  // v1: 'Booster 23 caught after Flight 16' was written before Flight 16 flew.
  if (["landing", "flight_event"].includes(d.type) && d.flight && d.flight > lastFlownFlight + 1) return "outcome for a flight that has not launched";
  // 21 Dec: joke posts ("S43 in orbit with 30 missing tiles") were read as flight phases before Flight 16 flew.
  if (["landing", "flight_event"].includes(d.type) && d.flight === lastFlownFlight + 1 && !ctx.launchHappened) return "outcome for a flight that has not launched";
  // 21 Dec: 'Ship 43 & Booster 23 now counting down to liftoff, T-1 hour' named vehicles but no flight, so it slipped past.
  // 20 Dec: a livestream titled 'SpaceX launches Starship Flight 16' went up 4 h before T-0 and was read as liftoff.
  const early = cfg.raw.steps.liveFlight.earlyMinutes;
  if (d.type === "launch" && (d.status === "happening" || d.status === "done") && (d.flight == null || d.flight === lastFlownFlight + 1) && ctx.launchNet && early != null && hoursBetween(now, ctx.launchNet) * 60 > early) return "liftoff before the launch window";
  // 21 Dec: after a scrub or hold, Launch Library's NET can sit in the past until it is moved, which left the early check open.
  if (d.type === "launch" && (d.status === "happening" || d.status === "done") && (d.flight == null || d.flight === lastFlownFlight + 1) && !ctx.launchHappened && countdownStopped(ctx.events, lastFlownFlight + 1, ctx.launchNet, cfg)) return "liftoff after a scrub or hold";
  const home = comingHomeTooSoon(d, ctx);
  if (home) return home;
  if ((d.status === "done" || d.status === "aborted") && d.at && hoursBetween(now, d.at) > 1) return "finished event dated in the future";
  if (d.vehicle && isTestArticle(d.vehicle) && d.type !== "test_article") return "test article filed as a flight vehicle";
  if (ctx.caught) return "after its catch: on the pad where it landed, not a roll-out";
  if (launchDayLoad(d, ctx)) return "launch-day propellant load, not a test";
  if (d.type === "assignment" && (!d.vehicle || !(d.flight ?? (d.detail && d.detail.flight)))) return "assignment without a vehicle or a flight";
  if (d.type === "move" && d.place && d.detail && d.detail.from === d.place) return "move to the place it started from";
  if (d.type === "move" && !d.place) return "move without a destination";
  if (d.type === "launch_date" && !/^\d{4}-\d{2}-\d{2}$/.test(String((d.detail && d.detail.net) || ""))) return "launch date without a day";
  if (d.type === "launch_date" && d.source && d.source.postedAt && dayGone(d.detail.net, d.source.postedAt)) return "launch date already past when posted";
  if (d.type === "move" && !d.vehicle && !d.vehicleKind) return "move without a vehicle";
  // 22 Dec: SpaceX's 'Mechazilla catches Starship!' became a second, nameless landing and pushed the catch again.
  if (d.type === "landing" && !d.vehicle) return "landing without a vehicle";
  const need = cfg.stepById[d.type] && cfg.stepById[d.type].needsPlaceKind;
  if (need && d.place && cfg.places[d.place] && cfg.places[d.place].kind !== need && d.status !== "planned") return "step away from the place it needs";
  if (flewLongAgo(d, ctx)) return "vehicle flew long ago (a slip of the pen?)";
  if (quotedArrival(d, ctx)) return "old arrival quoted again";
  if (impossibleJump(d, ctx)) return "jump between Texas and Florida with no trip on record";
  if (alreadyDone(d, ctx)) return "undated plan for a step already finished";
  return null;
}

/** 22 Dec: 'on track for a return tomorrow' and 'go for return to launch site' were read as the ship heading home, 10 h and 1 h before its
 * deorbit burn. The next flight's ship is coming home only once a post says the burn is done, or, in other words, well after it was due. */
function comingHomeTooSoon(d, ctx) {
  const { now, lastFlownFlight, cfg } = ctx, L = cfg.raw.steps.liveFlight, flight = lastFlownFlight + 1;
  if (d.type !== "landing" || d.status !== "happening" || !(d.vehicleKind === "ship" || /^S\d/.test(d.vehicle || "")) || (d.flight != null && d.flight !== flight)) return null;
  const toBurn = ctx.deorbitAt ? hoursBetween(now, ctx.deorbitAt) * 60 : null; // minutes still to go
  if (toBurn != null && toBurn > L.comingHomeEarlyMinutes) return "ship coming home before its deorbit burn is due";
  const known = (ctx.events || []).some((e) => e.type === "landing" && e.flight === flight && e.vehicleKind === "ship" && ["happening", "done"].includes(e.status) && trustedResult(e, cfg));
  if (known) return null; // the burn is already on record from a trusted source
  const said = burnReported(ctx.text, cfg);
  if (said === "done" || (said == null && toBurn != null && -toBurn >= L.comingHomeAnyWordsAfterMinutes)) return null;
  return "ship coming home before its deorbit burn is reported";
}

/** steps.json > launchNight.notTests: near Launch Library's NET, frost on the flight's own vehicles (or an unnamed one at a pad) is the launch load. */
function launchDayLoad(d, ctx) {
  const N = ctx.cfg.raw.steps.launchNight;
  if (!N || !N.enabled || !(N.notTests || []).includes(d.type) || d.status === "aborted" || !ctx.launchNet) return false;
  const toGo = hoursBetween(ctx.now, ctx.launchNet);
  if (toGo > N.fromHours || toGo < -N.toHours) return false;
  if (d.vehicle) return activeVehicles(ctx.events || [], [ctx.lastFlownFlight + 1]).includes(d.vehicle);
  return !d.place || (ctx.cfg.places[d.place] || {}).kind === "pad";
}

/** steps.json > staleNews.flewLongAgoBehind: a step or move for a vehicle far behind every active one of its kind (Ship 24 while Ship 43 is next). */
function flewLongAgo(d, { events, lastFlownFlight, cfg }) {
  const behind = cfg.raw.steps.staleNews.flewLongAgoBehind, m = /^([BS])(\d+)$/.exec(d.vehicle || "");
  if (behind == null || d.reflown || !m || !events || !(cfg.stepById[d.type] || d.type === "move")) return false;
  const nums = activeVehicles(events, [lastFlownFlight + 1, lastFlownFlight + 2], m[1] === "B" ? "booster" : "ship").map((v) => parseInt(v.slice(1), 10));
  return nums.length > 0 && Math.min(...nums) - Number(m[2]) > behind;
}

/** steps.json > staleNews.undatedPlanAfterDone: a plan with no day of its own, for a step its vehicle has just finished where it still is. */
function alreadyDone(d, { events, cfg }) {
  if (!cfg.raw.steps.staleNews.undatedPlanAfterDone || d.status !== "planned" || d.atPrecision !== "by" || !d.vehicle || !cfg.stepById[d.type] || !events) return false;
  const win = cfg.merge.matchHours[d.type] ?? cfg.merge.matchHours.default, here = currentPlace(events, d.vehicle, d.at);
  return events.some((e) => {
    const gap = (Date.parse(d.at) - Date.parse(e.at)) / 36e5;
    return e.vehicle === d.vehicle && e.type === d.type && e.status === "done" && gap >= 0 && gap <= win && (!e.place || !d.place || e.place === d.place) && (!e.place || here === e.place);
  });
}

/** A step reported done away from the place kind it needs, whose step says awayFromPlace: 'move' (ship sections stacked in a
 * Mega Bay), is not that step: it becomes a finished move there, so it still says where the vehicle is. */
export function reshapeAway(d, cfg) {
  const step = cfg.stepById[d.type], p = d.place && cfg.places[d.place];
  if (!step || step.awayFromPlace !== "move" || !p || p.kind === step.needsPlaceKind || d.status !== "done") return d;
  return { ...d, type: "move", detail: { ...(d.detail || {}), awayFrom: d.type } };
}

/** The last launch status for this attempt is a scrub or hold (steps.json > liveFlight.stoppedBy) and no go came after it.
 * A status counts for this attempt when it was posted at most countsFromHours before Launch Library's NET, so yesterday's
 * scrub stops counting once the NET moves to the new day. Its time is its newest post, not its 'at' (a scrub's 'at' is the new date). */
export function countdownStopped(events, flight, net, cfg) {
  const S = cfg.raw.steps.liveFlight.stoppedBy;
  if (!S || !net || !events) return false;
  const told = (e) => { const t = (e.sources || []).map((s) => Date.parse(s.postedAt)).filter(Number.isFinite); return t.length ? Math.max(...t) : Date.parse(e.at) || 0; };
  const last = events.filter((e) => e.type === "launch_status" && e.flight === flight && e.status !== "cancelled" && e.detail && e.detail.state)
    .sort((a, b) => told(b) - told(a))[0];
  if (!last || !S.states.includes(last.detail.state)) return false;
  return (Date.parse(net) - told(last)) / 36e5 <= S.countsFromHours;
}
