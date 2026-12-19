// Flight 15 launch night replayed through the whole checker, moved onto Flight 16 (B23, S43, liftoff 20 Dec 21:00 UTC).
// SpaceX's posts are the real Flight 15 ones (v1 fixtures/story), with Ship 42 / Booster 22 renamed. Tracker posts repeat
// each milestone, as they do on the night, so the same news arrives many times. The AI readings are written by hand.
// Must give exactly four pushes, once each: liftoff, booster result, ship heads-up, ship catch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { runChecker } from "../src/checker/run.mjs";

const cfg = loadConfig();
const SHIFT = Date.parse("2026-12-20T21:00:00Z") - Date.parse("2026-11-13T22:48:55Z"); // Flight 15 liftoff -> Flight 16 liftoff
const t = (f15) => new Date(Date.parse(f15) + SHIFT).toISOString().replace(".000Z", "Z");
const USERS = { 1: "NASASpaceflight", 2: "LabPadre", 3: "SpaceX", 4: "StarshipGazer", 5: "RGVaerialphotos" };
const D = { photoOfThis: false, vehicle: null, vehicleKind: null, place: null, from: null, atPrecision: "minute", flight: 16, engines: null, allEngines: null, fullDuration: null, result: null, forStep: null, forVehicle: null, reason: null, what: null, notable: null, net: null, official: null, state: null, phase: null, recap: false };
const B = { vehicle: "B23", vehicleKind: "booster" }, S = { vehicle: "S43", vehicleKind: "ship" };

