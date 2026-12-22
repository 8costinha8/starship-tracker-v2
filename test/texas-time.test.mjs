// Starbase clock times and days are Texas time, and a trip ends where the posts say it did (22 Dec 2026, Booster 23's way home).
// Every case is a real post; the right times come from the city's own closure notices for the same moves.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/core/load-config.node.mjs";
import * as core from "../src/core/index.mjs";

const cfg = loadConfig();
const read = (createdAt, text, at, x = {}) => core.fixLocalTimes({ createdAt, text }, [{ type: "move", status: "planned", at, atPrecision: "hour", ...x }], cfg)[0].at;
const vicki = "Booster 23 scheduled to head back to MB-2 between 03:00 and 08:00 tomorrow morning. Plus there's a move from Production to Massey's between 23:59 and 04:00 tomorrow night, likely Booster 25 for cryo testing...or a stand! lol";

test("a clock time with no zone is Texas time, and 'tomorrow' counts from the day in Texas", () => {
  assert.equal(read("2026-12-22T01:26:48.000Z", vicki, "2026-12-23T03:00:00.000Z"), "2026-12-22T09:00:00.000Z", "notice: Dec 22, 09:00 UTC");
  assert.equal(read("2026-12-22T01:26:48.000Z", vicki, "2026-12-23T23:59:00.000Z"), "2026-12-23T05:59:00.000Z", "notice: Dec 23, 05:59 UTC");
  assert.equal(read("2026-12-19T09:44:00.000Z", "A Massey's to Production move for tonight between 23:59 and 04:00...a Pad to Production move for the same times", "2026-12-19T23:59:00.000Z"), "2026-12-20T05:59:00.000Z", "'04:00...a' is not a.m.");
  assert.equal(read("2026-12-16T16:28:00.000Z", "Booster 23 to the Pad tomorrow, 17th December, between 10:00 and 14:00.", "2026-12-17T10:00:00.000Z"), "2026-12-17T16:00:00.000Z");
  assert.equal(read("2026-12-22T12:00:00.000Z", "🚧 Road: 1 delay listed, next Dec 22, 11:59 PM → Dec 23, 4:00 AM CT\n✈️ Space-ops TFR: Dec 22, 19:21 → 21:28 UTC", "2026-12-22T23:59:00.000Z", { type: "road_closure" }), "2026-12-23T05:59:00.000Z");
  assert.equal(read("2026-07-02T15:00:00.000Z", "Ship 45 rolls out between 08:00 and 12:00", "2026-07-02T08:00:00.000Z"), "2026-07-02T13:00:00.000Z", "summer time");
});

test("SpaceX's 'return to Starbase tomorrow', posted late on 21 December in Texas, is 22 December", () => {
  assert.equal(read("2026-12-22T04:14:00.000Z", "on track for a return to Starbase tomorrow", "2026-12-23T00:00:00.000Z", { type: "landing", atPrecision: "day" }), "2026-12-22T00:00:00.000Z");
});

test("times already right are left alone: another zone, a converted time, a named date, a report, a launch date", () => {
  const same = (created, text, at, x) => assert.equal(read(created, text, at, x), at, text);
  same("2026-12-22T00:28:00.000Z", "🕒 Dec 22, 3:00 AM → 8:00 AM CT\n🌐 Dec 22, 09:00 → 14:00 UTC", "2026-12-22T09:00:00.000Z", { type: "road_closure" });
  same("2026-12-17T20:35:00.000Z", "Booster to pad between 01:00 and 04:00 tomorrow morning", "2026-12-18T07:00:00.000Z");
  same("2026-12-16T17:21:00.000Z", "Wet Dress Rehearsal tomorrow, between 12:00-20:00 EST (17:00–01:00 UTC)", "2026-12-17T17:00:00.000Z", { type: "wdr" });
  same("2026-12-22T01:26:00.000Z", "Booster 23 heads home tomorrow, 23rd December", "2026-12-23T00:00:00.000Z", { atPrecision: "day" });
  same("2026-12-22T15:26:00.000Z", "Booster 23 heads home tomorrow", "2026-12-23T00:00:00.000Z", { atPrecision: "day" });
  same("2026-12-22T01:26:00.000Z", "Booster 23 left at 03:00", "2026-12-22T03:00:00.000Z", { status: "done" });
  same("2026-12-20T21:33:00.000Z", "window opens at 21:00 tomorrow", "2026-12-21T21:00:00.000Z", { type: "launch_date" });
});

test("a Florida move is read in Florida's time", () => {
  assert.equal(read("2026-12-22T01:26:00.000Z", "Booster 24 rolls to LC-39A tomorrow at 03:00", "2026-12-23T03:00:00.000Z", { place: "lc39a" }), "2026-12-22T08:00:00.000Z");
});

const seat = { id: "a", vehicle: "B23", vehicleKind: "booster", type: "assignment", status: "done", place: null, at: "2026-12-01T00:00:00Z", flight: 16, detail: { flight: 16 }, sources: [], certainty: "confirmed" };
let n = 0;
const said = (status, place, at, atPrecision = "minute") => ({ vehicle: "B23", vehicleKind: "booster", type: "move", status, place, at, atPrecision, flight: 16, detail: {}, source: { handle: "Blobifie", url: "https://x.com/i/status/" + ++n, postedAt: at, media: [], factTier: "reported", photoRank: 4 } });
const play = (...drafts) => drafts.reduce((evs, d) => core.mergeDraft(evs, d, cfg, d.source.postedAt).events, [seat]).filter((e) => e.type === "move");

test("a trip ends where the posts say, not where it was planned: Booster 23 was due in Mega Bay 2 and went to Mega Bay 1", () => {
  const old = said("done", "mega_bay_1", "2026-12-18T05:03:27Z");
  const trip = [said("planned", "mega_bay_2", "2026-12-22T09:00:00Z", "hour"), said("happening", "production_site", "2026-12-22T10:03:29Z")];
  assert.deepEqual(play(old, ...trip).map((e) => e.place), ["mega_bay_1", "production_site"], "on its way: the place the post names, not the plan's");
  const home = play(old, ...trip, said("happening", "mega_bay_1", "2026-12-22T10:14:00Z"), said("done", "production_site", "2026-12-22T11:16:58Z", "by"), said("done", "mega_bay_1", "2026-12-22T12:23:53Z", "by"));
  assert.deepEqual(home.map((e) => [e.place, e.status, e.at]), [["mega_bay_1", "done", "2026-12-18T05:03:27Z"], ["mega_bay_1", "done", "2026-12-22T11:16:58Z"]]);
  assert.equal(home[0].sources.length, 1, "news of today's arrival is not filed under last week's");
});

test("a building named after a vague arrival fills it in; a second trip the same day stays a second trip", () => {
  assert.deepEqual(play(said("done", "production_site", "2026-12-22T11:16:58Z"), said("done", "mega_bay_1", "2026-12-22T14:23:31Z", "by")).map((e) => e.place), ["mega_bay_1"]);
  assert.deepEqual(play(said("done", "ringyard", "2026-12-22T06:00:00Z"), said("happening", "mega_bay_1", "2026-12-22T11:00:00Z"), said("done", "mega_bay_1", "2026-12-22T12:00:00Z")).map((e) => e.place), ["ringyard", "mega_bay_1"]);
});
