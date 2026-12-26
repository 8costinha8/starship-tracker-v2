// Everything the screens show, worked out from the record every time (golden rule 2). The upcoming card, its overview,
// the Road page and the Updates page all read this one model, so they cannot disagree.
import * as core from "../core/index.mjs";
import { cfg } from "./cfg.js";
import app from "../../config/app.json";

const infoFiles = import.meta.glob("../../content/upcoming/*.json", { eager: true, import: "default" });
export const T = app.text;
export const fill = core.fill;
export const upcomingInfo = (n) => Object.values(infoFiles).find((u) => u.flight === n) || { flight: n };

const pad = (n) => String(n).padStart(2, "0");
/** '15:36' in London time. */
export const ukTime = (iso) => { const p = core.londonParts(iso); return pad(p.h) + ":" + pad(p.mi); };
/** '5 Dec · 16:15' (London) when the time is known to the hour or better, else '5 Dec'. */
export const whenText = (iso, precision) => (["hour", "minute"].includes(precision || "minute") ? core.shortDate(iso) + " · " + ukTime(iso) : core.dayLabel(iso, precision));
export const shortDate = core.shortDate;
export const dayLabel = core.dayLabel;
/** '2h ago' from config/app.json > text.ago. */
export function agoText(iso, now) {
  const a = T.ago, min = Math.max(0, Math.round((Date.parse(now) - Date.parse(iso)) / 60000));
  if (min < 1) return a.now;
  if (min < 60) return fill(a.minutes, { n: min });
  const h = Math.floor(min / 60);
  if (h < 24) return h === 1 ? a.hour : fill(a.hours, { n: h });
  const d = Math.floor(h / 24);
  return d === 1 ? a.day : fill(a.days, { n: d });
}

/** Main link of a record card: the photo's own post, else the first (earliest) source. */
export const mainSource = core.mainSource;
export const countdownChip = (ll2, now, liftoff) => core.countdownChip(ll2, cfg, now, liftoff);
/** The clock counts up from liftoff (T+), so the flight is on. */
export const isElapsedChip = (chip) => chip.tag === cfg.raw.steps.dates.chip.elapsedTag;
export const watchBadge = (ll2, now, liftoff, home, vids, webcastLive) => core.watchBadge(ll2, cfg, now, liftoff, home, vids, webcastLive);
export const isX = (url) => /^https?:\/\/(x|twitter)\.com\//i.test(url || "");

function flightModel(events, state, f, now) {
  const dateLog = state.dateNews || null;
  const ll2 = ((state.ll2 && state.ll2.launches) || []).find((l) => l.flight === f) || null;
  const trackers = core.trackerDatesOf(events, f);
  const dateLine = core.launchDateLine(ll2, trackers, cfg);
  const vehicles = core.vehiclesForFlight(events, f).map((v) => {
    const next = v.removed ? null : core.vehicleNext(events, v.id, cfg, now);
    const cards = core.displayCards(core.vehicleCards(events, v.id, cfg, next), v.id, cfg, events);
    return { ...v, count: core.updateCount(cards, cfg), news: cards.some((c) => c.kind !== "next"), name: core.vehicleName(v.id), tile: core.trackerTile(events, v.id, cfg, now), nextLine: v.removed ? null : core.nextLine(events, v.id, cfg, now), cards };
  });
  const ids = vehicles.map((v) => v.id);
  const posts = events.filter((e) => e.flight === f || ids.includes(e.vehicle)).flatMap((e) => (e.sources || []).map((s) => s.postedAt)).filter(Boolean);
  const lastPost = posts.sort().pop() || null;
  return {
    flight: f, ll2, dateLine, vehicles, lastPost,
    site: core.flightSite(ll2, cfg),
    tryMark: core.liftoffTime(events, ll2, f, cfg) ? null : core.tryMark(events, f, ll2 && ll2.net, cfg),
    mission: core.missionStory(ll2, events, cfg),
    nextLines: core.flightNextLines(events, f, cfg, now),
    general: core.generalSection(core.generalCards(events, f, cfg, now, ll2, trackers, dateLog), core.generalFromVehicles(core.vehiclesForFlight(events, f).filter((v) => !v.removed).map((v) => ({ id: v.id, cards: core.vehicleCards(events, v.id, cfg) })), cfg, events), cfg),
    rows: core.overviewRows(events, f, cfg, now, ll2),
    chip: core.progressChip(events, f, cfg, dateLine, ll2),
    next: core.nextMove(events, f, cfg, now),
    dateConfirmed: core.dateConfirmed(ll2, cfg),
    dateRow: core.dateRowShown(core.chipState(ll2, dateLine, cfg, now), cfg),
    liftoff: core.liftoffTime(events, ll2, f, cfg),
    countdown: core.countdownChip(ll2, cfg, now, core.liftoffTime(events, ll2, f, cfg)) !== null,
    home: core.missionHome(events, f),
  };
}

/** { flights: [next, the one after], updates, asOf } or null before the first load. */
export function liveModel(data, nextFlight, now) {
  if (!data) return null;
  data = { ...data, events: core.dropRepeatArrivals(data.events) };
  const flights = [nextFlight, nextFlight + 1].map((f) => flightModel(data.events, data.state, f, now));
  const h = data.state.health || {};
  return { flights, updates: core.updatesFeed(data.events, [nextFlight, nextFlight + 1], cfg, now, data.state.dateNews || null), asOf: h.lastSuccess || data.state.lastRunAt || null };
}
