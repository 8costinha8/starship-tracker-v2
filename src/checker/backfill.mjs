// Rebuild the record from posts: v1's data/review-sources.json X posts from listed accounts, every post the live checker read
// (data/posts.json) and, when posts.json is short, X recent search from when live checking began (state.liveSince, max 7 days).
// Same filter -> AI -> resolve -> guards -> merge as live posts, in batches of 25. Always seeding (no pushes).
import { account } from "../core/config.mjs";
import { processPosts } from "./pipeline.mjs";
import { fetchPosts } from "./x.mjs";
import { countReposts } from "./usage.mjs";
import { keepSeen, liveSinceOf } from "./store.mjs";

export function backfillPostsFrom(json, cfg) {
  return (json.sources || []).filter((s) => s.kind === "x_post")
    .map((s) => ({ ...s, handle: String(s.handle_or_outlet || "").replace(/^@/, "") }))
    .filter((s) => account(cfg, s.handle) && /\/status\/(\d+)/.test(s.url || ""))
    .map((s) => ({ id: s.url.match(/\/status\/(\d+)/)[1], url: s.url, handle: account(cfg, s.handle).handle, authorId: null, text: s.text || "", createdAt: s.published_utc, inReplyToUserId: null, media: [], quoted: null }))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

/** X recent search from live checking's start (an hour's overlap), never further back than X allows. */
async function livePostsFromX(d, ctx) {
  const since = liveSinceOf(d), b = ctx.cfg.checker.backfill;
  if (since && !d.state.liveSince) d.state.liveSince = since; // found from the usage log: keep it
  if (!since || !ctx.xToken) return [];
  const floor = Date.parse(ctx.now) - (b.xMaxDays * 24 - 1) * 3600000;
  const start = new Date(Math.max(Date.parse(since) - 3600000, floor)).toISOString();
  const x = await fetchPosts({ cfg: ctx.cfg, token: ctx.xToken, sinceId: null, fetch: ctx.fetch, startTime: start, maxPages: b.xMaxPages });
  ctx.stats.xCalls += x.calls; ctx.stats.xPosts += x.read; countReposts(ctx.stats, x.posts);
  return x.posts;
}

export async function backfill(d, ctx) {
  const res = await ctx.fetch(ctx.cfg.checker.backfill.url);
  if (!res.ok) throw new Error("backfill source HTTP " + res.status);
  const v1 = backfillPostsFrom(await res.json(), ctx.cfg);
  keepSeen(d, await livePostsFromX(d, ctx), ctx.cfg);
  // one copy per post; the live copy wins (it has the media)
  const byId = new Map(v1.map((p) => [p.id, p]));
  for (const p of d.seen.posts) byId.set(p.id, p);
  const posts = [...byId.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
  ctx.stats.backfillPosts = posts.length;
  // A re-run rebuilds the history from scratch (never doubles it): fresh seeded assignments, then every post again.
  d.events = [];
  ctx.seed();
  for (const k of ["newType", "unnamed", "rejected", "photoReview"]) d.review[k] = [];
  await processPosts(d, posts, { ...ctx, seeding: true, noDroppedList: true });
  d.state.backfill = { at: ctx.now, posts: posts.length, source: "v1 data/review-sources.json + data/posts.json" };
  // Guide 9.2: the next live run starts after the newest post read here, not from 'now'.
  const newest = posts.reduce((m, p) => (!m || BigInt(p.id) > BigInt(m) ? p.id : m), null);
  if (newest && (!d.state.sinceId || BigInt(newest) > BigInt(d.state.sinceId))) d.state.sinceId = newest;
}
