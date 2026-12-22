// Automatic flight log (Bernardo, 19 Dec 2026): when a flight's mission ends and the checker archives it, its log card
// is built from what the checker recorded (data/flights-auto.json > flights[].log), with fixed wording from
// config/cards.json > autoLog. A hand-written content/flights/N.json still wins. enabled: false restores the old logic
// (a log card and the move to the next flight only once someone adds content/flights/N.json).
import { fill, ordinal, vehicleName } from "./util.mjs";
import { flightPad } from "./dates.mjs";
import { flightVersion } from "./version.mjs";

const conf = (cfg) => (cfg.cards && cfg.cards.autoLog) || null;
const on = (cfg) => Boolean(conf(cfg) && conf(cfg).enabled);

/** Where the flight's own vehicles last arrived at a pad before liftoff (autoLog.padFrom), or null. */
function rolloutPad(events, flight, cfg) {
  const lift = events.find((e) => e.type === "launch" && e.flight === flight && e.status === "done");
  const types = (conf(cfg) && conf(cfg).padFrom) || [], isPad = (id) => Boolean(cfg.places[id]) && cfg.places[id].kind === "pad";
  const trips = events.filter((e) => types.includes(e.type) && e.status === "done" && e.flight === flight && e.vehicle && isPad(e.place) && (!lift || Date.parse(e.at) <= Date.parse(lift.at)));
  return trips.length ? trips.reduce((a, b) => (Date.parse(b.at) > Date.parse(a.at) ? b : a)).place : null;
}

/** What archiving records for the log card: the pad (a launch post's, else Launch Library's, else the last rollout's), each stage's result and
 * whether the ship reached space. ll2 = the flight's Launch Library entry (state.ll2.launches), if any. */
export function logFacts(events, flight, cfg, ll2) {
  const A = conf(cfg) || {};
  const launch = events.find((e) => e.type === "launch" && e.flight === flight && e.status === "done" && e.place);
  const results = ["booster", "ship"].map((kind) => {
    const l = events.filter((e) => e.type === "landing" && e.flight === flight && e.status === "done" && e.vehicleKind === kind).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
    return l ? { kind, vehicle: l.vehicle || null, result: (l.detail && l.detail.result) || null, place: l.place || null } : { kind, vehicle: null, result: null, place: null };
  });
  const space = A.spacePhases || [];
  const reachedSpace = events.some((e) => e.flight === flight && e.type === "flight_event" && space.includes(e.detail && e.detail.phase));
  return { pad: (launch && launch.place) || (ll2 && flightPad(ll2, cfg)) || rolloutPad(events, flight, cfg), results, reachedSpace };
}

/** The highest flight whose log card is automatic (0 when off): the checker's and the app's "last flown". */
export function autoFlown(flightsAuto, cfg) {
  if (!on(cfg)) return 0;
  return Math.max(0, ...(flightsAuto || []).filter((f) => f.log && f.flight >= conf(cfg).fromFlight).map((f) => f.flight));
}

/** The ship leads: lost after reaching space = partial, lost before = failure, no result = null. Ship home = success,
 * or partial when the booster was lost and boosterLostIsPartial is on (Bernardo, 19 Dec). */
export function autoOutcome(log, cfg) {
  const ship = log.results.find((r) => r.kind === "ship"), booster = log.results.find((r) => r.kind === "booster");
  if (!ship || !ship.result) return null;
  if (ship.result !== "lost") return booster && booster.result === "lost" && conf(cfg) && conf(cfg).boosterLostIsPartial ? "partial" : "success";
  return log.reachedSpace ? "partial" : "failure";
}

const placeName = (id, cfg) => (id && cfg.places[id] ? cfg.places[id].name : null);

/** One past-flight card in the content/flights/N.json shape. info = content/upcoming/N.json. */
export function autoLogCard(entry, info, slots, cfg) {
  const A = conf(cfg), log = entry.log, n = entry.flight;
  const pad = placeName(log.pad, cfg), padPlace = log.pad && cfg.places[log.pad];
  const outcome = autoOutcome(log, cfg);
  const name = (r) => (r.vehicle ? vehicleName(r.vehicle) : null);
  const results = log.results.filter((r) => r.result && name(r)).map((r) => {
    const key = r.result === "splashdown" && !placeName(r.place, cfg) ? "splashdownAnywhere" : r.result;
    return A.results[key] ? fill(A.results[key], { vehicle: name(r), place: placeName(r.place, cfg) }) : null;
  }).filter(Boolean);
  const photo = (slots || []).map((s) => s.photo).filter(Boolean);
  const thumb = A.thumbSlots.map((id) => (slots || []).find((s) => s.id === id && s.photo)).find(Boolean);
  const vehicle = (k) => (log.results.find((r) => r.kind === k) || {}).vehicle || (entry.vehicles || []).find((v) => v[0] === (k === "booster" ? "B" : "S")) || null;
  return {
    n, auto: true, date: entry.launchedAt,
    pad: pad || A.padUnknown,
    site: (padPlace && cfg.raw.steps.flightSite.siteNames[padPlace.site]) || "",
    block: entry.version || flightVersion(null, entry.vehicles, cfg) || "",
    booster: vehicle("booster"), ship: vehicle("ship"),
    outcome,
    headline: fill(A.headline[outcome || "none"], { n, pad: pad || A.padUnknown }),
    story: [info && info.note, ...results].filter(Boolean).join(" "),
    highlights: "",
    photo: { thumbUrl: thumb ? thumb.photo.url : null, thumb: null, gallery: [], storyPhotos: photo.length },
    road: entry.road || null,
  };
}

/** The flight log: hand-written cards plus automatic ones for flights that have none, newest first. */
export function logFlights(written, flightsAuto, slotsOf, infoOf, cfg) {
  if (!on(cfg)) return written;
  const have = new Set(written.map((f) => f.n));
  const all = [...written];
  const autos = (flightsAuto || []).filter((e) => e.log && e.flight >= conf(cfg).fromFlight && !have.has(e.flight)).sort((a, b) => a.flight - b.flight);
  for (const e of autos) {
    all.push(autoLogCard(e, infoOf(e.flight), slotsOf(e.flight), cfg));
  }
  return all.sort((a, b) => b.n - a.n);
}

/** The upcoming card's hand-written facts, or fixed patterns when content/upcoming/N.json is missing. */
export function upcomingFacts(info, n, version, cfg) {
  if (!on(cfg) || (info && (info.vehicleLabel || info.note))) return info || { flight: n };
  const U = conf(cfg).upcoming;
  return { flight: n, vehicleLabel: version ? fill(U.vehicleLabel, { block: version }) : null, note: fill(U.note, { nth: ordinal(n) }) };
}
