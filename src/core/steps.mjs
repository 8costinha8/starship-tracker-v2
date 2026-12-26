// Step states and record cards for ONE vehicle. Everything is derived from events + steps.json.
import { byTimeAsc, byTimeDesc, vehicleKind, ordinal, numberWord, shortDate, dayLabel, fill, vehicleName } from "./util.mjs";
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
    const evs = mine.filter((e) => e.type === step.id && countsForStep(e, step, mine, kind, cfg)).sort(byTimeAsc);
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

/** step.countsOnlyAfter: an event counts for the step only once those steps are done (the final roll-out to the pad). */
function countsForStep(e, step, mine, kind, cfg) {
  const after = (step.countsOnlyAfter || []).filter((id) => cfg.stepById[id] && cfg.stepById[id].appliesTo.includes(kind));
  return after.every((id) => mine.some((x) => x.type === id && x.status === "done" && Date.parse(x.at) <= Date.parse(e.at)));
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
export function stepSentence(e, round, cfg, total = 1) {
  const base = plainSentence(e, round, cfg, total);
  const R = cfg.raw.steps.richWording, pat = R && R.enabled && R.steps && (total >= 2 && R.repeat ? R.repeat : R.steps[e.type]);
  if (!pat || e.status !== "done") return base;
  const step = cfg.stepById[e.type], typical = step && step.typicalPlaces && step.typicalPlaces[vehicleKind(e.vehicle)];
  const place = (!R.placeOnlyIfTypical || !typical || typical.includes(e.place)) ? cfg.places[e.place] : null; // never 'cryo test at Mega Bay 1'
  const fs = e.detail && e.detail.forStep && cfg.stepById[e.detail.forStep];
  const vars = { sentence: base, place: place ? place.name : "", purpose: fs ? fs.purpose || fs.id : "" };
  if (/{place}/.test(pat) && !vars.place || /{purpose}/.test(pat) && !vars.purpose) return base;
  if (/{place}/.test(pat) && base.includes(vars.place)) return base; // never 'Rolled out to Pad 2 at Pad 2'
  return fill(pat, vars);
}

function plainSentence(e, round, cfg, total = 1) {
  const w0 = wordingOf(cfg, e.type), nth = total >= 2 ? (cfg.raw.steps.ordinalWords || [])[round - 1] || ordinal(round) : null;
  // 14 Dec: with two or more done, every card is numbered (doneNth patterns, {nth} = first, second ...)
  const w = nth ? Object.fromEntries(Object.entries(w0).map(([k, v]) => [k, w0[k + "Nth"] || v])) : w0;
  const kind = vehicleKind(e.vehicle);
  const place = cfg.places[e.place];
  const vars = { vehicle: vehicleName(e.vehicle), place: place ? place.name : "", flight: e.flight, ordinal: ordinal(round), nth: nth || "" };
  if (e.status === "aborted") return fill(w.aborted, vars);
  if (e.type === "static_fire" && e.detail && e.detail.engines) {
    const all = cfg.vehicleTypes[kind].engineCount;
    const n = e.detail.engines;
    const text = n === 1 ? w.doneSingle
      : n === all || e.detail.allEngines ? fill(e.detail.fullDuration ? w.doneAllFull : w.doneAll, { engineCount: numberWord(all), nth: vars.nth })
      : fill(w.doneCount, { engines: numberWord(n), nth: vars.nth });
    return fill(text, vars);
  }
  if (e.type === "landing" && e.detail && e.detail.result) {
    const key = { caught: "doneCaught", splashdown: "doneSplashdown", lost: "doneLost" }[e.detail.result];
    const pat = w[key] || w.done;
    return fill(/{place}/.test(pat) && !vars.place && w[key + "Anywhere"] ? w[key + "Anywhere"] : pat, vars); // no place named: say less
  }
  if (e.atPrecision === "by" && w.doneBy) return fill(w.doneBy, { ...vars, date: shortDate(e.at) }); // reported later, no date given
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
  const ended = endedTestCards(events, vehicle, states, cfg); // tests that ended without a 'completed' post count as rounds too
  for (const s of Object.values(states)) {
    const done = s.events.filter((e) => e.status === "done").sort(byTimeAsc);
    const total = done.length + ended.filter((c) => c.type === s.step.id).length;
    done.forEach((e, i) => cards.push({ kind: "step", type: e.type, milestone: s.step.milestone, text: stepSentence(e, i + 1, cfg, total), date: shortDate(e.at), at: e.at, event: e }));
    if (s.state === "doneBy" && s.step.kind === "core") {
      const w = wordingOf(cfg, s.step.id);
      // sorts just below the event that implies it
      cards.push({ kind: "implied", type: s.step.id, milestone: s.step.milestone, text: fill(w.doneBy, { date: shortDate(s.at), place: s.impliedBy && cfg.places[s.impliedBy.place] ? cfg.places[s.impliedBy.place].name : "" }), date: "", at: new Date(Date.parse(s.at) - 1).toISOString(), event: null });
    }
  }
  for (const c of ended) cards.push(c);
  for (const c of padWorkCards(events, vehicle, cards, cfg)) cards.push(c);
  for (const c of journeyCards(events, vehicle, cfg)) cards.push(c);
  cards.sort(byTimeDesc);
  // `next` = a step id, or { step, text } from vehicleNext() so the card says 'Static fire tomorrow' like the tile.
  const nextStep = next && typeof next === "object" ? next.step : next;
  if (nextStep && states[nextStep]) {
    const text = next && typeof next === "object" && next.text ? next.text : wordingOf(cfg, nextStep).next;
    cards.unshift({ kind: "next", type: nextStep, milestone: states[nextStep].step.milestone, text, date: "", at: null, event: null });
  }
  return oneCardPerCategory(cards, cfg);
}

/** steps.json oneCardPerCategory (14 Dec): one card per category; the latest update heads it, older ones are its earlier updates. */
export function oneCardPerCategory(cards, cfg) {
  if (!cfg.raw.steps.oneCardPerCategory) return cards;
  const out = [], heads = new Map();
  for (const c of cards) {
    if (c.kind === "next" || !c.milestone) { out.push(c); continue; }
    const head = heads.get(c.milestone);
    const own = (c.history || []);
    if (!head) { const h = { ...c, history: [...own] }; heads.set(c.milestone, h); out.push(h); continue; }
    head.history.push(histLine(c.text, c.at, cfg, urlOf(c.event), c.event && c.event.atPrecision));
    head.history.push(...own);
  }
  for (const h of heads.values()) {
    h.history = h.history.filter((x) => x.line && !sameText(x.text, h.text)).sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
    if (!h.history.length) delete h.history;
  }
  return out;
}
const sameText = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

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
      out.push({ kind: "step", type, milestone: s.step.milestone, text: fill(E.wording, { Ordinal: E.ordinals[round - 1] || ordinal(round), nth: (cfg.raw.steps.ordinalWords || [])[round - 1] || ordinal(round), purpose: s.step.purpose || type, place: place ? place.name : "" }), date: shortDate(e.at), at: e.at, event: e });
    }
  }
  return out;
}

