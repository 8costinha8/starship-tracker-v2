// Automatic flight log (config/cards.json > autoLog): the log card and the move to the next flight at mission end.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { logFacts, autoFlown, autoOutcome, logFlights, upcomingFacts } from "../src/core/autolog.mjs";
import { archiveFlown } from "../src/checker/archive.mjs";

const cfg = loadConfig();
const off = { ...cfg, cards: { ...cfg.cards, autoLog: { ...cfg.cards.autoLog, enabled: false } } };
const ev = (o) => ({ id: o.type + "-" + (o.vehicle || o.phase || ""), vehicle: null, vehicleKind: null, status: "done", place: null, flight: 16, detail: {}, sources: [], certainty: "confirmed", ...o });
const night = () => [
  ev({ type: "assignment", vehicle: "B23", vehicleKind: "booster", at: "2026-10-01T00:00:00Z", detail: { flight: 16 } }),
  ev({ type: "assignment", vehicle: "S43", vehicleKind: "ship", at: "2026-10-01T00:00:00Z", detail: { flight: 16 } }),
  ev({ type: "launch", place: "pad_2", at: "2026-12-20T21:00:00Z" }),
  ev({ type: "flight_event", vehicle: "S43", vehicleKind: "ship", at: "2026-12-20T21:20:00Z", detail: { phase: "ship_orbit" } }),
  ev({ type: "landing", vehicle: "B23", vehicleKind: "booster", at: "2026-12-20T21:07:00Z", detail: { result: "caught" } }),
  ev({ type: "landing", vehicle: "S43", vehicleKind: "ship", place: "indian_ocean", at: "2026-12-21T19:32:00Z", detail: { result: "splashdown" } }),
];
const written = [{ n: 15, block: "V3", date: "2026-11-13T22:47:36Z" }];
const slots = (n) => (n === 16 ? [{ id: "rollout", photo: { url: "https://pbs.twimg.com/r.jpg" } }, { id: "liftoff", photo: { url: "https://pbs.twimg.com/l.jpg" } }, { id: "landing", photo: null }] : null);

test("autolog: at mission end Flight 16's log card is built from the record with fixed wording", () => {
  const d = { events: night(), archive: {}, flightsAuto: { flights: [] } };
  assert.deepEqual(archiveFlown(d, cfg, "2026-12-21T21:32:00Z"), [16]);
  const fa = d.flightsAuto.flights;
  assert.deepEqual(fa[0].log, { pad: "pad_2", reachedSpace: true, results: [{ kind: "booster", vehicle: "B23", result: "caught", place: null }, { kind: "ship", vehicle: "S43", result: "splashdown", place: "indian_ocean" }] });
  const info = (n) => (n === 16 ? { flight: 16, note: "16th test flight." } : { flight: n });
  const [c16, c15] = logFlights(written, fa, slots, info, cfg);
  assert.equal(c15.n, 15);
  assert.deepEqual({ n: c16.n, date: c16.date, pad: c16.pad, site: c16.site, block: c16.block, booster: c16.booster, ship: c16.ship, outcome: c16.outcome, headline: c16.headline, story: c16.story, thumb: c16.photo.thumbUrl },
    { n: 16, date: "2026-12-20T21:00:00Z", pad: "Pad 2", site: "Starbase, Texas", block: "V3", booster: "B23", ship: "S43", outcome: "success", headline: "Flight 16 succeeds from Pad 2",
      story: "16th test flight. Booster 23 was caught by the tower. Ship 43 splashed down in the Indian Ocean.", thumb: "https://pbs.twimg.com/l.jpg" });
});

