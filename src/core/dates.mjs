// Launch date line. 'Say it plainly or say less' (agreed 9 Dec): never 'estimated'/'unofficial'.
import { shortDate, monthName, londonParts, fill } from "./util.mjs";
import { liftoffAt } from "./story.mjs";

/**
 * @param ll2  { net, precision: 'month'|'day'|'hour'|'minute'|'second', status } from Launch Library (may be null)
 * @param trackerDates [{ net: 'YYYY-MM-DD', handle }] from launch_date events with official=false
 * Once SpaceX confirms (dateConfirmed) it drops NET: '20 Dec · 21:00 UK' (dates.overviewRow.confirmed, London time).
 * @returns { text, official, day: 'YYYY-MM-DD'|null }
 */
export function launchDateLine(ll2, trackerDates, cfg) {
  const fine = ll2 && ["day", "hour", "minute", "second"].includes(String(ll2.precision).toLowerCase());
  if (dateConfirmed(ll2, cfg)) {
    const t = londonParts(ll2.net), hm = String(t.h).padStart(2, "0") + ":" + String(t.mi).padStart(2, "0");
    return { text: fill(cfg.dates.overviewRow.confirmed, { date: shortDate(ll2.net), time: hm }), official: true, day: ll2.net.slice(0, 10) };
  }
  if (fine) return { text: `NET ${shortDate(ll2.net)}`, official: true, day: ll2.net.slice(0, 10) };
  const need = cfg.dates.minTrustedSourcesForDay;
  const byDay = {};
  for (const t of trackerDates || []) (byDay[t.net] = byDay[t.net] || new Set()).add(String(t.handle).toLowerCase());
  const agreed = Object.entries(byDay).filter(([, s]) => s.size >= need).sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]))[0];
  if (agreed) return { text: `NET ${shortDate(agreed[0] + "T12:00:00Z")}`, official: false, day: agreed[0] };
  if (ll2 && ll2.net) return { text: `NET ${monthName(ll2.net)}`, official: false, day: null };
  return { text: "No date yet", official: false, day: null };
}

/** Convert Launch Library 2.3.0 net_precision ({ name: 'Month' } or v1's 'M') into a word. */
export function ll2Precision(p) {
  const v = typeof p === "object" && p ? p.name || p.abbrev : p;
  const s = String(v || "").toLowerCase();
  if (s.startsWith("sec") || s === "s") return "second";
  if (s.startsWith("min")) return "minute";
  if (s.startsWith("hour") || s === "h" || s === "hr") return "hour";
  if (s.startsWith("day") || s === "d") return "day";
  if (s.startsWith("month") || s === "m") return "month";
  return "month";
}

/**
 * Pill on the upcoming card's Launch date row: 'NET 20 Dec' until confirmed, then '20 Dec · 12:30 UK' (London time).
 * Confirmed = Launch Library gives one of dates.overviewRow.confirmedPrecisions.
 * @returns { text, confirmed }
 */
export function launchDateRow(ll2, trackerDates, cfg) {
  const row = cfg.dates.overviewRow;
  const p = ll2 && String(ll2.precision).toLowerCase();
  void p; void londonParts;
  if (dateConfirmed(ll2, cfg)) return { text: row.pillConfirmed, confirmed: true };
  const known = (ll2 && ll2.net) || (trackerDates || []).length;
  return { text: known ? row.pillNet : row.pillNone || row.pillNet, confirmed: false };
}

