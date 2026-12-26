// The single 'next' line. Rule (agreed 9 Dec): imminent beats important; otherwise importance; tie -> earlier time, then booster first.
import { stepStates } from "./steps.mjs";
import { vehiclesForFlight, fleet } from "./fleet.mjs";
import { wordingOf } from "./config.mjs";
import { currentPlace } from "./moves.mjs";
import { hoursBetween, vehicleKind, vehicleName, relativeWhen, planEnds, fill } from "./util.mjs";

const OPEN = new Set(["notYet", "planned", "inProgress"]);
/** A planned / happening event still counts while its time is no more than nextMove.staleAfterHours in the past. */
const live = (e, now, cfg) => (e.status === "planned" || e.status === "happening") && hoursBetween(planEnds(e), now) <= cfg.nextMove.staleAfterHours;

/** Candidate next steps for one vehicle (unsorted). */
export function candidates(events, vehicle, cfg, now) {
  const states = stepStates(events, vehicle, cfg);
  const out = [];
  // Stacking is the last 'next' (Bernardo, 19 Dec): once it is done nothing is next, and no step after it ever is.
  const last = states[cfg.nextMove.lastStep];
  if (last && (last.state === "done" || last.state === "doneBy")) return out;
  const beforeLast = (s) => !last || s.order <= last.order;
  const core = Object.values(states).filter((s) => s.step.kind === "core").sort((a, b) => a.order - b.order);
  // Never point backwards: only steps after the furthest done/doneBy core step can be 'next'.
  const furthest = Math.max(0, ...core.filter((s) => s.state === "done" || s.state === "doneBy").map((s) => s.order));
  const firstOpen = placeFit(core.find((s) => s.order > furthest && beforeLast(s) && s.step.canBeNext === true && OPEN.has(s.state)), states, events, vehicle, cfg);
  if (firstOpen) out.push(firstOpen);
  for (const s of Object.values(states)) {
    if (s === firstOpen || !beforeLast(s)) continue;
    // Announced = a planned/happening event newer than the last completed round (so a planned 2nd static fire counts).
    const lastDone = s.events.filter((e) => e.status === "done").map((e) => Date.parse(e.at)).sort((a, b) => b - a)[0] || 0;
    // Announced AFTER the last completed round: by when it was posted, not by a planned date a post gave (14 Dec).
    const postedAt = (e) => Math.max(...(e.sources || []).map((x) => Date.parse(x.postedAt) || 0), 0) || Date.parse(e.at);
    const announced = s.events.some((e) => live(e, now, cfg) && postedAt(e) > lastDone);
    if (!announced) continue;
    if (!OPEN.has(s.state) && !(s.step.canRepeat && s.state === "done")) continue;
    if (s.step.canBeNext === "onlyIfAnnounced" || s.step.canBeNext === true) out.push(s);
  }
  return out.map((s) => describe(events, vehicle, s, cfg, now));
}

/** nextMove.goTo: a step that needs a place kind (steps.<id>.needsPlaceKind) the vehicle is not at gives way to the step that gets it there. */
function placeFit(s, states, events, vehicle, cfg) {
  const need = s && s.step.needsPlaceKind, go = need && (cfg.nextMove.goTo || {})[need];
  if (!go || !states[go]) return s;
  const here = cfg.places[currentPlace(events, vehicle)];
  return here && here.kind !== need ? states[go] : s;
}

function describe(events, vehicle, s, cfg, now) {
  const nm = cfg.nextMove;
  const plannedEv = s.events.filter((e) => live(e, now, cfg) && e.at).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0] || null;
  const plannedSoon = plannedEv && plannedEv.atPrecision !== "month" && (plannedEv.status === "happening" || (hoursBetween(now, plannedEv.at) <= nm.imminentWithinHours && hoursBetween(now, plannedEv.at) >= -6));
  const myFlight = (fleet(events)[vehicle] || {}).flight;
  const signal = events.find((e) => isSignalFor(e, vehicle, s.step.id, cfg, myFlight) && hoursBetween(e.at, now) <= nm.liveSignalCountsForHours && hoursBetween(e.at, now) >= -nm.imminentWithinHours);
  const imminent = Boolean(plannedSoon || signal);
  const monthOnly = plannedEv && plannedEv.atPrecision === "month"; // its 'at' is the 1st, which nobody said
  const time = (plannedEv && !monthOnly && plannedEv.at) || (signal && ((signal.detail && signal.detail.windowStart) || signal.at)) || (plannedEv && plannedEv.at) || null;
  return { vehicle, step: s.step.id, importance: s.step.importance, imminent, time };
}

