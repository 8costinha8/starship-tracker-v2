// Screen helpers built on the core rules. Still pure: the app passes events, cfg, now and the cached Launch Library answer.
import { byTimeDesc, shortDate, vehicleName, fill, hoursBetween, relativeWhen } from "./util.mjs";
import { stepStates, stepSentence } from "./steps.mjs";
import { vehiclesForFlight } from "./fleet.mjs";
import { launchDateLine } from "./dates.mjs";
import { purposeOf } from "./config.mjs";

/** Cards for a flight's General section: date line, licence, then newest first (live notices only while not expired). */
export function generalCards(events, flight, cfg, now, ll2, trackerDates) {
  const date = launchDateLine(ll2, trackerDates, cfg);
  const lw = cfg.eventTypes.licence.wording;
  const lic = events.filter((e) => e.type === "licence" && e.flight === flight && e.status === "done").sort(byTimeDesc)[0];
  const head = [
    { kind: "date", milestone: "date", text: date.text, at: null },
    lic ? { kind: "event", milestone: "licence", text: fill(lw.done, { flight }), date: shortDate(lic.at), at: lic.at, event: lic }
        : { kind: "none", milestone: "licence", text: fill(lw.none, { flight }), at: null },
  ];
  const rest = [];
  for (const e of events) {
    const def = cfg.eventTypes[e.type];
    if (!def || def.section !== "general" || e.type === "licence" || e.type === "launch_date") continue;
    const forFlight = e.flight != null ? e.flight : e.detail && e.detail.forFlight;
    if (forFlight != null && forFlight !== flight) continue;
    const live = def.layer === "live" || e.type === "airspace_notice";
    if (live) {
      if (!["planned", "happening"].includes(e.status)) continue;
      if (hoursBetween(e.at, now) > (def.expiresAfterHours || 48)) continue;
    } else if (!(e.status === "done" || (e.type === "mishap_investigation" && e.status === "happening"))) continue;
    if (!live && forFlight == null) continue;
    const w = def.wording || {};
    const place = cfg.places[e.place];
    const d = e.detail || {};
    const text = fill(w[e.status] || w.done || "", { flight, place: place ? place.name : "", what: d.what || "", purpose: purposeOf(cfg, d.forStep), when: relativeWhen(d.windowStart || e.at, now) });
    rest.push({ kind: live ? "live" : "event", milestone: def.milestone, text, date: shortDate(e.at), at: e.at, event: e });
  }
  return [...head, ...rest.sort(byTimeDesc)];
}

/** Record entries for the given flights, newest first, grouped by Europe/London day: [{ day: '9 Dec', items: [...] }]. */
export function updatesFeed(events, flights, cfg) {
  const items = [];
  const rounds = {};
  for (const e of [...events].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    if (e.flight != null && !flights.includes(e.flight)) continue;
    const step = cfg.stepById[e.type];
    const def = cfg.eventTypes[e.type];
    if (step && (e.status === "done" || e.status === "aborted") && e.vehicle) {
      const k = `${e.vehicle}|${e.type}`;
      if (e.status === "done") rounds[k] = (rounds[k] || 0) + 1;
      items.push({ at: e.at, milestone: step.milestone, vehicle: e.vehicle, text: `${vehicleName(e.vehicle)}: ${stepSentence(e, rounds[k] || 1, cfg)}`, event: e });
    } else if (def && (def.layer === "record" || def.layer === "both") && def.section !== "hidden" && def.section !== "none" && e.status === "done") {
      if (def.recordOnlyIfReasonKnown && !(e.detail && e.detail.reason)) continue;
      const place = cfg.places[e.place];
      const text = fill(def.wording.done || "", { vehicle: vehicleName(e.vehicle), place: place ? place.name : "", flight: e.flight, what: (e.detail && e.detail.what) || "", reason: (e.detail && e.detail.reason) || "", date: e.detail && e.detail.net ? shortDate(e.detail.net + "T12:00:00Z") : "" });
      items.push({ at: e.at, milestone: def.milestone, vehicle: e.vehicle, text, event: e });
    }
  }
  items.sort(byTimeDesc);
  const groups = [];
  for (const it of items) {
    const day = shortDate(it.at);
    if (!groups.length || groups[groups.length - 1].day !== day) groups.push({ day, items: [] });
    groups[groups.length - 1].items.push(it);
  }
  return groups;
}

/**
 * The six dots of the upcoming card ('Road to Flight 16'). Vehicle milestones: full when every active vehicle has it
 * (done/doneBy), half when at least one does or one is in progress. Licence: full when granted. Date: full when official.
 */
export function progressChip(events, flight, cfg, dateLine) {
  const active = vehiclesForFlight(events, flight).filter((v) => !v.removed).map((v) => v.id);
  const states = Object.fromEntries(active.map((v) => [v, stepStates(events, v, cfg)]));
  const dots = cfg.raw.steps.progressChip.dots.map((d) => {
    const [src, what] = d.from.split(":");
    let fillState = "empty";
    if (src === "steps") {
      const ok = active.map((v) => states[v][what] && ["done", "doneBy"].includes(states[v][what].state));
      const prog = active.some((v) => states[v][what] && states[v][what].state === "inProgress");
      fillState = active.length && ok.every(Boolean) ? "full" : ok.some(Boolean) || prog ? "half" : "empty";
    } else if (what === "licence") {
      fillState = events.some((e) => e.type === "licence" && e.flight === flight && e.status === "done") ? "full" : "empty";
    } else if (what.startsWith("launch_date")) {
      fillState = dateLine && dateLine.official ? "full" : dateLine && dateLine.day ? "half" : "empty";
    }
    return { milestone: d.milestone, fill: fillState };
  });
  return { dots, done: dots.filter((d) => d.fill === "full").length, total: dots.length, label: `Road to Flight ${flight}` };
}
