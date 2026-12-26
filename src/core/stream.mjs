// The Updates page as one stream (Bernardo, 21 Dec, option 3A; steps.json > updates): finished milestones and everything that pushes, once each.
import { byTimeDesc, shortDate, vehicleName, fill, londonParts, hoursBetween, ordinal, planEnds } from "./util.mjs";
import { stepSentence, padWorkShown } from "./steps.mjs";
import { milestoneOf } from "./config.mjs";
import { vehiclesForFlight } from "./fleet.mjs";
import { recordText, recordShown } from "./wording.mjs";
import { removedCategory } from "./cards.mjs";
import { launchDateHistory } from "./history.mjs";
import { newsLevel, newsKey, pushText, complete } from "./push.mjs";
import { headline } from "./headline.mjs";
import { trustedResult } from "./live.mjs";

const LONG_AGO = "2000-01-01T00:00:00Z"; // sentences here name the day ('on 21 Dec'), never 'tomorrow'
const TIMED = ["hour", "minute", "second"];
const urlOf = (e) => (e.sources && e.sources[0] && e.sources[0].url) || null;
const ukDay = (iso) => { const p = londonParts(iso); return Date.UTC(p.y, p.mo - 1, p.d); };

/** When a plan, a notice or a launch status was posted (its own 'at' is the time it is about). */
function postedAt(e) {
  const all = e.sources || [], own = all.filter((s) => s.status === e.status);
  const t = (own.length ? own : all).map((s) => Date.parse(s.postedAt)).filter(Number.isFinite);
  return t.length ? new Date(Math.min(...t)).toISOString() : e.createdAt || e.at;
}

