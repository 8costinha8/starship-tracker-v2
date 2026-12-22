// After liftoff (21 Dec, Flight 16): every Launch Library status is known, and posts about the flight stay with its own vehicles.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/core/load-config.node.mjs";
import * as core from "../src/core/index.mjs";
import { mergeDraft, resolveVehicle } from "../src/core/merge.mjs";
import { rejectReason } from "../src/core/guards.mjs";

const cfg = loadConfig(), S = cfg.raw.steps;
const NET = "2026-12-21T21:13:56Z", now = Date.parse("2026-12-21T22:39:00Z");
const src = (n, at) => ({ handle: "Blobifie", url: "https://x.com/Blobifie/status/" + n, postedAt: at, credit: "Blobifie", factTier: "reported", photoRank: 4, media: [] });
const ev = (id, vehicle, type, status, at, flight, extra = {}) => ({ id, vehicle, vehicleKind: vehicle ? (vehicle[0] === "B" ? "booster" : "ship") : null, type, status, place: null, at, atPrecision: "minute", flight, detail: {}, certainty: "confirmed", sources: [], photo: null, ...extra });
const assign = (v, f) => ev("a" + v, v, "assignment", "done", "2026-12-01T00:00:00Z", f, { detail: { flight: f } });
const crew = [assign("B23", 16), assign("S43", 16), assign("B24", 17), assign("S44", 17)];
const flown = [...crew, ev("l1", "B23", "launch", "done", NET, 16), ev("l2", "S43", "launch", "done", NET, 16)];

test("after liftoff: 'Deployed' keeps the T+ clock, the confirmed date and the Watch live button", () => {
  const ll2 = { flight: 16, net: NET, precision: "second", status: "Deployed" };
  assert.deepEqual(core.countdownChip(ll2, cfg, now, core.liftoffTime([], ll2, 16, cfg)), { tag: "T+", value: "01:25:04" });
  assert.equal(core.launchDateLine(ll2, [], cfg).text, "21 Dec · 21:13 UK");
  assert.equal(core.launchDateRow(ll2, [], cfg).confirmed, true);
  assert.equal(core.watchBadge(ll2, cfg, now).live, true);
});

test("after liftoff: every Launch Library status is either before liftoff or in all four liftoff lists", () => {
  const all = ["Go", "TBD", "TBC", "Hold", "In Flight", "Deployed", "Success", "Failure", "Partial Failure"]; // Launch Library 2.3.0 config/launch_statuses
  const before = S.liveFlight.retract.statuses, after = all.filter((x) => !before.includes(x));
  assert.deepEqual([...S.liveFlight.liftoffStatuses].sort(), [...after].sort());
  for (const x of after) {
    assert.ok(S.dates.overviewRow.confirmedStatuses.includes(x), x + " confirmed date");
    assert.ok(S.dates.chip.elapsedStates.includes(S.dates.chip.statusStates[x]), x + " T+ clock");
    assert.ok(cfg.checker.pushes.dateChange.skipStatuses.includes(x), x + " no launch date push");
  }
});

test("after liftoff: an unnamed post that names the flight never lands on another flight's vehicle", () => {
  const d = (x) => ({ vehicle: null, vehicleKind: null, type: "launch", status: "happening", place: "pad_2", at: "2026-12-21T21:29:19Z", detail: {}, ...x });
  assert.equal(resolveVehicle(d({ flight: 16 }), flown, [16, 17], cfg), null);
  assert.equal(resolveVehicle(d({ flight: 16, type: "landing", status: "done", vehicleKind: "ship" }), flown, [16, 17], cfg), "S43");
  // no flight number: only a vehicle that has lifted off can land; no stage named: could be either, so neither
  assert.equal(resolveVehicle(d({ type: "landing", status: "done", vehicleKind: "ship" }), flown, [16, 17], cfg), "S43");
  assert.equal(resolveVehicle(d({ type: "landing", status: "done", vehicleKind: "booster", place: null }), flown, [16, 17], cfg), "B23");
  assert.equal(resolveVehicle(d({ flight: 16, type: "landing", status: "done" }), flown, [16, 17], cfg), null);
  assert.equal(resolveVehicle(d({ flight: 15 }), flown, [16, 17], cfg), null);
});

test("after liftoff: a later post about the catch without a flight number joins the catch on record", () => {
  const caught = ev("c1", "B23", "landing", "done", "2026-12-21T21:21:00Z", 16, { place: "pad_2", detail: { result: "caught" }, sources: [src(1, "2026-12-21T21:21:00Z")] });
  const r = mergeDraft([...flown, caught], { vehicle: "B23", vehicleKind: "booster", type: "landing", status: "done", place: "pad_2", at: "2026-12-21T22:32:08Z", atPrecision: "minute", flight: null, detail: { result: "caught" }, source: src(2, "2026-12-21T22:32:08Z") }, cfg, "2026-12-21T22:35:00Z");
  assert.equal(r.created, false);
  assert.equal(r.event.id, "c1");
  assert.equal(r.event.at, "2026-12-21T21:21:00Z");
  assert.equal(r.event.sources.length, 2);
});

