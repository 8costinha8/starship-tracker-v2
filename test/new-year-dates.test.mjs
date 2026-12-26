// Days and times read right around New Year and the US clock changes; a plan that names only a month is good for that whole month.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/core/load-config.node.mjs";
import * as core from "../src/core/index.mjs";

const cfg = loadConfig();
const day = (createdAt, text) => (core.launchDayOf(text, createdAt, cfg) || {}).net ?? null;
const window = (createdAt, text) => core.closureFacts(text, createdAt, cfg).windowStart;

test("a December date in a January post is last month's, and a January date in a December post is next month's", () => {
  assert.equal(window("2027-01-02T10:00:00Z", "LIFTED road closure\n🌐 Dec 30, 14:00 → 20:00 UTC"), "2026-12-30T14:00:00.000Z");
  assert.equal(window("2027-01-01T03:00:00Z", "NEW road closure\n🕒 Dec 31, 11:59 PM → 4:00 AM CT"), "2027-01-01T05:59:00.000Z", "still 31 December in Texas");
  assert.equal(window("2026-12-30T10:00:00Z", "NEW road closure\n🌐 Jan 4, 14:00 → 20:00 UTC"), "2027-01-04T14:00:00.000Z");
  assert.equal(core.liftedWindow("Was: Dec 23, 19:08 → 22:29 UTC", "2027-01-03T10:00:00Z", cfg), "2026-12-23T19:08:00.000Z");
  assert.equal(window("2027-02-02T10:00:00Z", "NEW road closure\n🌐 Aug 4, 14:00 → 20:00 UTC"), "2027-08-04T14:00:00.000Z", "a summer date is still ahead");
});

test("the launch day a post names is never one already gone", () => {
  assert.equal(day("2026-12-30T10:00:00Z", "Flight 17 NET January 20"), "2027-01-20");
  assert.equal(day("2027-01-02T10:00:00Z", "Flight 17 launch slipped from December 28 to January 10"), "2027-01-10");
  assert.equal(day("2027-01-02T10:00:00Z", "Starship launched on December 21. What a flight!"), null);
  assert.equal(day("2027-01-10T01:30:00Z", "Launch is set for January 9"), "2027-01-09", "launch day is not over yet in Texas");
  const d = { type: "launch_date", status: "planned", flight: 17, at: "2027-01-02T10:00:00Z", detail: { net: "2026-12-21" }, source: { postedAt: "2027-01-02T10:00:00Z" } };
  const ctx = { now: "2027-01-02T10:05:00Z", lastFlownFlight: 16, cfg, events: [] };
  assert.equal(core.rejectReason(d, ctx), "launch date already past when posted");
  assert.equal(core.rejectReason({ ...d, detail: { net: "2027-01-20" } }, ctx), null);
});

test("Central and Eastern times change on the real days: second Sunday of March, first Sunday of November", () => {
  const at = (mo, d, h, zone = "CT") => core.toUtc(2027, mo - 1, d, h, 0, zone, cfg.words.readers).slice(5, 16);
  assert.equal(at(3, 5, 12), "03-05T18:00");
  assert.equal(at(3, 13, 12), "03-13T18:00");
  assert.equal(at(3, 14, 1), "03-14T07:00", "an hour before the change");
  assert.equal(at(3, 14, 3), "03-14T08:00", "just after it");
  assert.equal(at(7, 1, 12), "07-01T17:00");
  assert.equal(at(11, 6, 12), "11-06T17:00");
  assert.equal(at(11, 7, 12), "11-07T18:00");
  assert.equal(at(3, 5, 12, "ET"), "03-05T17:00");
  assert.equal(at(3, 5, 12, "CDT"), "03-05T17:00", "a zone named exactly is taken at its word");
});

const read = (text, at, x = {}) => core.fixMonthOnly({ createdAt: "2026-12-20T04:09:00Z", text }, [{ type: "static_fire", status: "planned", at, atPrecision: "day", ...x }], cfg)[0].atPrecision;
test("'in January' is the month, never the 1st", () => {
  const first = "2027-01-01T00:00:00.000Z";
  assert.equal(read("engines installed ahead of a static fire in january next year!", first), "month");
  assert.equal(read("engines installed ahead of a static fire in january next year!", first, { atPrecision: "hour" }), "month");
  assert.equal(read("Static fire on January 1", first), "day");
  assert.equal(read("Static fire on 1st January", first), "day");
  assert.equal(read("Static fire on New Year's Day, first of January", first), "day");
  assert.equal(read("Static fire planned, weather permitting", first), "day", "no month named: left alone");
  assert.equal(read("Road closed in January", first, { type: "road_closure", status: "done" }), "day", "only plans");
});

const src = (id, postedAt, status = "planned") => ({ handle: "Blobifie", url: "https://x.com/i/status/" + id, postedAt, media: [], factTier: "reported", photoRank: 4, status });
const seat = { id: "a", vehicle: "B24", vehicleKind: "booster", type: "assignment", status: "done", place: null, at: "2026-12-01T00:00:00Z", flight: 17, detail: { flight: 17 }, sources: [], certainty: "confirmed" };
const plan = (type, x = {}) => ({ id: "p", vehicle: "B24", vehicleKind: "booster", type, status: "planned", place: null, at: "2027-01-01T00:00:00Z", atPrecision: "month", flight: 17, detail: {}, certainty: "reported", photo: null, sources: [src(1, "2026-12-30T10:00:00Z")], ...x });

test("a step planned for January is never 'tomorrow' on 31 December, and is still news on 10 January", () => {
  const next = (ev, now) => core.vehicleNext([seat, ev], "B24", cfg, now);
  const roll = plan("move", { place: "lc39a" });
  assert.doesNotMatch(next(roll, "2026-12-31T10:00:00Z").text, /tomorrow|1 Jan/);
  const ctx = (now) => ({ now, pushLog: [], events: [] });
  const send = (now, ev) => core.pushDecision(null, ev, cfg, ctx(now));
  const fire = plan("static_fire", { sources: [src(1, "2027-01-10T10:00:00Z")] });
  assert.ok(send("2026-12-31T10:00:00Z", fire), "told in December");
  assert.ok(send("2027-01-10T10:00:00Z", fire), "and in January");
  assert.equal(send("2027-02-04T10:00:00Z", fire), null, "not once the month is over");
  assert.equal(send("2027-01-10T10:00:00Z", { ...fire, atPrecision: "day" }), null, "a plan for the 1st itself is old by then");
});

test("news later in the month joins the month's plan and dates it", () => {
  const draft = (status, at, atPrecision, id) => ({ vehicle: "B24", vehicleKind: "booster", type: "static_fire", status, place: null, at, atPrecision, flight: 17, detail: {}, source: src(id, "2027-01-12T10:00:00Z", status) });
  const evs = [seat, plan("static_fire")];
  const dated = core.mergeDraft(evs, draft("planned", "2027-01-14T00:00:00Z", "day", 2), cfg, "2027-01-12T10:00:00Z");
  assert.deepEqual([dated.created, dated.event.at, dated.event.atPrecision], [false, "2027-01-14T00:00:00Z", "day"]);
  const done = core.mergeDraft(evs, draft("done", "2027-01-14T20:00:00Z", "by", 3), cfg, "2027-01-14T20:05:00Z");
  assert.deepEqual([done.created, done.event.status, done.event.at, done.event.atPrecision], [false, "done", "2027-01-14T20:00:00Z", "by"]);
  assert.equal(core.mergeDraft(evs, draft("planned", "2027-02-04T00:00:00Z", "day", 4), cfg, "2027-01-30T10:00:00Z").created, true, "another month is another plan");
});
