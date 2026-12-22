// What Flight 16's week taught (22 Dec 2026): each case is a real post or notice that sent a repeated, vague or wrong push.
// The whole week, end to end, is in test/flight16-week.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/core/load-config.node.mjs";
import * as core from "../src/core/index.mjs";
import { dateNews } from "../src/core/datenews.mjs";

const cfg = loadConfig();
const seat = (v, flight) => ({ id: "a-" + v, vehicle: v, vehicleKind: core.vehicleKind(v), type: "assignment", status: "done", place: null, at: "2026-12-01T00:00:00Z", flight, detail: { flight }, sources: [], certainty: "confirmed" });
const fleet = [seat("B23", 16), seat("S43", 16), seat("B24", 17), seat("S44", 17)];
const src = (handle, at, id = at) => ({ handle, url: "https://x.com/" + handle + "/status/" + id, postedAt: at, credit: handle, creditUrl: null, media: [], factTier: handle === "SpaceX" ? "confirmed" : "reported", photoRank: 4 });
const ev = (x) => ({ vehicle: null, vehicleKind: null, place: null, flight: null, detail: {}, sources: [], certainty: "reported", photo: null, ...x });
const step = (id, vehicle, type, status, at, place = "pad_2") => ev({ id, vehicle, vehicleKind: core.vehicleKind(vehicle), type, status, at, atPrecision: "minute", place, flight: 16, sources: [src("TrackingTheSB", at, id)] });
const push = (e, now, o = {}) => core.pushDecision(o.prev || null, e, cfg, { now, pushLog: o.log || [], events: o.events || [e], launchNet: o.net || null });

test("a stacking post that names no vehicle is about the flight's ship: the ship going on top is what stacks the rocket", () => {
  const events = [...fleet, step("r1", "B23", "to_pad", "done", "2026-12-18T09:00:00Z"), step("s1", "B23", "stacked", "done", "2026-12-18T16:57:00Z"), step("r2", "S43", "to_pad", "done", "2026-12-19T08:18:00Z")];
  assert.equal(core.resolveVehicle(ev({ type: "stacked", status: "happening", place: "pad_2", at: "2026-12-19T10:19:40Z", flight: 16 }), events, [16, 17], cfg), "S43");
});

test("a post naming the flight but no vehicle joins the step on record: 'Starship stacked for flight!!' a day later is not a second stacking", () => {
  const events = [...fleet, step("s1", "B23", "stacked", "done", "2026-12-18T16:57:00Z"), step("s2", "S43", "stacked", "done", "2026-12-19T12:03:00Z")];
  const d = ev({ type: "stacked", status: "done", place: "pad_2", at: "2026-12-20T09:28:00Z", flight: 16 });
  const on = { vehicle: "S43", place: "pad_2", status: "done", at: "2026-12-19T12:03:00Z", atPrecision: "minute" };
  assert.deepEqual(core.stepOnRecord(d, events, [16, 17], cfg, "Starship stacked for flight!!"), on);
  assert.deepEqual(core.stepOnRecord({ ...d, status: "planned" }, events, [16, 17], cfg, "@SpaceX: Starship moving to the pad for stacking"), on, "an old plan reposted after it was done");
  assert.deepEqual(core.stepOnRecord({ ...d, flight: null }, events, [16, 17], cfg, "Starship leaves Earth as soon as 3pm CT"), on, "no flight named: only one ship is at a pad");
  assert.equal(core.stepOnRecord({ ...d, flight: null }, [...events, step("r4", "S44", "to_pad", "done", "2026-12-20T08:00:00Z", "lc39a")], [16, 17], cfg, ""), null, "two ships at pads: it could be either");
  assert.equal(core.stepOnRecord({ ...d, type: "static_fire", vehicleKind: "booster" }, [...events, step("f1", "B23", "static_fire", "done", "2026-12-19T12:00:00Z")], [16, 17], cfg, ""), null, "a second test is news");
});