export const histLine = (text, at, cfg, url = null, prec = null) => ({ line: fill(cfg.raw.steps.historyLine, { text, date: dayLabel(at, prec) }), text, at, prec, url }); // prec: the time is shown only when known (hour/minute)
const urlOf = (e) => (e && e.sources && e.sources[0] && e.sources[0].url) || null;

/** Pad work text from fixed task names: '{task} at {place}'. */
export function padWorkText(e, cfg) {
  const P = cfg.eventTypes.pad_work, task = (e.detail && e.detail.task) || "other";
  return fill(P.wording.done, { task: P.tasks[task] || P.tasks.other, place: (cfg.places[e.place] || {}).name || "" }).replace(/ at $/, "");
}

/** The one vehicle pad work is about, or null: work named for the whole stack ("B23S43") is site work. */
export function padVehicle(e) {
  const v = e.vehicle || (e.detail && e.detail.forVehicle);
  return v && /^[BS]\d+(?:-\d+)?$/.test(v) ? v : null;
}

/** Pad work worth showing (pad_work.cardTasks): work done or under way, of a task on the list for the site or for a vehicle. */
export function padWorkShown(e, cfg) {
  const C = cfg.eventTypes.pad_work.cardTasks;
  if (!["done", "happening"].includes(e.status)) return false;
  return !C || C[padVehicle(e) ? "vehicle" : "site"].includes((e.detail && e.detail.task) || "other");
}

