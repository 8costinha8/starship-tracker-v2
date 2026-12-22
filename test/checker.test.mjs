// The checker end to end with fake X / xAI / Launch Library / news APIs and a temp data folder. No network, no git.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { runChecker } from "../src/checker/run.mjs";
import { normalise, buildQuery, buildQueries, fetchPosts } from "../src/checker/x.mjs";
import { noteRepost, newCounters, countReposts } from "../src/checker/usage.mjs";

const cfg = loadConfig();
const useful = JSON.parse(readFileSync(new URL("../tests/fixtures/x-filter-useful.json", import.meta.url), "utf8"));
const ALLOWED = ["https://api.x.com/", "https://api.x.ai/", "https://ll.thespacedevs.com/", "https://api.spaceflightnewsapi.net/"];

function world() {
  const w = { tweets: [], users: { 1: "NASASpaceflight", 2: "LabPadre", 3: "SpaceX" }, ai: [], aiStatus: 200, calls: [], ll2: [{ name: "Starship | Flight 16", net: "2026-12-20T00:00:00Z", net_precision: { name: "Day" }, status: { abbrev: "TBD" } }] };
  w.fetch = async (url, opts = {}) => {
    url = String(url); w.calls.push(url);
    assert.ok(ALLOWED.some((a) => url.startsWith(a)), "unexpected host: " + url);
    const reply = (body, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(body), json: async () => body });
    if (url.startsWith("https://api.x.com/2/tweets/search/recent")) {
      const u = new URL(url), since = u.searchParams.get("since_id");
      const from = [...u.searchParams.get("query").matchAll(/from:(\w+)/g)].map((m) => m[1]); // like X: only the listed accounts
      const data = w.tweets.filter((t) => !since || BigInt(t.id) > BigInt(since)).filter((t) => !w.users[t.author_id] || from.includes(w.users[t.author_id])).sort((a, b) => (BigInt(b.id) > BigInt(a.id) ? 1 : -1));
      return reply(data.length ? { data, includes: { users: Object.entries(w.users).map(([id, username]) => ({ id, username })), media: [{ media_key: "m1", type: "photo", url: "https://pbs.twimg.com/m1.jpg", width: 1600, height: 900 }] }, meta: { newest_id: data[0].id, result_count: data.length } } : { meta: { result_count: 0 } });
    }
    if (url.startsWith("https://api.x.ai/")) {
      if (w.aiStatus !== 200) return reply({ error: "Your team has used all available credits" }, w.aiStatus);
      const body = JSON.parse(opts.body);
      assert.equal(body.model, "grok-4.3"); assert.equal(body.text.format.strict, true); assert.equal(body.store, false);
      const next = w.ai.shift(), answer = Array.isArray(next) || next === undefined ? { drafts: next || [] } : next;
      return reply({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(answer) }] }], usage: { input_tokens: 1000, output_tokens: 200, output_tokens_details: { reasoning_tokens: 150 } } });
    }
    if (url.startsWith("https://ll.thespacedevs.com/")) return reply({ results: w.ll2 });
    return reply({ results: [] });
  };
  return w;
}
const D = { photoOfThis: true, vehicle: null, vehicleKind: null, place: null, from: null, atPrecision: "minute", flight: null, engines: null, allEngines: null, fullDuration: null, result: null, forStep: null, forVehicle: null, reason: null, what: null, notable: null, net: null, official: null, state: null, phase: null };
const tw = (id, author, text, at, media = false) => ({ id, author_id: author, text, created_at: at, ...(media ? { attachments: { media_keys: ["m1"] } } : {}) });

function setup() {
  const dir = mkdtempSync(join(tmpdir(), "chk-"));
  mkdirSync(join(dir, "data", "data"), { recursive: true });
  for (const [f, v] of Object.entries({ "events.json": { events: [] }, "state.json": { droppedCheckDay: "2026-12-14" }, "pushes.json": { pushes: [] }, "review.json": {} })) writeFileSync(join(dir, "data", "data", f), JSON.stringify(v));
  const commits = [];
  const opts = { cfg, dataDir: join(dir, "data"), cacheDir: join(dir, "cache"), env: { X_BEARER_TOKEN: "x", XAI_API_KEY: "k" }, mode: "run", commit: async (msg) => { commits.push(msg); return true; }, log: () => {} };
  const read = (f) => JSON.parse(readFileSync(join(dir, "data", "data", f), "utf8"));
  return { dir, commits, opts, read };
}

test("x: reposts are off, filtered accounts get their own keyword search with the fleet's ids, every query under 512 characters", () => {
  const q = buildQuery(cfg);
  assert.match(q, /from:SpaceX/); assert.match(q, /-is:retweet/); // reposts off (18 Dec)
  assert.doesNotMatch(q, /from:elonmusk|from:Blobifie/);
  const all = buildQueries(cfg, ["B23", "S43", "B24", "S44"]);
  assert.deepEqual(all.map((x) => x.key), ["all", "elonmusk", "Blobifie"]);
  for (const x of all) assert.ok(x.query.length < 512, x.key + " is " + x.query.length);
  assert.match(all[1].query, /^from:elonmusk -is:retweet \(starship OR "super heavy" OR /); assert.match(all[2].query, / OR b23 OR s43 OR b24 OR s44\)$/);
});

test("x: the filtered searches still catch every stored useful post from those accounts", () => {
  const F = cfg.raw.sources.x.filteredSearches.accounts, ids = ["b23", "b24", "s43", "s44"];
  const toks = (t) => " " + (t.toLowerCase().match(/[a-z0-9]+/g) || []).join(" ") + " "; // X keyword matching: whole words, any case
  const missed = useful.posts.filter((p) => ![...F[p.handle], ...ids].some((w) => toks(p.text).includes(toks(w))));
  assert.deepEqual(missed.map((p) => p.url), []);
  assert.ok(useful.posts.length >= 40);
});

test("x: each search keeps its own since_id", async () => {
  const seen = [];
  const fetch = async (url) => { const u = new URL(url); seen.push([u.searchParams.get("query").split(" ")[0], u.searchParams.get("since_id")]);
    const id = { "(from:SpaceX": "300", "from:elonmusk": "200", "from:Blobifie": "250" }[u.searchParams.get("query").split(" ")[0]];
    return { ok: true, status: 200, text: async () => JSON.stringify({ meta: { newest_id: id, result_count: 0 } }) }; };
  const r = await fetchPosts({ cfg, token: "t", sinceId: "100", sinceIds: { elonmusk: "150" }, fetch });
  assert.deepEqual(seen, [["(from:SpaceX", "100"], ["from:elonmusk", "150"], ["from:Blobifie", "100"]]);
  assert.deepEqual(r.newestIds, { all: "300", elonmusk: "200", Blobifie: "250" }); assert.equal(r.newestId, "300"); assert.equal(r.calls, 3);
});

