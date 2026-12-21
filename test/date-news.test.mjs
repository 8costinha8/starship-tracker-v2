// Launch date pushes (Bernardo, 21 Dec): a new date or time from Launch Library pushes once, in UK time; wobbles never push.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateKeyPairSync } from "node:crypto";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { runChecker } from "../src/checker/run.mjs";
import { dateNews } from "../src/core/datenews.mjs";

const cfg = loadConfig();
const L = (net, precision = "minute", status = "Go") => ({ flight: 16, net, precision, status });

/** Feeds Launch Library answers in order, one read each; returns the push bodies. */
function walk(steps, c = cfg) {
  let memo, out = [];
  steps.forEach((l, i) => { const r = dateNews(l, memo, c, "read" + i); memo = r.memo; if (r.push) out.push(r.push.body); });
  return out;
}

test("launch date: a scrub to the next day pushes the new date and UK time once, after two reads agree", () => {
  const a = L("2026-12-20T21:00:00Z"), b = L("2026-12-21T21:00:00Z");
  assert.deepEqual(walk([a, a, b]), [], "one read of the new date waits");
  assert.deepEqual(walk([a, a, b, b, b, b]), ["Flight 16 moved to 21 Dec · 21:00 UK"]);
});

test("launch date: the title is the Launch date milestone", () => {
  let memo = dateNews(L("2026-12-20T21:00:00Z"), undefined, cfg, "r0").memo;
  memo = dateNews(L("2026-12-22T21:00:00Z"), memo, cfg, "r1").memo;
  const p = dateNews(L("2026-12-22T21:00:00Z"), memo, cfg, "r2").push;
  assert.equal(p.title, "🗓️ Launch date · Flight 16");
  assert.equal(p.link, "#/road/16");
});

test("launch date: wobbles never push (a value that flips back, a lost time); any real time change does", () => {
  const a = L("2026-12-21T21:00:00Z");
  assert.deepEqual(walk([a, L("2026-12-21T21:30:00Z"), L("2026-12-21T21:30:00Z")]), ["Flight 16 moved to 21 Dec · 21:30 UK"], "30 minutes later, same day");
  assert.deepEqual(walk([a, L("2026-12-22T21:00:00Z"), a, a]), [], "moved for one read, then back");
  assert.deepEqual(walk([a, L("2026-12-21T12:00:00Z", "day", "TBC"), L("2026-12-21T12:00:00Z", "day", "TBC")]), [], "time no longer confirmed, same day");
});

test("launch date: earlier, a first day and a newly confirmed time each push once", () => {
  assert.deepEqual(walk([L("2026-12-22T21:00:00Z"), L("2026-12-21T19:00:00Z"), L("2026-12-21T19:00:00Z")]), ["Flight 16 brought forward to 21 Dec · 19:00 UK"]);
  const month = L("2027-01-01T00:00:00Z", "month", "TBD"), day = L("2027-01-31T12:00:00Z", "day", "TBC"), go = L("2027-01-31T21:00:00Z", "minute", "Go");
  assert.deepEqual(walk([month, day, day, go, go, go]), ["Flight 16 set for NET 31 Jan", "Flight 16 confirmed for 31 Jan · 21:00 UK"]);
  assert.deepEqual(walk([L("2026-12-21T21:00:00Z"), L("2026-12-21T23:30:00Z"), L("2026-12-21T23:30:00Z")]), ["Flight 16 moved to 21 Dec · 23:30 UK"], "same day, 2.5 h later");
});

test("launch date: a new next flight and anything from liftoff on stay quiet; the switch turns it off", () => {
  let memo = dateNews(L("2026-12-21T21:00:00Z"), undefined, cfg, "r0").memo;
  const f17 = { flight: 17, net: "2027-01-31T21:00:00Z", precision: "minute", status: "Go" };
  assert.equal(dateNews(f17, memo, cfg, "r1").push, null, "Flight 17 takes over: no push");
  assert.deepEqual(walk([L("2026-12-21T21:00:00Z"), L("2026-12-21T21:04:00Z", "second", "In Flight"), L("2026-12-22T21:04:00Z", "second", "Success"), L("2026-12-22T21:04:00Z", "second", "Success")]), []);
  const off = { ...cfg, checker: { ...cfg.checker, pushes: { ...cfg.checker.pushes, dateChange: { ...cfg.checker.pushes.dateChange, enabled: false } } } };
  assert.deepEqual(walk([L("2026-12-20T21:00:00Z"), L("2026-12-21T21:00:00Z"), L("2026-12-21T21:00:00Z")], off), []);
});