/** A vehicle's pad work: always its own Pad activity card on that vehicle's section. */
function padWorkCards(events, vehicle, cards, cfg) {
  const out = [];
  const mine = events.filter((e) => e.type === "pad_work" && ((e.detail && padVehicle({ vehicle: e.detail.forVehicle })) || e.vehicle) === vehicle && padWorkShown(e, cfg)).sort(byTimeDesc);
  for (const e of mine) {
    const text = padWorkText(e, cfg); // 14 Dec: a vehicle's pad work is its own Pad activity card, even when it was for another milestone
    out.push({ kind: "event", type: "pad_work", milestone: cfg.eventTypes.pad_work.milestone, text, date: shortDate(e.at), at: e.at, event: e });
  }
  return out;
}

/** steps.json journey: a transport leg between sites, real stages only (left, loaded at a port, departed, first arrival in the region, arrived). */
export function journeyCards(events, vehicle, cfg) {
  const J = cfg.raw.steps.journey, P = cfg.places;
  const say = (pat, id, extra = {}) => fill(pat, { the: P[id] && P[id].the ? "the " : "", place: P[id] ? P[id].siteName || P[id].name : "", ...extra });
  const moves = events.filter((e) => e.vehicle === vehicle && e.type === "move" && P[e.place] && ["happening", "done"].includes(e.status)).sort(byTimeAsc);
  const out = [];
  let i = 0;
  while (i < moves.length) {
    const startIdx = i - 1, prev = startIdx >= 0 ? moves[startIdx] : null;
    // The trip starts at the last arrival on record; with none, where its first leg came from (detail.from).
    const from = moves[i].detail && moves[i].detail.from;
    const start = prev && prev.status === "done" && P[prev.place].kind !== "transit" ? prev
      : P[from] && P[from].kind !== "transit" ? { place: from, at: moves[i].at, status: "done" } : null;
    if (!start || P[moves[i].place].kind !== "transit") { i++; continue; }
    let j = i;
    while (j < moves.length && P[moves[j].place].kind === "transit") j++;
    const end = moves[j];
    if (!end || end.status !== "done" || P[end.place].site === P[start.place].site) { i = j + 1; continue; }
    const legs = moves.slice(i, j + 1), dest = P[end.place].site;
    const tripVessel = (legs.find((m) => m.detail && m.detail.vessel) || {}).detail; // the barge any leg's post named
    const items = [{ text: say(J.left, start.place), at: legs[0].at, prec: legs[0].atPrecision, url: urlOf(start.sources ? start : legs[0]) }];
    let arrivedInDest = false;
    const departed = new Set();
    for (const m of legs) {
      const p = P[m.place], d = m.detail || {};
      if (m === end) { items.push({ text: say(J.arrived, m.place), at: m.at, prec: m.atPrecision, url: urlOf(m) }); break; }
      if (p.site === dest) { if (m.status === "done" && !arrivedInDest) { arrivedInDest = true; items.push({ text: say(J.arrived, m.place), at: m.at, prec: m.atPrecision, url: urlOf(m) }); } continue; }
      if (p.stage === "port" && m.status === "done") { items.push({ text: (d.vessel || (tripVessel && tripVessel.vessel)) ? say(J.loaded, m.place, { vessel: d.vessel || tripVessel.vessel }) : say(J.loadedNoVessel, m.place), at: m.at, prec: m.atPrecision, url: urlOf(m) }); continue; }
      if (p.stage === "vessel" && P[d.from] && P[d.from].stage === "port" && !departed.has(d.from)) { departed.add(d.from); items.push({ text: say(J.departed, d.from), at: m.at, prec: m.atPrecision, url: urlOf(m) }); continue; }
      // roads and other stops: notifications only
    }
    while (items.length > J.maxItems) items.splice(items.length - 2, 1);
    out.push({ kind: "journey", type: "move", milestone: "pad", text: say(J.title, end.place), date: shortDate(end.at), at: end.at, event: end,
      history: items.reverse().map((x) => histLine(x.text, x.at, cfg, x.url, x.prec)) });
    i = j + 1;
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
