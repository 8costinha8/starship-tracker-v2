// The Updates page as one stream, the Launch date card's story and the 'Nth try' mark (Bernardo, 21 Dec, option 3A). Shapes from Flight 16's scrub weekend.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/core/load-config.node.mjs";
import * as core from "../src/core/index.mjs";
import { dateNews } from "../src/core/datenews.mjs";

const cfg = loadConfig(), NOW = "2026-12-21T12:00:00Z";
const src = (handle, postedAt, o = {}) => ({ handle, role: (core.account(cfg, handle) || {}).role, postedAt, url: `https://x.com/${handle}/status/${Date.parse(postedAt)}`, ...o });
const ev = (id, o) => ({ id, vehicle: null, vehicleKind: o.vehicle ? core.vehicleKind(o.vehicle) : null, flight: 16, status: "done", place: null, atPrecision: "minute", detail: {}, certainty: "confirmed", sources: [src("StarbaseInfos", o.at)], updatedAt: o.at, ...o });
const crew = [ev("a1", { type: "assignment", vehicle: "B23", at: "2026-10-01T10:00:00Z", detail: { flight: 16, seeded: true } }), ev("a2", { type: "assignment", vehicle: "S43", at: "2026-10-01T10:00:00Z", detail: { flight: 16, seeded: true } })];
const scrub = ev("scrub", { type: "launch_status", status: "planned", at: "2026-12-21T21:00:00Z", detail: { state: "scrub" }, sources: [src("SpaceX", "2026-12-20T21:28:44Z", { status: "planned" })] });
const hold = ev("hold", { type: "launch_status", at: "2026-12-20T20:53:50Z", detail: { state: "hold" }, sources: [src("SpaceX", "2026-12-20T20:53:50Z", { status: "done" })] });
const dates = ev("date", { type: "launch_date", status: "planned", at: "2026-12-11T12:14:00Z", detail: { net: "2026-12-21", official: false }, sources: [src("Flight2Starship", "2026-12-11T12:14:00Z", { net: "2026-12-20" }), src("StarbaseInfos", "2026-12-20T21:22:00Z", { net: "2026-12-21" })] });
const rows = (events, log = null) => core.updatesFeed([...crew, ...events], [16, 17], cfg, NOW, log).flatMap((g) => g.items.map((i) => [g.day, i.label, i.text].join(" | ")));

test("updates: the scrub, the hold and each date are in the stream, once, with the flight as the label", () => {
  const load = ev("load", { type: "tanking_test", status: "aborted", vehicle: "S43", at: "2026-12-20T21:26:00Z" });
  assert.deepEqual(rows([scrub, hold, dates, load]), [
    "20 Dec | Flight 16 | Scrubbed for the day",
    "20 Dec | Launch date · Flight 16 | Moved to NET 21 Dec",
    "20 Dec | Flight 16 | Countdown on hold",
    "11 Dec | Launch date · Flight 16 | NET 20 Dec announced",
  ]);
});

test("updates: a scrub from one lone tracker is not shown", () => {
  assert.deepEqual(rows([{ ...scrub, sources: [src("LabPadre", "2026-12-20T21:28:44Z", { status: "planned" })] }]), []);
});

test("updates: one trip is one row, the same words on one day are one row, and a passed plan goes", () => {
  const at = (h) => `2026-12-19T${h}:00Z`;
  assert.deepEqual(rows([
    ev("m1", { type: "move", status: "happening", vehicle: "S43", place: "pad_2", at: at("06:35") }),
    ev("p1", { type: "to_pad", vehicle: "S43", place: "pad_2", at: at("08:10") }),
    ev("c1", { type: "pad_work", place: "pad_2", at: at("16:27"), detail: { task: "chopstick_test" } }),
    ev("c2", { type: "pad_work", place: "pad_2", at: at("16:35"), detail: { task: "chopstick_test" } }),
    ev("sf", { type: "static_fire", status: "planned", vehicle: "S43", place: "masseys", at: at("18:00") }),
  ]), ["19 Dec | Pad activity | Chopstick test at Pad 2", "19 Dec | Pad activity | Ship 43: Rolled out to Pad 2"]);
});

test("launch date card: scrubs and holds sit between the dates in its earlier updates", () => {
  const h = core.generalCards([...crew, scrub, hold, dates], 16, cfg, NOW, null, [])[0].history;
  assert.deepEqual(h.map((x) => x.text), ["Scrubbed for the day", "Moved to NET 21 Dec.", "Countdown on hold", "NET 20 Dec announced."]);
});

test("upcoming card: '2nd try' after a scrub on an earlier day, then '3rd try'; nothing before one or on the scrubbed day itself", () => {
  const again = { ...scrub, id: "s2", sources: [src("SpaceX", "2026-12-21T21:05:00Z", { status: "planned" })] };
  assert.equal(core.tryMark([hold], 16, "2026-12-20T21:00:00Z", cfg), null);
  assert.equal(core.tryMark([scrub], 16, "2026-12-20T21:00:00Z", cfg), null, "the date has not moved yet");
  assert.equal(core.tryMark([scrub], 16, "2026-12-21T21:00:00Z", cfg), "2nd try");
  assert.equal(core.tryMark([scrub, again], 16, "2026-12-23T21:00:00Z", cfg), "3rd try");
  assert.equal(core.tryMark([scrub], 17, "2027-01-31T00:00:00Z", cfg), null);
});

test("launch date: a move only Launch Library reported is kept and shown; one a post already gave is not shown twice", () => {
  const L = (net) => ({ flight: 16, net, precision: "minute", status: "Go" });
  let memo = dateNews(L("2026-12-20T21:00:00Z"), null, cfg, "r0").memo;
  for (const [at, net] of [["2026-12-20T22:00:00Z", "2026-12-21T21:00:00Z"], ["2026-12-20T22:15:00Z", "2026-12-21T21:00:00Z"], ["2026-12-21T09:00:00Z", "2026-12-21T21:30:00Z"], ["2026-12-21T09:15:00Z", "2026-12-21T21:30:00Z"]]) memo = dateNews(L(net), memo, cfg, at, false, at).memo;
  const texts = (events) => core.launchDateHistory(events, 16, cfg, memo).map((h) => h.text);
  assert.deepEqual(texts([]), ["Moved to 21 Dec · 21:30 UK.", "Moved to 21 Dec · 21:00 UK."]);
  assert.deepEqual(texts([dates]), ["Moved to 21 Dec · 21:30 UK.", "Moved to NET 21 Dec.", "NET 20 Dec announced."]);
});