test("autolog: the checker's last flown flight and the next upcoming card move on at mission end, not before", () => {
  const d = { events: night().filter((e) => !(e.type === "landing" && e.vehicleKind === "ship")), archive: {}, flightsAuto: { flights: [{ flight: 15, launchedAt: "2026-11-13T22:47:36Z", vehicles: [], road: null }] } };
  archiveFlown(d, cfg, "2026-12-21T12:00:00Z");
  assert.equal(autoFlown(d.flightsAuto.flights, cfg), 0, "ship still in space: Flight 16 is still the upcoming flight");
  d.events.push(night().find((e) => e.type === "landing" && e.vehicleKind === "ship"));
  archiveFlown(d, cfg, "2026-12-21T21:32:00Z");
  assert.equal(autoFlown(d.flightsAuto.flights, cfg), 16, "Flight 17 is next");
  assert.equal(autoFlown(d.flightsAuto.flights, off), 0, "switched off: waits for content/flights/16.json, as before");
  assert.deepEqual(logFlights(written, d.flightsAuto.flights, slots, () => ({}), off), written);
});

test("autolog: a hand-written content/flights card wins over the automatic one", () => {
  const fa = [{ flight: 16, launchedAt: "2026-12-20T21:00:00Z", vehicles: ["B23", "S43"], road: null, log: { pad: "pad_2", reachedSpace: true, results: [] } }];
  const mine = [{ n: 16, headline: "Hand-written" }, ...written];
  assert.deepEqual(logFlights(mine, fa, slots, () => ({}), cfg).map((f) => f.headline || f.n), ["Hand-written", 15]);
});

test("autolog: the outcome: ship lost = partial or failure, ship home = success, or partial when the booster was lost", () => {
  const L = (ship, reachedSpace, booster = "lost") => ({ reachedSpace, results: [{ kind: "booster", result: booster }, { kind: "ship", result: ship }] });
  assert.equal(autoOutcome(L("caught", true, "caught"), cfg), "success", "both home");
  assert.equal(autoOutcome(L("caught", true), cfg), "partial", "booster lost, ship home (Bernardo, 19 Dec)");
  const keep = { ...cfg, cards: { ...cfg.cards, autoLog: { ...cfg.cards.autoLog, boosterLostIsPartial: false } } };
  assert.equal(autoOutcome(L("caught", true), keep), "success", "v1's rule (Flights 12, 13) with boosterLostIsPartial off");
  assert.equal(autoOutcome(L("lost", true), cfg), "partial", "ship lost after reaching space (Flights 3, 9)");
  assert.equal(autoOutcome(L("lost", false), cfg), "failure", "ship lost on the way up (Flights 7, 8)");
  assert.equal(autoOutcome(L(null, true), cfg), null, "no ship result after 48 h: no pill, say less");
  const c = logFlights(written, [{ flight: 16, launchedAt: "2026-12-20T21:00:00Z", vehicles: ["B23", "S43"], road: null, log: { pad: null, reachedSpace: false, results: [{ kind: "booster", vehicle: "B23", result: "splashdown", place: null }, { kind: "ship", vehicle: null, result: null, place: null }] } }], () => null, () => ({}), cfg)[0];
  assert.equal(c.headline, "Flight 16 has flown"); assert.equal(c.story, "Booster 23 splashed down."); assert.equal(c.photo.thumbUrl, null); assert.equal(c.ship, "S43");
});

test("autolog: Flight 17's upcoming card uses content/upcoming/17.json, or fixed patterns when it is missing", () => {
  assert.deepEqual(upcomingFacts({ flight: 17 }, 17, "V3", cfg), { flight: 17, vehicleLabel: "Vehicle V3", note: "17th test flight of the two-stage Starship launch vehicle." });
  const mine = { flight: 17, vehicleLabel: "Vehicle V3", note: "Hand-written" };
  assert.equal(upcomingFacts(mine, 17, null, cfg), mine);
  assert.deepEqual(upcomingFacts({ flight: 17 }, 17, "V3", off), { flight: 17 });
});