test("'Super Heavy moved to the pad' joins the roll-out on record and keeps its pad, unless the post names another pad or the booster has left", () => {
  const events = [...fleet, step("r1", "B23", "to_pad", "done", "2026-12-18T09:00:00Z")];
  const d = ev({ type: "to_pad", status: "done", vehicleKind: "booster", place: "pad_1", at: "2026-12-18T18:39:00Z", flight: 16 });
  const text = "Super Heavy moved to the pad at Starbase ahead of Starship Flight 16", joins = (x, evs = events, t = text) => core.stepOnRecord({ ...d, ...x }, evs, [16, 17], cfg, t);
  assert.deepEqual(joins({}), { vehicle: "B23", place: "pad_2", status: "done", at: "2026-12-18T09:00:00Z", atPrecision: "minute" });
  assert.equal(joins({ type: "move" }).vehicle, "B23", "read as a move: the same roll-out");
  assert.equal(joins({}, events, "Super Heavy moved to Pad 1 ahead of Starship Flight 16"), null);
  assert.equal(joins({ flight: null }), null, "no flight named: it could be either booster");
  assert.equal(joins({ at: "2026-12-28T18:39:00Z" }), null, "ten days later is a new roll-out");
  const left = [...events, step("m1", "B23", "move", "done", "2026-12-18T15:00:00Z", "mega_bay_1")];
  assert.equal(joins({}, left), null, "it went back to the bay in between: this is a new roll-out");
});

test("a vehicle that flew long ago and has no flight ahead gets no pad news ('Ship 24' at LC-39A was a slip for Booster 24)", () => {
  const why = (vehicle, events = fleet) => core.rejectReason(ev({ type: "tanking_test", status: "done", vehicle, place: "lc39a", at: "2026-12-20T04:09:00Z" }), { now: "2026-12-20T04:10:00Z", lastFlownFlight: 15, cfg, events });
  assert.match(why("S24"), /flew long ago/);
  assert.equal(why("B24"), null);
  assert.equal(why("S24", [...fleet, seat("S24", 17)]), null, "a vehicle paired with a coming flight is back");
});

test("calling something off is news only when its plan was told; a launch's closures lifted after liftoff never are", () => {
  const now = "2026-12-20T05:40:00Z";
  const off = ev({ id: "c1", type: "road_closure", status: "cancelled", at: "2026-12-20T05:36:00Z", atPrecision: "minute", detail: { forStep: "to_pad" }, sources: [src("StarbaseInfos", "2026-12-20T05:36:00Z")] });
  assert.equal(push(off, now), null, "nobody was told of this closure");
  const told = [{ eventId: "c1", type: "road_closure", status: "planned", rev: 0, level: "normal", at: "2026-12-19T20:00:00Z", body: "Road closure tonight for a rollout" }];
  assert.ok(push(off, now, { log: told, prev: { ...off, status: "planned" } }), "told, then called off");
  const lifted = ev({ id: "a1", type: "airspace_notice", status: "cancelled", at: "2026-12-22T01:05:00Z", atPrecision: "minute", flight: 16, detail: { forStep: "launch" }, sources: [src("StarbaseInfos", "2026-12-22T01:05:00Z")] });
  const log = [{ eventId: "a1", type: "airspace_notice", status: "planned", rev: 0, level: "normal", at: "2026-12-21T09:00:00Z", body: "Airspace closures posted for a launch tomorrow" }];
  const flew = [lifted, step("l1", "S43", "launch", "done", "2026-12-21T21:14:00Z", null)];
  assert.equal(push(lifted, "2026-12-22T01:05:30Z", { log, prev: { ...lifted, status: "planned" }, events: flew }), null, "the backup day's closures always go once it has flown");
});

test("one trip is one piece of news, however the posts name the building at the end of it", () => {
  const plan = ev({ id: "m1", vehicle: "B23", vehicleKind: "booster", type: "move", status: "planned", place: "mega_bay_2", at: "2026-12-23T03:00:00Z", atPrecision: "hour", detail: { from: "pad_2" }, flight: 16 });
  const again = { ...plan, id: "m2", place: "production_site", at: "2026-12-22T09:29:00Z", atPrecision: "by" };
  const p = push(plan, "2026-12-22T01:30:00Z");
  const log = [core.pushLogEntry(plan, p, "2026-12-22T01:30:00Z", cfg)];
  assert.equal(push(again, "2026-12-22T09:29:30Z", { log }), null, "the same trip home, planned twice");
  assert.ok(push({ ...again, status: "happening", at: "2026-12-22T10:03:00Z" }, "2026-12-22T10:05:00Z", { log }), "setting off is still news");
  assert.notEqual(core.newsKey({ ...plan, vehicle: "B24", place: "lc39a", type: "to_pad" }, cfg), core.newsKey({ ...plan, vehicle: "B24", place: "gigabay_florida" }, cfg), "pad and Gigabay in Florida stay two trips");
});