// [author, F15 time, text, readings]
const POSTS = [
  [3, "2026-11-13T22:39:29Z", "The mission profile for Starship Flight 16", []],
  [3, "2026-11-13T22:48:55Z", "Liftoff of Starship!", [{ ...B, type: "launch", status: "happening" }]],
  [1, "2026-11-13T22:49:20Z", "LIFTOFF! Starship Flight 16 is on its way", [{ ...B, type: "launch", status: "happening" }]],
  [2, "2026-11-13T22:49:40Z", "Liftoff of B23 and S43!", [{ ...S, type: "launch", status: "happening" }]],
  [3, "2026-11-13T22:51:19Z", "Hot-staging separation! Starship's Raptor engines have ignited, and the Super Heavy is boosting back towards Starbase for a catch", [{ ...S, type: "flight_event", status: "done", phase: "hot_staging" }]],
  [3, "2026-11-13T22:55:15Z", "Super Heavy has diverted to an offshore splashdown in the Gulf", [{ ...B, type: "landing", status: "done", result: "splashdown" }]],
  [1, "2026-11-13T22:55:50Z", "Booster 23 diverts and splashes down in the Gulf", [{ ...B, type: "landing", status: "done", result: "splashdown" }]],
  [2, "2026-11-13T22:56:30Z", "B23 splashdown confirmed", [{ ...B, type: "landing", status: "done", result: "splashdown" }]],
  [2, "2026-11-13T22:58:00Z", "Looks like the booster was lost", [{ ...B, type: "landing", status: "done", result: "lost" }]],
  [3, "2026-11-13T22:57:02Z", "Starship's ascent burn is complete. Starship is now on a planned suborbital trajectory", [{ ...S, type: "flight_event", status: "done", phase: "ship_orbit" }]],
  [3, "2026-11-13T23:15:59Z", "Starship performs its orbital insertion burn and enters orbit of Earth for the second time", [{ ...S, type: "flight_event", status: "done", phase: "ship_orbit" }]],
  [3, "2026-11-14T00:06:21Z", "Payload deploy complete. All 26 Starlink V3 satellites are in orbit", [{ ...S, type: "flight_event", status: "done", phase: "payload_deploy" }]],
  [3, "2026-11-14T02:58:12Z", "Liftoff of Starship Flight 16", [{ ...B, type: "launch", status: "happening", at: "2026-11-13T22:48:55Z" }]],
  [3, "2026-11-14T03:07:04Z", "Landing burn and splashdown for Super Heavy Booster 23", [{ ...B, type: "landing", status: "done", result: "splashdown", at: "2026-11-13T22:55:15Z" }]],
  [3, "2026-11-14T15:41:42Z", "Flight 16 Update: Starship coasting in orbit, still looking good for return to launch site today. Pad and tower systems are go for catch.", []],
  [4, "2026-11-14T19:20:00Z", "Ship 43 is returning for its catch attempt tonight", [{ ...S, type: "landing", status: "happening", place: "pad_2" }]],
  [3, "2026-11-14T19:18:06Z", "Teams have polled go to return Starship to the launch site at Starbase", [{ ...S, type: "landing", status: "planned", place: "pad_2" }]],
  [1, "2026-11-14T20:24:30Z", "Deorbit burn complete, Ship 43 is coming home for a catch", [{ ...S, type: "landing", status: "happening", place: "pad_2" }]],
  [3, "2026-11-14T20:25:50Z", "Good deorbit burn. Starship is on course to reenter Earth's atmosphere ahead of a planned catch at Starbase in ~1 hour", [{ ...S, type: "landing", status: "happening", place: "pad_2" }]],
  [5, "2026-11-14T20:27:00Z", "S43 deorbit burn done, heading home", [{ ...S, type: "landing", status: "happening", place: null }]],
  [3, "2026-11-14T20:58:27Z", "Starship is reentering Earth's atmosphere", [{ ...S, type: "flight_event", status: "done", phase: "reentry" }]],
  [3, "2026-11-14T21:18:04Z", "Starship is executing a banking maneuver and final approach as it returns to Starbase for a catch", [{ ...S, type: "landing", status: "happening", place: "pad_2" }]],
  [2, "2026-11-14T21:21:30Z", "CAUGHT!!! Ship 43 caught by the tower", [{ ...S, type: "landing", status: "done", result: "caught", place: "pad_2" }]],
  [3, "2026-11-14T21:21:41Z", "Mechazilla catches Starship! Congratulations to the entire SpaceX team on this incredible achievement!", [{ ...S, type: "landing", status: "done", result: "caught", place: "pad_2" }]],
  [1, "2026-11-14T21:22:10Z", "Ship 43 has been caught by the tower at Pad 2", [{ ...S, type: "landing", status: "done", result: "caught", place: null }]],
  [5, "2026-11-14T21:23:00Z", "S43 in the chopsticks", [{ ...S, type: "landing", status: "done", result: "caught", place: "pad_2" }]],
  [3, "2026-11-14T22:53:37Z", "On Friday Starship lifted off from Starbase, Texas on its 16th flight. On Saturday Starship returned to Starbase and was caught", [{ ...S, type: "landing", status: "done", result: "caught", place: "pad_2", at: "2026-11-14T21:21:41Z", recap: true }]],
].map(([author, at, text, reads], i) => {
  const id = String(9100000 + i * 10);
  return { tweet: { id, author_id: String(author), text, created_at: t(at) }, drafts: reads.map((r) => ({ ...D, ...r, post: id, at: t(r.at || at) })) };
});