test("x: normalise keeps self-replies, long text, media and quoted credit", () => {
  const posts = normalise({ data: [{ id: "9", author_id: "1", text: "short", note_tweet: { text: "the long text" }, created_at: "2026-12-14T10:00:00Z", attachments: { media_keys: ["m1"] }, referenced_tweets: [{ type: "quoted", id: "8" }] }], includes: { users: [{ id: "1", username: "NASASpaceflight" }, { id: "2", username: "RGVaerialphotos" }], media: [{ media_key: "m1", type: "photo", url: "https://pbs.twimg.com/m1.jpg", width: 10, height: 5 }], tweets: [{ id: "8", author_id: "2" }] } });
  assert.equal(posts[0].text, "the long text"); assert.equal(posts[0].handle, "NASASpaceflight");
  assert.equal(posts[0].url, "https://x.com/NASASpaceflight/status/9"); assert.equal(posts[0].media[0].url, "https://pbs.twimg.com/m1.jpg");
  assert.deepEqual(posts[0].quoted, { handle: "RGVaerialphotos", url: "https://x.com/RGVaerialphotos/status/8" });
});

test("x: a repost by a listed account is news: the original's full text and photos, credited and linked to the original poster", () => {
  const posts = normalise({ data: [{ id: "20", author_id: "1", text: "RT @_MaxQ_: At long last...", created_at: "2026-12-13T10:00:00Z", referenced_tweets: [{ type: "retweeted", id: "19" }] }], includes: { users: [{ id: "1", username: "NASASpaceflight" }, { id: "3", username: "_MaxQ_" }], media: [{ media_key: "m2", type: "photo", url: "https://pbs.twimg.com/m2.jpg", width: 10, height: 5 }], tweets: [{ id: "19", author_id: "3", text: "At long last...", note_tweet: { text: "At long last... Super Heavy Booster 24 is en route to KSC's Gigabay." }, attachments: { media_keys: ["m2"] } }] } });
  assert.equal(posts[0].handle, "NASASpaceflight");
  assert.equal(posts[0].text, "At long last... Super Heavy Booster 24 is en route to KSC's Gigabay.");
  assert.equal(posts[0].media[0].url, "https://pbs.twimg.com/m2.jpg");
  assert.deepEqual(posts[0].quoted, { handle: "_MaxQ_", url: "https://x.com/_MaxQ_/status/19" });
});

test("x: a quote or a reply to someone else carries the original's words with it", () => {
  const posts = normalise({ data: [
    { id: "30", author_id: "1", text: "Now hidden away in the Gigabay", created_at: "2026-12-13T20:00:00Z", referenced_tweets: [{ type: "quoted", id: "29" }] },
    { id: "31", author_id: "1", text: "Yes, it went in this afternoon", created_at: "2026-12-13T21:00:00Z", in_reply_to_user_id: "4", referenced_tweets: [{ type: "replied_to", id: "28" }] },
  ], includes: { users: [{ id: "1", username: "NASASpaceflight" }, { id: "2", username: "SpaceX" }, { id: "4", username: "fan" }], tweets: [{ id: "29", author_id: "2", text: "Super Heavy has arrived at Kennedy Space Center" }, { id: "28", author_id: "4", text: "Is Booster 24 in the Gigabay yet?" }] } });
  assert.match(posts[0].text, /Now hidden away in the Gigabay/); assert.match(posts[0].text, /Super Heavy has arrived at Kennedy Space Center/);
  assert.match(posts[1].text, /Yes, it went in this afternoon/); assert.match(posts[1].text, /Is Booster 24 in the Gigabay yet\?/);
  assert.equal(posts[1].replyContext, true);
});

test("usage: reposts read are counted, and each repost records whether it brought the news first (Thursday review)", () => {
  const u = {}, now = "2026-12-14T20:00:00Z";
  const rp = { id: "20", url: "https://x.com/efraser77/status/20", createdAt: "2026-12-13T10:00:00Z", reposted: true, quoted: { handle: "_MaxQ_", url: "https://x.com/_MaxQ_/status/19" } };
  noteRepost(u, rp, { id: "ev1", sources: [{ url: rp.url, postedAt: rp.createdAt }, { url: "https://x.com/NASASpaceflight/status/30", postedAt: "2026-12-13T11:00:00Z" }] }, now, cfg);
  const rp2 = { ...rp, id: "21", url: "https://x.com/Blobifie/status/21", createdAt: "2026-12-13T12:00:00Z" };
  noteRepost(u, rp2, { id: "ev1", sources: [{ url: "https://x.com/NASASpaceflight/status/30", postedAt: "2026-12-13T11:00:00Z" }, { url: rp2.url, postedAt: rp2.createdAt }] }, now, cfg);
  noteRepost(u, { ...rp, id: "22", url: "https://x.com/Blobifie/status/22" }, null, now, cfg);
  noteRepost(u, rp, { id: "ev1", sources: [{ url: rp.url, postedAt: rp.createdAt }] }, now, cfg); // the same repost again (backfill): one row
  assert.deepEqual(u.reposts.items.map((i) => [i.post.split("/").pop(), i.event, i.first]), [["20", "ev1", true], ["21", "ev1", false], ["22", null, false]]);
  const c = newCounters("run", now);
  countReposts(c, [{ reposted: true }, {}, { reposted: true }]);
  assert.equal(c.xRepostReads, 2);
});

test("checker: first run seeds Flights 16/17, merges posts, records no pushes, logs usage, commits once", async () => {
  const w = world(), s = setup();
  w.tweets.push(tw("100", "1", "Ship 43 completes a six-engine static fire at Massey's", "2026-12-14T09:00:00Z", true), tw("101", "2", "Good morning from the beach", "2026-12-14T09:05:00Z"));
  w.ai.push([{ ...D, post: "100", vehicle: "S43", vehicleKind: "ship", type: "static_fire", status: "done", place: "masseys", at: "2026-12-14T08:50:00Z", engines: 6, allEngines: true }]);
  const r = await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-14T10:00:00Z" });
  assert.equal(r.ran, true);
  const ev = s.read("events.json").events;
  assert.deepEqual(ev.filter((e) => e.type === "assignment").map((e) => e.vehicle + ">" + e.detail.flight + (e.detail.seeded ? "s" : "")).sort(), ["B23>16s", "B24>17s", "S43>16s", "S44>17s"]);
  const sf = ev.find((e) => e.type === "static_fire");
  assert.equal(sf.vehicle, "S43"); assert.equal(sf.detail.engines, 6); assert.equal(sf.photo.url, "https://pbs.twimg.com/m1.jpg");
  assert.equal(s.read("pushes.json").pushes.length, 0, "first run is seeding");
  const st = s.read("state.json");
  assert.equal(st.sinceId, "101"); assert.equal(st.dropped.length, 1); assert.equal(st.health.failuresInRow, 0);
  assert.equal(st.ll2.launches[0].flight, 16);
  const u = s.read("usage.json");
  assert.equal(u.runs.length, 1);
  assert.deepEqual([u.runs[0].xCalls, u.runs[0].xPosts, u.runs[0].aiCalls, u.runs[0].inputTokens, u.runs[0].outputTokens, u.runs[0].reasoningTokens], [3, 2, 1, 1000, 200, 150]); // 3 searches: all + 2 filtered
  assert.equal(u.days["2026-12-14"].runs, 1);
  assert.equal(s.commits.length, 1);
  assert.ok(existsSync(join(s.opts.dataDir, "data", "ai-log.json")));
});

