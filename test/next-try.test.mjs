// The scrub alert carries the next try (Bernardo, 21 Dec, option 2A). Dates and posts from Flight 16's scrub on 20 Dec.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { pushDecision, pushLogEntry } from "../src/core/index.mjs";
import { dateNews } from "../src/core/datenews.mjs";

const cfg = loadConfig();
const NOW = "2026-12-20T21:30:15.322Z";
const scrub = (o = {}) => ({ id: "scrub", type: "launch_status", status: "planned", vehicle: null, flight: 16, place: null, at: "2026-12-21T21:00:00.000Z", atPrecision: "hour", detail: { state: "scrub" }, certainty: "confirmed",
  sources: [{ handle: "SpaceX", role: "confirmed", postedAt: "2026-12-20T21:28:44.000Z", status: "planned", url: "https://x.com/SpaceX/status/1" }], ...o });
const today = { status: "done", at: "2026-12-20T21:28:44.000Z", atPrecision: "minute" };
const LL = (net, precision = "minute", status = "Go") => ({ flight: 16, net, precision, status });
const push = (ev, launch = null) => pushDecision(null, ev, cfg, { now: NOW, pushLog: [], seeding: false, launch });

test("scrub alert: says the next try SpaceX's own scrub post named", () => {
  const p = push(scrub());
  assert.deepEqual([p.title, p.body], ["Flight 16", "Scrubbed for today. Next try 21 Dec · 21:00 UK"]);
});

test("scrub alert: else Launch Library's new date, the day alone without a time, and nothing while nobody has said", () => {
  assert.equal(push(scrub(today), LL("2026-12-22T21:00:00Z")).body, "Scrubbed for today. Next try 22 Dec · 21:00 UK");
  assert.equal(push(scrub(today), LL("2026-12-22T00:00:00Z", "day")).body, "Scrubbed for today. Next try 22 Dec");
  assert.equal(push(scrub(today), LL("2026-12-20T21:00:00Z")).body, "Scrubbed for today", "Launch Library still has the scrubbed day");
  assert.equal(push(scrub(today), LL("2026-12-31T00:00:00Z", "month")).body, "Scrubbed for today", "a month is not a next try");
  assert.equal(push(scrub(today)).body, "Scrubbed for today");
});

test("scrub alert: the launch date alert doesn't repeat that date, but tells a different one", () => {
  const ev = scrub(), log = [pushLogEntry(ev, push(ev), NOW, cfg)];
  const walk = (reads, pushLog) => {
    let memo = dateNews(LL("2026-12-20T21:00:00Z"), null, cfg, "r0").memo; const out = [];
    reads.forEach((l, i) => { const r = dateNews(l, memo, cfg, "r" + (i + 1), false, `2026-12-20T22:0${i}:00Z`, pushLog); memo = r.memo; if (r.push) out.push(r.push.body); });
    return out;
  };
  const same = LL("2026-12-21T21:00:00Z"), other = LL("2026-12-22T21:00:00Z");
  assert.deepEqual(walk([same, same], []), ["Moved to 21 Dec · 21:00 UK"], "no scrub alert: told as before");
  assert.deepEqual(walk([same, same, same], log), []);
  assert.deepEqual(walk([same, same, other, other], log), ["Moved to 22 Dec · 21:00 UK"]);
});
