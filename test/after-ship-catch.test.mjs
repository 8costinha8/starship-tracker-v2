// The night after Flight 16's ship catch (22 to 23 Dec 2026): Flight 16 was archived two hours after the catch, while Ship 43 still stood on
// the pad, so its news went to Ship 44, its lowering was told as a trip to the pad, and "Ship 43-2" became a new ship.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { loadConfig } from "../src/core/load-config.node.mjs";
import * as core from "../src/core/index.mjs";
import { caughtHere, filedLandings } from "../src/core/moves.mjs";
import { normaliseVehicle, saysReflown } from "../src/core/util.mjs";
import { toMergeDraft } from "../src/core/extract.mjs";
import { rehearse } from "../scripts/rehearse.mjs";

const cfg = loadConfig();
const said = (p) => p.title + " " + p.body, who = (p) => (said(p).match(/(?:Ship|Booster) \d+(?:-\d)?/) || [""])[0];
const night = `
22T19:40 reminder Ship 43
22T19:46 landing Ship 43
23T00:10 move Ship 43 production site
23T03:55 move Booster 25 Massey's
23T05:25 move Ship 43 production site
23T06:10 move Booster 25 Massey's
23T08:55 recap Ship 43 production site, Massey's
23T09:25 move Booster 25 Massey's
23T10:10 move Ship 43 Mega Bay 2`.trim().split("\n");