test("launch date: kept calm, at most one push per 3 h per flight; the latest date goes out when the gap is up", () => {
  const t = (h) => new Date(Date.parse("2026-12-20T21:00:00Z") + h * 3600000).toISOString();
  const reads = [[t(0), "2026-12-20T21:00:00Z"], [t(0.5), "2026-12-21T21:00:00Z"], [t(0.6), "2026-12-21T21:00:00Z"], [t(1), "2026-12-22T21:00:00Z"], [t(1.1), "2026-12-22T21:00:00Z"], [t(2), "2026-12-23T21:00:00Z"], [t(2.1), "2026-12-23T21:00:00Z"], [t(3.7), "2026-12-23T21:00:00Z"]];
  let memo; const out = [];
  for (const [at, net] of reads) { const r = dateNews(L(net), memo, cfg, at, false, at); memo = r.memo; if (r.push) out.push([at, r.push.body]); }
  assert.deepEqual(out, [[t(0.6), "Flight 16 moved to 21 Dec · 21:00 UK"], [t(3.7), "Flight 16 moved to 23 Dec · 21:00 UK"]]);
});

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const SA = JSON.stringify({ client_email: "bot@starship-tracker-v2.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }), project_id: "starship-tracker-v2" });

test("checker: the Flight 16 scrub (20 Dec 21:00 to 21 Dec 21:00) reaches the phone once, even with X down", async () => {
  const dir = mkdtempSync(join(tmpdir(), "date-"));
  mkdirSync(join(dir, "data", "data"), { recursive: true });
  for (const [f, v] of Object.entries({ "events.json": { events: [] }, "state.json": { droppedCheckDay: "2026-12-20", sinceId: "1" }, "pushes.json": { pushes: [] }, "review.json": {} })) writeFileSync(join(dir, "data", "data", f), JSON.stringify(v));
  const w = { ll2: [{ name: "Starship | Flight 16", net: "2026-12-20T21:00:00Z", net_precision: { name: "Minute" }, status: { abbrev: "Go" } }], sent: [], xDown: false };
  const reply = (body, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(body), json: async () => body });
  const fetch = async (url, init = {}) => {
    url = String(url);
    if (url.startsWith("https://api.x.com/")) return w.xDown ? reply({}, 503) : reply({ meta: { result_count: 0 } });
    if (url.startsWith("https://api.x.ai/")) return reply({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ drafts: [] }) }] }], usage: {} });
    if (url.startsWith("https://ll.thespacedevs.com/")) return reply({ results: w.ll2 });
    if (url.startsWith("https://oauth2.googleapis.com/")) return reply({ access_token: "t" });
    if (url.includes("documents:runQuery")) return reply([{ document: { name: "projects/x/databases/(default)/documents/subscribers/phoneA" } }]);
    if (url.startsWith("https://fcm.googleapis.com/")) { w.sent.push(JSON.parse(init.body).message); return reply({}); }
    return reply({ results: [] });
  };
  const opts = { cfg, dataDir: join(dir, "data"), cacheDir: join(dir, "cache"), env: { X_BEARER_TOKEN: "x", XAI_API_KEY: "k", FIREBASE_SERVICE_ACCOUNT: SA }, mode: "run", force: true, fetch, commit: async () => true, log: () => {} };
  await runChecker({ ...opts, now: "2026-12-20T20:00:00Z" });
  w.ll2[0].net = "2026-12-21T21:00:00Z"; w.xDown = true;
  for (const now of ["2026-12-20T21:40:00Z", "2026-12-20T22:00:00Z", "2026-12-20T22:20:00Z", "2026-12-20T22:40:00Z"]) await runChecker({ ...opts, now });
  assert.deepEqual(w.sent.filter((m) => !m.webpush.notification.title.startsWith("⚠️")).map((m) => [m.webpush.notification.title, m.webpush.notification.body]), [["🗓️ Launch date · Flight 16", "Flight 16 moved to 21 Dec · 21:00 UK"]]);
  const log = JSON.parse(readFileSync(join(dir, "data", "data", "pushes.json"), "utf8")).pushes;
  assert.equal(log.filter((p) => p.type === "launch_date" && p.sent).length, 1);
});
