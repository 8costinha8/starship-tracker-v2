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
  const base = plainSentence(e, round, cfg);
  const R = cfg.raw.steps.richWording, pat = R && R.enabled && R.steps && (round >= 2 && R.repeat ? R.repeat : R.steps[e.type]);
  if (!pat || e.status !== "done") return base;
  const step = cfg.stepById[e.type], typical = step && step.typicalPlaces && step.typicalPlaces[vehicleKind(e.vehicle)];
  const place = (!R.placeOnlyIfTypical || !typical || typical.includes(e.place)) ? cfg.places[e.place] : null; // never 'cryo test at Mega Bay 1'
  const fs = e.detail && e.detail.forStep && cfg.stepById[e.detail.forStep];
  const vars = { sentence: base, place: place ? place.name : "", purpose: fs ? fs.purpose || fs.id : "" };
  if (/{place}/.test(pat) && !vars.place || /{purpose}/.test(pat) && !vars.purpose) return base;
  return fill(pat, vars).replace(/^(.*?)( \([^)]*\))( at .+)$/, "$1$3$2"); // the place goes before a trailing '(2nd round)'
}

function plainSentence(e, round, cfg) {
  const w = wordingOf(cfg, e.type);
  const kind = vehicleKind(e.vehicle);
  const place = cfg.places[e.place];
  const vars = { vehicle: vehicleName(e.vehicle), place: place ? place.name : "", flight: e.flight, ordinal: ordinal(round) };
  if (e.status === "aborted") return fill(w.aborted, vars);
  if (e.type === "static_fire" && e.detail && e.detail.engines) {
    const all = cfg.vehicleTypes[kind].engineCount;
    const n = e.detail.engines;
    const text = n === 1 ? w.doneSingle
      : n === all || e.detail.allEngines ? fill(e.detail.fullDuration ? w.doneAllFull : w.doneAll, { engineCount: numberWord(all) })
      : fill(w.doneCount, { engines: numberWord(n) });
    return round >= 2 && w.repeatRound ? fill(w.repeatRound, { sentence: text, ordinal: ordinal(round) }) : text;
  }
  if (e.type === "landing" && e.detail && e.detail.result) {
    const key = { caught: "doneCaught", splashdown: "doneSplashdown", lost: "doneLost" }[e.detail.result];
    return fill(w[key] || w.done, vars);
  }
  if (round >= 2 && w.doneRepeat) return fill(w.doneRepeat, vars);
  return fill(w.done, vars);
}

/**
 * Record cards for a vehicle's section (Bernardo, 14 Dec: one home per fact): the next step on top, then one card per done
 * milestone, newest first. A real repeat is its own card with repeat wording. No other entries.
 * Card: { kind: 'step'|'implied'|'event'|'next', type, milestone, text, date, event }
 */
export function vehicleCards(events, vehicle, cfg, next = null) {
  const states = stepStates(events, vehicle, cfg);
  const cards = [];
  for (const s of Object.values(states)) {
    const done = s.events.filter((e) => e.status === "done").sort(byTimeAsc);
    done.forEach((e, i) => cards.push({ kind: "step", type: e.type, milestone: s.step.milestone, text: stepSentence(e, i + 1, cfg), date: shortDate(e.at), at: e.at, event: e }));
    if (s.state === "doneBy" && s.step.kind === "core") {
      const w = wordingOf(cfg, s.step.id);
      // sorts just below the event that implies it
      cards.push({ kind: "implied", type: s.step.id, milestone: s.step.milestone, text: fill(w.doneBy, { date: shortDate(s.at), place: s.impliedBy && cfg.places[s.impliedBy.place] ? cfg.places[s.impliedBy.place].name : "" }), date: "", at: new Date(Date.parse(s.at) - 1).toISOString(), event: null });
    }
  }
  for (const c of endedTestCards(events, vehicle, states, cfg)) cards.push(c);
  cards.sort(byTimeDesc);
  // `next` = a step id, or { step, text } from vehicleNext() so the card says 'Static fire tomorrow' like the tile.
  const nextStep = next && typeof next === "object" ? next.step : next;
  if (nextStep && states[nextStep]) {
    const text = next && typeof next === "object" && next.text ? next.text : wordingOf(cfg, nextStep).next;
    cards.unshift({ kind: "next", type: nextStep, milestone: states[nextStep].step.milestone, text, date: "", at: null, event: null });
  }
  return cards;
}

/** steps.json endedTests: a test that started and ended when the vehicle left that place (no 'completed' post) is its own round. */
function endedTestCards(events, vehicle, states, cfg) {
  const E = cfg.raw.steps.endedTests;
  if (!E) return [];
  const mine = events.filter((e) => e.vehicle === vehicle);
  const out = [];
  for (const type of E.types) {
    const s = states[type];
    if (!s) continue;
    const done = s.events.filter((e) => e.status === "done");
    for (const e of s.events.filter((x) => x.status === "happening")) {
      if (done.some((d) => d.place === e.place && Math.abs(Date.parse(d.at) - Date.parse(e.at)) <= 72 * 36e5 && Date.parse(d.at) >= Date.parse(e.at))) continue; // its 'completed' post exists
      if (!done.some((d) => Date.parse(d.at) < Date.parse(e.at))) continue; // only a repeat: a first test with no 'completed' post stays in progress
      const left = mine.some((m) => m.type === "move" && m.status === "done" && m.place && m.place !== e.place && Date.parse(m.at) > Date.parse(e.at));
      if (!left) continue;
      const round = s.events.filter((x) => x.status === "done" && Date.parse(x.at) < Date.parse(e.at)).length + out.filter((c) => c.type === type).length + 1;
      const place = cfg.places[e.place];
      out.push({ kind: "step", type, milestone: s.step.milestone, text: fill(E.wording, { Ordinal: E.ordinals[round - 1] || ordinal(round), purpose: s.step.purpose || type, place: place ? place.name : "" }), date: shortDate(e.at), at: e.at, event: e });
    }
  }
  return out;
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
