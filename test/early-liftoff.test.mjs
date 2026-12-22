// Liftoff first (Bernardo, 20 Dec): Launch Library's Liftoff push goes out and is saved before X and the AI are read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateKeyPairSync } from "node:crypto";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { runChecker } from "../src/checker/run.mjs";

const cfg = loadConfig();
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const SA = JSON.stringify({ client_email: "bot@starship-tracker-v2.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }), project_id: "starship-tracker-v2" });

/** Fake X, AI, Launch Library and Firebase. xDown: X fails; at the first X call, note what was already sent and saved. */
function world(dir) {
  const w = { ll2: [{ name: "Starship | Flight 16", net: "2026-12-20T21:00:00Z", net_precision: { name: "Minute" }, status: { abbrev: "Go" } }], sent: [], commits: [], xDown: false, atX: null };
  const reply = (body, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(body), json: async () => body });
  w.fetch = async (url, init = {}) => {
    url = String(url);
    if (url.startsWith("https://api.x.com/")) {
      if (w.xDown) {
        if (!w.atX) w.atX = { sent: w.sent.length, saved: w.commits[w.commits.length - 1], pushesOnDisk: JSON.parse(readFileSync(join(dir, "data", "data", "pushes.json"), "utf8")).pushes.filter((p) => p.sent).length };
        return reply({ title: "Service Unavailable" }, 503);
      }
      return reply({ meta: { result_count: 0 } });
    }
    if (url.startsWith("https://api.x.ai/")) return reply({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ drafts: [] }) }] }], usage: {} });
    if (url.startsWith("https://ll.thespacedevs.com/")) return reply({ results: w.ll2 });
    if (url.startsWith("https://oauth2.googleapis.com/")) return reply({ access_token: "t" });
    if (url.includes("documents:runQuery")) return reply([{ document: { name: "projects/x/databases/(default)/documents/subscribers/phoneA" } }]);
    if (url.startsWith("https://fcm.googleapis.com/")) { w.sent.push(JSON.parse(init.body).message); return reply({}); }
    return reply({ results: [] });
  };
  return w;
}

function setup(c = cfg) {
  const dir = mkdtempSync(join(tmpdir(), "early-"));
  mkdirSync(join(dir, "data", "data"), { recursive: true });
  for (const [f, v] of Object.entries({ "events.json": { events: [] }, "state.json": { droppedCheckDay: "2026-12-20", sinceId: "1" }, "pushes.json": { pushes: [] }, "review.json": {} })) writeFileSync(join(dir, "data", "data", f), JSON.stringify(v));
  const w = world(dir);
  const opts = { cfg: c, dataDir: join(dir, "data"), cacheDir: join(dir, "cache"), env: { X_BEARER_TOKEN: "x", XAI_API_KEY: "k", FIREBASE_SERVICE_ACCOUNT: SA }, mode: "run", fetch: w.fetch, commit: async (msg) => { w.commits.push(msg); return true; }, log: () => {} };
  const pushes = () => JSON.parse(readFileSync(join(dir, "data", "data", "pushes.json"), "utf8")).pushes;
  return { w, opts, pushes };
}

test("live flight: Liftoff is sent and saved before X is read, so a slow or failing X can't delay it, and it is never sent twice", async () => {
  const { w, opts, pushes } = setup();
  await runChecker({ ...opts, now: "2026-12-20T20:56:00Z" });
  assert.equal(w.sent.length, 0, "nothing before liftoff");
  w.ll2[0].status.abbrev = "In Flight"; w.xDown = true;
  const r = await runChecker({ ...opts, now: "2026-12-20T21:02:00Z" });
  assert.equal(r.ok, false, "X down fails the run");
  assert.deepEqual(w.atX, { sent: 1, saved: "checker: liftoff sent", pushesOnDisk: 1 }, "Liftoff was sent and saved before X was asked");
  assert.deepEqual(w.sent.map((m) => m.webpush.notification.body), ["Liftoff! Flight 16 is on its way"]);
  w.xDown = false;
  await runChecker({ ...opts, now: "2026-12-20T21:03:00Z" });
  assert.equal(w.sent.length, 1, "the end of the run and the next run don't send it again");
  assert.deepEqual(pushes().map((p) => [p.body, p.sent]), [["Liftoff! Flight 16 is on its way", true]]);
});

test("live flight: with earlyLiftoff off, Liftoff goes out with the rest at the end of the run", async () => {
  const off = { ...cfg, checker: { ...cfg.checker, pushes: { ...cfg.checker.pushes, earlyLiftoff: false } } };
  const { w, opts } = setup(off);
  await runChecker({ ...opts, now: "2026-12-20T20:56:00Z" });
  w.ll2[0].status.abbrev = "In Flight"; w.xDown = true;
  await runChecker({ ...opts, now: "2026-12-20T21:02:00Z" });
  assert.equal(w.atX.sent, 0, "nothing sent before X");
  assert.equal(w.sent.length, 1, "sent at the end of the run, even though X failed");
});

test("news is saved before its alert is sent, so an app opened from the alert already shows it; a failed save never stops the alert", async () => {
  const { w, opts, pushes } = setup();
  const order = [];
  const f = w.fetch;
  w.fetch = opts.fetch = async (url, init) => { if (String(url).startsWith("https://fcm")) order.push("sent"); return f(url, init); };
  opts.commit = async () => { order.push("saved " + pushes().filter((p) => p.type === "launch_date").length); return true; };
  await runChecker({ ...opts, now: "2026-12-20T10:00:00Z" });
  order.length = 0;
  w.ll2[0].net = "2026-12-22T21:00:00Z";
  for (const m of [15, 30, 45]) await runChecker({ ...opts, now: `2026-12-20T10:${m}:00Z` });
  const at = order.indexOf("sent");
  assert.ok(at > 0, "the new date is sent");
  assert.equal(order[at - 1], "saved 1");
  assert.equal(order[at + 1], "saved 1", "and what happened to it is saved after");
  w.ll2[0].net = "2026-12-24T21:00:00Z"; order.length = 0;
  opts.commit = async (msg) => { if (/news saved/.test(msg)) { order.push("save failed"); throw new Error("push rejected"); } return true; };
  for (const m of [15, 30, 45]) await runChecker({ ...opts, now: `2026-12-20T14:${m}:00Z` });
  assert.deepEqual(order, ["save failed", "sent"]);
});
