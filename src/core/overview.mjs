// The upcoming card's quick overview and the past card's archived Road (Phase 4). Both read the SAME record as the Road page
// (vehicleCards, stepStates, progressChip, generalCards), so the pill, its rows and the Road page cannot disagree.
import { vehicleName, vehicleKind, shortDate, fill, byTimeDesc, byTimeAsc } from "./util.mjs";
import { stepStates, vehicleCards, padWorkText } from "./steps.mjs";
import { vehiclesForFlight } from "./fleet.mjs";
import { launchDateLine, launchDateRow, flightPad } from "./dates.mjs";
import { generalCards, progressChip, sitePadWork } from "./views.mjs";
import { launchDateHistory } from "./history.mjs";
import { removedCategory, fullStack } from "./cards.mjs";

const STATE = { full: "done", half: "progress", empty: "none" };
const isDone = (s) => s && (s.state === "done" || s.state === "doneBy");

/** Tracker dates for launchDateLine: one entry per source of each unofficial launch_date event of the flight. */
export function trackerDatesOf(events, flight) {
  // each source counts for the day IT named (a post that said 16 Dec never counts for 20 Dec after the date moved)
  return events.filter((e) => e.type === "launch_date" && e.flight === flight && e.status !== "cancelled" && !(e.detail && e.detail.official) && e.detail && e.detail.net)
    .flatMap((e) => (e.sources || []).filter((s) => (s.net || e.detail.net) === e.detail.net).map((s) => ({ net: e.detail.net, handle: s.handle })));
}

/** Deep link to a Road card: #/road/16/B23?m=static_fire&e=<event id>. 'general' for the General card. */
export const roadLink = (flight, who, step, eventId) => `#/road/${flight}/${who}` + (step ? `?m=${step}` + (eventId ? `&e=${eventId}` : "") : "");

/**
 * One row per progress-chip dot: { milestone, state: done|progress|none, text, pill (date row only), lines: [{ text, link, vehicle, step, eventId }] }.
 * Lines: per active vehicle (booster first), newest first, the Road page's own card sentences.
 */
export function overviewRows(events, flight, cfg, now, ll2) {
  const ov = cfg.raw.steps.progressChip.overview;
  const trackers = trackerDatesOf(events, flight);
  const dateLine = launchDateLine(ll2, trackers, cfg);
  const chip = progressChip(events, flight, cfg, dateLine, ll2);
  const active = vehiclesForFlight(events, flight).filter((v) => !v.removed).map((v) => v.id);
  const list = (ids) => ids.map(vehicleName).join(ov.and);
  const line = (who, text, date) => (date ? fill(ov.line, { who, text, date }) : fill(ov.lineNoDate, { who, text }));
  return cfg.raw.steps.progressChip.dots.map((d, i) => {
    const m = d.milestone, [src, what] = d.from.split(":"), state = STATE[chip.dots[i].fill];
    if (src === "steps") {
      const states = Object.fromEntries(active.map((v) => [v, stepStates(events, v, cfg)[what]]));
      const done = active.filter((v) => isDone(states[v])), todo = active.filter((v) => !isDone(states[v]));
      const p = { ...ov, ...((ov.byMilestone || {})[m] || {}) };
      const s0 = done.length ? states[done[0]] : null, at0 = s0 && (s0.events.filter((e) => e.status === "done").pop() || s0.impliedBy);
      const vals = { done: list(done), todo: list(todo), who: list(done), place: at0 && cfg.places[at0.place] ? cfg.places[at0.place].name : "", date: s0 && s0.at ? shortDate(s0.at) : "" };
      if (p.work) return { milestone: m, state, text: padWorkSummary(events, active, p.work, cfg, ll2), lines: [], groups: subCards(events, active, m, flight, cfg, ll2) };
      const inProg = todo.filter((v) => states[v] && states[v].state === "inProgress");
      const text = !done.length ? (inProg.length ? fill(p.progress, { list: list(inProg) }) : p.empty)
        : !todo.length ? (active.length === 2 ? p.fullTwo : fill(p.full, { list: list(done) }))
        : fill(p.half, vals);
      const lines = active.flatMap((v) => vehicleCards(events, v, cfg).filter((c) => c.kind !== "next" && c.milestone === m && !c.aborted)
        .map((c) => ({ text: line(vehicleName(v), c.text, c.date), link: roadLink(flight, v, c.type, c.event && c.event.id), vehicle: v, step: c.type, eventId: c.event ? c.event.id : null })));
      return { milestone: m, state, text, lines, groups: subCards(events, active, m, flight, cfg, ll2) };
    }
    if (what === "licence") {
      const g = generalCards(events, flight, cfg, now, ll2, trackers).find((c) => c.milestone === "licence");
      const lines = events.filter((e) => e.type === "licence" && e.flight === flight && e.status === "done").sort(byTimeDesc)
        .map((e) => ({ text: line(ov.licenceLabel, fill(cfg.eventTypes.licence.wording.done, { flight }), shortDate(e.at)), link: roadLink(flight, "general", "licence", e.id), vehicle: null, step: "licence", eventId: e.id }));
      return { milestone: m, state, text: fill(ov.sentence, { text: g.text }), lines };
    }
    const w = cfg.eventTypes.launch_date.wording;
    const lines = events.filter((e) => e.type === "launch_date" && e.flight === flight && e.status !== "cancelled" && e.detail && e.detail.net).sort(byTimeDesc)
      .map((e) => ({ text: line(ov.dateLabel, fill(w.done, { date: shortDate(e.detail.net + "T12:00:00Z") }), shortDate(e.at)), link: roadLink(flight, "general", "launch_date", e.id), vehicle: null, step: "launch_date", eventId: e.id }));
    const hist = launchDateHistory(events, flight, cfg);
    const groups = hist.length ? [{ vehicle: "", items: hist.map((h) => ({ label: h.when, text: h.text, link: roadLink(flight, "general", "launch_date", h.eventId) })) }] : [];
    return { milestone: m, state, text: fill(ov.sentence, { text: dateLine.text }), pill: launchDateRow(ll2, trackers, cfg).text, lines, groups };
  });
}