test("autolog: Launch Library's liftoff has no pad, so the pad comes from Launch Library's record of the flight", () => {
  const events = night().map((e) => (e.type === "launch" ? { ...e, place: null } : e));
  assert.equal(logFacts(events, 16, cfg, { flight: 16, pad: "Orbital Launch Pad 2" }).pad, "pad_2");
  assert.equal(logFacts(events, 16, cfg, null).pad, null);
});

// 22 Dec, Flight 16: Launch Library dropped the flight before it was filed, so its card said "succeeds from Pad to come".
const rollout = (vehicle, place, at) => ({ id: vehicle + place + at, type: "to_pad", status: "done", flight: 16, vehicle, vehicleKind: vehicle ? "booster" : null, place, at });

test("autolog: with no pad from the liftoff or Launch Library, the pad is where the flight's vehicle last rolled out before liftoff", () => {
  const events = night().map((e) => (e.type === "launch" ? { ...e, place: null } : e));
  const liftoff = Date.parse(events.find((e) => e.type === "launch").at), ago = (h) => new Date(liftoff - h * 36e5).toISOString();
  const trips = [rollout("B23", "pad_1", ago(300)), rollout("B23", "pad_2", ago(80)), rollout(null, "pad_1", ago(70)), rollout("B23", "masseys", ago(60)), rollout("B23", "pad_1", ago(-30))];
  assert.equal(logFacts([...events, ...trips], 16, cfg, null).pad, "pad_2", "not an older trip, a post naming no vehicle, a test site or a trip after the flight");
  assert.equal(logFacts([...events, ...trips], 16, cfg, { flight: 16, pad: "Orbital Launch Pad 1" }).pad, "pad_1", "Launch Library still comes first");
});

test("autolog: a card already filed with no pad gets it from its own record once, and a known pad never changes", async () => {
  const { archiveFlown } = await import("../src/checker/archive.mjs");
  const events = night().map((e) => (e.type === "launch" ? { ...e, place: null } : e));
  const at = new Date(Date.parse(events.find((e) => e.type === "launch").at) - 80 * 36e5).toISOString();
  const filed = (pad) => ({ events: [], state: {}, archive: { "flight-16.json": { flight: 16, events: [...events, rollout("B23", "pad_2", at)] } }, flightsAuto: { flights: [{ flight: 16, log: { pad, results: [], reachedSpace: true } }] } });
  const d = filed(null), known = filed("pad_1");
  archiveFlown(d, cfg, "2026-12-23T12:00:00Z"); archiveFlown(known, cfg, "2026-12-23T12:00:00Z");
  assert.equal(d.flightsAuto.flights[0].log.pad, "pad_2");
  assert.equal(known.flightsAuto.flights[0].log.pad, "pad_1");
  const once = JSON.stringify(d); archiveFlown(d, cfg, "2026-12-23T12:05:00Z"); assert.equal(JSON.stringify(d), once, "two refreshes, same output");
});

test("autolog: a Road filed with a pad box per vehicle is rebuilt once with the single Full stack box", async () => {
  const { archiveFlown } = await import("../src/checker/archive.mjs");
  const box = (vehicle) => ({ milestone: "pad", vehicle, lines: ["Rolled out to Pad 2", "Completed 19 Dec"] });
  const d = { events: [], state: {}, archive: { "flight-16.json": { flight: 16, events: night() } }, flightsAuto: { flights: [{ flight: 16, log: { pad: "pad_2" }, road: { done: ["pad"], total: 5, boxes: [box("Ship 43"), box("Booster 23")] } }] } };
  archiveFlown(d, cfg, "2026-12-23T12:00:00Z");
  assert.deepEqual(d.flightsAuto.flights[0].road.boxes.filter((b) => b.milestone === "pad").map((b) => b.vehicle), ["Full stack"]);
  const once = JSON.stringify(d); archiveFlown(d, cfg, "2026-12-23T12:05:00Z"); assert.equal(JSON.stringify(d), once, "two refreshes, same output");
});
