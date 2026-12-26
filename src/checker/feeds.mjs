// Launch Library (max every ll2EveryMinutes) and Spaceflight News (every newsEveryMinutes). Results are cached in state.
import { ll2Precision } from "../core/dates.mjs";
import { llVersion, isNewVersion } from "../core/version.mjs";
import { matchFlights } from "../core/llmatch.mjs";
import { adminAlert } from "./alert.mjs";
import { fill, normaliseVehicle } from "../core/util.mjs";

const due = (at, minutes, now) => !at || Date.parse(now) - Date.parse(at) >= minutes * 60000;

/** "PT1H5M30S" / "-PT10M" -> minutes (null if unreadable). */
export function isoMinutes(v) {
  const m = String(v || "").match(/^(-)?P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$/);
  if (!m || m[0] === "P" || m[0] === "-P") return null;
  const n = (+(m[2] || 0)) * 1440 + (+(m[3] || 0)) * 60 + (+(m[4] || 0)) + (+(m[5] || 0)) / 60;
  return m[1] ? -n : n;
}
/** Launch Library's mission timeline -> [{ what, minutes }] after T-0, or null when it has none. */
export function timelineOf(l) {
  const t = (l && l.timeline) || [];
  const out = t.map((x) => ({ what: [x.type && x.type.abbrev, x.type && x.type.description].filter(Boolean).join(" | "), minutes: isoMinutes(x.relative_time) })).filter((x) => x.what && x.minutes != null);
  return out.length ? out : null;
}

export async function refreshLaunchLibrary(state, ctx) {
  const every = ctx.launchWindow ? ctx.cfg.checker.ll2LaunchMinutes : ctx.cfg.checker.ll2EveryMinutes;
  if (!due(state.ll2 && state.ll2.fetchedAt, every, ctx.now)) return false;
  const res = await ctx.fetch(ctx.cfg.raw.sources.apis.launchLibrary.url, { headers: { accept: "application/json" } });
  ctx.usage.ll2Calls++;
  if (!res.ok) { ctx.notes.push("Launch Library HTTP " + res.status + " (kept the last answer)"); return false; }
  const json = await res.json();
  const last = state.ll2 || {}, vehiclesById = Object.fromEntries([...(last.launches || []), ...(last.unnumbered || [])].filter((l) => l.id && l.vehicles).map((l) => [l.id, l.vehicles]));
  const read = (json.results || []).map((l) => {
    const config = (l.rocket && l.rocket.configuration) || {};
    return { flight: null, rocket: config.name || null, missionName: (l.mission && l.mission.name) || null, vehicles: vehiclesById[l.id] || null, id: l.id || null, timeline: timelineOf(l), name: l.name, net: l.net, precision: ll2Precision(l.net_precision), status: (l.status && (l.status.abbrev || l.status.name)) || null, version: llVersion(config.variant, ctx.cfg), mission: (l.mission && l.mission.description) || null, pad: (l.pad && (typeof l.pad === "string" ? l.pad : l.pad.name)) || null,
      location: (l.pad && l.pad.location && l.pad.location.name) || (typeof l.location === "string" ? l.location : null) || null };
  });
  const first = Object.fromEntries((last.launches || []).filter((l) => l.id).map((l) => [l.id, { flight: l.flight, by: "name", net: l.net, status: l.status }])); // state saved before launches were remembered
  const { rows, known } = matchFlights(read, { known: last.known || first, nextFlights: ctx.nextFlights, events: ctx.events, now: ctx.now }, ctx.cfg);
  const launches = rows.filter((l) => l.flight).map(({ rocket, missionName, vehicles, ...l }) => (vehicles ? { ...l, vehicles } : l));
  // Kept without a number: no date, guard, window or alert may use these (llmatch.mjs)
  const unnumbered = rows.filter((l) => !l.flight && l.id).map(({ id, name, net, precision, status, vehicles }) => ({ id, name, net, precision, status, ...(vehicles ? { vehicles } : {}) }));
  for (const [id, k] of Object.entries(known)) if (k.by !== "name" && (last.known || {})[id]?.flight !== k.flight) ctx.notes.push("Launch Library: \"" + (rows.find((l) => l.id === id) || {}).name + "\" is Flight " + k.flight + " (" + k.by + ")");
  // Never blank known information (14 Dec): an answer without a pad keeps the last known pad and location for that flight.
  const before = (state.ll2 && state.ll2.launches) || [];
  for (const l of launches) {
    const old = before.find((b) => b.flight === l.flight);
    if (!l.timeline && old && old.timeline) l.timeline = old.timeline; // never blank a known timeline
    if (!l.mission && old && old.mission) l.mission = old.mission; // a changed plan replaces the old one; a missing one never blanks it
    if (!l.vehicles && old && old.vehicles) l.vehicles = old.vehicles; // read from the detailed record (refreshVehicles)
    if (!l.pad && old && old.pad) { l.pad = old.pad; l.location = old.location || null; l.padFrom = old.padFrom || (state.ll2 && state.ll2.fetchedAt) || null; }
  }
  // Versions stay after a flight leaves the upcoming list, so the archive can still read them; a new one is told to Bernardo once.
  const versions = { ...((state.ll2 && state.ll2.versions) || {}) };
  for (const l of launches) if (l.version) {
    if (isNewVersion(l.version, ctx.cfg) && !Object.values(versions).includes(l.version)) adminAlert(state, fill(ctx.cfg.cards.versions.newAlert, { version: l.version, n: l.flight }), ctx.now);
    versions[l.flight] = l.version;
  }
  state.ll2 = { fetchedAt: ctx.now, launches, unnumbered, known, versions, timelineAt: (state.ll2 && state.ll2.timelineAt) || null };
  return true;
}

