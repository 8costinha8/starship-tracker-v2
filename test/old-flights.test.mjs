// 25 Dec 2026: posts about flights that have already flown went through as news, and "B18 flight 2" (a booster's own second flight)
// was read as Starship Flight 2. Each post here goes through the checker's real pipeline, with its reading (as the AI returns it) fixed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { flownFlights } from "../src/core/flown.mjs";
import { processPosts } from "../src/checker/pipeline.mjs";
import { newCounters } from "../src/checker/usage.mjs";

const cfg = loadConfig();
const NOW = "2026-12-28T15:00:00.000Z", POSTED = "2026-12-28T14:55:00.000Z";
const CARDS = [{ n: 2, booster: "B9", ship: "S25" }, { n: 5, booster: "B12", ship: "S30" }, { n: 15, booster: "B22", ship: "S42" }];
const F16 = { flight: 16, vehicles: ["B23", "S43"], log: { results: [{ kind: "booster", vehicle: "B23", result: "caught" }, { kind: "ship", vehicle: "S43", result: "caught" }] } };
const assigned = (vehicle, flight) => ({ id: "seed-" + vehicle, vehicle, vehicleKind: vehicle[0] === "B" ? "booster" : "ship", type: "assignment", status: "done", place: null, at: "2026-12-14T00:00:00Z", flight, detail: { flight, seeded: true }, certainty: "confirmed", sources: [], photo: null });
const FLEET = [assigned("B24", 17), assigned("S44", 17), assigned("B23", 16), assigned("S43", 16)];

/** One post and its drafts through the pipeline, after Flight 16 was archived. Returns the push texts, the new events and the review reasons. */
async function run(text, drafts, { events = FLEET, archived = F16, handle = "SpaceX" } = {}) {
  const post = { id: "1", url: "https://x.com/" + handle + "/status/1", handle, text, createdAt: POSTED, media: [] };
  const read = drafts.map((x) => ({ post: "1", photoOfThis: true, vehicle: null, vehicleKind: null, status: "done", place: null, at: POSTED, atPrecision: "by", flight: null, ...x }));
  const reply = { status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ drafts: read }) }] }], usage: {} };
  const fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify(reply), json: async () => reply });
  const d = { events: structuredClone(events), pushes: { pushes: [] }, review: { rejected: [], newType: [], photoReview: [] }, state: {}, usage: {} }, usage = newCounters("run", NOW);
  await processPosts(d, [post], { cfg, now: NOW, seeding: false, skipFilter: true, nextFlights: [17, 18], lastFlownFlight: 16, flown: flownFlights(CARDS, [archived]), launchNet: "2027-01-20T21:00:00Z", stats: usage, ai: { cfg, key: "k", model: "m", fetch, usage, aiLog: [], now: NOW } });
  return { pushes: d.pushes.pushes.map((p) => p.title + " | " + p.body), events: d.events.slice(events.length), why: d.review.rejected.map((r) => r.reason) };
}

test("a look back at a flown flight never pushes", async () => {
  const cases = [
    ["Flight 5 lifted off from Starbase and the tower caught Booster 12", [{ type: "launch", flight: 5 }, { type: "landing", vehicle: "B12", vehicleKind: "booster", flight: 5, result: "caught" }]],
    ["The first catch: Booster 12 in the chopsticks", [{ type: "landing", vehicle: "B12", vehicleKind: "booster", result: "caught" }]],
    ["Liftoff of Starship Flight 16 from a new angle", [{ type: "launch", vehicle: "B23", vehicleKind: "booster", flight: 16 }]],
    ["Booster 23's static fire ahead of Flight 16", [{ type: "static_fire", vehicle: "B23", vehicleKind: "booster", flight: 16, engines: 33 }]],
    ["Why Flight 16 scrubbed on its first try", [{ type: "launch_status", flight: 16, state: "scrub" }]],
    ["How the FAA licensed Flight 15", [{ type: "licence", flight: 15 }]],
    ["On this day: Ship 44 rolled to Massey's", [{ type: "move", vehicle: "S44", vehicleKind: "ship", place: "masseys" }]],
  ];
  for (const [text, drafts] of cases) assert.deepEqual((await run(text, drafts)).pushes, [], text);
});

