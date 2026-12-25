// Screen helpers built on the core rules. Still pure: the app passes events, cfg, now and the cached Launch Library answer.
import { byTimeDesc, shortDate, vehicleName, fill, hoursBetween, relativeWhen, londonParts } from "./util.mjs";
import { stepStates, padWorkText, padWorkShown, padVehicle, histLine } from "./steps.mjs";
import { vehiclesForFlight } from "./fleet.mjs";
import { launchDateLine, flightPad, dateConfirmed } from "./dates.mjs";
import { currentPlace } from "./moves.mjs";
import { launchDateHistory } from "./history.mjs";
import { launchStops } from "./stream.mjs";

/**
 * The General card (Bernardo, 14 Dec): exactly three rows, each once: launch date, FAA licence, airspace.
 * Airspace = the most recently posted notice for the flight (planned or happening) whose window has not passed by more
 * than expiresAfterHours; older or replaced notices disappear.
 */
export function generalCards(events, flight, cfg, now, ll2, trackerDates, dateLog = null) {
  const date = launchDateLine(ll2, trackerDates, cfg);
  const lw = cfg.eventTypes.licence.wording, aw = cfg.eventTypes.airspace_notice;
  const lic = events.filter((e) => e.type === "licence" && e.flight === flight && e.status === "done").sort(byTimeDesc)[0];
  const posted = (e) => Math.max(...(e.sources || []).map((x) => Date.parse(x.postedAt) || 0), 0);
  const when = (e) => (e.detail && e.detail.windowStart) || e.at;
  const notice = events.filter((e) => e.type === "airspace_notice" && ["planned", "happening"].includes(e.status))
    .filter((e) => { const f = e.flight != null ? e.flight : e.detail && e.detail.forFlight; return f == null || f === flight; })
    .filter((e) => hoursBetween(when(e), now) <= (aw.expiresAfterHours || 48))
    .sort((a, b) => posted(b) - posted(a))[0];
  const purpose = (e) => { const st = e.detail && e.detail.forStep && cfg.stepById[e.detail.forStep]; return st ? (st.purpose || st.wording.card || st.id).toLowerCase() : "launch"; };
  return [
    { kind: "date", milestone: "date", text: date.text, at: null, confirmed: dateConfirmed(ll2, cfg), history: dateStory(events, flight, cfg, dateLog) },
    lic ? { kind: "event", milestone: "licence", text: fill(lw.done, { flight }), date: shortDate(lic.at), at: lic.at, event: lic, confirmed: true }
        : { kind: "none", milestone: "licence", text: fill(lw.none, { flight }), at: null },
    notice ? { kind: "live", milestone: aw.milestone, text: airspaceText(notice, purpose(notice), shortDate(when(notice)), when(notice), cfg), date: shortDate(notice.at), at: notice.at, event: notice, confirmed: true }
           : { kind: "none", milestone: aw.milestone, text: aw.wording.none, at: null },
    padRow(events, cfg, flightPad(ll2, cfg)),
  ];
}

/** The Launch date card's earlier updates: each date, and the scrubs and holds between them (Bernardo, 21 Dec, option 3A), newest first. */
function dateStory(events, flight, cfg, dateLog) {
  const stops = launchStops(events, flight, cfg).map((s) => ({ ...histLine(s.text, s.at, cfg, s.url, s.prec), eventId: s.eventId }));
  return [...launchDateHistory(events, flight, cfg, dateLog), ...stops].sort(byTimeDesc);
}