/** 14 Dec (Bernardo): the Pad activity row describes the pad work: each vehicle's latest, then the flight's own pad. */
function padWorkSummary(events, active, W, cfg, ll2) {
  // 14 Dec (Bernardo): the pill's Pad activity is site pad work only (a vehicle's pad work lives on its Road card).
  const P = cfg.eventTypes.pad_work, S = P.summary, pad = flightPad(ll2, cfg);
  const full = stackOf(events, active, cfg);
  if (full) return full.text + "."; // the same final line as the General card (Bernardo, 21 Dec)
  const site = sitePadWork(events, pad, cfg);
  if (!site.length) return W.none;
  const tasks = [];
  for (const e of site) { const t = (e.detail && e.detail.task) || "other"; if (!tasks.includes(t)) tasks.push(t); }
  const count = (t) => site.filter((e) => ((e.detail && e.detail.task) || "other") === t).length;
  const names = tasks.map((t) => { const base = P.tasks[t] || P.tasks.other; return (count(t) > 1 && S.plural[t] ? S.plural[t] : base).toLowerCase(); });
  const list = names.length > 1 ? names.slice(0, -1).join(S.comma) + S.and + names[names.length - 1] : names[0];
  return fill(S.part, { tasks: list.charAt(0).toUpperCase() + list.slice(1), place: cfg.places[pad].name }) + ".";
}

/** The flight's full stack (cards.mjs fullStack), or null. */
const stackOf = (events, active, cfg) => active.map((v) => fullStack(events, v, vehicleCards(events, v, cfg), cfg)).find(Boolean) || null;

const urlOf = (e) => (e && e.sources && e.sources[0] && e.sources[0].url) || null;

/**
 * v1's open-category look, newest first (14 Dec): one group per vehicle, its updates (earlier updates included) latest on top;
 * the group with the most recent update goes on top. The Pad activity row adds the flight's own pad as a group.
 * { vehicle, items: [{ label: '5 Dec' | '', text, link, url }] }.
 */
function subCards(events, active, m, flight, cfg, ll2 = null) {
  const ov = cfg.raw.steps.progressChip.overview;
  const item = (text, at, link, url) => ({ label: at && !String(at).endsWith(".999Z") ? fill(ov.dateLabelOnly, { date: shortDate(at) }) : "", text: fill(ov.subText, { sentence: text }), link, url, at });
  const groups = (m === cfg.eventTypes.pad_work.milestone ? [] : active).map((v) => {
    const cards = vehicleCards(events, v, cfg).filter((c) => c.kind !== "next" && c.milestone === m);
    const items = cards.flatMap((c) => {
      const link = roadLink(flight, v, c.type, c.event && c.event.id);
      const head = { ...item(c.text, c.at, link, urlOf(c.event)), label: c.date ? fill(ov.dateLabelOnly, { date: c.date }) : "" };
      return [head, ...(c.history || []).filter((h) => h.text).map((h) => item(h.text, h.at, link, h.url || null))];
    });
    return { vehicle: vehicleName(v), items };
  });
  if (m === cfg.eventTypes.pad_work.milestone) {
    const pad = flightPad(ll2, cfg);
    const site = sitePadWork(events, pad, cfg);
    const full = stackOf(events, active, cfg);
    const items = site.map((e) => item(padWorkText(e, cfg), e.at, roadLink(flight, "general", "pad_work", e.id), urlOf(e)));
    if (full) items.push({ ...item(full.text, full.at, roadLink(flight, "general", "stacked", full.event && full.event.id), urlOf(full.event)), final: true }); // stays on top, like the card
    if (items.length) groups.push({ vehicle: pad ? cfg.places[pad].name : "", items });
  }
  const t = (i) => Date.parse(i.at) || 0;
  for (const g of groups) g.items.sort((x, y) => !!y.final - !!x.final || t(y) - t(x));
  return groups.filter((g) => g.items.length).sort((x, y) => t(y.items[0]) - t(x.items[0])).map((g) => ({ vehicle: g.vehicle, items: g.items.map(({ at, final, ...i }) => i) }));
}

