// The ship's return on 22 Dec (Flight 16), replayed with the real posts and the real AI readings: 'Ship 43 is coming home' went out
// at 17:50 UK on SpaceX's 'go for return', an hour before the deorbit burn. The ship is coming home only once a post says the burn is
// done, and nothing about its return pushes from posts except the result (Bernardo, 22 Dec).
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { processPosts } from "../src/checker/pipeline.mjs";
import { burnReported } from "../src/core/readers.mjs";
import { newCounters } from "../src/checker/usage.mjs";

const cfg = loadConfig(), BURN = "2026-12-22T18:49:23Z";
const ship = { vehicle: "S43", vehicleKind: "ship", type: "landing", status: "happening" };
const REAL = [ // [handle, UTC time, text, status the AI read]
  ["TrackingTheSB", "17:43:42", "The final return check has been completed for Hawaii, and SpaceX has decided it is not needed. Ship 43 will deorbit at a nominal time for a catch attempt.", "planned"],
  ["SpaceX", "17:47:05", "Starship is proceeding past the final checkpoint and is go for return to launch site. Tune in as coverage resumes for Starship’s catch in ~60 minutes", "happening"],
  ["elonmusk", "18:03:51", "Starship is about to reentry the atmosphere and attempt to be caught by the tower!\n\n@SpaceX: Watch Starship Flight 16", "happening"],
  ["Blobifie", "18:33:18", "Im crazy tired rn but S43 is getting ready for its deorbit burn and its heading home!!", "happening"],
  ["SpaceX", "18:44:09", "After being in orbit for ~21 hours, Starship is preparing for its deorbit burn and reentry for a return to launch site catch at Starbase", "happening"],
  ["NASASpaceflight", "18:47:30", "Starship Flight 16: Ship 43 - 60 mins to catch.", "happening"],
  ["RGVaerialphotos", "18:48:36", "Time for Ship 43 to come home!", "happening"],
  ["TrackingTheSB", "18:49:21", "Ship 43 has completed its deorbit burn and is on a path back to Earth.", "happening"],
  ["SpaceX", "18:50:54", "Deorbit burn complete. Starship is on course to reenter Earth’s atmosphere ahead of a planned catch at Starbase in ~1 hour", "happening"],
  ["LabPadre", "19:00:29", "T+21:35:37 Ship 43 has successfully completed a de-orbit burn and is on its way back for a landing burn and catch at the launch site in Starbase, Texas", "happening"],
];

/** Each post in its own run, 20 s after it was posted; returns the pushes and when the ship was first recorded as coming home. */
async function replay(posts, deorbitAt = BURN) {
  const at = "2026-12-21T21:13:56Z";
  const ev = (id, type, detail) => ({ id, vehicle: "S43", vehicleKind: "ship", type, status: "done", place: null, at, atPrecision: "minute", flight: 16, detail, certainty: "confirmed", sources: [], photo: null });
  const d = { events: [ev("a", "assignment", { flight: 16 }), ev("l", "launch", {})], pushes: { pushes: [] }, review: { rejected: [], newType: [], photoReview: [] }, state: {}, usage: { rows: [] } };
  let home = null;
  for (const [i, [handle, time, text, status]] of posts.entries()) {
    const id = String(900 + i), createdAt = `2026-12-22T${time}Z`, now = new Date(Date.parse(createdAt) + 20000).toISOString();
    const drafts = [{ ...ship, status, result: status === "done" ? "caught" : null, post: id, at: createdAt, atPrecision: "minute", flight: 16 }];
    const body = { status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ drafts }) }] }], usage: {} };
    const fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify(body), json: async () => body });
    const stats = newCounters("run", now);
    await processPosts(d, [{ id, handle, text, createdAt, url: `https://x.com/${handle}/status/${id}`, media: [] }], { cfg, now, seeding: false, skipFilter: true, nextFlights: [16, 17], lastFlownFlight: 15, launchNet: at, deorbitAt, stats, ai: { cfg, key: "k", model: "m", fetch, usage: stats, aiLog: [], now } });
    if (!home && d.events.some((e) => e.type === "landing" && e.status === "happening")) home = time.slice(0, 5);
  }
  return { pushes: d.pushes.pushes.map((p) => p.at.slice(11, 16) + " " + p.title + " | " + p.body), home };
}

test("coming home: 'go for return', 'preparing for its deorbit burn' and '60 mins to catch' do not count; the burn being done does, and none of it pushes", async () => {
  assert.deepEqual(await replay(REAL), { pushes: [], home: "18:49" });
});

test("coming home: with no mission timeline it still waits for the burn", async () => {
  assert.equal((await replay(REAL, null)).home, "18:49");
});

test("coming home: the ship's result is the one push of its return", async () => {
  const caught = ["SpaceX", "19:47:00", "Starship has been caught by the tower!", "done"];
  assert.deepEqual((await replay([...REAL, caught])).pushes, ["19:47 Ship 43 · Flight 16 | Caught by the tower"]);
});

test("coming home: a post in other words counts once the burn is well past, unless it says the burn is still ahead", async () => {
  assert.equal((await replay([["SpaceX", "18:55:00", "Starship is on its way back to Starbase", "happening"]])).home, null);
  assert.equal((await replay([["SpaceX", "19:01:00", "Starship is on its way back to Starbase", "happening"]])).home, "19:01");
  assert.equal((await replay([["SpaceX", "19:01:00", "The deorbit burn is delayed by one orbit, Starship is still go for return", "happening"]])).home, null);
});

test("coming home: which words say the burn is done", () => {
  for (const x of ["Deorbit burn complete", "Good deorbit burn. Starship is on course", "Ship 43 Nominal Deorbit Burn!", "S43 deorbit burn done, heading home", "Ship 43 has completed its deorbit burn", "successfully completed a de-orbit burn", "The deorbit burn was successful"]) assert.equal(burnReported(x, cfg), "done", x);
  for (const x of ["preparing for its deorbit burn", "getting ready for its deorbit burn", "Once the deorbit burn is complete, Starship reenters", "Everything looks good for a nominal deorbit burn", "Deorbit burn not completed", "The deorbit burn has been delayed", "5 minutes until deorbit burn"]) assert.equal(burnReported(x, cfg), "ahead", x);
  for (const x of ["go for return to launch site", "60 mins to catch", "will deorbit at a nominal time", ""]) assert.equal(burnReported(x, cfg), null, x);
});
