// Flight reminders (Bernardo, 22 Dec): 10 minutes before the ship's catch, from the mission's own timeline, corrected by a clock time in X posts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateKeyPairSync } from "node:crypto";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { runChecker } from "../src/checker/run.mjs";
import { outbox } from "../src/checker/deliver.mjs";
import { dueReminders, postedLanding, returnDelayed } from "../src/core/reminders.mjs";
import { momentDue, deorbitDue, fastWindows } from "../src/core/cadence.mjs";
import { recap } from "../src/core/push.mjs";

const cfg = loadConfig();
// Flight 16 as Launch Library had it: liftoff 21:13:57 UTC, catch 1352.15 minutes later (19:46:06 the next evening)
const TIMELINE = [["Stage 1 Landing", 6.48], ["Deorbit Burn Start", 1295.45], ["Deorbit Burn End", 1295.62], ["Starship Landing", 1352.02], ["Starship Catch", 1352.15]].map(([what, minutes]) => ({ what, minutes }));
const LL = { flight: 16, net: "2026-12-21T21:13:57Z", precision: "second", status: "Deployed", mission: "Both the booster and the ship are planned to be returned to their launch site by catching.", timeline: TIMELINE };
const src = (handle, status) => ({ handle, status, postedAt: "2026-12-22T18:50:00Z", url: "https://x.com/" + handle + "/1" });
const landing = (status, ...who) => ({ id: "ev_ship", type: "landing", flight: 16, vehicle: "S43", vehicleKind: "ship", status, at: "2026-12-22T18:50:00Z", detail: {}, sources: who.map((h) => src(h, status)) });
const COMING = [landing("happening", "SpaceX")];

/** One run a minute, 15 seconds past, as GitHub does; returns [time, body] of every reminder. */
function evening({ launch = LL, events = COMING, posted = () => null, xOk = true, c = cfg, from = "2026-12-22T18:00:15Z", hours = 5 } = {}) {
  const log = [];
  for (let i = 0; i < hours * 60; i++) {
    const now = new Date(Date.parse(from) + i * 60000).toISOString();
    for (const r of dueReminders({ launch, events, ship: "S43", posted: posted(now), pushLog: log, xOk, now }, c)) log.push({ ...r, at: now });
  }
  return log.map((r) => [r.at.slice(11, 16), r.title, r.body]);
}
const TOLD = ["19:36", "🚀 Flight · Flight 16", "Ship 43 catch at about 19:46 UK. Watch live"];

test("reminder: one push 10 minutes before the ship's catch, from the mission's timeline", () => {
  assert.deepEqual(evening(), [TOLD]);
});

test("reminder: follows Launch Library when liftoff slips, and says UK time in summer", () => {
  const launch = { ...LL, net: "2027-06-21T21:13:57Z" };
  assert.deepEqual(evening({ launch, from: "2027-06-22T18:00:15Z" }).map((x) => x[2]), ["Ship 43 catch at about 20:46 UK. Watch live"]);
});

test("reminder: none without a timeline, before liftoff, once the ship is home or lost, or when switched off", () => {
  assert.deepEqual(evening({ launch: { ...LL, timeline: [] } }), [], "no timeline: never the typical minutes");
  assert.deepEqual(evening({ launch: { ...LL, status: "Go" } }), []);
  assert.deepEqual(evening({ events: [landing("done", "SpaceX")] }), []);
  const off = structuredClone(cfg.checker); off.pushes.reminders.enabled = false;
  assert.deepEqual(evening({ c: { ...cfg, checker: off } }), []);
});

test("reminder: waits for a trusted report that the ship is coming home, unless X can't be read", () => {
  const catches = (o) => evening(o).filter((x) => x[2].includes("catch"));
  assert.deepEqual(catches({ events: [] }), []);
  assert.deepEqual(catches({ events: [landing("happening", "LabPadre")] }), [], "one tracker alone is not enough");
  assert.deepEqual(catches({ events: [], xOk: false }), [TOLD]);
});

test("reminder: says splashdown when that is the plan", () => {
  assert.equal(evening({ launch: { ...LL, mission: "The ship will splash down in the Indian Ocean." } })[0][2], "Ship 43 splashdown at about 19:46 UK. Watch live");
});

