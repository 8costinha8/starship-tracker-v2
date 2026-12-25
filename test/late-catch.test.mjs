// 23 Dec 2026: both Flight 16 catches were pushed a second time, 43 and 21 hours after the first. SpaceX posted its catch
// videos after the flight had been archived (22 Dec 21:55 UTC), so each became a new landing, and the 12-hour repeat rule had run out.
// The real posts and their stored readings (tests/fixtures/flight16-late-catch-posts.json) go through the whole checker here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { newsKey, pushDecision, pushLogEntry } from "../src/core/push.mjs";
import { runChecker } from "../src/checker/run.mjs";

const cfg = loadConfig();
const POSTS = JSON.parse(readFileSync(new URL("../tests/fixtures/flight16-late-catch-posts.json", import.meta.url), "utf8"));
const HANDLES = [...new Set(POSTS.map((p) => p.handle))];

function fetchAt(now) {
  const reply = (body) => ({ ok: true, status: 200, text: async () => JSON.stringify(body), json: async () => body });
  return async (url, opts = {}) => {
    url = String(url);
    if (url.startsWith("https://api.x.com/2/tweets/search/recent")) {
      const u = new URL(url), since = u.searchParams.get("since_id");
      const from = [...u.searchParams.get("query").matchAll(/from:(\w+)/g)].map((m) => m[1]);
      const data = POSTS.filter((p) => p.createdAt <= now && (!since || BigInt(p.id) > BigInt(since)) && from.includes(p.handle))
        .sort((a, b) => (BigInt(b.id) > BigInt(a.id) ? 1 : -1)).map((p) => ({ id: p.id, author_id: String(HANDLES.indexOf(p.handle) + 1), text: p.text, created_at: p.createdAt }));
      return reply(data.length ? { data, includes: { users: HANDLES.map((username, i) => ({ id: String(i + 1), username })) }, meta: { newest_id: data[0].id, result_count: data.length } } : { meta: { result_count: 0 } });
    }
    if (url.startsWith("https://api.x.ai/")) {
      const drafts = POSTS.filter((p) => String(opts.body).includes(p.id)).flatMap((p) => p.drafts);
      return reply({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ drafts }) }] }], usage: { input_tokens: 1000, output_tokens: 200 } });
    }
    if (url.startsWith("https://ll.thespacedevs.com/")) return reply({ results: [{ name: "Starship | Flight 16", net: "2026-12-21T21:13:56Z", net_precision: { name: "Minute" }, status: { abbrev: "In Flight" } }] });
    return reply({ results: [] });
  };
}

test("replay: SpaceX's catch videos, posted after Flight 16 was archived, never push the catches again", { timeout: 120000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "late-catch-")), file = (...f) => join(dir, "data", "data", ...f);
  mkdirSync(file(), { recursive: true });
  for (const [f, v] of Object.entries({ "events.json": { events: [] }, "state.json": { droppedCheckDay: "2026-12-21", sinceId: "2135120000000000000" }, "pushes.json": { pushes: [] }, "review.json": {} })) writeFileSync(file(f), JSON.stringify(v));
  const landings = () => JSON.parse(readFileSync(file("pushes.json"), "utf8")).pushes.filter((p) => p.type === "landing").map((p) => p.said);
  // the runs that mattered on the night and the next day (UTC)
  const runs = ["21T21:15:16", "21T21:21:18", "21T21:25:13", "22T18:50:15", "22T19:46:17", "22T20:00:14", "22T21:55:14", "22T22:10:13", "23T01:55:14", "23T03:55:16", "23T16:40:15", "23T16:55:15"];
  const both = ["Booster 23: Caught by the tower", "Ship 43: Caught by the tower"];
  for (const r of runs) {
    const now = `2026-12-${r}.000Z`;
    await runChecker({ cfg, dataDir: join(dir, "data"), cacheDir: join(dir, "cache"), env: { X_BEARER_TOKEN: "x", XAI_API_KEY: "k" }, mode: "run", force: true, commit: async () => true, log: () => {}, fetch: fetchAt(now), now });
    if (r === "22T22:10:13") {
      assert.deepEqual(landings(), both, "each catch pushed once on the night");
      assert.deepEqual(JSON.parse(readFileSync(file("flights-auto.json"), "utf8")).flights.map((f) => f.flight), [16], "archived before the videos came");
    }
  }
  const late = JSON.parse(readFileSync(file("events.json"), "utf8")).events.filter((e) => e.type === "landing").map((e) => e.vehicle).sort();
  assert.deepEqual(late, ["B23", "S43"], "the late posts were read as landings again, as on the day");
  assert.deepEqual(landings(), both, "and nothing was pushed again");
});

test("a landing is told once per vehicle and flight, however late; the same vehicle's next flight is news", () => {
  const caught = (id, flight, at, round) => ({ id, vehicle: "B23", vehicleKind: "booster", type: "landing", status: "done", place: "pad_2", flight, at, atPrecision: "minute", round, detail: { result: "caught" }, certainty: "confirmed", photo: null, sources: [{ handle: "SpaceX", url: "https://x.com/SpaceX/status/" + id, postedAt: at, factTier: "confirmed", status: "done" }] });
  const first = caught("1", 16, "2026-12-21T21:21:00Z"), now = "2026-12-21T21:25:13Z";
  const p = pushDecision(null, first, cfg, { now, pushLog: [], events: [first] });
  const pushLog = [pushLogEntry(first, p, now, cfg)];
  const decide = (e, at) => pushDecision(null, e, cfg, { now: at, pushLog, events: [e] });
  assert.equal(newsKey(first, cfg), newsKey(caught("2", 16, "2026-12-23T16:34:10Z", 1), cfg), "the round is not part of a landing's news");
  assert.equal(decide(caught("2", 16, "2027-01-10T16:34:10Z", 1), "2027-01-10T16:40:15Z"), null, "weeks later, still old news");
  assert.ok(decide(caught("3", 18, "2027-01-10T16:34:10Z", 1), "2027-01-10T16:40:15Z"), "its catch on another flight pushes");
});