function isSignalFor(e, vehicle, stepId, cfg, myFlight) {
  if (e.status === "cancelled" || (e.status === "planned" && e.atPrecision === "month" && !(e.detail && e.detail.windowStart))) return false; // 'in January' is not a day
  if (e.type === "road_closure" || e.type === "airspace_notice") {
    const d = e.detail || {};
    const forFlight = d.forFlight != null ? d.forFlight : e.flight;
    if (forFlight != null && myFlight != null && forFlight !== myFlight) return false; // a Flight 16 notice says nothing about Flight 17
    return d.forStep === stepId && (!d.forVehicle || d.forVehicle === vehicle);
  }
  if (e.type === "move" && e.vehicle === vehicle && (e.status === "planned" || e.status === "happening")) {
    const dest = cfg.places[e.place];
    return stepId === "to_pad" && dest && dest.kind === "pad";
  }
  return false;
}

const sortCandidates = (a, b) => {
  if (a.imminent !== b.imminent) return a.imminent ? -1 : 1;
  if (a.imminent && b.imminent && a.time && b.time) return Date.parse(a.time) - Date.parse(b.time);
  if (a.importance !== b.importance) return b.importance - a.importance;
  if (a.time && b.time && a.time !== b.time) return Date.parse(a.time) - Date.parse(b.time);
  if (a.time && !b.time) return -1;
  if (b.time && !a.time) return 1;
  return (vehicleKind(a.vehicle) === "booster" ? 0 : 1) - (vehicleKind(b.vehicle) === "booster" ? 0 : 1);
};

/** Text for one candidate, e.g. 'Booster 23 · Static fire next' or 'Ship 43 · Roll to the pad tomorrow'. */
export function nextText(c, cfg, now) {
  const w = wordingOf(cfg, c.step);
  const stepText = c.imminent && c.time ? fill(w.nextWhen, { when: relativeWhen(c.time, now) }) : w.next;
  if (c.step === cfg.nextMove.flightLevelStep) return stepText; // flight-level: no vehicle prefix
  return `${vehicleName(c.vehicle)} · ${stepText}`;
}

/** The one line for the upcoming card. Returns { text, vehicle, step, imminent } or null. */
export function nextMove(events, flight, cfg, now) {
  let all = vehiclesForFlight(events, flight).filter((v) => !v.removed).flatMap((v) => candidates(events, v.id, cfg, now));
  // The flight-level step (launch) waits until no vehicle has another step to do first.
  const fl = cfg.nextMove.flightLevelStep;
  if (all.some((c) => c.step !== fl)) all = all.filter((c) => c.step !== fl);
  if (!all.length) return null;
  all.sort(sortCandidates);
  const top = all[0];
  return { text: nextText(top, cfg, now), vehicle: top.vehicle, step: top.step, imminent: top.imminent };
}

/** Per-vehicle next (used in tracker tiles for flights without an upcoming card). */
export function vehicleNext(events, vehicle, cfg, now) {
  const c = candidates(events, vehicle, cfg, now).sort(sortCandidates)[0];
  if (!c) return null;
  const w = wordingOf(cfg, c.step);
  return { step: c.step, text: c.imminent && c.time ? fill(w.nextWhen, { when: relativeWhen(c.time, now) }) : w.next };
}

/** Yellow next line (steps.json nextLine): 'Next → Roll to the pad for stacking / testing'. {purpose} = a post's stated purpose for that step. */
export function nextStepText(events, vehicle, cfg, now) {
  const nx = vehicleNext(events, vehicle, cfg, now);
  if (!nx) return null;
  const w = wordingOf(cfg, nx.step), N = cfg.raw.steps.nextLine;
  const stated = events.filter((e) => e.vehicle === vehicle && e.type === nx.step && ["planned", "happening"].includes(e.status) && e.detail && e.detail.forStep && cfg.stepById[e.detail.forStep])
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  const purpose = stated ? cfg.stepById[stated.detail.forStep].purpose || stated.detail.forStep : N.unknownPurpose;
  return fill(w.nextLine || w.card || nx.step, { purpose });
}
export function nextLine(events, vehicle, cfg, now) {
  const t = nextStepText(events, vehicle, cfg, now);
  return t ? fill(cfg.raw.steps.nextLine.pattern, { text: t }) : null;
}
/** The upcoming card's next line(s): one 'Both vehicles' line when they share it, else one per vehicle (booster first). */
export function flightNextLines(events, flight, cfg, now) {
  const N = cfg.raw.steps.nextLine;
  const vs = vehiclesForFlight(events, flight).filter((v) => !v.removed).map((v) => v.id).sort((a, b) => (a[0] === "B" ? 0 : 1) - (b[0] === "B" ? 0 : 1));
  const xs = vs.map((v) => ({ v, t: nextStepText(events, v, cfg, now) })).filter((x) => x.t);
  if (xs.length === 2 && xs[0].t === xs[1].t) return [fill(N.both, { text: xs[0].t })];
  return xs.map((x) => (xs.length === 1 ? fill(N.pattern, { text: x.t }) : fill(N.perVehicle, { vehicle: vehicleName(x.v), text: x.t })));
}
