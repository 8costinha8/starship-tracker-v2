// Phase 5 pushes: only admin phones, only this run's news, a catch-up folds into one push, alerts once.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { deliver, outbox } from "../src/checker/deliver.mjs";
import { adminAlert } from "../src/checker/alert.mjs";

const cfg = loadConfig();
const NOW = "2026-12-18T14:00:00.000Z";
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const SA = JSON.stringify({ client_email: "bot@starship-tracker-v2.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }), project_id: "starship-tracker-v2" });

function fakeFirebase(phones = ["phoneA"]) {
  const sent = [], queries = [];
  const fetch = async (url, init) => {
    url = String(url);
    if (url.startsWith("https://oauth2.googleapis.com/")) return { ok: true, json: async () => ({ access_token: "t" }) };
    if (url.includes("documents:runQuery")) { queries.push(JSON.parse(init.body)); return { ok: true, json: async () => phones.map((p) => ({ document: { name: "projects/x/databases/(default)/documents/subscribers/" + p } })) }; }
    if (url.startsWith("https://fcm.googleapis.com/")) { sent.push(JSON.parse(init.body).message); return { ok: true, json: async () => ({}) }; }
    throw new Error("unexpected " + url);
  };
  return { fetch, sent, queries };
}
const push = (n, at = NOW) => ({ eventId: "e" + n, status: "done", level: "normal", title: "T" + n, body: "Body " + n, link: "#/road/16/B23", at, sent: false, note: "recorded" });
const data = (pushes, state = {}) => ({ pushes: { pushes }, state });

test("pushes: this run's news goes to admin phones with a full link; older recorded pushes are never sent", async () => {
  const f = fakeFirebase(), notes = [];
  const d = data([push(1, "2026-12-17T20:45:00.000Z"), push(2)]);
  await deliver(d, { cfg, env: { FIREBASE_SERVICE_ACCOUNT: SA }, fetch: f.fetch, now: NOW, notes });
  assert.equal(f.sent.length, 1);
  assert.equal(f.sent[0].token, "phoneA");
  assert.equal(f.sent[0].webpush.fcm_options.link, "https://8costinha8.github.io/starship-tracker-v2/#/road/16/B23");
  assert.equal(f.queries[0].structuredQuery.where.fieldFilter.value.stringValue, "admin");
  assert.equal(d.pushes.pushes[0].sent, false);
  assert.equal(d.pushes.pushes[1].sent, true);
});

test("pushes: a catch-up run sends two and folds the rest into one 'more updates' push", () => {
  const box = outbox(data([1, 2, 3, 4, 5, 6, 7, 8].map((n) => push(n))), cfg, NOW);
  assert.deepEqual(box.send.map((p) => p.title), ["T1", "T2"]);
  assert.equal(box.held.length, 6);
  assert.deepEqual(box.extra.map((p) => p.body), ["6 more updates"]);
});

test("pushes: send off, no key, or nothing new sends nothing", async () => {
  const f = fakeFirebase(), notes = [];
  const off = { ...cfg, checker: { ...cfg.checker, pushes: { ...cfg.checker.pushes, send: "off" } } };
  assert.equal((await deliver(data([push(1)]), { cfg: off, env: { FIREBASE_SERVICE_ACCOUNT: SA }, fetch: f.fetch, now: NOW, notes })).sent, 0);
  assert.equal((await deliver(data([push(1)]), { cfg, env: {}, fetch: f.fetch, now: NOW, notes })).sent, 0);
  assert.equal((await deliver(data([]), { cfg, env: { FIREBASE_SERVICE_ACCOUNT: SA }, fetch: f.fetch, now: NOW, notes })).sent, 0);
  assert.equal(f.sent.length, 0);
  assert.match(notes.join(" "), /FIREBASE_SERVICE_ACCOUNT missing/);
});

test("alerts: a checker problem reaches the phone once, and the same problem is not repeated every run", async () => {
  const f = fakeFirebase(), st = {};
  adminAlert(st, "X credits depleted", NOW);
  const d = data([], st);
  await deliver(d, { cfg, env: { FIREBASE_SERVICE_ACCOUNT: SA }, fetch: f.fetch, now: NOW, notes: [] });
  assert.equal(f.sent.length, 1);
  assert.equal(f.sent[0].webpush.notification.body, "X credits depleted");
  const later = "2026-12-18T14:15:00.000Z";
  adminAlert(st, "X credits depleted", later);
  await deliver(d, { cfg, env: { FIREBASE_SERVICE_ACCOUNT: SA }, fetch: f.fetch, now: later, notes: [] });
  assert.equal(f.sent.length, 1);
});

test("alerts: an alert from an earlier run is not sent once the checker is working again", () => {
  const box = outbox(data([], { health: { alert: { at: "2026-12-18T13:45:00.000Z", reason: "old", sent: false } } }), cfg, NOW);
  assert.equal(box.extra.length, 0);
});

test("test push: names the next flight, not a fixed one; one fixed message to admin phones only, nothing without the key", async () => {
  const { testPush } = await import("../src/checker/test-push.mjs");
  const f = fakeFirebase(["phoneA"]);
  const r = await testPush({ cfg, env: { FIREBASE_SERVICE_ACCOUNT: SA }, fetch: f.fetch, flight: 17 });
  assert.equal(r.ok, true);
  assert.equal(f.queries[0].structuredQuery.where.fieldFilter.value.stringValue, "admin");
  assert.equal(f.sent.length, 1);
  assert.equal(f.sent[0].webpush.notification.title, "Test · 🚀 Flight · Flight 17");
  assert.equal(f.sent[0].webpush.notification.body, "Liftoff! Flight 17 is on its way");
  assert.equal((await testPush({ cfg, env: {}, fetch: f.fetch })).ok, false);
});

test("pushes: the 08:45 recap is logged in pushes.json, lists each piece of news once, and is not repeated by the next run", async () => {
  const f = fakeFirebase(), notes = [], at = "2026-12-19T08:45:00.000Z";
  const night = (eventId, body, t) => ({ eventId, news: "travel|S43|pad_2", status: "happening", level: "normal", title: "T", body, link: "#/road/16/S43", at: t, sent: true, note: "sent to admin" });
  const d = data([night("mv", "Ship 43 is on the move to Pad 2", "2026-12-19T06:35:00.000Z"), night("tp", "Ship 43 is on the move to Pad 2", "2026-12-19T06:50:00.000Z"), night("tp", "Ship 43: Rolled out to Pad 2", "2026-12-19T08:20:00.000Z")]);
  await deliver(d, { cfg, env: { FIREBASE_SERVICE_ACCOUNT: SA }, fetch: f.fetch, now: at, notes });
  assert.deepEqual(f.sent.map((m) => m.webpush.notification.body), ["Ship 43: Rolled out to Pad 2"]);
  const logged = d.pushes.pushes.filter((p) => p.type === "recap");
  assert.equal(logged.length, 1);
  assert.equal(logged[0].sent, true);
  assert.equal(d.state.lastRecapDay, "2026-12-19");
  await deliver(d, { cfg, env: { FIREBASE_SERVICE_ACCOUNT: SA }, fetch: f.fetch, now: "2026-12-19T08:50:00.000Z", notes });
  assert.equal(f.sent.length, 1);
});