/** The upcoming card's chip state (steps.json > dates.chip): a Launch Library status state, else countdown (hour precision or better, a countdown status, within countdownWithinDays), else net. */
export function chipState(ll2, dateLine, cfg, now = Date.now()) {
  const C = cfg.raw.steps.dates.chip;
  const name = ll2 && ll2.status && (typeof ll2.status === "object" ? ll2.status.name : ll2.status);
  const st = name && C.statusStates[name];
  if (st) return st;
  const t = ll2 && ll2.net ? Date.parse(ll2.net) : NaN, at = typeof now === "number" ? now : Date.parse(now);
  const counts = C.countdownStatuses.includes(name) && C.countdownPrecisions.includes(String(ll2.precision).toLowerCase()) &&
    !Number.isNaN(t) && t - at <= C.countdownWithinDays * 86400000;
  return counts ? "countdown" : "net";
}
/** The Date row shows only when the chip is not already showing the date (one home per fact). */
export const dateRowShown = (state, cfg) => !cfg.raw.steps.dates.chip.hideDateRowWhen.includes(state);

/** SpaceX has confirmed the date and time: Launch Library status in confirmedStatuses (Go) at a confirmed precision (minute). */
export function dateConfirmed(ll2, cfg) {
  const row = cfg.dates.overviewRow, st = ll2 && ll2.status && (typeof ll2.status === "object" ? ll2.status.name : ll2.status);
  return Boolean(ll2 && ll2.net && (row.confirmedStatuses || []).includes(st) && row.confirmedPrecisions.includes(String(ll2.precision).toLowerCase()));
}

/** The flight's pad (a places.json id) from Launch Library's pad name, matched on pad aliases; null when unknown. */
export function flightPad(ll2, cfg) {
  const name = String((ll2 && ll2.pad) || "").toLowerCase();
  let best = null, len = 0;
  if (name) for (const p of Object.values(cfg.places)) for (const a of p.aliases || []) {
    if (p.kind === "pad" && a.length > len && new RegExp("(^|[^a-z0-9])" + a.replace(/[.*+?^$()|[\]\\]/g, "\\$&") + "($|[^a-z0-9])").test(name)) { best = p; len = a.length; }
  }
  return best ? best.id : null;
}

/** A flight's site: our pad name (places aliases), else Launch Library's own pad and location, else steps.json flightSite.none. Never assumed. */
export function flightSite(ll2, cfg) {
  const F = cfg.raw.steps.flightSite, id = flightPad(ll2, cfg), best = id && cfg.places[id];
  if (best) return fill(F.pattern, { pad: best.name, site: F.siteNames[best.site] || "" });
  if (ll2 && ll2.pad) return ll2.location ? fill(F.raw, { pad: ll2.pad, location: ll2.location }) : ll2.pad;
  return F.none;
}

const pad2 = (n) => String(n).padStart(2, "0");
/** The liftoff time shown on the chip: Launch Library's net once its status is a liftoff status (steps.json > liveFlight.liftoffStatuses; it moves net to the real T-0),
 *  else the earliest done launch on record for the flight. null before liftoff. */
export function liftoffTime(events, ll2, flight, cfg) {
  const name = ll2 && ll2.status && (typeof ll2.status === "object" ? ll2.status.name : ll2.status);
  if (ll2 && ll2.net && cfg.raw.steps.liveFlight.liftoffStatuses.includes(name)) return ll2.net;
  return liftoffAt(events || [], flight);
}

/** The chip's live clock (v1's look): { tag, value }. Counts down ('T–' on Go, 'NET' otherwise) while chipState is countdown;
 *  counts up ('T+') from liftoffIso while chipState is one of chip.elapsedStates; else null. Days once over 24 hours. */
export function countdownChip(ll2, cfg, now = Date.now(), liftoffIso = null) {
  const C = cfg.raw.steps.dates.chip, at = typeof now === "number" ? now : Date.parse(now);
  const state = chipState(ll2, null, cfg, now);
  const clock = (s) => { const d = Math.floor(s / 86400), hms = `${pad2(Math.floor(s / 3600) % 24)}:${pad2(Math.floor(s / 60) % 60)}:${pad2(s % 60)}`; return d > 0 ? `${d}d ${hms}` : hms; };
  if (C.elapsedStates.includes(state) && liftoffIso && !Number.isNaN(Date.parse(liftoffIso))) {
    return { tag: C.elapsedTag, value: clock(Math.max(0, Math.floor((at - Date.parse(liftoffIso)) / 1000))) };
  }
  if (state !== "countdown") return null;
  const name = typeof ll2.status === "object" ? ll2.status.name : ll2.status;
  const s = Math.max(0, Math.floor((Date.parse(ll2.net) - at) / 1000));
  return { tag: C.countdownTags[name] || C.countdownTags.default, value: s === 0 ? C.countdownAtZero : clock(s) };
}