test("reminder: a new time from posts moves it, and a time that moves after the push is told again", () => {
  assert.deepEqual(evening({ posted: () => "2026-12-22T21:20:00Z" }).map((x) => [x[0], x[2]]), [["21:09", "Ship 43 catch at about 21:20 UK. Watch live"]]);
  assert.deepEqual(evening({ posted: (now) => (now > "2026-12-22T19:40" ? "2026-12-22T21:20:00Z" : null) }).map((x) => x[0]), ["19:36", "21:09"]);
  assert.deepEqual(evening({ posted: (now) => (now > "2026-12-22T19:37" ? "2026-12-22T19:48:00Z" : null) }).map((x) => x[0]), ["19:36"], "a nudge is not told twice");
});

const PLAN = "2026-12-22T18:50:00Z"; // before the burn nobody has reported it; the tests above start with it on record
/** The whole evening, one run a minute: the burn is on record from the first run after it (or never). */
function whole({ burnAt = PLAN, delayed = false, launch = LL } = {}) {
  const log = [];
  for (let i = 0; i < 300; i++) {
    const now = new Date(Date.parse("2026-12-22T17:00:15Z") + i * 60000).toISOString();
    for (const r of dueReminders({ launch, events: burnAt && now > burnAt ? COMING : [], ship: "S43", posted: null, delayed, pushLog: log, xOk: true, now }, cfg)) log.push({ ...r, at: now });
  }
  return log.map((r) => r.at.slice(11, 16) + " " + r.body);
}

test("burn reminder: 5 minutes before the deorbit burn, then the catch 10 minutes before, once each", () => {
  assert.deepEqual(whole(), ["18:44 Ship 43 deorbit burn at about 18:49 UK. Watch live", "19:36 Ship 43 catch at about 19:46 UK. Watch live"]);
});

test("burn reminder: none once the burn is reported early, when the return is delayed, or without a timeline", () => {
  assert.deepEqual(whole({ burnAt: "2026-12-22T18:30:00Z" }), ["19:36 Ship 43 catch at about 19:46 UK. Watch live"]);
  assert.deepEqual(whole({ burnAt: null, delayed: true }), []);
  assert.deepEqual(whole({ launch: { ...LL, timeline: [] } }), []);
});

test("return delayed: SpaceX's word counts until a later go; a tracker's, an old one or 'preparing for its deorbit burn' does not", () => {
  const now = "2026-12-22T18:44:15Z", p = (handle, at, text) => ({ id: at, handle, createdAt: "2026-12-22T" + at + "Z", text }), late = "Teams have delayed the ship's return by one orbit";
  assert.equal(returnDelayed([p("SpaceX", "17:47:05", late)], LL, cfg, now), true);
  assert.equal(returnDelayed([p("SpaceX", "17:47:05", "Starship's deorbit burn has been waved off for this orbit")], LL, cfg, now), true);
  assert.equal(returnDelayed([p("SpaceX", "17:47:05", late), p("SpaceX", "18:20:00", "Starship is go for return to launch site")], LL, cfg, now), false);
  assert.equal(returnDelayed([p("LabPadre", "17:47:05", late)], LL, cfg, now), false);
  assert.equal(returnDelayed([p("SpaceX", "08:00:00", late)], LL, cfg, now), false);
  assert.equal(returnDelayed([p("SpaceX", "17:47:05", "Starship is proceeding past the final checkpoint and is go for return to launch site"), p("SpaceX", "18:44:09", "Starship is preparing for its deorbit burn and reentry for a return to launch site catch at Starbase")], LL, cfg, now), false);
});

const post = (id, handle, createdAt, text) => ({ id, handle, createdAt, text });
const planned = (at, atPrecision = "minute") => ({ drafts: [{ type: "landing", status: "planned", vehicle: "S43", vehicleKind: "ship", flight: 16, at, atPrecision }] });
const RGV = post("1", "RGVaerialphotos", "2026-12-22T18:03:47Z", "Ship will land at ~1:47 PM Central.");

test("landing time from posts: SpaceX alone, or two core trackers, never one", () => {
  const A = { 1: planned("2026-12-22T19:47:00Z", "hour"), 2: planned("2026-12-22T19:47:00Z") };
  assert.equal(postedLanding([RGV], A, LL, "S43", cfg), null);
  assert.equal(postedLanding([RGV, post("2", "SpaceX", "2026-12-22T18:05:00Z", "Catch now at 1:47 p.m. CT")], A, LL, "S43", cfg), "2026-12-22T19:47:00.000Z");
  assert.equal(postedLanding([post("1", "NASASpaceflight", "2026-12-22T18:03:00Z", "Landing 19:47 UTC"), post("2", "LabPadre", "2026-12-22T18:04:00Z", "Catch at 1:47 PM CST")], A, LL, "S43", cfg), "2026-12-22T19:47:00.000Z");
});