function world() {
  const w = { now: null, ll2: [{ name: "Starship | Flight 16", net: "2026-12-20T21:00:00Z", net_precision: { name: "Minute" }, status: { abbrev: "Go" } }] };
  const reply = (body, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(body), json: async () => body });
  w.fetch = async (url, opts = {}) => {
    url = String(url);
    if (url.startsWith("https://api.x.com/2/tweets/search/recent")) {
      const u = new URL(url), since = u.searchParams.get("since_id");
      const from = [...u.searchParams.get("query").matchAll(/from:(\w+)/g)].map((m) => m[1]);
      const data = POSTS.map((p) => p.tweet).filter((x) => x.created_at <= w.now && (!since || BigInt(x.id) > BigInt(since)) && from.includes(USERS[x.author_id])).sort((a, b) => (BigInt(b.id) > BigInt(a.id) ? 1 : -1));
      return reply(data.length ? { data, includes: { users: Object.entries(USERS).map(([id, username]) => ({ id, username })) }, meta: { newest_id: data[0].id, result_count: data.length } } : { meta: { result_count: 0 } });
    }
    if (url.startsWith("https://api.x.ai/")) {
      const body = String(opts.body);
      const drafts = POSTS.filter((p) => body.includes(p.tweet.id)).flatMap((p) => p.drafts);
      return reply({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ drafts }) }] }], usage: { input_tokens: 1000, output_tokens: 200 } });
    }
    if (url.startsWith("https://ll.thespacedevs.com/")) return reply({ results: w.ll2 });
    return reply({ results: [] });
  };
  return w;
}

test("replay: Flight 15's launch night on Flight 16 gives liftoff, booster result, ship heads-up and catch, once each, however many posts repeat them, then archives the flight", { timeout: 120000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "replay-"));
  mkdirSync(join(dir, "data", "data"), { recursive: true });
  for (const [f, v] of Object.entries({ "events.json": { events: [] }, "state.json": { droppedCheckDay: "2026-12-20" }, "pushes.json": { pushes: [] }, "review.json": {} })) writeFileSync(join(dir, "data", "data", f), JSON.stringify(v));
  const w = world(), opts = { cfg, dataDir: join(dir, "data"), cacheDir: join(dir, "cache"), env: { X_BEARER_TOKEN: "x", XAI_API_KEY: "k" }, mode: "run", commit: async () => true, log: () => {} };
  const fast = (iso) => (iso >= "2026-12-20T20:55" && iso < "2026-12-20T21:40") || (iso >= "2026-12-21T18:30" && iso < "2026-12-21T20:35");
  for (let ms = Date.parse("2026-12-20T20:00:00Z"); ms <= Date.parse("2026-12-21T22:00:00Z"); ) {
    w.now = new Date(ms).toISOString();
    if (w.now >= "2026-12-20T21:00:30") w.ll2[0].status.abbrev = "In Flight";
    await runChecker({ ...opts, fetch: w.fetch, now: w.now });
    ms += (fast(w.now) ? 1 : 5) * 60000;
  }
  const pushes = JSON.parse(readFileSync(join(dir, "data", "data", "pushes.json"), "utf8")).pushes.filter((p) => p.eventId);
  const got = pushes.map((p) => p.at.slice(5, 16) + " " + p.title + " | " + p.body);
  assert.deepEqual(got.map((g) => g.slice(12)), [
    "🚀 Flight · Flight 16 | Liftoff! Flight 16 is on its way",
    "🚀 Flight · Flight 16 | Booster 23: Splashed down",
    "🚀 Flight · Flight 16 | Ship 43 is coming home. Watch live",
    "🚀 Flight · Flight 16 | Ship 43: Caught by the tower",
  ], got.join("\n"));
  // Mission end: the catch plus 2 hours archives Flight 16 and builds its log card, though posts read the liftoff as "happening"
  const auto = JSON.parse(readFileSync(join(dir, "data", "data", "flights-auto.json"), "utf8")).flights;
  assert.deepEqual(auto.map((f) => f.flight), [16], "Flight 16 archived into flights-auto");
  // Each flight phase is its own moment on the record (the log card's photo story), with no push of its own
  const evs = JSON.parse(readFileSync(join(dir, "data", "data", "archive", "flight-16.json"), "utf8")).events;
  const phases = evs.filter((e) => e.type === "flight_event").map((e) => e.detail.phase);
  console.log("# replay phases: " + phases.join(", "));
  assert.deepEqual(phases, ["hot_staging", "ship_orbit", "payload_deploy", "reentry"], "flight phases kept apart");
  console.log("# replay pushes:\n# " + got.join("\n# "));
});