/** Both stages of the flight have a result (caught, splashed down or lost): the mission is over. */
export const missionHome = (events, flight) => ["booster", "ship"].every((k) => (events || []).some((e) => e.type === "landing" && e.flight === flight && e.status === "done" && e.vehicleKind === k));

/** Which stream the Watch live badge opens (config/steps.json > dates.watch.streams), from Launch Library's vid_urls for this flight.
 *  Only streams for this attempt count (live now, or not ended and starting no earlier than attemptHours before T-0), so a scrubbed
 *  day's streams never show. SpaceX's own stream once it is live; until then NASASpaceflight's; then SpaceX's not yet live; else null. */
export function pickStream(vids, ll2, cfg, now = Date.now(), webcastLive = false) {
  const S = cfg.raw.steps.dates.watch.streams, at = typeof now === "number" ? now : Date.parse(now), t = ll2 && ll2.net ? Date.parse(ll2.net) : NaN;
  const ms = (x) => (x ? Date.parse(x) : NaN);
  const ok = (v) => v && /^https:\/\//.test(v.url || "") && (v.live || (!(ms(v.end_time) <= at) && !(ms(v.start_time) < t - S.attemptHours * 3600000)));
  const list = (vids || []).filter(ok), typeOf = (v) => (v.type && (v.type.name || v.type)) || "", pub = (v) => (v.publisher && (v.publisher.name || v.publisher)) || "";
  const official = list.filter((v) => S.officialTypes.includes(typeOf(v)) && S.officialSources.includes(String(v.source || "").toLowerCase()));
  const offLive = official.find((v) => v.live || (webcastLive && ms(v.start_time) <= at));
  if (offLive) return offLive.url;
  const backup = list.filter((v) => S.backupPublishers.includes(pub(v))).sort((a, b) => Number(Boolean(b.live)) - Number(Boolean(a.live)));
  if (backup.length) return backup[0].url;
  return official.length ? official[0].url : null;
}

/** v1's Watch live badge on the upcoming card (config/steps.json > dates.watch). null = hidden (no real date yet, or both stages home).
 *  Otherwise { active, live, url }: active = a working link (from leadMinutes before T-0 to trailHours after, or any time after liftoff);
 *  live = red, unless Launch Library says Hold, TBD or TBC (link still works, badge stays neutral). url = pickStream, else SpaceX on X. */
export function watchBadge(ll2, cfg, now = Date.now(), liftoffIso = null, home = false, vids = null, webcastLive = false) {
  const W = cfg.raw.steps.dates.watch, at = typeof now === "number" ? now : Date.parse(now);
  const t = ll2 && ll2.net ? Date.parse(ll2.net) : NaN, prec = String((ll2 && ll2.precision) || "").toLowerCase();
  if (home || Number.isNaN(t) || !W.shownPrecisions.includes(prec)) return null;
  const name = ll2.status && (typeof ll2.status === "object" ? ll2.status.name : ll2.status);
  const flying = Boolean(liftoffIso) || cfg.raw.steps.liveFlight.liftoffStatuses.includes(name);
  const active = flying || (W.timedPrecisions.includes(prec) && at >= t - W.leadMinutes * 60000 && at <= t + W.trailHours * 3600000);
  return { active, live: active && (flying || !W.heldStatuses.includes(name)), url: pickStream(vids, ll2, cfg, at, webcastLive) || W.url };
}
