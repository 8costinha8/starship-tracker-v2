// Booster 24 was in Florida; a fan account's reply quoting its own month-old post put it in Texas (24 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/core/load-config.node.mjs";
import * as core from "../src/core/index.mjs";
import { postTime } from "../src/core/jumps.mjs";

const cfg = loadConfig();
let n = 0;
const ev = (vehicle, type, status, at, place, x = {}) => ({ id: "e" + ++n, vehicle, vehicleKind: vehicle ? core.vehicleKind(vehicle) : "booster", type, status, at, atPrecision: "minute", place, flight: null, detail: {}, sources: [], certainty: "reported", photo: null, ...x });
const seat = (v, flight) => ev(v, "assignment", "done", "2026-12-14T20:49:46Z", null, { flight, detail: { flight } });
const record = [seat("B24", 17), seat("S44", 17), ev("S44", "move", "done", "2026-11-24T13:36:59Z", "mega_bay_2"), ev("B24", "move", "done", "2026-11-26T03:46:35Z", "mega_bay_1"), ev("B24", "move", "done", "2026-12-07T16:25:16Z", "port_brownsville")];
const inFlorida = [...record, ev("B24", "move", "done", "2026-12-13T19:31:33Z", "gigabay_florida"), ev("B24", "move", "done", "2026-12-20T09:46:19Z", "gigabay_florida")];
const text = "@Erebus329 Especially when its a flight pair like S44 & B24\nhttps://t.co/2tMIl9w3rY\n\n@Blobifie: Ship 44 and Booster 24 have both returned to Megabay 2 & 1 respectively !!!\n\n@Erebus329: @Blobifie seeing a booster and ship rolling at the same time is levels of aura";
const at = "2026-12-24T04:33:47Z";
const src = (handle, x = {}) => ({ handle, url: `https://x.com/${handle}/status/2135957084604924364`, postedAt: at, credit: handle, creditUrl: `https://x.com/${handle}/status/2135957084604924364`, media: [], factTier: "reported", photoRank: 4, ...x });
const quoting = { credit: "Blobifie", creditUrl: "https://x.com/Blobifie/status/2125222150252675155" };
const move = (vehicle, place, handle = "Blobifie", x = {}) => ({ vehicle, vehicleKind: core.vehicleKind(vehicle), type: "move", status: "done", place, at, atPrecision: "minute", flight: null, detail: {}, source: src(handle), ...x });
const why = (d, events = inFlorida, words = "") => core.rejectReason(d, { now: d.at, lastFlownFlight: 16, cfg, events, text: words });
const JUMP = "jump between Texas and Florida with no trip on record", OLD = "old arrival quoted again";

test("the time of a quoted post comes from its link", () => assert.equal(postTime(quoting.creditUrl).slice(0, 16), "2026-11-24T13:36"));

test("a reply quoting a month-old arrival moves neither the booster nor the ship", () => {
  assert.equal(why(move("B24", "mega_bay_1", "Blobifie", { source: src("Blobifie", quoting) }), inFlorida, text), OLD);
  assert.equal(why(move("S44", "mega_bay_2", "Blobifie", { source: src("Blobifie", quoting) }), inFlorida, text), OLD);
});

test("a new arrival that quotes an old post is news: named in its own words, or not on record yet", () => {
  const d = move("S44", "mega_bay_2", "Blobifie", { source: src("Blobifie", quoting) });
  assert.equal(why(d, inFlorida, "Ship 44 is back in Megabay 2 again!" + text.slice(text.indexOf("\n\n@Blobifie"))), null);
  assert.equal(why(d, [seat("S44", 17), ev("S44", "move", "done", "2026-11-20T13:44:56Z", "masseys")], text), null);
});

test("no jump between Florida and Texas on a second-rank account's word, either way, moving or arrived", () => {
  assert.equal(why(move("B24", "mega_bay_1")), JUMP);
  assert.equal(why(move("B24", "mega_bay_1", "VickiCocks15", { status: "happening" })), JUMP);
  assert.equal(why(move("B24", "masseys", "Blobifie", { type: "cryo" })), JUMP);
  assert.equal(why(move("S44", "gigabay_florida")), JUMP);
});

test("a real trip still shows: from the port, once under way, or from SpaceX or a core tracker", () => {
  assert.equal(why(move("B24", "port_canaveral"), record), null);
  const sailing = [...record, ev("S44", "move", "happening", "2026-12-20T10:00:00Z", "port_canaveral")];
  assert.equal(why(move("S44", "gigabay_florida"), sailing), null);
  assert.equal(why(move("S44", "gigabay_florida", "NASASpaceflight")), null);
  assert.equal(why(move("S44", "gigabay_florida", "SpaceX", { source: src("SpaceX", { factTier: "confirmed" }) })), null);
});

test("moves inside one region, plans, and a vehicle that has flown are as before", () => {
  assert.equal(why(move("B24", "lc39a", "Blobifie", { type: "to_pad" })), null);
  assert.equal(why(move("B24", "mega_bay_1", "Blobifie", { status: "planned" })), null);
  assert.equal(why(move("B24", "mega_bay_1"), [...inFlorida, ev("B24", "launch", "done", "2026-12-23T10:00:00Z", "lc39a")]), null);
});

test("a named move never takes over a nameless booster's plan for another site", () => {
  const plan = ev(null, "move", "planned", "2026-12-23T23:59:00Z", "masseys", { detail: { from: "production_site" } });
  const r = core.mergeDraft([...record, plan], move("B24", "mega_bay_1"), cfg, at);
  assert.notEqual(r.event.id, plan.id);
  assert.equal(r.events.find((e) => e.id === plan.id).vehicle, null);
  const same = core.mergeDraft([...record, plan], move("B25", "masseys"), cfg, at);
  assert.equal(same.event.id, plan.id, "the same trip, now named");
});