test("checker: quiet run makes no commit, 5-min tick on the 15-min cadence is skipped, usage flushes within the hour", async () => {
  const w = world(), s = setup();
  w.tweets.push(tw("100", "1", "Ship 43 static fire", "2026-12-14T09:00:00Z"));
  w.ai.push([]);
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-14T10:00:00Z" });
  assert.equal(s.commits.length, 1);
  const skip = await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-14T10:05:00Z" });
  assert.equal(skip.ran, false);
  const n = w.calls.length;
  const quiet = await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-14T10:15:00Z" });
  assert.equal(quiet.ran, true); assert.equal(s.commits.length, 1, "quiet run: no commit");
  assert.ok(w.calls.slice(n).every((u) => !u.startsWith("https://api.x.ai/")), "quiet run: no Grok call");
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-14T10:30:00Z" });
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-14T10:45:00Z" });
  assert.equal(s.commits.length, 1);
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-14T11:16:00Z" });
  assert.equal(s.commits.length, 2, "usage flushed once the oldest pending run is an hour old");
  assert.equal(s.read("usage.json").runs.length, 5);
});

test("checker: pushes are recorded with rev (a moved date is news again) and never sent", async () => {
  const w = world(), s = setup();
  w.tweets.push(tw("100", "1", "Ship 43 static fire", "2026-12-14T09:00:00Z")); w.ai.push([]);
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-14T10:00:00Z" });
  w.tweets.push(tw("200", "3", "Targeting 20 December for Flight 16", "2026-12-14T10:10:00Z"));
  w.ai.push([{ ...D, post: "200", type: "launch_date", status: "done", flight: 16, at: "2026-12-14T10:10:00Z", atPrecision: "day", net: "2026-12-20", official: true }]);
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-14T10:15:00Z" });
  w.tweets.push(tw("300", "3", "Now targeting 21 December for Flight 16", "2026-12-14T10:25:00Z"));
  w.ai.push([{ ...D, post: "300", type: "launch_date", status: "done", flight: 16, at: "2026-12-14T10:25:00Z", atPrecision: "day", net: "2026-12-21", official: true }]);
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-14T10:30:00Z" });
  const p = s.read("pushes.json").pushes;
  assert.deepEqual(p.map((x) => [x.rev, x.status, x.sent]), [[0, "done", false], [1, "done", false]]);
  assert.ok(p.every((x) => x.level && x.title && x.body && x.eventId));
});

test("live flight: Launch Library's liftoff pushes once even when the AI is down; a result needs two core trackers", async () => {
  const w = world(), s = setup();
  w.ll2 = [{ name: "Starship | Flight 16", net: "2026-12-20T21:00:00Z", net_precision: { name: "Minute" }, status: { abbrev: "Go" } }];
  w.tweets.push(tw("100", "1", "Flight 16 vehicles at the pad", "2026-12-20T19:00:00Z")); w.ai.push([]);
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-20T20:00:00Z" }); // first run seeds
  w.ll2[0].status.abbrev = "In Flight"; w.aiStatus = 402;
  w.tweets.push(tw("200", "3", "Liftoff of Starship!", "2026-12-20T21:00:30Z"));
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-20T21:03:00Z" });
  let p = s.read("pushes.json").pushes;
  assert.deepEqual(p.map((x) => x.body), ["Liftoff! Flight 16 is on its way"], "liftoff from Launch Library, the AI being down does not stop it");
  w.aiStatus = 200;
  w.tweets.push(tw("300", "1", "Booster 23 caught by the tower!", "2026-12-20T21:07:00Z"));
  w.ai.push([{ ...D, post: "200", vehicle: "B23", type: "launch", status: "happening", flight: 16, at: "2026-12-20T21:00:30Z" }, { ...D, post: "300", vehicle: "B23", type: "landing", status: "done", flight: 16, at: "2026-12-20T21:07:00Z", result: "caught" }]);
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-20T21:08:00Z" });
  assert.equal(s.read("pushes.json").pushes.length, 1, "no second liftoff, and one tracker alone is not enough for a result");
  w.tweets.push(tw("400", "2", "B23 CAUGHT", "2026-12-20T21:07:30Z"));
  w.ai.push([{ ...D, post: "400", vehicle: "B23", type: "landing", status: "done", flight: 16, at: "2026-12-20T21:07:30Z", result: "caught" }]);
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-20T21:13:00Z" });
  p = s.read("pushes.json").pushes;
  assert.deepEqual(p.map((x) => x.body), ["Liftoff! Flight 16 is on its way", "Booster 23: Caught by the tower"]);
});

test("checker: a credit error stops the run, keeps since_id, counts a failure", async () => {
  const w = world(), s = setup();
  w.tweets.push(tw("100", "1", "Ship 43 static fire", "2026-12-14T09:00:00Z")); w.ai.push([]);
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-14T10:00:00Z" });
  w.tweets.push(tw("200", "1", "Booster 23 static fire", "2026-12-14T10:10:00Z")); w.aiStatus = 402;
  const r = await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-14T10:15:00Z" });
  assert.equal(r.ok, false);
  const st = s.read("state.json");
  assert.equal(st.sinceId, "100", "posts are read again next run"); assert.equal(st.health.failuresInRow, 1);
  assert.match(st.health.lastError, /credits/);
  assert.equal(s.commits.length, 2);
});

test("checker: the daily dropped-posts check runs once after 08:30 UK and fills review.filterSuggestions", async () => {
  const w = world(), s = setup();
  w.tweets.push(tw("100", "2", "Big arms are swinging around up there this morning", "2026-12-14T09:00:00Z"));
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-14T10:00:00Z" });
  assert.equal(s.read("state.json").dropped.length, 1);
  const n = w.calls.length;
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-15T08:15:00Z" });
  assert.equal(w.calls.slice(n).filter((u) => u.startsWith("https://api.x.ai/")).length, 0, "not before 08:30 UK");
  w.ai.push({ relevant: ["100"], words: [{ word: "big arms", why: "the tower arms" }] });
  w.ai.push([{ ...D, post: "100", type: "pad_work", status: "happening", place: "pad_2", at: "2026-12-14T09:00:00Z", what: "tower arms moving" }]);
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-15T08:31:00Z" });
  const st = s.read("state.json"), rv = s.read("review.json");
  assert.equal(st.dropped.length, 0); assert.equal(st.droppedCheckDay, "2026-12-15");
  assert.equal(rv.filterSuggestions[0].word, "big arms");
  assert.ok(s.read("events.json").events.some((e) => e.type === "pad_work"));
});

