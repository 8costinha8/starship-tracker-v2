// A caught vehicle standing on the pad is not a roll-out, and one roll-out is told once (Boosters 23 and 24, 17 to 22 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/core/load-config.node.mjs";
import * as core from "../src/core/index.mjs";
import { caughtHere, dropRepeatArrivals } from "../src/core/moves.mjs";

const cfg = loadConfig();
let n = 0;
const ev = (vehicle, type, status, at, place, x = {}) => ({ id: "e" + ++n, vehicle, vehicleKind: vehicle ? core.vehicleKind(vehicle) : null, type, status, at, atPrecision: "minute", place, flight: null, detail: {}, sources: [], certainty: "reported", photo: null, ...x });
const seat = (v, flight) => ev(v, "assignment", "done", "2026-12-01T00:00:00Z", null, { flight, detail: { flight } });
const day = [seat("B23", 16), seat("B24", 17), ev("B24", "move", "done", "2026-12-20T09:46:00Z", "gigabay_florida"), ev("B23", "to_pad", "done", "2026-12-18T09:38:00Z", "pad_2"), ev("B23", "launch", "done", "2026-12-21T21:14:00Z", null, { flight: 16 }), ev("B23", "landing", "done", "2026-12-21T21:21:00Z", "pad_2", { flight: 16 })];

test("'Booster is now being lowered into the launch mount!' after the catch is about the caught booster, and no roll-out", () => {
  const d = { vehicle: null, vehicleKind: "booster", type: "to_pad", status: "happening", place: null, at: "2026-12-21T22:00:46Z" };
  assert.equal(caughtHere(d, day, cfg), "B23");
  assert.equal(caughtHere({ ...d, type: "stacked" }, day, cfg), "B23", "'inside the launch mount' was read as stacking");
  assert.equal(caughtHere({ ...d, vehicle: "B23", vehicleKind: null, status: "done", place: "pad_2" }, day, cfg), "B23", "also when it is named: its photo is not the roll-out's");
  const why = (x) => core.rejectReason({ ...ev(null, "to_pad", "happening", d.at, null), ...x }, { now: d.at, lastFlownFlight: 15, cfg, events: day, caught: caughtHere(x, day, cfg) });
  assert.equal(why({ ...d, vehicle: "B23" }), "after its catch: on the pad where it landed, not a roll-out");
});

test("another booster's roll-out, a plan, and the caught booster's next roll-out are news as before", () => {
  const d = { vehicle: "B24", vehicleKind: "booster", type: "to_pad", status: "happening", place: "lc39a", at: "2026-12-21T22:00:46Z" };
  assert.equal(caughtHere(d, day, cfg), null);
  assert.equal(caughtHere({ ...d, vehicle: null, vehicleKind: "ship" }, day, cfg), null);
  assert.equal(caughtHere({ ...d, vehicle: null, place: "lc39a" }, day, cfg), null, "a post naming another pad");
  assert.equal(caughtHere({ ...d, vehicle: "B23", status: "planned", place: "pad_2" }, day, cfg), null);
  const home = [...day, ev("B23", "move", "done", "2026-12-22T11:17:00Z", "mega_bay_1")];
  assert.equal(caughtHere({ ...d, vehicle: "B23", place: "pad_2", at: "2026-12-23T10:00:00Z" }, home, cfg), null);
});

test("a late post about a roll-out that is done joins it, even when an older plan is still open", () => {
  const plan = ev("B24", "to_pad", "planned", "2026-12-16T10:15:00Z", "lc39a"), done = ev("B24", "to_pad", "done", "2026-12-17T10:44:00Z", "lc39a");
  const late = { vehicle: "B24", vehicleKind: "booster", type: "to_pad", status: "done", place: "lc39a", at: "2026-12-18T00:29:21Z", atPrecision: "minute", flight: 17, detail: {}, source: { handle: "elonmusk", url: "https://x.com/elonmusk/status/1", postedAt: "2026-12-18T00:29:21Z", media: [], factTier: "confirmed", photoRank: 2 } };
  const r = core.mergeDraft([seat("B24", 17), plan, done], late, cfg, late.at);
  assert.equal(r.event.id, done.id);
  assert.equal(r.events.filter((e) => e.type === "to_pad" && e.status === "done").length, 1);
  assert.equal(r.event.at, "2026-12-17T10:44:00Z");
});

test("the end of a new roll-out never joins the roll-out of a week before", () => {
  const events = [seat("B23", 16), ev("B23", "to_pad", "done", "2026-12-09T11:33:00Z", "pad_2"), ev("B23", "move", "done", "2026-12-12T17:34:00Z", "mega_bay_1"), ev("B23", "to_pad", "happening", "2026-12-18T05:37:00Z", "pad_2")];
  const r = core.mergeDraft(events, { vehicle: "B23", vehicleKind: "booster", type: "to_pad", status: "done", place: "pad_2", at: "2026-12-18T09:38:00Z", atPrecision: "minute", flight: 16, detail: {}, source: null }, cfg, "2026-12-18T09:40:00Z");
  assert.equal(r.event.id, events[3].id);
  assert.equal(r.event.status, "done");
});

test("the app shows a roll-out recorded twice once; a second roll-out after leaving the pad stays", () => {
  const first = ev("B24", "to_pad", "done", "2026-12-17T10:44:00Z", "lc39a"), again = ev("B24", "to_pad", "done", "2026-12-18T00:29:00Z", "lc39a");
  assert.deepEqual(dropRepeatArrivals([again, first]), [first]);
  const left = ev("B24", "move", "done", "2026-12-17T20:00:00Z", "gigabay_florida");
  assert.equal(dropRepeatArrivals([first, left, again]).length, 3);
  assert.equal(dropRepeatArrivals([first, ev("S44", "to_pad", "done", "2026-12-18T00:29:00Z", "lc39a")]).length, 2);
});