test("landing time from posts: 'in ~60 minutes', a past time or a time the post never states does not count", () => {
  const spacex = (text) => [post("1", "SpaceX", "2026-12-22T17:47:05Z", text)];
  assert.equal(postedLanding(spacex("Tune in as coverage resumes for Starship's catch in ~60 minutes"), { 1: planned("2026-12-22T18:47:00Z") }, LL, "S43", cfg), null);
  assert.equal(postedLanding(spacex("Catch at 1:46 PM CT"), { 1: planned("2026-12-22T19:15:00Z") }, LL, "S43", cfg), null);
  assert.equal(postedLanding(spacex("Pad cleared at 11:47 CST"), { 1: planned("2026-12-22T17:47:00Z") }, LL, "S43", cfg), null);
});

test("moments: the burn is its first timeline row, the catch its last; a posted time moves the 1-minute checks too", () => {
  assert.equal(deorbitDue(LL, cfg), "2026-12-22T18:49:24.000Z");
  assert.equal(momentDue(LL, "shipLanding", cfg), "2026-12-22T19:46:06.000Z");
  const w = fastWindows({ liftoffAt: LL.net, shipLandingAt: "2026-12-22T21:20:00Z" }, TIMELINE, cfg).find((x) => x.id === "shipLanding");
  assert.equal(w.from, "2026-12-22T21:10:00Z");
});

test("reminder: never folded into 'more updates', and never in the morning recap", () => {
  const now = "2026-12-22T19:36:15Z", p = (type) => ({ type, at: now, sent: false, level: "big", title: "t", body: type });
  const d = { pushes: { pushes: ["a", "b", "c", "d", "reminder"].map(p) }, state: {} };
  assert.equal(outbox(d, cfg, now).send[0].type, "reminder");
  const night = [{ type: "reminder", level: "big", at: "2026-12-23T03:00:00.000Z", body: "Ship 43 catch at about 03:10 UK. Watch live" }];
  assert.equal(recap(night, "2026-12-23T08:46:00Z", null).push, null);
});

test("checker: the reminder reaches the phone once, even with X down", async () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const SA = JSON.stringify({ client_email: "bot@x.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }), project_id: "starship-tracker-v2" });
  const dir = mkdtempSync(join(tmpdir(), "rem-"));
  mkdirSync(join(dir, "data", "data"), { recursive: true });
  const ship = { id: "as", type: "assignment", vehicle: "S43", vehicleKind: "ship", flight: 16, status: "done", at: "2026-12-01T00:00:00Z", detail: { flight: 16 }, sources: [] };
  const up = { id: "up", type: "launch", vehicle: "S43", vehicleKind: "ship", flight: 16, status: "done", at: LL.net, detail: {}, sources: [src("SpaceX", "done")] };
  const files = { "events.json": { events: [ship, up] }, "state.json": { droppedCheckDay: "2026-12-22", sinceId: "1", ll2: { fetchedAt: "2026-12-22T19:30:00Z", launches: [LL] } }, "pushes.json": { pushes: [] }, "review.json": {} };
  for (const [f, v] of Object.entries(files)) writeFileSync(join(dir, "data", "data", f), JSON.stringify(v));
  const sent = [], reply = (body, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(body), json: async () => body });
  const fetch = async (url, init = {}) => {
    url = String(url);
    if (url.startsWith("https://oauth2.googleapis.com/")) return reply({ access_token: "t" });
    if (url.includes("documents:runQuery")) return reply([{ document: { name: "projects/x/databases/(default)/documents/subscribers/phoneA" } }]);
    if (url.startsWith("https://fcm.googleapis.com/")) { sent.push(JSON.parse(init.body).message.webpush.notification.body); return reply({}); }
    return reply({}, 503);
  };
  const opts = { cfg, lastFlownFlight: 15, dataDir: join(dir, "data"), cacheDir: join(dir, "cache"), env: { X_BEARER_TOKEN: "x", XAI_API_KEY: "k", FIREBASE_SERVICE_ACCOUNT: SA }, mode: "run", force: true, fetch, commit: async () => true, log: () => {} };
  for (const now of ["2026-12-22T19:30:15Z", "2026-12-22T19:36:15Z", "2026-12-22T19:37:15Z"]) await runChecker({ ...opts, now });
  assert.deepEqual(sent.filter((b) => b.includes("catch")), [TOLD[2]]);
  assert.equal(JSON.parse(readFileSync(join(dir, "data", "data", "pushes.json"), "utf8")).pushes.filter((p) => p.type === "reminder" && p.sent).length, 1);
});
