// The watchdog: one push when checks stop, one when they are back, none for a normal gap or a fault the checker told itself.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { look, judge } from "../src/checker/watchdog.mjs";

const cfg = loadConfig();
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const SA = JSON.stringify({ client_email: "bot@x", private_key: privateKey.export({ type: "pkcs8", format: "pem" }), project_id: "p" });
const env = { REPO: "o/r", GH_TOKEN: "t", FIREBASE_SERVICE_ACCOUNT: SA };

/** A fake GitHub and Firebase. w.runs = [finishedAt, conclusion]; looks happen every 2 minutes between from and to. */
async function watch(w, from, to, memo = { lastOk: null, toldFor: null }) {
  const sent = [], json = (x) => ({ ok: true, json: async () => x });
  for (let t = Date.parse(from); t <= Date.parse(to); t += 120000) {
    const now = new Date(t).toISOString();
    const fetch = async (url, init) => {
      url = String(url);
      if (url.includes("/runs?")) {
        if (w.githubDown) return { ok: false, status: 503 };
        const ok = w.runs.filter(([at, c]) => c === "success" && Date.parse(at) <= t).pop();
        return json({ workflow_runs: ok ? [{ updated_at: ok[0] }] : [] });
      }
      if (url.includes("fast.json")) return json({ windows: w.windows || [] });
      if (url.includes("state.json")) return json({ health: { alert: w.alert || null } });
      if (url.includes("oauth2")) return json({ access_token: "t" });
      if (url.includes("runQuery")) return json([{ document: { name: "subscribers/phone" } }]);
      if (url.includes("fcm")) {
        if (w.phoneDownUntil > now) return { ok: false, status: 500 };
        sent.push(now.slice(11, 16) + " " + JSON.parse(init.body).message.webpush.notification.body);
        return json({});
      }
      throw new Error("unexpected " + url);
    };
    await look(memo, { cfg, env, fetch, now, log: () => {} });
  }
  return sent;
}
const runs = (...at) => at.map((t) => ["2026-12-22T" + t + ":00Z", "success"]);

test("watchdog: the real crash of 22 Dec gives one push while it is down and one when it is back", async () => {
  const real = JSON.parse(readFileSync(new URL("../tests/fixtures/checker-runs-22-dec.json", import.meta.url)));
  assert.deepEqual(await watch({ runs: real }, "2026-12-22T10:20:00Z", "2026-12-22T13:50:00Z"), [
    "12:22 No check since 12:01 UK. Alerts are paused until it is back",
    "12:32 It was stopped from 12:01 to 12:30 UK. Alerts are on again",
  ]);
});

test("watchdog: a normal gap is silent; inside a launch-night window it speaks sooner", async () => {
  const w = { runs: runs("12:00", "12:12", "12:24") };
  assert.deepEqual(await watch(w, "2026-12-22T12:00:00Z", "2026-12-22T12:30:00Z"), []);
  w.windows = [{ from: "2026-12-22T11:55:00Z", to: "2026-12-22T13:00:00Z" }];
  assert.match((await watch(w, "2026-12-22T12:00:00Z", "2026-12-22T12:11:00Z"))[0], /^12:10 No check since 12:00/);
});

test("watchdog: a fault the checker told itself is not told twice", async () => {
  const w = { runs: runs("12:00"), alert: { at: "2026-12-22T12:05:00Z", sent: true, reason: "X credits" } };
  assert.deepEqual(await watch(w, "2026-12-22T12:00:00Z", "2026-12-22T14:00:00Z"), []);
});

test("watchdog: an alert that reached no phone is tried again; a new loop remembers what was told", async () => {
  const w = { runs: runs("12:00"), phoneDownUntil: "2026-12-22T12:27:00.000Z" };
  const memo = { lastOk: null, toldFor: null };
  assert.deepEqual((await watch(w, "2026-12-22T12:00:00Z", "2026-12-22T13:00:00Z", memo)).map((s) => s.slice(0, 5)), ["12:28"]);
  assert.deepEqual(await watch(w, "2026-12-22T13:02:00Z", "2026-12-22T14:00:00Z", { lastOk: null, toldFor: memo.toldFor }), []);
});

test("watchdog: a short spell when GitHub does not answer is not called a stop", async () => {
  const memo = { lastOk: "2026-12-22T12:00:00Z", toldFor: null };
  assert.deepEqual((await watch({ runs: [], githubDown: true }, "2026-12-22T12:02:00Z", "2026-12-22T14:00:00Z", memo)).map((s) => s.slice(0, 5)), ["13:00"]);
  assert.equal(judge({ lastOk: null, now: "2026-12-22T12:00:00Z" }, cfg).say, null, "nothing known yet");
});
