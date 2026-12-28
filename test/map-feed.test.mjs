// The Map feed: the numbers Bernardo's Map shows, counted from the data and from quiet checks still waiting in the cache.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { mapFeed, sendFeed } from "../src/checker/map-feed.mjs";

const cfg = loadConfig(), now = "2026-12-28T15:00:05Z";
const run = (at, o = {}) => ({ at, ok: true, xPosts: 1, aiCalls: 1, inputTokens: 900, outputTokens: 100, posts: 1, passed: 1, ...o });
const data = (o = {}) => ({
  events: [{ certainty: "confirmed" }, { certainty: "reported" }, { certainty: "reported" }],
  pushes: { pushes: [{ sent: true, level: "big", sentAt: "2026-12-18T10:00:00Z" }, { sent: false }] },
  usage: { runs: [run("2026-12-27T12:00:00Z", { posts: 3 }), run("2026-12-28T14:00:00Z")], days: { "2026-12-27": { runs: 1, aiCalls: 5 }, "2026-12-28": { runs: 1, xPosts: 1, aiCalls: 1, inputTokens: 900, outputTokens: 100 } } },
  state: { health: { lastRun: "2026-12-28T14:00:00Z", lastSuccess: "2026-12-28T14:00:00Z", failuresInRow: 0 }, ll2: { launches: [{ flight: 17 }] }, dateNews: { shown: { line: "NET January" } } }, ...o,
});

test("map feed: a quiet check that saved nothing still moves the last check and today's count", () => {
  const f = mapFeed(data(), { lastRunAt: "2026-12-28T15:00:00Z", pending: [run("2026-12-28T14:00:00Z"), run("2026-12-28T15:00:00Z", { xPosts: 2 })] }, cfg, now);
  assert.equal(f.line, "Flight 17 is next, not before January, not confirmed. Last check 28 Dec at 15:00, all fine.");
  assert.deepEqual(f.blocks.checker.now[0], ["2", "checks on 28 Dec, by 15:00"]); // the 14:00 row was saved already: counted once
  assert.deepEqual(f.blocks.sources.now[1], ["3", "X posts read on 28 Dec"]);
  assert.deepEqual(f.blocks.rules.fun[1][0], ["Posts read", 3]);
  assert.deepEqual(f.blocks["facts-store"].now.map((x) => x[0]), ["3", "1", "2"]);
});

test("map feed: failing checks are never told as fine", () => {
  const d = data();
  d.state.health = { lastRun: "2026-12-28T15:00:00Z", lastSuccess: "2026-12-28T14:00:00Z", failuresInRow: 2 };
  const f = mapFeed(d, { lastRunAt: "2026-12-28T15:00:00Z" }, cfg, now);
  assert.equal(f.ok, false);
  assert.equal(f.label, "Checks are failing, 2 in a row");
  assert.match(f.line, /Last good check 28 Dec at 14:00\.$/);
});

test("map feed: an empty record gives a feed, not a crash", () => {
  const f = mapFeed({ events: [], pushes: { pushes: [] }, usage: {}, state: {} }, { pending: [] }, cfg, now);
  assert.match(f.line, /^No flight on the launch list/);
});

test("map feed: Notion gets pieces of at most 2,000 characters, and a refusal never shows the key", async () => {
  let body;
  const doc = { line: "x", lastCheck: now, ok: true, pad: "é".repeat(5000) }, o = { token: "secret-key", pageId: "p", version: "v" };
  await sendFeed(doc, { ...o, fetch: async (u, i) => { body = JSON.parse(i.body); return { ok: true }; } });
  const parts = body.properties.Data.rich_text.map((x) => x.text.content);
  assert.ok(parts.every((x) => x.length <= 2000));
  assert.deepEqual(JSON.parse(Buffer.from(parts.join(""), "base64").toString("utf8")), doc);
  await assert.rejects(sendFeed(doc, { ...o, fetch: async () => ({ ok: false, status: 401 }) }), (e) => e.message === "Notion HTTP 401");
});

test("map feed: its step can't fail a check", () => {
  const yml = readFileSync(new URL("../.github/workflows/checker.yml", import.meta.url), "utf8");
  assert.match(yml.split("- name: Tell the Map")[1].split("- name:")[0], /continue-on-error: true/);
});