test("a flight whose log card is written is not recorded again, only listed for review", async () => {
  const r = await run("Flight 5 lifted off", [{ type: "launch", flight: 5 }]);
  assert.deepEqual(r.events, []);
  assert.deepEqual(r.why, ["looks back at a flight that has flown"]);
});

test("'B18 flight 2' counts the booster's own flights, not Starship Flight 2", async () => {
  const events = [assigned("B18", 17), assigned("S44", 17)];
  const fire = await run("B18 flight 2 static fire complete", [{ type: "static_fire", vehicle: "B18", vehicleKind: "booster", flight: 2 }], { events });
  assert.deepEqual(fire.events.map((e) => [e.vehicle, e.flight]), [["B18", 17]]);
  assert.match(fire.pushes[0], /^Booster 18 · Flight 17 \|/);
  const named = await run("B23 flight 2 static fire complete", [{ type: "static_fire", vehicle: "B23", vehicleKind: "booster", flight: 2 }], { events: [assigned("B23-2", 18), ...FLEET.slice(0, 2)] });
  assert.deepEqual(named.events.map((e) => [e.vehicle, e.flight]), [["B23-2", 18]]);
  const pair = await run("Booster 18's flight 2 will be with Ship 44", [{ type: "assignment", vehicle: "B18", vehicleKind: "booster", flight: 2 }], { events });
  assert.ok(pair.events.every((e) => e.flight === 17 && e.detail.flight === 17), "never moved onto Flight 2");
  const day = await run("B18 flight 2 is NET January 20", [{ type: "launch_date", status: "planned", flight: 2, net: "2027-01-20", official: true }], { events });
  assert.deepEqual(day.events.map((e) => e.flight), [17], "the vehicle is only in the text");
});

test("a reused vehicle's old catch is not the catch of its next flight", async () => {
  const r = await run("Booster 23 caught by the tower", [{ type: "landing", vehicle: "B23", vehicleKind: "booster", result: "caught" }], { events: [...FLEET.slice(0, 2), assigned("B23", 17)] });
  assert.deepEqual([r.pushes, r.events], [[], []]);
});

test("genuine first news still pushes", async () => {
  const cases = [
    ["Booster 24 completed its static fire", [{ type: "static_fire", vehicle: "B24", vehicleKind: "booster" }]],
    ["Booster 24 completed a static fire for Flight 17", [{ type: "static_fire", vehicle: "B24", vehicleKind: "booster", flight: 17 }]],
    ["Booster 23 fires its engines again after its catch on Flight 16", [{ type: "static_fire", vehicle: "B23", vehicleKind: "booster", flight: 16 }]],
    ["Ship 43 completed a cryo test", [{ type: "cryo", vehicle: "S43", vehicleKind: "ship", place: "masseys" }]],
    ["Ship 43 from Flight 16 arrived at Massey's", [{ type: "move", vehicle: "S43", vehicleKind: "ship", place: "masseys", flight: 16 }]],
    ["The FAA has opened a mishap investigation into Flight 16", [{ type: "mishap_investigation", status: "happening", flight: 16 }]],
  ];
  for (const [text, drafts] of cases) assert.equal((await run(text, drafts)).pushes.length, 1, text);
  const noResult = { ...F16, log: { results: [{ kind: "booster", vehicle: "B23", result: "caught" }] } };
  const late = await run("Ship 43 splashed down", [{ type: "landing", vehicle: "S43", vehicleKind: "ship", flight: 16, result: "splashdown" }], { archived: noResult });
  assert.equal(late.pushes.length, 1, "a result nobody has told yet");
});