test("backfill: v1 review-sources X posts from listed accounts only, oldest first, handles cleaned", async () => {
  const { backfillPostsFrom } = await import("../src/checker/backfill.mjs");
  const posts = backfillPostsFrom({ sources: [
    { kind: "x_post", handle_or_outlet: "@elonmusk", url: "https://x.com/elonmusk/status/3", text: "Starship soon", published_utc: "2026-12-02T00:00:00Z" },
    { kind: "x_post", handle_or_outlet: "NASASpaceflight", url: "https://x.com/NASASpaceflight/status/2", text: "S43 rolls", published_utc: "2026-12-01T00:00:00Z" },
    { kind: "x_post", handle_or_outlet: "ENNEPS", url: "https://x.com/ENNEPS/status/1", text: "not listed", published_utc: "2026-11-01T00:00:00Z" },
    { kind: "article", handle_or_outlet: "NASASpaceflight", url: "https://nasaspaceflight.com/a", text: "article", published_utc: "2026-11-01T00:00:00Z" },
  ] }, cfg);
  assert.deepEqual(posts.map((p) => p.handle + ":" + p.id), ["NASASpaceflight:2", "elonmusk:3"]);
});

test("backfill: seeds, merges with seeding on, and the first live run starts after the newest backfilled post", async () => {
  const w = world(), s = setup();
  const src = { sources: [{ kind: "x_post", handle_or_outlet: "NASASpaceflight", url: "https://x.com/NASASpaceflight/status/500", text: "Booster 23 rolls to Pad 2", published_utc: "2026-12-08T10:00:00Z" }] };
  const f0 = w.fetch;
  const fetch = async (url, o) => (String(url).startsWith("https://raw.githubusercontent.com/") ? { ok: true, status: 200, json: async () => src } : f0(url, o));
  w.ai.push([{ ...D, post: "500", vehicle: "B23", vehicleKind: "booster", type: "to_pad", status: "done", place: "pad_2", at: "2026-12-08T10:00:00Z" }]);
  const r = await runChecker({ ...s.opts, fetch, mode: "backfill", now: "2026-12-14T10:00:00Z" });
  assert.equal(r.ok, true); assert.equal(r.seeding, true);
  assert.ok(s.read("events.json").events.some((e) => e.type === "to_pad" && e.vehicle === "B23"));
  assert.equal(s.read("pushes.json").pushes.length, 0);
  assert.equal(s.read("state.json").sinceId, "500");
  assert.equal(s.commits[0].startsWith("backfill"), true);
});