test("a hold and the scrub that ended it, read in the same run, are told as the scrub", () => {
  const said = (id, status, at, state) => ev({ id, type: "launch_status", status, at, atPrecision: "minute", flight: 16, detail: { state }, sources: [{ ...src("SpaceX", at), status }] });
  const hold = said("h", "happening", "2026-12-20T20:50:21Z", "hold"), scrub = said("x", "done", "2026-12-20T20:51:47Z", "scrub"), now = "2026-12-20T20:55:00Z";
  assert.equal(push(hold, now, { events: [hold, scrub] }), null);
  assert.ok(push(scrub, now, { events: [hold, scrub] }));
  assert.ok(push(hold, now), "a hold on its own is still told");
});

test("'it will soon be stacked' is not a push; stacking under way and done are", () => {
  const s = (status, at) => step("s", "S43", "stacked", status, at);
  assert.equal(push(s("planned", "2026-12-19T08:18:00Z"), "2026-12-19T08:20:00Z"), null);
  assert.ok(push(s("happening", "2026-12-19T10:19:00Z"), "2026-12-19T10:20:00Z"));
  assert.ok(push(s("done", "2026-12-19T12:03:00Z"), "2026-12-19T12:05:00Z"));
});

test("frost from the launch-day propellant load is not a cryo test: for the flight's own vehicles, near its launch time", () => {
  const net = "2026-12-21T21:10:00Z", now = "2026-12-21T20:50:00Z";
  const why = (x, at = now) => core.rejectReason(ev({ type: "cryo", status: "happening", vehicle: "S43", vehicleKind: "ship", place: "pad_2", at, ...x }), { now: at, lastFlownFlight: 15, cfg, events: fleet, launchNet: net });
  assert.equal(why({}), "launch-day propellant load, not a test");
  assert.equal(why({ vehicle: null, vehicleKind: null }), "launch-day propellant load, not a test", "at the launch pad, unnamed");
  assert.equal(why({ vehicle: "B25", vehicleKind: "booster", place: "masseys" }), null, "another vehicle's real test the same evening");
  assert.equal(why({}, "2026-12-20T09:00:00Z"), null, "a test the day before");
});

test("a launch time nudged by a few minutes is not a push; a real move is", () => {
  const l = (net) => ({ flight: 16, net, precision: "minute", status: "Go" });
  const read = (memo, net, at) => dateNews(l(net), memo, cfg, at, false, at);
  const from = read(null, "2026-12-21T21:00:00Z", "2026-12-21T12:00:00Z").memo;
  const next = (net) => read(read(from, net, "2026-12-21T13:45:00Z").memo, net, "2026-12-21T13:50:00Z").push; // two reads must agree
  assert.equal(next("2026-12-21T21:01:00Z"), null);
  assert.equal(next("2026-12-21T21:10:00Z"), null);
  assert.ok(next("2026-12-21T21:45:00Z"));
  assert.ok(next("2026-12-22T21:00:00Z"));
});

test("alert text reads as a sentence: 'moves to', and 'the' before places that need it", () => {
  const body = (status, place) => core.pushText(ev({ id: "m", vehicle: "B23", vehicleKind: "booster", type: "move", status, place, at: "2026-12-23T03:00:00Z", atPrecision: "hour", flight: 16 }), cfg, "2026-12-22T01:30:00Z").body;
  assert.equal(body("planned", "mega_bay_2"), "Booster 23 moves to Mega Bay 2 tomorrow");
  assert.equal(body("happening", "production_site"), "Booster 23 is on the move to the production site");
  assert.equal(body("done", "gigabay_florida"), "Booster 23 arrived at the Gigabay");
});
