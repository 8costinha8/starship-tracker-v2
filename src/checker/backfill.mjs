// One-off history: v1's data/review-sources.json X posts from listed accounts (Flight 16/17, Oct-Dec 2026),
// through the same filter -> AI -> resolve -> guards -> merge as live posts, in batches of 25. Always seeding (no pushes).
import { account } from "../core/config.mjs";
import { processPosts } from "./pipeline.mjs";

export function backfillPostsFrom(json, cfg) {
  return (json.sources || []).filter((s) => s.kind === "x_post")
    .map((s) => ({ ...s, handle: String(s.handle_or_outlet || "").replace(/^@/, "") }))
    .filter((s) => account(cfg, s.handle) && /\/status\/(\d+)/.test(s.url || ""))
    .map((s) => ({ id: s.url.match(/\/status\/(\d+)/)[1], url: s.url, handle: account(cfg, s.handle).handle, authorId: null, text: s.text || "", createdAt: s.published_utc, inReplyToUserId: null, media: [], quoted: null }))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

export async function backfill(d, ctx) {
  const res = await ctx.fetch(ctx.cfg.checker.backfill.url);
  if (!res.ok) throw new Error("backfill source HTTP " + res.status);
  const posts = backfillPostsFrom(await res.json(), ctx.cfg);
  ctx.stats.backfillPosts = posts.length;
  // A re-run rebuilds the history from scratch (never doubles it): fresh seeded assignments, nothing else kept.
  const since = d.state.backfill && d.state.backfill.at; // events the live checker added after the last backfill stay
  d.events = since ? d.events.filter((e) => e.type !== "assignment" && Date.parse(e.createdAt) > Date.parse(since)) : [];
  ctx.seed();
  for (const k of ["newType", "unnamed", "rejected", "photoReview"]) d.review[k] = [];
  await processPosts(d, posts, { ...ctx, seeding: true, noDroppedList: true });
  d.state.backfill = { at: ctx.now, posts: posts.length, source: "v1 data/review-sources.json" };
  // Guide 9.2: the first live run starts after the newest backfilled post, not from 'now'.
  const newest = posts.reduce((m, p) => (!m || BigInt(p.id) > BigInt(m) ? p.id : m), null);
  if (newest && (!d.state.sinceId || BigInt(newest) > BigInt(d.state.sinceId))) d.state.sinceId = newest;
}