/** Scrubs, holds and recycles of a flight that a trusted source reported: [{ text, at, prec, url, eventId, state, event }], oldest first. */
export function launchStops(events, flight, cfg) {
  const S = cfg.raw.steps.updates.status;
  return events.filter((e) => e.type === "launch_status" && e.flight === flight && e.status !== "cancelled" && e.detail && Object.hasOwn(S, e.detail.state))
    .filter((e) => trustedResult({ ...e, sources: (e.sources || []).map((s) => ({ ...s, status: e.status })) }, cfg))
    .map((e) => ({ text: S[e.detail.state], at: postedAt(e), prec: "minute", url: urlOf(e), eventId: e.id, state: e.detail.state, event: e }))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** '2nd try' on the upcoming card once this flight has been scrubbed on an earlier day than the one now planned; else null. */
export function tryMark(events, flight, net, cfg) {
  const days = new Set(launchStops(events, flight, cfg).filter((s) => s.state === "scrub" && (!net || ukDay(s.at) < ukDay(net))).map((s) => ukDay(s.at)));
  return days.size ? fill(cfg.raw.steps.updates.tryMark, { nth: ordinal(days.size + 1) }) : null;
}

const isRoad = (p) => Boolean(p && p.kind === "transit" && !p.stage);

/** Is this event's current status news for the stream? */
function isNews(e, cfg, now) {
  const U = cfg.raw.steps.updates, step = cfg.stepById[e.type];
  if (!step && !U.news.includes(e.type)) return false;
  if (step && !e.vehicle && e.type !== "launch") return false; // whose? the vehicle's own row says it
  if (e.type === "move" && isRoad(cfg.places[e.place])) return false;
  if (e.type === "launch_status" || e.certainty === "implied") return false; // launchStops
  if (["silent", null].includes(newsLevel(e, cfg))) return false;
  if (e.status === "planned" && !U.planKeeps.includes(e.type)) return Date.parse(planEnds(e)) >= Date.parse(now); // a month-only plan is ahead until the month ends
  if (e.status === "cancelled") return (e.sources || []).some((s) => s.status === "planned");
  return true;
}

/** Record entries for the given flights, newest first, grouped by Europe/London day: [{ day: '9 Dec', items: [{ at, prec, label, milestone, text, url, event }] }]. */
export function updatesFeed(events, flights, cfg, now = new Date(Math.max(0, ...events.map((e) => Date.parse(e.updatedAt || e.at) || 0))).toISOString(), dateLog = null) {
  const U = cfg.raw.steps.updates, items = [], rounds = {}, totals = {};
  for (const e of events) if (cfg.stepById[e.type] && e.status === "done" && e.vehicle) totals[e.vehicle + "|" + e.type] = (totals[e.vehicle + "|" + e.type] || 0) + 1;
  const onFlights = new Set(flights.flatMap((f) => vehiclesForFlight(events, f).map((v) => v.id)));
  const label = (type, flight, whole) => {
    const m = milestoneOf(cfg, type), name = m.rowName || m.label;
    if (flight != null && m === cfg.milestones.flight) return fill(U.flightOnly, { flight });
    return !whole || flight == null ? name : fill(U.flightLabel, { label: name, flight });
  };
  for (const e of [...events].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    if (e.flight != null && !flights.includes(e.flight)) continue;
    const step = cfg.stepById[e.type], def = cfg.eventTypes[e.type], whole = cfg.raw.steps.pushWho.headline.flightTypes.includes(e.type);
    if (e.vehicle && !onFlights.has(e.vehicle) && !whole) continue; // a vehicle with no flight on show never appears
    const milestone = (step || def || {}).milestone;
    if (!milestone || removedCategory(cfg, milestone)) continue; // a category taken out of the app (Raptor, 19 Dec)
    let text = null, at = e.at, prec = e.atPrecision;
    if (step && e.status === "done" && e.vehicle && e.type !== "launch") {
      const k = `${e.vehicle}|${e.type}`;
      rounds[k] = (rounds[k] || 0) + 1;
      text = `${vehicleName(e.vehicle)}: ${stepSentence(e, rounds[k], cfg, totals[k] || 1)}`;
    } else if (def && U.eventTypes.includes(e.type)) {
      if (e.status !== "done" || !recordShown(def, e) || (e.type === "pad_work" && !padWorkShown(e, cfg))) continue;
      text = recordText(def, e, cfg);
    } else if (isNews(e, cfg, now)) {
      if (def && !recordShown(def, e)) continue;
      const noDay = whole && e.status === "planned" && !(e.detail && e.detail.windowStart) && Math.abs(hoursBetween(e.at, postedAt(e))) < 1; // the post gave no day: its 'at' is only when it was posted
      const p = pushText(e, cfg, LONG_AGO);
      if (!complete(p.said)) continue;
      text = noDay ? pushText({ ...e, atPrecision: "by" }, cfg, LONG_AGO).body.replace(/\s+/g, " ").trim() : whole ? p.body : p.said;
      if (["planned", "cancelled"].includes(e.status)) { at = postedAt(e); prec = "minute"; }
    }
    if (text) items.push({ at, prec, milestone, label: label(e.type, e.flight, whole && e.type !== "road_closure"), vehicle: e.vehicle, text: whole && e.type === "licence" ? headline(text, e, cfg).body : text, url: urlOf(e), event: e, key: newsKey(e, cfg) });
  }
  for (const f of flights) {
    const row = (type, r) => ({ at: r.at, prec: r.prec, milestone: cfg.eventTypes[type].milestone, label: label(type, f, true), vehicle: null, text: r.text.replace(/\.$/, ""), url: r.url, event: r.event || { id: r.eventId, type } });
    for (const s of launchStops(events, f, cfg)) items.push({ ...row("launch_status", s), key: newsKey(s.event, cfg) });
    for (const h of launchDateHistory(events, f, cfg, dateLog)) items.push(row("launch_date", h));
  }
  const groups = [];
  for (const it of once(items, cfg).sort(byTimeDesc)) {
    const day = shortDate(it.at);
    if (!groups.length || groups[groups.length - 1].day !== day) groups.push({ day, items: [] });
    groups[groups.length - 1].items.push({ ...it, timed: TIMED.includes(it.prec || "minute") });
  }
  return groups;
}

/** One row per piece of news: a pushDedupe group keeps its lead (the scrub, the roll-out, else the furthest along); the same words on one day keep the first. */
function once(items, cfg) {
  const D = cfg.raw.steps.pushDedupe, H = cfg.raw.steps.updates.oneRowHours;
  const lead = (i) => (i.event.type === "launch_status" || cfg.stepById[i.event.type] ? 10 : 0) - (i.event.status === "aborted" ? 10 : 0) + ((cfg.statuses[i.event.status] || {}).rank || 0);
  const kept = [], T = cfg.raw.steps.updates.tripHours;
  const arrived = (it) => it.event.type === "move" && it.event.status === "happening" && items.some((k) => k !== it && k.key === it.key && k.event.status === "done" && hoursBetween(it.at, k.at) >= 0 && hoursBetween(it.at, k.at) <= T);
  for (const it of [...items].sort((a, b) => lead(b) - lead(a) || Date.parse(a.at) - Date.parse(b.at))) {
    const grouped = it.key && D.groups[it.key.split("|")[0]];
    const same = kept.some((k) => (grouped && k.key === it.key && Math.abs(hoursBetween(k.at, it.at)) <= H)
      || (k.text.toLowerCase() === it.text.toLowerCase() && k.label === it.label && ukDay(k.at) === ukDay(it.at)));
    if (!same && !arrived(it)) kept.push(it);
  }
  return kept;
}
