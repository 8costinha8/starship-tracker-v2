// A Launch Library launch without "Flight N" in its name (25 Dec), through the whole checker.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { runChecker } from "../src/checker/run.mjs";

const cfg = loadConfig();
const launch = (id, name, net, precision, status) => ({ id, name, net, net_precision: { name: precision }, status: { abbrev: status }, rocket: { configuration: { name: "Starship", variant: "N/A" } }, mission: { name, description: "A demo." }, pad: { name: "Launch Complex 39A Starship Pad" } });

function setup(events = []) {
  const dir = mkdtempSync(join(tmpdir(), "unnumbered-")), data = join(dir, "data", "data");
  mkdirSync(data, { recursive: true });
  const assign = ["B25", "S45"].map((v) => ({ id: "a" + v, vehicle: v, vehicleKind: v[0] === "B" ? "booster" : "ship", type: "assignment", status: "done", place: null, at: "2027-05-01T00:00:00Z", atPrecision: "day", flight: 18, detail: { flight: 18 }, certainty: "confirmed", sources: [], photo: null }));
  for (const [f, v] of Object.entries({ "events.json": { events: [...assign, ...events] }, "state.json": { droppedCheckDay: "2027-06-20", sinceId: "1" }, "pushes.json": { pushes: [] }, "review.json": {} })) writeFileSync(join(data, f), JSON.stringify(v));
  const w = { ll2: [], detail: {} };
  const reply = (body) => ({ ok: true, status: 200, text: async () => JSON.stringify(body), json: async () => body });
  const fetch = async (url) => {
    url = String(url);
    const id = (url.match(/launches\/(\w+)\/\?mode=detailed/) || [])[1];
    if (id) return reply(w.detail[id] || {});
    if (url.startsWith("https://ll.thespacedevs.com/")) return reply({ results: w.ll2 });
    if (url.startsWith("https://api.x.com/")) return reply({ meta: { result_count: 0 } });
    return reply({ results: [] });
  };
  const quiet = { ...cfg, checker: { ...cfg.checker, pushes: { ...cfg.checker.pushes, send: "off" } } };
  const read = (f) => JSON.parse(readFileSync(join(data, f), "utf8"));
  const run = (now) => runChecker({ cfg: quiet, dataDir: join(dir, "data"), cacheDir: join(dir, "cache"), env: { X_BEARER_TOKEN: "x", XAI_API_KEY: "k" }, mode: "run", fetch, commit: async () => true, log: () => {}, lastFlownFlight: 17, force: true, now });
  return { w, run, read };
}
const liftoffs = (read) => read("pushes.json").pushes.filter((p) => p.type === "launch").map((p) => [p.flight, p.body]);

test("unnumbered launch: days away it becomes the next flight, gets its windows, and its liftoff alerts once under the right number", async () => {
  const { w, run, read } = setup();
  w.ll2 = [launch("hls", "Starship | SpaceX HLS LEO Demo", "2027-06-30T00:00:00Z", "Month", "TBD"), launch("lab", "Starship | Starlab", "2029-12-31T00:00:00Z", "Year", "TBD")];
  await run("2027-06-01T12:00:00Z");
  assert.deepEqual(read("state.json").ll2.launches, [], "a rough date proves nothing");
  assert.deepEqual(read("fast.json").windows, []);
  w.ll2[0] = launch("hls", "Starship | SpaceX HLS LEO Demo", "2027-06-20T18:00:00Z", "Minute", "Go");
  await run("2027-06-19T12:00:00Z");
  assert.deepEqual(read("state.json").ll2.launches.map((l) => [l.flight, l.id]), [[18, "hls"]]);
  assert.ok(read("fast.json").windows.length > 0, "1-minute checks are planned");
  w.ll2[0].status.abbrev = "In Flight";
  await run("2027-06-20T18:02:00Z");
  await run("2027-06-20T18:07:00Z");
  assert.deepEqual(liftoffs(read), [[18, "Liftoff! Flight 18 is on its way"]]);
  // Flight 18 leaves the list and another launch without a number is days away: it is not Flight 18
  w.ll2 = [launch("lab", "Starship | Starlab", "2027-06-25T18:00:00Z", "Minute", "Go")];
  await run("2027-06-20T19:30:00Z");
  assert.deepEqual(read("state.json").ll2.launches, []);
  assert.equal(liftoffs(read).length, 1);
});

test("unnumbered launch: Launch Library's booster and ship, read once a day, prove the flight weeks ahead", async () => {
  const { w, run, read } = setup();
  w.ll2 = [launch("hls", "Starship | SpaceX HLS LEO Demo", "2027-06-30T00:00:00Z", "Month", "TBD")];
  w.detail.hls = { rocket: { launcher_stage: [{ launcher: { serial_number: "Booster 25" } }], spacecraft_stage: [{ spacecraft: { serial_number: "Ship 45" } }] } };
  await run("2027-06-01T12:00:00Z");
  await run("2027-06-01T12:20:00Z");
  assert.deepEqual(read("state.json").ll2.launches.map((l) => [l.flight, l.id]), [[18, "hls"]]);
  assert.equal(read("pushes.json").pushes.length, 0, "found quietly, no alert");
});
