// The app reads data at the data branch's newest commit, so a push is never followed by a 5-minute-old screen (21 Dec).
import { test } from "node:test";
import assert from "node:assert/strict";
import { latestSha, nextPollMs, makeLoader } from "../src/app/head.mjs";

const SHA = "c7af2ea27b02123f504f764b8bd1693cb27d6958";
const res = (status, body = "", etag = null) => ({ status, ok: status >= 200 && status < 300, text: async () => body, headers: { get: (k) => (k === "ETag" ? etag : null) } });

test("app data: newest commit is read, then a 304 keeps it without a new read", async () => {
  const h = { etag: null, sha: null }, sent = [];
  const answers = [res(200, SHA + "\n", '"e1"'), res(304)];
  const f = async (url, o) => { sent.push(o.headers["If-None-Match"] || null); return answers.shift(); };
  assert.equal(await latestSha("u", f, h), SHA);
  assert.equal(await latestSha("u", f, h), SHA);
  assert.deepEqual(sent, [null, '"e1"']);
});

test("app data: a failed or odd answer gives null, so the app falls back to the branch files", async () => {
  const h = { etag: null, sha: null };
  assert.equal(await latestSha("u", async () => res(403, "rate limited"), h), null);
  assert.equal(await latestSha("u", async () => res(200, "<html>"), h), null);
  assert.equal(await latestSha("u", async () => { throw new Error("offline"); }, h), null);
});

const limited = (left, reset) => ({ status: 200, ok: true, text: async () => SHA, headers: { get: (k) => ({ "X-RateLimit-Remaining": String(left), "X-RateLimit-Reset": String(reset) })[k] ?? null } });
const MIN = 60000, NOW = 1797973164000;

test("app data: GitHub allows 60 checks an hour per connection, so an app left open spreads what is left and keeps some for alerts", async () => {
  const h = { etag: null, sha: null };
  assert.equal(nextPollMs(h, MIN, NOW), MIN, "nothing known yet");
  await latestSha("u", async () => limited(58, NOW / 1000 + 3480), h, NOW);
  assert.ok(nextPollMs(h, MIN, NOW) > MIN && nextPollMs(h, MIN, NOW) < 1.5 * MIN, "a full hour on screen: a little over a minute apart");
  await latestSha("u", async () => limited(11, NOW / 1000 + 1800), h, NOW);
  assert.equal(nextPollMs(h, MIN, NOW), 5 * MIN, "two devices used most of it: never more than 5 minutes apart");
  assert.equal(nextPollMs(h, MIN, NOW + 1801000), MIN, "a new hour");
});

test("app data: once the hour's checks are used up GitHub is not asked again until they are back", async () => {
  const h = { etag: null, sha: null }; let asked = 0;
  const f = async () => { asked++; return limited(0, NOW / 1000 + 600); };
  await latestSha("u", f, h, NOW);
  assert.equal(await latestSha("u", f, h, NOW + MIN), null, "read the branch files instead");
  assert.equal(asked, 1);
  assert.equal(await latestSha("u", f, h, NOW + 601000), SHA);
});

test("app data: the screen never goes back to older news, and a slow answer never replaces a newer one", async () => {
  const seen = [], file = (at, id) => ({ state: { lastRunAt: at }, id });
  let sha = "a", next = file("2026-12-22T19:46:00Z", "caught");
  const load = makeLoader({ sha: async () => sha, read: async () => next, show: (d) => seen.push(d.id) });
  await load();
  await load();
  assert.deepEqual(seen, ["caught"], "same commit: nothing to read");
  sha = null; next = file("2026-12-22T19:41:00Z", "older copy");
  await load();
  assert.deepEqual(seen, ["caught"], "the branch files can be 5 minutes old");
  next = file("2026-12-22T19:51:00Z", "newer copy");
  await load();
  assert.deepEqual(seen, ["caught", "newer copy"]);
  next = null; await load();
  assert.equal(seen.length, 2, "a failed read keeps the last good data");
  const waits = []; sha = "b";
  const slow = makeLoader({ sha: async () => sha, read: (s) => new Promise((r) => waits.push(() => r(file("2026-12-22T20:00:00Z", s)))), show: (d) => seen.push(d.id) });
  const one = slow(); await Promise.resolve(); sha = "c"; const two = slow();
  await new Promise((r) => setTimeout(r)); waits[1](); await two; waits[0](); await one;
  assert.deepEqual(seen.slice(2), ["c"]);
});
