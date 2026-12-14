// Step states and record cards for ONE vehicle. Everything is derived from events + steps.json.
import { byTimeAsc, byTimeDesc, vehicleKind, ordinal, numberWord, shortDate, fill, vehicleName } from "./util.mjs";
import { wordingOf, orderOf } from "./config.mjs";

const isDone = (e) => e.status === "done";

/**
 * State of every step for a vehicle.
 * state: done | doneBy | inProgress | planned | notYet | hidden (optional step never mentioned)
 * Rules (agreed 9 Dec): aborted never downgrades a done step; an aborted step that was never done stays open (can be 'next');
 * implied steps are 'doneBy' and never pushed; optional steps are hidden until an event exists.
 */
export function stepStates(events, vehicle, cfg) {
  const kind = vehicleKind(vehicle);
  const mine = events.filter((e) => e.vehicle === vehicle);
  const out = {};
  for (const step of cfg.steps) {
    if (!step.appliesTo.includes(kind)) continue;
    const evs = mine.filter((e) => e.type === step.id).sort(byTimeAsc);
    const done = evs.filter(isDone);
    let state, at = null, by = null;
    if (done.length) { state = "done"; at = done[done.length - 1].at; }
    else {
      const implier = impliedEvent(mine, step, kind, cfg);
      if (implier) { state = "doneBy"; by = implier; at = implier.at; }
      else if (evs.some((e) => e.status === "happening")) state = "inProgress";
      else if (evs.some((e) => e.status === "planned")) state = "planned";
      else if (step.kind === "optional" && !evs.length) state = "hidden";
      else state = "notYet";
    }
    out[step.id] = { step, order: orderOf(step, kind), state, at, rounds: done.length, events: evs, impliedBy: by };
  }
  return out;
}

/** The earliest done event that implies `step` (e.g. a static fire implies Raptors). */
function impliedEvent(mine, step, kind, cfg) {
  const types = (step.impliedBy && step.impliedBy[kind]) || [];
  const cands = mine.filter((e) => isDone(e) && types.includes(e.type)).sort(byTimeAsc);
  for (const e of cands) {
    // A step only implies 'to_pad' when it happened at a pad (ships fire at Massey's; a ship is stacked in a Mega Bay).
    if (step.id === "to_pad") {
      const place = cfg.places[e.place];
      if (!place || place.kind !== "pad") continue;
    }
    return e;
  }
  return null;
}

/** Card sentence for one done/aborted step event. `round` is 1-based among that step's done events. */
export function stepSentence(e, round, cfg) {
  const w = wordingOf(cfg, e.type);
  const kind = vehicleKind(e.vehicle);
  const place = cfg.places[e.place];
  const vars = { vehicle: vehicleName(e.vehicle), place: place ? place.name : "", flight: e.flight, ordinal: ordinal(round) };
  if (e.status === "aborted") return fill(w.aborted, vars);
  if (e.type === "static_fire" && e.detail && e.detail.engines) {
    const all = cfg.vehicleTypes[kind].engineCount;
    const n = e.detail.engines;
    if (n === 1) return w.doneSingle;
    if (n === all || e.detail.allEngines) return fill(e.detail.fullDuration ? w.doneAllFull : w.doneAll, { engineCount: numberWord(all) });
    return fill(w.doneCount, { engines: numberWord(n) });
  }
  if (e.type === "landing" && e.detail && e.detail.result) {
    const key = { caught: "doneCaught", splashdown: "doneSplashdown", lost: "doneLost" }[e.detail.result];
    return fill(w[key] || w.done, vars);
  }
  if (round >= 2 && w.doneRepeat) return fill(w.doneRepeat, vars);
  return fill(w.done, vars);
}

/**
 * Record cards for a vehicle's section, newest first, with the 'next' card on top.
 * Card: { kind: 'step'|'implied'|'event'|'next', type, milestone, text, date, event }
 */
export function vehicleCards(events, vehicle, cfg, next = null) {
  const states = stepStates(events, vehicle, cfg);
  const cards = [];
  for (const s of Object.values(states)) {
    const done = s.events.filter((e) => e.status === "done").sort(byTimeAsc);
    done.forEach((e, i) => cards.push({ kind: "step", type: e.type, milestone: s.step.milestone, text: stepSentence(e, i + 1, cfg), date: shortDate(e.at), at: e.at, event: e }));
    s.events.filter((e) => e.status === "aborted").forEach((e) => cards.push({ kind: "step", type: e.type, milestone: s.step.milestone, text: stepSentence(e, 0, cfg), date: shortDate(e.at), at: e.at, event: e, aborted: true }));
    if (s.state === "doneBy" && s.step.kind === "core") {
      const w = wordingOf(cfg, s.step.id);
      // sorts just below the event that implies it
      cards.push({ kind: "implied", type: s.step.id, milestone: s.step.milestone, text: fill(w.doneBy, { date: shortDate(s.at), place: s.impliedBy && cfg.places[s.impliedBy.place] ? cfg.places[s.impliedBy.place].name : "" }), date: "", at: new Date(Date.parse(s.at) - 1).toISOString(), event: null });
    }
  }
  for (const e of events.filter((x) => x.vehicle === vehicle && cfg.eventTypes[x.type] && cfg.eventTypes[x.type].section === "vehicle" && x.status === "done")) {
    const def = cfg.eventTypes[e.type];
    if (def.recordOnlyIfReasonKnown && !(e.detail && e.detail.reason)) continue;
    const place = cfg.places[e.place];
    cards.push({ kind: "event", type: e.type, milestone: def.milestone, text: fill(def.wording.done, { vehicle: vehicleName(e.vehicle), place: place ? place.name : "", reason: e.detail && e.detail.reason }), date: shortDate(e.at), at: e.at, event: e });
  }
  cards.sort(byTimeDesc);
  // `next` = a step id, or { step, text } from vehicleNext() so the card says 'Static fire tomorrow' like the tile.
  const nextStep = next && typeof next === "object" ? next.step : next;
  if (nextStep && states[nextStep]) {
    const text = next && typeof next === "object" && next.text ? next.text : wordingOf(cfg, nextStep).next;
    cards.unshift({ kind: "next", type: nextStep, milestone: states[nextStep].step.milestone, text, date: "", at: null, event: null });
  }
  return cards;
}

/** Dots for a vehicle section: pre-launch core steps + optional steps that happened. */
export function vehicleDots(events, vehicle, cfg) {
  const states = stepStates(events, vehicle, cfg);
  const dots = Object.values(states)
    .filter((s) => s.order < 60 && s.state !== "hidden")
    .sort((a, b) => a.order - b.order)
    .map((s) => ({ step: s.step.id, milestone: s.step.milestone, fill: s.state === "done" || s.state === "doneBy" ? "full" : s.state === "inProgress" ? "half" : "empty" }));
  return { dots, done: dots.filter((d) => d.fill === "full").length, total: dots.length };
}