/** The General card's Pad row (14 Dec): site-wide pad work worth showing (no vehicle, cardTasks), the newest as the text, all of it as its history. */
export function sitePadWork(events, pad, cfg) {
  return events.filter((e) => e.type === "pad_work" && !padVehicle(e) && padWorkShown(e, cfg) && pad && e.place === pad).sort(byTimeDesc);
}
function padRow(events, cfg, pad) {
  const P = cfg.eventTypes.pad_work;
  const site = sitePadWork(events, pad, cfg); // 14 Dec: only work at the flight's own launch site (from the flight's data)
  // an earlier update that repeats the headline says nothing new (14 Dec)
  const head = site.length ? padWorkText(site[0], cfg) : "";
  const history = site.slice(1).filter((e) => padWorkText(e, cfg).trim().toLowerCase() !== head.trim().toLowerCase()).map((e) => histLine(padWorkText(e, cfg), e.at, cfg, (e.sources && e.sources[0] && e.sources[0].url) || null, e.atPrecision));
  return site.length ? { kind: "pad", milestone: P.milestone, text: padWorkText(site[0], cfg), date: shortDate(site[0].at), at: site[0].at, event: site[0], history }
    : { kind: "pad", milestone: P.milestone, text: P.none, at: null, history: [] };
}

/** richWording (off until approved): 'Closures for a launch on 21 Dec, from 06:27 UK' when the window start is known. */
function airspaceText(e, purpose, date, iso, cfg) {
  const R = cfg.raw.steps.richWording;
  if (R && R.enabled && R.airspace && e.detail && e.detail.windowStart) { const p = londonParts(iso); return fill(R.airspace, { purpose, date, time: String(p.h).padStart(2, "0") + ":" + String(p.mi).padStart(2, "0") }); }
  return fill(cfg.eventTypes.airspace_notice.wording.latest, { purpose, date });
}

/** Road vehicle card count (steps.json roadCount): the update cards shown, repeats included, never the next step. */
export function updateCount(cards, cfg) {
  const n = cards.filter((c) => c.kind !== "next").length, W = cfg.raw.steps.roadCount;
  return fill(n === 1 ? W.one : W.many, { n });
}

/**
 * The six dots of the upcoming card ('Road to Flight 16'). Vehicle milestones: full when every active vehicle has it
 * (done/doneBy), half when at least one does or one is in progress. Licence: full when granted. Date: full when official.
 */
export function progressChip(events, flight, cfg, dateLine, ll2 = null) {
  const active = vehiclesForFlight(events, flight).filter((v) => !v.removed).map((v) => v.id);
  const states = Object.fromEntries(active.map((v) => [v, stepStates(events, v, cfg)]));
  const dots = cfg.raw.steps.progressChip.dots.map((d) => {
    const [src, what] = d.from.split(":");
    let fillState = "empty";
    if (src === "steps") {
      const flew = (v) => events.some((e) => e.type === "launch" && e.vehicle === v && e.flight === flight && e.status === "done"); // its pad work is over for good
      const here = (v) => !d.onlyWhileAt || flew(v) || (cfg.places[currentPlace(events, v)] || {}).kind === d.onlyWhileAt; // the pad dot: only while there
      const ok = active.map((v) => states[v][what] && ["done", "doneBy"].includes(states[v][what].state) && here(v));
      const prog = active.some((v) => states[v][what] && states[v][what].state === "inProgress");
      const work = d.padWorkHalf && sitePadWork(events, flightPad(ll2, cfg), cfg).length > 0;
      fillState = active.length && ok.every(Boolean) ? "full" : ok.some(Boolean) || prog || work ? "half" : "empty";
    } else if (what === "licence") {
      fillState = events.some((e) => e.type === "licence" && e.flight === flight && e.status === "done") ? "full" : "empty";
    } else if (what.startsWith("launch_date")) {
      // Not yet = empty, NET = half, Confirmed = full (14 Dec)
      fillState = dateConfirmed(ll2, cfg) ? "full" : (ll2 && ll2.net) || (dateLine && (dateLine.day || (dateLine.text && !/^no date/i.test(dateLine.text)))) ? "half" : "empty";
    }
    return { milestone: d.milestone, fill: fillState };
  });
  return { dots, done: dots.filter((d) => d.fill === "full").length, total: dots.length, label: `Road to Flight ${flight}` };
}
