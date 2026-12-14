// The upcoming card's quick overview and the past card's archived Road (Phase 4). Both read the SAME record as the Road page
// (vehicleCards, stepStates, progressChip, generalCards), so the pill, its rows and the Road page cannot disagree.
import { vehicleName, vehicleKind, shortDate, fill, byTimeDesc, byTimeAsc } from "./util.mjs";
import { stepStates, vehicleCards } from "./steps.mjs";
import { vehiclesForFlight } from "./fleet.mjs";
import { launchDateLine, launchDateRow } from "./dates.mjs";
import { generalCards, progressChip } from "./views.mjs";
import { currentPlace } from "./moves.mjs";
import { launchDateHistory } from "./history.mjs";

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
  const chip = progressChip(events, flight, cfg, dateLine);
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
      if (p.now) return { milestone: m, ...placesNow(events, active, p.now, cfg, list), groups: subCards(events, active, m, flight, cfg) };
      const inProg = todo.filter((v) => states[v] && states[v].state === "inProgress");
      const text = !done.length ? (inProg.length ? fill(p.progress, { list: list(inProg) }) : p.empty)
        : !todo.length ? (active.length === 2 ? p.fullTwo : fill(p.full, { list: list(done) }))
        : fill(p.half, vals);
      const lines = active.flatMap((v) => vehicleCards(events, v, cfg).filter((c) => c.kind !== "next" && c.milestone === m && !c.aborted)
        .map((c) => ({ text: line(vehicleName(v), c.text, c.date), link: roadLink(flight, v, c.type, c.event && c.event.id), vehicle: v, step: c.type, eventId: c.event ? c.event.id : null })));
      return { milestone: m, state, text, lines, groups: subCards(events, active, m, flight, cfg) };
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

/** A row that says where the vehicles are now (byMilestone.<m>.now): grouped by place, booster first; done = at that place kind. */
function placesNow(events, active, N, cfg, list) {
  const at = active.map((v) => ({ v, p: cfg.places[currentPlace(events, v)] || null }));
  const phrase = (p) => !p ? null : p.kind === "pad" ? ["atPad", p.name] : (N.byKind || {})[p.kind] ? ["kind:" + p.kind, ""] : ["other", p.name];
  const groups = [];
  for (const x of at) {
    const k = phrase(x.p);
    if (!k) continue;
    const g = groups.find((y) => y.k[0] === k[0] && y.k[1] === k[1]);
    if (g) g.vs.push(x.v); else groups.push({ k, vs: [x.v] });
  }
  const pat = (k) => k[0] === "atPad" ? N.atPad : k[0] === "other" ? N.other : N.byKind[k[0].slice(5)];
  const text = !groups.length ? N.nowhere : groups.map((g) => fill(pat(g.k), { list: g.vs.length === 2 && active.length === 2 ? N.both : list(g.vs), place: g.k[1] })).join(" ");
  const n = at.filter((x) => x.p && x.p.kind === "pad").length;
  return { state: n && n === active.length ? "done" : n ? "progress" : "none", text, lines: [] };
}

/**
 * v1's open-category look: one group per vehicle (ship first), its milestones newest first:
 * { vehicle, items: [{ label: 'Round 2 · 5 Dec' | '5 Dec' | '', text, link }] }.
 */
function subCards(events, active, m, flight, cfg) {
  const ov = cfg.raw.steps.progressChip.overview;
  const vs = [...active].sort((a, b) => (vehicleKind(a) === "ship" ? 0 : 1) - (vehicleKind(b) === "ship" ? 0 : 1));
  return vs.map((v) => {
    const cards = vehicleCards(events, v, cfg).filter((c) => c.kind !== "next" && c.milestone === m);
    const items = cards.flatMap((c) => {
      const same = cards.filter((x) => x.kind === "step" && x.type === c.type).reverse(); // oldest first
      const n = c.kind === "step" ? same.indexOf(c) + 1 : 0;
      const label = !c.date ? "" : n && same.length > 1 ? fill(ov.roundLabel, { n, date: c.date }) : fill(ov.dateLabelOnly, { date: c.date });
      const link = roadLink(flight, v, c.type, c.event && c.event.id);
      // The whole story (like v1): each card's earlier updates follow it, newest first.
      const hist = (c.history || []).filter((h) => h.text).map((h) => ({ label: h.at ? fill(ov.dateLabelOnly, { date: shortDate(h.at) }) : "", text: fill(ov.subText, { sentence: h.text }), link }));
      return [{ label, text: fill(ov.subText, { sentence: c.text }), link }, ...hist];
    });
    return { vehicle: vehicleName(v), items };
  }).filter((g) => g.items.length);
}

/**
 * The past card's Road for a launched flight, from its (archived) record: { done: [milestones], total, boxes: [{ milestone, vehicle, lines: [2] }] }.
 * Ships first, then boosters. A milestone with no record gets no box (never guessed). Launch date counts as done (the flight flew).
 */
export function archivedRoad(events, flight, cfg) {
  const A = cfg.raw.steps.archivedRoad, dots = cfg.raw.steps.progressChip.dots;
  const vs = vehiclesForFlight(events, flight).filter((v) => !v.removed).map((v) => v.id)
    .sort((a, b) => (vehicleKind(a) === "ship" ? 0 : 1) - (vehicleKind(b) === "ship" ? 0 : 1));
  const done = [], boxes = [];
  for (const d of dots) {
    const m = d.milestone, [src, what] = d.from.split(":");
    if (src === "steps") {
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

function firstLine(m, evs, v, cfg, A) {
  const n = evs.length, last = evs[n - 1];
  if (m === "cryo") return n === 1 ? A.cryo.one : fill(A.cryo.many, { n });
  if (m === "engines") return fill(A.engines.one, { engines: cfg.vehicleTypes[vehicleKind(v)].engineCount });
  if (m === "static") return n > 1 ? fill(A.static.many, { n }) : last.detail && last.detail.engines ? fill(A.static.one, { engines: last.detail.engines }) : A.static.oneNoCount;
  if (m === "pad") return fill(A.pad.one, { place: (cfg.places[last.place] || {}).name || "" }).trim();
  return "";
}