test("after liftoff: 'on track for a return tomorrow' is not the ship coming home, hours before its deorbit burn", () => {
  const timeline = [{ what: "Deorbit Burn Start | Start of the ship's deorbit burn", minutes: 1295.45 }, { what: "Deorbit Burn End | End of the ship's deorbit burn", minutes: 1295.6 }];
  const deorbitAt = core.deorbitDue({ net: NET, timeline }, cfg); // 22 Dec 18:49 UK
  assert.equal(deorbitAt.slice(0, 16), "2026-12-22T18:49");
  assert.equal(core.deorbitDue({ net: NET, timeline: [] }, cfg), null);
  const why = (now, x = {}) => rejectReason({ type: "landing", status: "happening", vehicle: "S43", vehicleKind: "ship", flight: 16, at: now, detail: {}, ...x }, { now, lastFlownFlight: 15, cfg, launchHappened: true, launchNet: NET, deorbitAt, events: flown, text: "Deorbit burn complete" });
  assert.match(why("2026-12-22T08:05:16Z"), /before its deorbit burn/);
  assert.match(why("2026-12-22T08:05:16Z", { flight: null, vehicle: null }), /before its deorbit burn/);
  assert.equal(why("2026-12-22T08:05:16Z", { status: "planned" }), null);
  assert.equal(why("2026-12-22T18:50:00Z"), null);
  assert.equal(why("2026-12-21T21:18:00Z", { vehicle: "B23", vehicleKind: "booster" }), null);
});

test("after liftoff: the pad dot stays full when a flown booster is driven away from the pad", () => {
  const D = "2026-12-19T12:00:00Z", on = (v) => [ev("p" + v, v, "to_pad", "done", D, 16, { place: "pad_2" }), ev("s" + v, v, "stacked", "done", D, 16, { place: "pad_2" })];
  const away = ev("m1", "B23", "move", "done", "2026-12-22T12:00:00Z", 16, { place: "production_site" });
  const pad = (list) => core.progressChip(list, 16, cfg, null, null).dots.find((d) => d.milestone === "pad").fill;
  assert.equal(pad([...flown, ...on("B23"), ...on("S43"), away]), "full");
  assert.equal(pad([...crew, ...on("B23"), ...on("S43"), away]), "half"); // not flown yet: rolled back, so not done
});

test("after liftoff: a catch post that names no vehicle joins the catch on record, and is never a second landing", () => {
  const land = (id, v, at, result = "caught", status = "done") => ev(id, v, "landing", status, at, 16, { place: "pad_2", detail: status === "done" ? { result } : {} });
  const b = land("b1", "B23", "2026-12-21T21:21:00Z"), s = land("s1", "S43", "2026-12-22T19:45:48Z");
  const post = (at, x = {}) => ({ vehicle: null, vehicleKind: null, type: "landing", status: "done", place: "pad_2", at, atPrecision: "minute", flight: 16, detail: { result: "caught" }, ...x });
  const to = (d, events) => resolveVehicle(d, [...flown, ...events], [16, 17], cfg);
  assert.equal(to(post("2026-12-22T19:46:57Z"), [b, s]), "S43"); // SpaceX, 22 Dec: 'Mechazilla catches Starship!'
  assert.equal(to(post("2026-12-21T21:22:00Z", { flight: null }), [b]), "B23");
  assert.equal(to(post("2026-12-22T19:46:57Z"), [b, land("s1", "S43", "2026-12-22T19:30:00Z", null, "happening")]), "S43"); // under way, now caught
  assert.equal(to(post("2026-12-22T19:46:57Z"), [b]), null); // the booster's catch was the day before
  assert.equal(to(post("2026-12-21T21:22:00Z"), [land("b2", "B23", "2026-12-21T21:21:00Z", "splashdown")]), null); // another result
  assert.equal(to(post("2026-12-21T21:30:00Z"), [b, land("s2", "S43", "2026-12-21T21:40:00Z")]), null); // both stages that close
  const ctx = { now: "2026-12-22T20:00:00Z", lastFlownFlight: 15, cfg, launchHappened: true, events: flown };
  assert.equal(rejectReason(post("2026-12-22T19:46:57Z"), ctx), "landing without a vehicle");
  assert.equal(rejectReason(post("2026-12-22T19:46:57Z", { vehicle: "S43", vehicleKind: "ship" }), ctx), null);
});