test("safety: the checker only ever asks for admin phones (Phase 5, public pushes off)", () => {
  const dir = join(import.meta.dirname, "..", "src", "checker");
  for (const f of readdirSync(dir)) for (const m of readFileSync(join(dir, f), "utf8").matchAll(/tokensFor\(([^,]+),/g)) if (!m[1].startsWith("role")) assert.equal(m[1], '"admin"', f);
});

test("backfill: roundup post adds no event, Gigabay in Florida is mapped, and a re-run rebuilds instead of doubling", async () => {
  const w = world(), s = setup();
  const post = (h, id, text, at) => ({ kind: "x_post", handle_or_outlet: h, url: "https://x.com/" + h + "/status/" + id, text, published_utc: at });
  const src = { sources: [
    post("NASASpaceflight", "11", "Ship 43 completes a six-engine static fire at Massey's", "2026-12-05T16:15:00Z"),
    post("TrackingTheSB", "12", "Starbase This Week (2026-12-06) | Ship 43 completed a six-engine static fire.", "2026-12-06T21:00:00Z"),
    post("NASASpaceflight", "13", "Welcome to Florida, Booster 24.", "2026-12-12T15:28:00Z"),
    post("NASASpaceflight", "14", "Booster 24 is rolling to Gigabay", "2026-12-13T10:09:00Z"),
  ] };
  const f0 = w.fetch;
  const fetch = async (url, o) => (String(url).startsWith("https://raw.githubusercontent.com/") ? { ok: true, status: 200, json: async () => src } : f0(url, o));
  const answer = () => [
    { ...D, post: "11", vehicle: "S43", vehicleKind: "ship", type: "static_fire", status: "done", place: "masseys", at: "2026-12-05T16:15:00Z", engines: 6 },
    { ...D, post: "12", vehicle: "S43", vehicleKind: "ship", type: "static_fire", status: "done", place: "masseys", at: "2026-12-06T21:00:00Z", engines: 6 },
    { ...D, post: "13", vehicle: "B24", vehicleKind: "booster", type: "move", status: "done", place: "port_canaveral", at: "2026-12-12T15:28:00Z" },
    { ...D, post: "14", vehicle: "B24", vehicleKind: "booster", type: "move", status: "happening", place: "gigabay", at: "2026-12-13T10:09:00Z" },
  ];
  w.ai.push(answer());
  await runChecker({ ...s.opts, fetch, mode: "backfill", now: "2026-12-14T10:00:00Z" });
  let ev = s.read("events.json").events;
  assert.equal(ev.filter((e) => e.type === "static_fire").length, 1, "the roundup adds no second static fire");
  const sf = ev.find((e) => e.type === "static_fire");
  assert.equal(sf.at, "2026-12-05T16:15:00Z"); assert.equal(sf.sources.length, 2);
  assert.equal(ev.find((e) => e.type === "move" && e.status === "happening").place, "gigabay_florida");
  // a stray event from an older run is gone after the re-run; seeds stay
  const polluted = ev.map((e) => (e.id === "seed-b24" ? { ...e, place: "lc39a", sources: [{ url: "https://x.com/a/status/9" }] } : e));
  const dirty = { events: [...polluted, { id: "junk", vehicle: "S43", type: "static_fire", status: "done", place: "masseys", at: "2026-12-06T21:00:00Z", detail: { engines: 6 }, sources: [], certainty: "reported", createdAt: "2026-12-14T09:00:00Z" }, { id: "live", vehicle: "B23", type: "cryo", status: "done", place: "masseys", at: "2026-12-14T10:30:00Z", detail: {}, sources: [], certainty: "reported", createdAt: "2026-12-14T10:30:00Z" }] };
  writeFileSync(join(s.opts.dataDir, "data", "events.json"), JSON.stringify(dirty));
  w.ai.push(answer());
  await runChecker({ ...s.opts, fetch, mode: "backfill", now: "2026-12-14T11:00:00Z" });
  ev = s.read("events.json").events;
  assert.equal(ev.some((e) => e.id === "junk"), false);
  assert.equal(ev.some((e) => e.id === "live"), false, "a rebuild keeps nothing but what posts say (live posts come back through data/posts.json)");
  assert.equal(ev.filter((e) => e.type === "static_fire").length, 1);
  assert.equal(ev.filter((e) => e.type === "assignment").length, 4);
  assert.equal(ev.find((e) => e.id === "seed-b24").place, null, "seeds are rebuilt fresh");
  assert.equal(ev.find((e) => e.id === "seed-b24").sources.length, 0);
});

test("backfill: a roundup about an event nothing else recorded is listed for review, not created", async () => {
  const w = world(), s = setup();
  const src = { sources: [{ kind: "x_post", handle_or_outlet: "TrackingTheSB", url: "https://x.com/TrackingTheSB/status/21", text: "Weekly roundup: Booster 23 completed its cryo test.", published_utc: "2026-12-06T21:00:00Z" }] };
  const f0 = w.fetch;
  const fetch = async (url, o) => (String(url).startsWith("https://raw.githubusercontent.com/") ? { ok: true, status: 200, json: async () => src } : f0(url, o));
  w.ai.push([{ ...D, post: "21", vehicle: "B23", vehicleKind: "booster", type: "cryo", status: "done", at: "2026-12-06T21:00:00Z" }]);
  await runChecker({ ...s.opts, fetch, mode: "backfill", now: "2026-12-14T10:00:00Z" });
  assert.equal(s.read("events.json").events.filter((e) => e.type === "cryo").length, 0);
  assert.match(s.read("review.json").rejected[0].reason, /roundup/);
});

test("backfill: a rebuild never loses live-found posts (data/posts.json, then X since live checking began)", async () => {
  const w = world(), s = setup();
  w.users[4] = "LabPadre";
  w.tweets.push(tw("600", "4", "Airspace notice: Starbase, 21 Dec, launch window", "2026-12-14T15:05:00Z"));
  const air = { ...D, post: "600", type: "airspace_notice", status: "planned", at: "2026-12-14T15:05:00Z" };
  w.ai.push([air]);
  await runChecker({ ...s.opts, fetch: w.fetch, force: true, now: "2026-12-14T15:15:00Z" });
  assert.equal(s.read("posts.json").posts.map((p) => p.id).join(), "600", "the live run keeps what it read");
  assert.equal(s.read("state.json").liveSince, "2026-12-14T15:15:00Z");
  const src = { sources: [{ kind: "x_post", handle_or_outlet: "NASASpaceflight", url: "https://x.com/NASASpaceflight/status/11", text: "Ship 43 completes a six-engine static fire at Massey's", published_utc: "2026-12-05T16:15:00Z" }] };
  const f0 = w.fetch;
  const fetch = async (url, o) => (String(url).startsWith("https://raw.githubusercontent.com/") ? { ok: true, status: 200, json: async () => src } : f0(url, o));
  const both = () => [{ ...D, post: "11", vehicle: "S43", vehicleKind: "ship", type: "static_fire", status: "done", place: "masseys", at: "2026-12-05T16:15:00Z", engines: 6 }, air];
  // 1) posts.json lost (older data): X since live checking began brings the post back
  writeFileSync(join(s.opts.dataDir, "data", "posts.json"), JSON.stringify({ posts: [] }));
  w.ai.push(both());
  await runChecker({ ...s.opts, fetch, mode: "backfill", now: "2026-12-14T16:00:00Z" });
  assert.equal(s.read("events.json").events.filter((e) => e.type === "airspace_notice").length, 1, "recovered from X");
  assert.ok(w.calls.some((u) => u.includes("search/recent") && u.includes("start_time=")), "the rebuild asks X only from live checking on");
  // 2) X has nothing (older than 7 days): data/posts.json brings it back
  w.tweets = [];
  w.ai.push(both());
  await runChecker({ ...s.opts, fetch, mode: "backfill", now: "2026-12-14T17:00:00Z" });
  assert.equal(s.read("events.json").events.filter((e) => e.type === "airspace_notice").length, 1, "recovered from posts.json");
});

test("backfill: with no committing live run yet, the rebuild finds when live checking began itself and keeps the 21 Dec LabPadre airspace notice", async () => {
  const w = world(), s = setup();
  w.users[4] = "LabPadre";
  // live runs happened (usage rows) but none committed: state has no liveSince and posts.json is empty
  writeFileSync(join(s.opts.dataDir, "data", "usage.json"), JSON.stringify({ runs: [{ at: "2026-12-14T14:00:00Z", mode: "backfill" }, { at: "2026-12-14T14:17:00Z", mode: "run" }], days: {} }));
  w.tweets.push(tw("2132492968732791176", "4", "✈️ New airspace closure for Starship Flight 16: Monday, December 21st 2026, launch window", "2026-12-14T14:40:00Z"));
  const src = { sources: [] }, f0 = w.fetch;
  const fetch = async (url, o) => (String(url).startsWith("https://raw.githubusercontent.com/") ? { ok: true, status: 200, json: async () => src } : f0(url, o));
  w.ai.push([{ ...D, post: "2132492968732791176", type: "airspace_notice", status: "planned", flight: 16, forStep: "launch", at: "2026-12-14T14:40:00Z" }]);
  await runChecker({ ...s.opts, fetch, mode: "backfill", now: "2026-12-14T16:13:00Z" });
  assert.equal(s.read("state.json").liveSince, "2026-12-14T14:17:00Z", "live checking began at the first live run");
  assert.ok(w.calls.some((u) => u.includes("search/recent") && u.includes("start_time=2026-12-14T13%3A17")), "X is asked from an hour before that");
  const air = s.read("events.json").events.filter((e) => e.type === "airspace_notice");
  assert.equal(air.length, 1); assert.equal(air[0].sources[0].url, "https://x.com/LabPadre/status/2132492968732791176");
  assert.equal(s.read("posts.json").posts.map((p) => p.id).join(), "2132492968732791176", "the rebuild keeps the live-found post");
});

test("archive: a launched Flight 16 gets its past-card Road built from the record, written once to flights-auto.json", async () => {
  const { archiveFlown } = await import("../src/checker/archive.mjs");
  const a = (v, f) => ({ id: "a-" + v, vehicle: v, vehicleKind: v[0] === "B" ? "booster" : "ship", type: "assignment", status: "done", place: null, at: "2026-10-01T00:00:00Z", flight: f, detail: { flight: f }, sources: [], certainty: "confirmed" });
  const d = { events: [a("B23", 16), a("S43", 16), a("B24", 17),
    { id: "sf", vehicle: "B23", vehicleKind: "booster", type: "static_fire", status: "done", place: "pad_2", at: "2026-12-11T21:27:00Z", flight: 16, detail: { engines: 33 }, sources: [], certainty: "confirmed" },
    { id: "l16", vehicle: null, type: "launch", status: "done", place: "pad_2", at: "2026-12-20T12:30:00Z", flight: 16, detail: {}, sources: [], certainty: "confirmed" }],
    archive: {}, flightsAuto: { flights: [{ flight: 15, launchedAt: "2026-11-15T00:00:00Z", vehicles: [], road: null }] } };
  d.events.push(landing("B23", "2026-12-20T12:37:00Z"), landing("S43", "2026-12-21T10:00:00Z"));
  assert.deepEqual(archiveFlown(d, cfg, "2026-12-21T12:30:00Z"), [16]);
  const f16 = d.flightsAuto.flights.find((f) => f.flight === 16);
  assert.deepEqual(f16.road.boxes.find((b) => b.milestone === "static"), { milestone: "static", vehicle: "Booster 23", lines: ["33-engine static fire", "Completed 11 Dec"] });
  assert.equal(d.flightsAuto.flights.find((f) => f.flight === 15).road, null, "Flights 14 and 15 keep their copied road");
  assert.ok(d.events.every((e) => e.flight !== 16), "Flight 16's events moved to the archive");
  assert.deepEqual(archiveFlown(d, cfg, "2026-12-21T13:00:00Z"), [], "written once");
});

const landing = (v, at, flight = 16) => ({ id: "land-" + v, vehicle: v, vehicleKind: v[0] === "B" ? "booster" : "ship", type: "landing", status: "done", place: null, at, flight, detail: {}, sources: [], certainty: "confirmed" });

test("archive: a flight stays live until the booster and the ship both have a result, then archiveAfterHours more", async () => {
  const { archiveFlown } = await import("../src/checker/archive.mjs");
  const launch = { id: "l16", vehicle: null, type: "launch", status: "done", place: "pad_2", at: "2026-12-20T21:00:00Z", flight: 16, detail: {}, sources: [], certainty: "confirmed" };
  const d = { events: [launch, landing("B23", "2026-12-20T21:07:00Z")], archive: {}, flightsAuto: { flights: [] } };
  assert.deepEqual(archiveFlown(d, cfg, "2026-12-21T12:00:00Z"), [], "booster home, ship still in space: not archived");
  assert.ok(d.events.includes(launch), "the launch stays on record, so the ship's result is still accepted");
  d.events.push(landing("S43", "2026-12-21T19:32:00Z"));
  assert.deepEqual(archiveFlown(d, cfg, "2026-12-21T20:00:00Z"), [], "caught 28 min ago: still inside the correction window");
  assert.deepEqual(archiveFlown(d, cfg, "2026-12-21T21:32:00Z"), [16], "archived archiveAfterHours after the mission ends");
});

test("archive: a flight with a missing result is archived untilHomeMaxHours after liftoff", async () => {
  const { archiveFlown } = await import("../src/checker/archive.mjs");
  const launch = { id: "l16", vehicle: null, type: "launch", status: "done", place: "pad_2", at: "2026-12-20T21:00:00Z", flight: 16, detail: {}, sources: [], certainty: "confirmed" };
  const d = { events: [launch, landing("B23", "2026-12-20T21:07:00Z")], archive: {}, flightsAuto: { flights: [] } };
  assert.deepEqual(archiveFlown(d, cfg, "2026-12-22T20:59:00Z"), []);
  assert.deepEqual(archiveFlown(d, cfg, "2026-12-22T21:00:00Z"), [16]);
});

// b42: stored AI answers. Once a post is read, its answer is kept and reused; history never shifts on its own.
function stableWorld(answers) {
  const w = world(), src = { sources: [
    { kind: "x_post", handle_or_outlet: "NASASpaceflight", url: "https://x.com/NASASpaceflight/status/11", text: "Ship 43 completes a six-engine static fire at Massey's", published_utc: "2026-12-05T16:15:00Z" },
    { kind: "x_post", handle_or_outlet: "NASASpaceflight", url: "https://x.com/NASASpaceflight/status/14", text: "Booster 24 is rolling to Gigabay", published_utc: "2026-12-13T10:09:00Z" },
  ] };
  const f0 = w.fetch;
  const fetch = async (url, o) => (String(url).startsWith("https://raw.githubusercontent.com/") ? { ok: true, status: 200, json: async () => src } : f0(url, o));
  w.answers = answers;
  return { w, fetch };
}
const A1 = () => [
  { ...D, post: "11", vehicle: "S43", vehicleKind: "ship", type: "static_fire", status: "done", place: "masseys", at: "2026-12-05T16:15:00Z", engines: 6 },
  { ...D, post: "14", vehicle: "B24", vehicleKind: "booster", type: "move", status: "done", place: "gigabay", at: "2026-12-13T10:09:00Z" },
];
const A2 = () => [ // a different reading of the same posts
  { ...D, post: "11", vehicle: "S43", vehicleKind: "ship", type: "static_fire", status: "done", place: "masseys", at: "2026-12-05T16:15:00Z", engines: 3 },
  { ...D, post: "14", vehicle: "B23", vehicleKind: "booster", type: "move", status: "done", place: "ksc", at: "2026-12-13T10:09:00Z" },
];
const aiCalls = (w) => w.calls.filter((u) => u.startsWith("https://api.x.ai/")).length;

test("b42 refresh twice: a backfill run twice gives byte-identical data", async () => {
  const { w, fetch } = stableWorld(), s = setup();
  w.ai.push(A1());
  await runChecker({ ...s.opts, fetch, mode: "backfill", now: "2026-12-14T10:00:00Z" });
  const snap = () => ["events.json", "review.json", "pushes.json", "ai-answers.json"].map((f) => { try { return readFileSync(join(s.opts.dataDir, "data", f), "utf8"); } catch { return "missing " + f; } }).join("\n");
  const first = snap();
  w.ai.push(A2());
  await runChecker({ ...s.opts, fetch, mode: "backfill", now: "2026-12-14T13:00:00Z" });
  assert.equal(snap(), first);
});

test("b42 reuse: a post already read keeps its stored answer, even when the AI would answer differently", async () => {
  const { w, fetch } = stableWorld(), s = setup();
  w.ai.push(A1());
  await runChecker({ ...s.opts, fetch, mode: "backfill", now: "2026-12-14T10:00:00Z" });
  const calls = aiCalls(w);
  w.ai.push(A2());
  await runChecker({ ...s.opts, fetch, mode: "backfill", now: "2026-12-14T13:00:00Z" });
  assert.equal(aiCalls(w), calls, "no new AI call for posts already read");
  const ev = s.read("events.json").events;
  assert.ok(ev.some((e) => e.vehicle === "B24" && e.type === "move"), "B24's move stays");
  assert.equal(ev.some((e) => e.vehicle === "B23" && e.type === "move" && e.place === "ksc"), false, "the new reading is not used");
  const store = s.read("ai-answers.json");
  assert.equal(store.rulesVersion, cfg.checker.readingRules.version);
  assert.ok(store.answers["11"] && store.answers["14"]);
});

test("b42 rules-version gate: old posts are re-read only when the rules version is bumped; a visible change waits, with a before/after list", async () => {
  const { w, fetch } = stableWorld(), s = setup();
  w.ai.push(A1());
  await runChecker({ ...s.opts, fetch, mode: "backfill", now: "2026-12-14T10:00:00Z" });
  const before = readFileSync(join(s.opts.dataDir, "data", "events.json"), "utf8");
  const bumped = structuredClone(cfg); bumped.checker.readingRules.version = cfg.checker.readingRules.version + 1;
  const calls = aiCalls(w);
  w.ai.push(A2());
  await runChecker({ ...s.opts, cfg: bumped, fetch, mode: "backfill", now: "2026-12-14T14:00:00Z" });
  assert.ok(aiCalls(w) > calls, "bumped version re-reads");
  assert.equal(readFileSync(join(s.opts.dataDir, "data", "events.json"), "utf8"), before, "visible change not applied");
  const ch = s.read("reading-changes.json");
  assert.equal(ch.status, "waiting for yes");
  assert.ok(ch.visible.length > 0 && ch.visible[0].before !== undefined && ch.visible[0].after !== undefined);
  assert.equal(s.read("ai-answers.json").rulesVersion, cfg.checker.readingRules.version, "store keeps the old version until approved");
});

test("b42 rules-version gate: a dry run writes the before/after list and changes nothing", async () => {
  const { w, fetch } = stableWorld(), s = setup();
  w.ai.push(A1());
  await runChecker({ ...s.opts, fetch, mode: "backfill", now: "2026-12-14T10:00:00Z" });
  const before = readFileSync(join(s.opts.dataDir, "data", "events.json"), "utf8");
  const bumped = structuredClone(cfg); bumped.checker.readingRules.version = cfg.checker.readingRules.version + 1;
  w.ai.push(A2());
  await runChecker({ ...s.opts, cfg: bumped, env: { ...s.opts.env, DRY_RUN: "1" }, fetch, mode: "backfill", now: "2026-12-14T14:00:00Z" });
  assert.equal(readFileSync(join(s.opts.dataDir, "data", "events.json"), "utf8"), before);
  assert.equal(s.read("reading-changes.json").dryRun, true);
});

test("b42 seed: an empty store is seeded from the stored AI log of the configured backfill", async () => {
  const { w, fetch } = stableWorld(), s = setup();
  const c = structuredClone(cfg); c.checker.readingRules.seedFromLogAt = "2026-12-14T20:4";
  writeFileSync(join(s.opts.dataDir, "data", "ai-log.json"), JSON.stringify({ calls: [
    { at: "2026-12-14T19:45:08.157Z", purpose: "drafts", posts: ["11", "14"], answer: JSON.stringify({ drafts: A2() }) },
    { at: "2026-12-14T20:49:46.163Z", purpose: "drafts", posts: ["11", "14"], answer: JSON.stringify({ drafts: A1() }) },
  ] }));
  w.ai.push(A2());
  await runChecker({ ...s.opts, cfg: c, fetch, mode: "backfill", now: "2026-12-14T10:00:00Z" });
  assert.equal(aiCalls(w), 0, "seeded answers are reused");
  const ev = s.read("events.json").events;
  assert.ok(ev.some((e) => e.vehicle === "B24" && e.type === "move"));
});

test("launch night: Launch Library's timeline is read (relative times), kept when a later answer has none, and the checker writes the 1-minute windows to fast.json", async () => {
  const { isoMinutes, timelineOf } = await import("../src/checker/feeds.mjs");
  assert.equal(isoMinutes("PT1H5M30S"), 65.5); assert.equal(isoMinutes("-PT10M"), -10); assert.equal(isoMinutes("P1DT2H"), 1560); assert.equal(isoMinutes("soon"), null);
  assert.deepEqual(timelineOf({ timeline: [{ type: { abbrev: "Deorbit Burn" }, relative_time: "PT49M" }] }), [{ what: "Deorbit Burn", minutes: 49 }]);
  assert.equal(timelineOf({}), null);
  const w = world(), s = setup();
  w.ll2 = [{ id: "abc", name: "Starship | Flight 16", net: "2026-12-20T21:00:00Z", net_precision: { name: "Minute" }, status: { abbrev: "Go" } }];
  const base = w.fetch, detail = [];
  w.fetch = async (url, o) => { if (String(url).includes("/launches/abc/")) { detail.push(url); return { ok: true, status: 200, json: async () => ({ timeline: [{ type: { abbrev: "Booster Landing" }, relative_time: "PT6M" }, { type: { abbrev: "Deorbit Burn" }, relative_time: "PT49M" }, { type: { abbrev: "Starship Landing" }, relative_time: "PT66M" }] }) }; } return base(url, o); };
  w.tweets.push(tw("100", "1", "Flight 16 vehicles at the pad", "2026-12-20T15:00:00Z")); w.ai.push([]);
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-20T16:00:00Z" });
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-20T16:05:00Z" });
  assert.equal(detail.length, 1, "the detailed record once, then the timeline is kept");
  const f = s.read("fast.json");
  assert.equal(f.timeline, "Launch Library");
  assert.deepEqual(f.windows.map((x) => x.id + " " + x.from.slice(11, 16)), ["launch 20:55", "deorbit 21:41", "shipLanding 21:56"]);
});

test("launch night: a stage is home only on a trusted result (one tracker's early catch report ended the 1-minute checks, 21 Dec)", async () => {
  const { fastInputs, cadenceInputs } = await import("../src/core/cadence.mjs");
  const { loadConfig } = await import("../src/core/load-config.node.mjs");
  const cfg = loadConfig(), by = (handle, factTier = "reported") => ({ handle, factTier, status: "done" });
  const home = (vehicleKind, sources) => ({ type: "landing", status: "done", vehicleKind, flight: 16, at: "2026-12-21T21:21:00Z", certainty: "reported", sources });
  const one = [by("LabPadre")], two = [by("LabPadre"), by("NASASpaceflight")], spacex = [by("SpaceX", "confirmed")];
  assert.equal(fastInputs([home("booster", one)], [], 16, cfg).boosterHomeAt, null);
  assert.equal(fastInputs([home("booster", two)], [], 16, cfg).boosterHomeAt, "2026-12-21T21:21:00Z");
  assert.equal(fastInputs([home("ship", one)], [], 16, cfg).shipHomeAt, null);
  assert.equal(fastInputs([home("ship", spacex)], [], 16, cfg).shipHomeAt, "2026-12-21T21:21:00Z");
  assert.equal(cadenceInputs([home("booster", two), home("ship", one)], [], 16, "2026-12-22T20:00:00Z", cfg).homeAt, null);
});

test("launch night: the ship window opens from the latest heading-home report, not an early one", async () => {
  const { fastInputs } = await import("../src/core/cadence.mjs");
  const ev = { type: "landing", status: "happening", vehicleKind: "ship", flight: 16, at: "2026-12-21T19:22:00Z", sources: [{ status: "planned", postedAt: "2026-12-21T19:30:00Z" }, { status: "happening", postedAt: "2026-12-21T19:22:00Z" }, { status: "happening", postedAt: "2026-12-21T20:26:00Z" }] };
  assert.equal(fastInputs([ev], [], 16).shipComingAt, "2026-12-21T20:26:00Z");
  assert.equal(fastInputs([{ ...ev, sources: [] }], [], 16).shipComingAt, "2026-12-21T19:22:00Z");
});

test("launch night: the 1-minute windows are still written when X fails", async () => {
  const w = world(), s = setup();
  w.ll2 = [{ name: "Starship | Flight 16", net: "2026-12-20T21:00:00Z", net_precision: { name: "Minute" }, status: { abbrev: "Go" } }];
  const base = w.fetch; w.fetch = async (url, o) => (String(url).startsWith("https://api.x.com/") ? { ok: false, status: 503, text: async () => "{\"title\":\"Service Unavailable\"}" } : base(url, o));
  const r = await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-20T16:05:00Z" }); // the first run on this code, X down
  assert.equal(r.ok, false);
  assert.deepEqual(s.read("fast.json").windows.map((x) => x.id), ["launch", "deorbit", "shipLanding"]);
});

test("photo story: a failure in the story step is only noted; the run, its 1-minute windows and its commit go on", async () => {
  const w = world(), s = setup();
  w.ll2 = [{ name: "Starship | Flight 16", net: "2026-12-20T21:00:00Z", net_precision: { name: "Minute" }, status: { abbrev: "Go" } }];
  w.tweets.push(tw("100", "1", "Flight 16 vehicles at the pad", "2026-12-20T15:00:00Z")); w.ai.push([]);
  const broken = { ...cfg, cards: { ...cfg.cards, get flightStory() { throw new Error("broken story config"); } } };
  const r = await runChecker({ ...s.opts, cfg: broken, fetch: w.fetch, now: "2026-12-20T16:05:00Z" });
  assert.equal(r.ok, true);
  assert.ok(r.notes.some((n) => n.startsWith("photo story:")), "the failure is noted");
  assert.deepEqual(s.read("fast.json").windows.map((x) => x.id), ["launch", "deorbit", "shipLanding"]);
});

test("photo story: the checker writes the story to flights-auto.json once the flight has lifted off, and enabled: false leaves it out", async () => {
  const { updateStories } = await import("../src/checker/story.mjs");
  const d = { events: [{ id: "a", vehicle: "B23", type: "assignment", status: "done", flight: 16, at: "2026-12-01T00:00:00Z", detail: { flight: 16 }, sources: [] },
    { id: "l", vehicle: "B23", vehicleKind: "booster", type: "launch", status: "done", flight: 16, at: "2026-12-20T21:00:00Z", detail: {}, sources: [{ handle: "SpaceX", postedAt: "2026-12-20T21:02:00Z", photoRank: 1, media: [{ url: "sx.jpg", width: 2000, height: 1125 }] }] }],
    archive: {}, flightsAuto: { flights: [] } };
  const off = { ...cfg, cards: { ...cfg.cards, flightStory: { ...cfg.cards.flightStory, enabled: false } } };
  assert.equal(updateStories(d, off, "2026-12-20T21:10:00Z", []), false);
  assert.equal(d.flightsAuto.stories, undefined);
  assert.equal(updateStories(d, cfg, "2026-12-20T21:10:00Z", []), true);
  assert.equal(d.flightsAuto.stories["16"].slots.find((x) => x.id === "liftoff").photo.url, "sx.jpg");
  assert.equal(d.flightsAuto.stories["16"].slots.length, 8);
});

test("no post pairs a flight: Launch Library's booster and ship fill it (one detailed read a day, silent), and a seed or post still wins", async () => {
  const { vehiclesOf } = await import("../src/checker/feeds.mjs");
  const { vehiclesForFlight } = await import("../src/core/fleet.mjs");
  assert.deepEqual(vehiclesOf({ rocket: { launcher_stage: [{ launcher: { serial_number: "Booster 23" } }], spacecraft_stage: { spacecraft: { serial_number: "S43" } } } }), { booster: "B23", ship: "S43" });
  assert.equal(vehiclesOf({ rocket: {} }), null);
  const w = world(), s = setup();
  w.ll2 = [{ id: "f17", name: "Starship | Flight 17", net: "2027-01-31T00:00:00Z", net_precision: { name: "Month" }, status: { abbrev: "TBD" } }];
  const base = w.fetch, detail = [];
  w.fetch = async (url, o) => { if (String(url).includes("/launches/f17/")) { detail.push(url); return { ok: true, status: 200, json: async () => ({ rocket: { launcher_stage: [{ launcher: { serial_number: "Booster 25" } }], spacecraft_stage: [{ spacecraft: { serial_number: "Ship 45" } }] } }) }; } return base(url, o); };
  w.tweets.push(tw("100", "1", "Starbase today", "2026-12-15T15:00:00Z")); w.ai.push([]);
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-15T16:00:00Z", force: true });
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-15T17:00:00Z", force: true });
  assert.equal(detail.length, 1, "the detailed record once a day");
  const ev = s.read("events.json").events;
  assert.deepEqual(ev.filter((e) => e.id.startsWith("ll-")).map((e) => e.id + " " + e.vehicle).sort(), ["ll-f17-booster B25", "ll-f17-ship S45"]);
  assert.deepEqual(vehiclesForFlight(ev, 17).map((v) => v.id), ["B24", "S44"], "the seeded pair wins over Launch Library");
  assert.ok(!s.read("pushes.json").pushes.some((p) => /B25|S45/.test(p.body || "")), "never pushed");
});

test("live flight: Launch Library taking In Flight back removes its liftoff, tells Bernardo once, and the real Liftoff still pushes", async () => {
  const w = world(), s = setup();
  w.ll2 = [{ name: "Starship | Flight 16", net: "2026-12-21T21:00:00Z", net_precision: { name: "Minute" }, status: { abbrev: "Go" } }];
  w.tweets.push(tw("100", "1", "Flight 16 vehicles at the pad", "2026-12-21T19:00:00Z")); w.ai.push([]);
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-21T20:00:00Z" }); // first run seeds
  w.ll2[0].status.abbrev = "In Flight";
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-21T21:01:00Z" });
  assert.equal(s.read("pushes.json").pushes.filter((p) => p.type === "launch").length, 1, "Liftoff from Launch Library");
  w.ll2[0].status.abbrev = "Go"; w.ll2[0].net = "2026-12-22T21:00:00Z"; // a mistake, taken back with a new date
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-21T21:20:00Z" });
  assert.equal(s.read("pushes.json").pushes.filter((p) => p.type === "launch").length, 0, "Liftoff entry gone from the push log");
  assert.ok(!s.read("events.json").events.some((e) => e.type === "launch" && e.flight === 16 && e.status === "done"), "no liftoff on record");
  assert.match(s.read("state.json").health.alert.reason, /took back Flight 16 liftoff/);
  w.ll2[0].status.abbrev = "In Flight"; w.ll2[0].net = "2026-12-22T21:00:00Z";
  await runChecker({ ...s.opts, fetch: w.fetch, now: "2026-12-22T21:01:00Z" });
  assert.equal(s.read("pushes.json").pushes.filter((p) => p.type === "launch").length, 1, "the real Liftoff pushes");
});