/** Launch window only: the next flight's timeline from its detailed record, when the list gave none (at most every timelineEveryMinutes). */
export async function refreshTimeline(state, ctx, flight) {
  const l = state.ll2 && (state.ll2.launches || []).find((x) => x.flight === flight);
  const api = ctx.cfg.raw.sources.apis.launchLibrary;
  if (!l || !l.id || l.timeline || !api.detailUrl || !due(state.ll2.timelineAt, ctx.cfg.checker.timelineEveryMinutes, ctx.now)) return false;
  if (Date.parse(ctx.now) > Date.parse(l.net) - 30 * 60000) return false; // only on the 5-minute ticks before T-0: stays inside the free 15 calls an hour
  state.ll2.timelineAt = ctx.now;
  const res = await ctx.fetch(api.detailUrl.replace("{id}", l.id), { headers: { accept: "application/json" } });
  ctx.usage.ll2Calls++;
  if (!res.ok) { ctx.notes.push("Launch Library timeline HTTP " + res.status); return false; }
  l.timeline = timelineOf(await res.json());
  return Boolean(l.timeline);
}

/** Launch Library's booster and ship serials ("Booster 23", "S43") -> { booster: "B23", ship: "S43" } (null when it names none). */
export function vehiclesOf(l) {
  const r = (l && l.rocket) || {};
  const list = (x) => (Array.isArray(x) ? x : x ? [x] : []);
  const booster = list(r.launcher_stage).map((s) => normaliseVehicle(s.launcher && s.launcher.serial_number)).find((v) => v && v[0] === "B") || null;
  const ship = list(r.spacecraft_stage).map((s) => normaliseVehicle(s.spacecraft && s.spacecraft.serial_number)).find((v) => v && v[0] === "S") || null;
  return booster || ship ? { booster, ship } : null;
}

/** Outside the launch window: one next flight's booster and ship from its detailed record, each flight at most every llVehiclesEveryHours (one call a run). */
export async function refreshVehicles(state, ctx, flights) {
  const api = ctx.cfg.raw.sources.apis.launchLibrary, hours = ctx.cfg.checker.llVehiclesEveryHours;
  if (ctx.launchWindow || !hours || !api.detailUrl || !state.ll2) return false;
  const wanted = [...(state.ll2.launches || []).filter((x) => flights.includes(x.flight)), ...(state.ll2.unnumbered || []).slice(0, 1)]; // the first launch without a number too: its vehicles can prove its flight
  const l = wanted.find((x) => x.id && due(x.vehicles && x.vehicles.at, hours * 60, ctx.now));
  if (!l) return false;
  const res = await ctx.fetch(api.detailUrl.replace("{id}", l.id), { headers: { accept: "application/json" } });
  ctx.usage.ll2Calls++;
  if (!res.ok) { ctx.notes.push("Launch Library vehicles HTTP " + res.status); return false; }
  const json = await res.json(), v = vehiclesOf(json);
  if (l.flight && !l.timeline) l.timeline = timelineOf(json); // same record: saves the timeline call later
  const old = l.vehicles || {};
  l.vehicles = { booster: (v && v.booster) || old.booster || null, ship: (v && v.ship) || old.ship || null, at: ctx.now }; // never blank a known serial
  return Boolean(v);
}

export async function refreshNews(state, ctx) {
  if (!due(state.news && state.news.fetchedAt, ctx.cfg.checker.newsEveryMinutes, ctx.now)) return false;
  const api = ctx.cfg.raw.sources.apis.spaceflightNews;
  const res = await ctx.fetch(api.url, { headers: { accept: "application/json" } });
  ctx.usage.newsCalls++;
  if (!res.ok) { ctx.notes.push("news API HTTP " + res.status); return false; }
  const json = await res.json();
  const trusted = new Set(api.trustedSites.map((s) => s.toLowerCase()));
  const articles = (json.results || []).filter((a) => trusted.has(String(a.news_site || "").toLowerCase()))
    .slice(0, ctx.cfg.checker.newsKeep).map((a) => ({ id: a.id, title: a.title, url: a.url, site: a.news_site, publishedAt: a.published_at }));
  state.news = { fetchedAt: ctx.now, articles };
  return true;
}