test("the night after the ship's catch, replayed from the real posts: Ship 43's trip home once, nothing about Ship 44", async () => {
  const input = JSON.parse(gunzipSync(readFileSync(new URL("../tests/fixtures/after-ship-catch.json.gz", import.meta.url))));
  const failed = [];
  const r = await rehearse({ ...input, base: { ...input.base, lastFlown: 15 }, log: (x) => failed.push(x) });
  assert.deepEqual(r.archived.map((a) => a.flight), [16], "archived while the ship was still on the pad");
  assert.deepEqual(r.pushes.filter((p) => p.sent).map((p) => [p.at.slice(8, 16), p.type, who(p), (said(p).match(/production site|Massey's|Mega Bay 2|Pad 2/g) || []).join(", ")].join(" ").trim()), night);
  assert.ok(!r.pushes.some((p) => p.sent && /Ship 44|43-2/.test(said(p))));
  assert.deepEqual(failed.filter((x) => / failed: /.test(x)), []);
  assert.deepEqual(r.events.filter((e) => e.vehicle === "S43-2" || (e.vehicle === "S44" && e.at > "2026-12-22") || (e.vehicle === "S43" && e.type === "to_pad")), []);
});

// Made-up later flights: Booster 31 and Ship 51 fly Flight 24, Booster 32 and Ship 52 are next.
let n = 0;
const ev = (vehicle, type, status, at, place, x = {}) => ({ id: "e" + ++n, vehicle, vehicleKind: vehicle ? core.vehicleKind(vehicle) : null, type, status, at, atPrecision: "minute", place, flight: null, detail: {}, sources: [], certainty: "reported", photo: null, ...x });
const seat = (v, flight) => ev(v, "assignment", "done", "2027-05-01T00:00:00Z", null, { flight, detail: { flight } });
const NOW = "2027-06-02T06:00:00Z", next = [25, 26];
const caught = (v, at = "2027-06-02T00:00:00Z") => ev(v, "landing", "done", at, "pad_1", { flight: 24, detail: { result: "caught" } });
const archive = { "flight-24.json": { flight: 24, events: [caught("B31", "2027-06-01T00:10:00Z"), caught("S51")] } };
const live = (ship, booster) => [seat("S52", 25), seat("B32", 25), ev("S52", "move", "done", "2027-05-20T00:00:00Z", ship), ev("B32", "move", "done", "2027-05-20T00:00:00Z", booster)];
const move = (kind, place, x = {}) => ({ vehicle: null, vehicleKind: kind, type: "move", status: "planned", place, at: NOW, detail: {}, ...x });

test("a nameless 'ship heads back' is the caught ship on the pad, never the next one in its bay; the same for boosters", () => {
  const filed = filedLandings(archive, cfg, NOW), all = [...filed, ...live("mega_bay_2", "mega_bay_1")];
  assert.equal(core.resolveVehicle(move("ship", "production_site"), all, next, cfg), "S51");
  assert.equal(core.resolveVehicle(move("booster", "production_site"), all, next, cfg), "B31");
  assert.equal(core.resolveVehicle(move("ship", "masseys"), all, next, cfg), null, "either could go to Massey's: it waits for a post with a name");
  assert.equal(core.resolveVehicle(move("ship", "masseys", { flight: 25 }), all, next, cfg), "S52", "the post names the next flight");
});

test("three days after a catch a nameless move is the next ship's again", () => {
  const later = "2027-06-05T06:00:00Z", filed = filedLandings(archive, cfg, later);
  assert.deepEqual(filed, []);
  assert.equal(core.resolveVehicle(move("ship", "masseys", { at: later }), [...filed, ...live("mega_bay_2", "mega_bay_1")], next, cfg), "S52");
});

test("lowered on the pad it was caught at is no trip there; leaving, coming back and other vehicles are news", () => {
  const all = [...filedLandings(archive, cfg, NOW), ...live("mega_bay_2", "mega_bay_1")];
  const d = { ...move("ship", "pad_1"), vehicle: "S51", status: "happening" };
  assert.equal(caughtHere(d, all, cfg), "S51");
  assert.equal(caughtHere({ ...d, place: "production_site" }, all, cfg), null);
  assert.equal(caughtHere({ ...d, place: null }, all, cfg), null);
  assert.equal(caughtHere({ ...d, vehicle: "S52" }, all, cfg), null, "the next ship rolls out to that pad");
  assert.equal(caughtHere(d, [...all, ev("S51", "move", "done", "2027-06-02T04:00:00Z", "mega_bay_2")], cfg), null, "it left and rolls out again");
});

test("'Ship 43-2' is Ship 43, on any vehicle; a test article keeps its name", () => {
  assert.deepEqual(["Ship 43-2", "S43-2", "B23-1", "Booster 31-3", "B-23", "S43.1"].map(normaliseVehicle), ["S43", "S43", "B23", "B31", "B23", "S43.1"]);
  assert.deepEqual(["S43-2", "B-23", "S43.1", null].map(saysReflown), [true, false, false, false]);
  const post = { id: "1", url: "https://x.com/a/status/1", handle: "NASASpaceflight", text: "Ship 51-2 is rolling to Massey's", createdAt: NOW };
  const m = toMergeDraft({ post: "1", vehicle: "S51-2", type: "move", status: "happening", place: "masseys", at: NOW, atPrecision: "minute" }, post, cfg);
  assert.equal(m.vehicle, "S51");
  const old = { now: NOW, lastFlownFlight: 24, cfg, events: [seat("S72", 25)] };
  assert.equal(core.rejectReason(m, old), null, "a reflown ship is never 'flew long ago'");
  assert.match(core.rejectReason({ ...m, reflown: false }, old), /flew long ago/);
});

test("a nameless plan alerts once a post says which vehicle it is, and only once", () => {
  const nameless = ev(null, "move", "planned", "2027-06-02T10:00:00Z", "masseys", { vehicleKind: "ship" }), named = { ...nameless, vehicle: "S52" };
  const ctx = { now: NOW, pushLog: [], events: [named] };
  const p = core.pushDecision(nameless, named, cfg, ctx);
  assert.match(said(p), /Ship 52/);
  assert.match(p.body, /moves to Massey's/i);
  assert.equal(core.pushDecision(nameless, named, cfg, { ...ctx, pushLog: [core.pushLogEntry(named, p, NOW, cfg)] }), null);
  assert.equal(core.pushDecision(named, named, cfg, ctx), null);
});
