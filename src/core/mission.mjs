// The mission goal on the upcoming card, as a short story (Bernardo, 21 Dec 2026): config/cards.json > mission.
// Computed from Launch Library's current mission description every time, never stored, so a changed plan changes the sentence.
import { fill } from "./util.mjs";

const re = (p) => new RegExp(p, "i");

/** The plan as true/false facts, plus the ocean, the ship's flight time in hours and the number of satellites. ll = the flight's Launch Library entry ({ flight, mission, location, status }). */
export function missionFacts(ll, cfg) {
  const F = cfg.cards.mission.facts, out = { ocean: null, hours: null, satellites: null };
  const otherFlight = (s) => [...s.matchAll(/\bflight (\d+)\b/gi)].some((m) => Number(m[1]) !== ll.flight);
  const parts = String((ll && ll.mission) || "").split(/(?<=[.!?])\s+|[\r\n]+/).flatMap((s) => (otherFlight(s) ? [] : s.split(re(F.clauses))))
    .filter((s) => s && !re(F.ignore).test(s));
  for (const s of parts) {
    const ship = re(F.ship).test(s);
    for (const [kind, named] of [["booster", re(F.booster).test(s)], ["ship", ship]]) {
      if (named && re(F.catch).test(s)) out[kind + "Catch"] = true;
      if (named && re(F.splash).test(s)) out[kind + "Splash"] = true;
    }
    const ocean = ship && s.match(re(F.ocean)), hours = ship && s.match(re(F.hours));
    if (ocean) out.ocean = ocean[0];
    if (hours) out.hours = Number(hours[1]);
    const sats = s.match(re(F.satellites));
    if (sats) out.satellites = Number(sats[1]);
    if (re(F.starlink).test(s)) out.starlink = true;
    // The live site must agree, so a pad change back to Texas drops the Florida story at once.
    if (re(F.firstFlorida).test(s) && re(F.floridaSite).test((ll && ll.location) || "")) out.firstFlorida = true;
  }
  for (const kind of ["booster", "ship"]) if (out[kind + "Catch"] && out[kind + "Splash"]) out[kind + "Catch"] = out[kind + "Splash"] = false;
  return out;
}

/** The sentence for the card, or null when the plan is not known. */
export function missionStory(ll, events, cfg) {
  const M = cfg.cards.mission;
  if (!M || !M.enabled || !ll) return null;
  const facts = missionFacts(ll, cfg);
  for (const e of events || []) if (e.type === "landing" && e.flight === ll.flight && e.status === "done" && e.vehicleKind) {
    facts[e.vehicleKind + "Landed"] = true;
    if (e.detail && e.detail.result === "caught") facts[e.vehicleKind + "Caught"] = true;
  }
  facts.satellitesOut = Boolean(facts.satellites) && M.deployedStatuses.includes(ll.status);
  const list = facts.boosterLanded || facts.shipLanded ? M.afterLanding : M.stories;
  const story = list.find((s) => s.needs.every((k) => facts[k]) && !(s.unless || []).some((k) => facts[k]));
  if (!story) return null;
  const R = M.shipReturn, when = facts.hours == null ? R.unknown : facts.hours >= R.dayFromHours ? R.day : R.hours;
  return fill(story.text, { when, ocean: facts.ocean, satellites: facts.satellites });
}