/**
 * The past card's Road for a launched flight, from its (archived) record: { done: [milestones], total, boxes: [{ milestone, vehicle, lines: [2] }] }.
 * Ships first, then boosters. A milestone with no record gets no box (never guessed). Launch date counts as done (the flight flew).
 * Pad is one Full stack box, as on Flight 15's card, never a box per vehicle.
 */
export function archivedRoad(events, flight, cfg) {
  const A = cfg.raw.steps.archivedRoad, dots = cfg.raw.steps.progressChip.dots;
  const vs = vehiclesForFlight(events, flight).filter((v) => !v.removed).map((v) => v.id)
    .sort((a, b) => (vehicleKind(a) === "ship" ? 0 : 1) - (vehicleKind(b) === "ship" ? 0 : 1));
  const done = [], boxes = [];
  for (const d of dots) {
    const m = d.milestone, [src, what] = d.from.split(":");
    const stack = m === "pad" && fullStackBox(events, flight, vs, cfg, A);
    if (stack) { boxes.push(stack); done.push(m); } else if (src === "steps") {
      let all = vs.length > 0;
      for (const v of vs) {
        const s = stepStates(events, v, cfg)[what];
        if (!isDone(s)) { all = false; continue; }
        const evs = s.events.filter((e) => e.status === "done").sort(byTimeAsc), last = evs[evs.length - 1];
        const lines = !evs.length ? [A[m].implied, fill(A.when.implied, { date: shortDate(s.at) })]
          : [firstLine(m, evs, v, cfg, A), fill(A.when.done, { date: shortDate(last.at) })];
        boxes.push({ milestone: m, vehicle: vehicleName(v), lines });
      }
      if (all) done.push(m);
    } else if (what === "licence") {
      const lic = events.filter((e) => e.type === "licence" && e.flight === flight && e.status === "done").sort(byTimeAsc)[0];
      if (lic) { boxes.push({ milestone: m, vehicle: A.licence.vehicle, lines: [fill(A.licence.one, { date: shortDate(lic.at) })] }); done.push(m); }
    } else done.push(m);
  }
  return { done, total: dots.length, boxes };
}

/** 'Full stack: Ship 43 on Booster 23, Stacked 19 Dec'. No stacking on record: it still flew stacked, so 'Stacked by' the liftoff day. Null until both vehicles are known. */
function fullStackBox(events, flight, vs, cfg, A) {
  const ship = vs.find((v) => vehicleKind(v) === "ship"), booster = vs.find((v) => vehicleKind(v) === "booster");
  if (!ship || !booster) return null;
  const launch = events.filter((e) => e.type === "launch" && e.flight === flight && e.status === "done").sort(byTimeAsc)[0];
  const stacked = stepStates(events, ship, cfg).stacked.events.filter((e) => e.status === "done" && (!launch || Date.parse(e.at) <= Date.parse(launch.at))).sort(byTimeDesc)[0];
  if (!stacked && !launch) return null;
  const when = stacked ? fill(A.when.stack, { date: shortDate(stacked.at) }) : fill(A.when.stackBy, { date: shortDate(launch.at) });
  return { milestone: "pad", vehicle: A.pad.stackVehicle, lines: [fill(A.pad.stack, { ship: vehicleName(ship), booster: vehicleName(booster) }), when] };
}

function firstLine(m, evs, v, cfg, A) {
  const n = evs.length, last = evs[n - 1];
  if (m === "cryo") return n === 1 ? A.cryo.one : fill(A.cryo.many, { n });
  if (m === "engines") return fill(A.engines.one, { engines: cfg.vehicleTypes[vehicleKind(v)].engineCount });
  if (m === "static") return n > 1 ? fill(A.static.many, { n }) : last.detail && last.detail.engines ? fill(A.static.one, { engines: last.detail.engines }) : A.static.oneNoCount;
  if (m === "pad") return fill(A.pad.one, { place: (cfg.places[last.place] || {}).name || "" }).trim();
  return "";
}

/** A past card's Road as shown: a category since taken out of the app (Raptor, 19 Dec) leaves its dots, count and boxes, on hand-written and archived roads alike. */
export function shownRoad(road, cfg) {
  if (!road) return road;
  const keep = (m) => !removedCategory(cfg, m);
  const done = road.done.filter(keep), gone = road.done.length - done.length;
  return { ...road, done, total: road.total ? road.total - gone : road.total, boxes: road.boxes.filter((b) => keep(b.milestone)) };
}
