// 'Where they are now' tile for one vehicle. Phrases come from places.json (place.tracker...) and the
// trackerStates order. Only fixed phrases: the app never writes a new sentence here.
import { fleet } from "./fleet.mjs";
import { stepStates } from "./steps.mjs";
import { byTimeDesc, hoursBetween, shortDate, vehicleName } from "./util.mjs";

const PLACE_TYPES = new Set(["move", "cryo", "static_fire", "spin_prime", "tanking_test", "to_pad", "stacked", "wdr", "payload_loading", "launch", "landing", "return_for_work", "lost_on_ground"]);

export function trackerTile(events, vehicle, cfg, now) {
  const mine = events.filter((e) => e.vehicle === vehicle).sort((a, b) => byTimeDesc(a, b) || (b.type === "move") - (a.type === "move")); // same minute: the move is where it went next
  const f = fleet(events)[vehicle] || {};
  const lastUpdate = mine[0] ? mine[0].at : null;
  const base = { vehicle, name: vehicleName(vehicle), lastUpdate };

  const removed = { scrapped: "Scrapped", lost: "Lost", retired: "Retired" }[f.removed];
  if (removed) return { ...base, phrase: removed, place: null, since: sinceOf(mine, (e) => ["scrapped", "lost_on_ground", "retired"].includes(e.type)) };

  const landing = mine.find((e) => e.type === "landing" && e.status === "done");
  if (landing) {
    const phrase = { caught: "Caught by the tower", splashdown: "Splashed down", lost: "Lost" }[landing.detail && landing.detail.result] || "Back on the ground";
    return { ...base, ofFlight: true, phrase, place: placeName(cfg, landing.place), since: landing.at };
  }
  // Launched (done or happening) and not yet landed: in flight. A done launch is the normal case since Launch Library raises liftoff to done.
  const launched = mine.find((e) => e.type === "launch" && ["happening", "done"].includes(e.status));
  if (launched) return { ...base, ofFlight: true, phrase: "In flight", place: null, since: launched.at };

  // Live move that has not expired.
  const mv = cfg.eventTypes.move;
  const expiry = (e) => { const d = cfg.places[e.place]; return d && String(d.site).startsWith("florida") ? mv.longTripExpiresAfterHours : mv.expiresAfterHours; };
  const move = mine.find((e) => e.type === "move" && e.status === "happening" && hoursBetween(e.at, now) <= expiry(e));
  const lastPlaced = mine.find((e) => isAt(e) && cfg.places[e.place]);
  if (move && (!lastPlaced || Date.parse(move.at) >= Date.parse(lastPlaced.at))) {
    const dest = cfg.places[move.place];
    const toFlorida = dest && String(dest.site).startsWith("florida");
    const phrase = toFlorida ? "Shipping to Florida" : `On the move → ${dest ? dest.name : "new location"}`;
    return { ...base, phrase, place: dest ? dest.name : null, since: move.at };
  }
  if (!lastPlaced) return { ...base, phrase: cfg.raw.places.trackerStates.unknownPlace, place: null, since: null };

  const place = buildingOf(mine, lastPlaced, cfg);
  const states = stepStates(events, vehicle, cfg);
  const stackedHere = states.stacked && states.stacked.state === "done" && states.stacked.events.some((e) => e.status === "done" && e.place === place.id);
  const testingHere = mine.some((e) => e.place === place.id && e.status === "happening" && cfg.stepById[e.type]);
  let phrase = place.tracker;
  if (stackedHere && place.trackerStacked) phrase = place.trackerStacked;
  else if (testingHere && place.trackerWhileTesting) phrase = place.trackerWhileTesting;
  else if (launchPrep(place, states, cfg)) phrase = cfg.raw.places.trackerStates.launchPrep.phrase;
  else if (place.kind === "production" && mine.some((e) => e.place && cfg.places[e.place] && ["test", "pad"].includes(cfg.places[e.place].kind) && e !== lastPlaced && Date.parse(e.at) <= Date.parse(lastPlaced.at))) phrase = "Back in production";
  return { ...base, phrase, place: place.tileName || place.name, since: arrivalAt(mine, place.id, lastPlaced) };
}

/** A vague place (places.json 'vague': Production site) becomes the building a post named for the same stay: the newest event
 * at a place of the same site since the vehicle came to that site. */
function buildingOf(mine, lastPlaced, cfg) {
  const place = cfg.places[lastPlaced.place];
  if (!place.vague) return place;
  const sameSite = (e) => e.place && cfg.places[e.place] && cfg.places[e.place].site === place.site;
  const left = mine.find((e) => isAt(e) && cfg.places[e.place] && !sameSite(e) && Date.parse(e.at) < Date.parse(lastPlaced.at)); // mine is newest first
  const named = mine.find((e) => sameSite(e) && !cfg.places[e.place].vague && e.type !== "assignment" && (!left || Date.parse(e.at) > Date.parse(left.at)));
  return named ? cfg.places[named.place] : place;
}

/** trackerStates.launchPrep: the Gigabay, or past its production steps at a launch site (never at a pad). */
function launchPrep(place, states, cfg) {
  const L = cfg.raw.places.trackerStates.launchPrep;
  if (!L || place.kind === "pad") return false;
  if (L.places.includes(place.id)) return true;
  return L.sites.includes(place.site) && L.pastSteps.every((s) => states[s] && ["done", "doneBy"].includes(states[s].state));
}

/** Does this event put the vehicle AT its place? A move only does once it is done (arrived). */
const isAt = (e) => Boolean(e.place) && PLACE_TYPES.has(e.type) && (e.type === "move" ? e.status === "done" : e.status === "done" || e.status === "happening");
const placeName = (cfg, id) => (cfg.places[id] ? cfg.places[id].name : null);
function sinceOf(mine, pred) { const e = mine.find(pred); return e ? e.at : null; }
/** When the vehicle arrived at its current place: the oldest event in the latest unbroken run at that place. */
function arrivalAt(mine, placeId, latest) {
  let since = latest.at;
  for (const e of mine) {
    if (Date.parse(e.at) > Date.parse(latest.at) || !e.place) continue;
    if (e.place !== placeId) break;
    since = e.at;
  }
  return since;
}

/** 'since 8 Dec' helper for the UI. */
export const sinceLabel = (iso) => (iso ? `since ${shortDate(iso)}` : "");

/** The tile's white line. From liftoff the flight tells the story, not the pad: "In flight", then the landing result, each alone.
 * Everything else: the place (or the phrase) and since when. */
export function tileLine(tile) {
  if (tile.ofFlight) return tile.phrase;
  return [tile.place || (tile.since && tile.phrase), sinceLabel(tile.since)].filter(Boolean).join(" · ");
}
