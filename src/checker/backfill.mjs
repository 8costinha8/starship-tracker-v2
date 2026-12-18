// Rebuild the record from posts: v1's data/review-sources.json X posts from listed accounts, every post the live checker read
// (data/posts.json) and, when posts.json is short, X recent search from when live checking began (state.liveSince, max 7 days).
// Same filter -> AI -> resolve -> guards -> merge as live posts, in batches of 25. Always seeding (no pushes).
import { account } from "../core/config.mjs";
import { processPosts } from "./pipeline.mjs";
import { fetchPosts, normalise } from "./x.mjs";
import { activeVehicles } from "../core/fleet.mjs";
import { currentPlace } from "../core/moves.mjs";
import { countReposts } from "./usage.mjs";
import { keepSeen, liveSinceOf } from "./store.mjs";

const mediaOfV1 = (img) => {
  const m = typeof img === "string" ? { url: img, type: "photo" } : img && img.url ? { url: img.url, type: img.type === "video" ? "video" : "photo" } : null;
  return m && /^https?:\/\//.test(m.url) ? [m] : [];
};

/**
 * Posts for the rebuild from v1's records (read-only): data/review-sources.json, plus (14 Dec) the posts behind v1's vehicle
 * records (data/vehicles.json) and Road feed (road.json) that the review list lacks, with the photo v1 kept for them.
 * Every post then goes through the same rules as a live post.
 */
export function backfillPostsFrom(json, cfg, v1 = {}) {
  const byId = new Map();
  const add = (url, handle0, text, at, media) => {
    const m = String(url || "").match(/x\.com\/([^/]+)\/status\/(\d+)/) || String(url || "").match(/twitter\.com\/([^/]+)\/status\/(\d+)/);
    const acc = m && account(cfg, String(handle0 || m[1]).replace(/^@/, ""));
    if (!m || !acc || !at) return;
    const old = byId.get(m[2]);
    if (old) { if (!old.media.length && media.length) old.media = media; return; }
    byId.set(m[2], { id: m[2], url, handle: acc.handle, authorId: null, text: text || "", createdAt: at, inReplyToUserId: null, media, quoted: null });
  };
  for (const s of json.sources || []) if (s.kind === "x_post") add(s.url, s.handle_or_outlet, s.text, s.published_utc, []);
  for (const veh of Object.values((v1.vehicles && v1.vehicles.vehicles) || {})) for (const e of veh.events || []) add(e.url, null, e.text, e.at, mediaOfV1(e.image));
  for (const it of (v1.road && v1.road.feed_items) || []) add(it.url, null, it.body || it.title, it.at, mediaOfV1(it.image));
  return [...byId.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

/** A rebuild never blanks a known place (14 Dec): a vehicle left with no place keeps its last sourced arrival from the old record. */
export function keepKnownPlaces(oldEvents, events, cfg) {
  const out = [...events];
  for (const v of new Set(oldEvents.map((e) => e.vehicle).filter(Boolean))) {
    const was = currentPlace(oldEvents, v);
    if (!was || currentPlace(out, v)) continue;
    const ev = oldEvents.filter((e) => e.vehicle === v && e.type === "move" && e.status === "done" && e.place === was && (e.sources || []).length).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
    if (ev) out.push(structuredClone(ev));
  }
  return out;
}

/**
 * Photos follow the photo rules (14 Dec): posts from photo accounts with no images on record get them from X post lookup
 * (100 per call, at most backfill.mediaLookupMax per run). Answers are cached in state.mediaCache, so a re-run never pays twice.
 */
export async function lookupMedia(d, posts, ctx) {
  const cache = (d.state.mediaCache = d.state.mediaCache || {});
  for (const p of posts) if (!p.media.length && cache[p.id]) p.media = cache[p.id];
  const x = ctx.cfg.raw.sources.x, max = ctx.cfg.checker.backfill.mediaLookupMax || 0;
  const need = posts.filter((p) => !p.media.length && !(p.id in cache) && (account(ctx.cfg, p.handle) || {}).photos)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, max); // newest first: today's cards matter most
  if (!ctx.xToken || !need.length) return 0;
  for (let i = 0; i < need.length; i += 100) {
    const batch = need.slice(i, i + 100);
    const q = new URLSearchParams({ ids: batch.map((p) => p.id).join(","), ...x.lookupFields });
    const res = await ctx.fetch(x.lookupEndpoint + "?" + q.toString(), { headers: { authorization: "Bearer " + ctx.xToken } });
    ctx.stats.xCalls++;
    if (!res.ok) break; // photos are optional: keep going without them
    const found = Object.fromEntries(normalise(await res.json(), x).map((p) => [p.id, p.media]));
    ctx.stats.xPosts += Object.keys(found).length; ctx.stats.xMediaLookups = (ctx.stats.xMediaLookups || 0) + Object.keys(found).length;
    for (const p of batch) { cache[p.id] = found[p.id] || []; if (cache[p.id].length) p.media = cache[p.id]; }
  }
  return need.length;
}

/** X recent search from live checking's start (an hour's overlap), never further back than X allows. */
async function livePostsFromX(d, ctx) {
  const since = liveSinceOf(d), b = ctx.cfg.checker.backfill;
  if (since && !d.state.liveSince) d.state.liveSince = since; // found from the usage log: keep it
  if (!since || !ctx.xToken) return [];
  const floor = Date.parse(ctx.now) - (b.xMaxDays * 24 - 1) * 3600000;
  const start = new Date(Math.max(Date.parse(since) - 3600000, floor)).toISOString();
  const x = await fetchPosts({ cfg: ctx.cfg, token: ctx.xToken, sinceId: null, vehicles: activeVehicles(d.events, ctx.nextFlights || []), fetch: ctx.fetch, startTime: start, maxPages: b.xMaxPages });
  ctx.stats.xCalls += x.calls; ctx.stats.xPosts += x.read; countReposts(ctx.stats, x.posts);
  return x.posts;
}

export async function backfill(d, ctx) {
  const res = await ctx.fetch(ctx.cfg.checker.backfill.url);
  if (!res.ok) throw new Error("backfill source HTTP " + res.status);
  const B = ctx.cfg.checker.backfill, more = {};
  for (const [k, url] of Object.entries(B.v1Files || {})) { const r = await ctx.fetch(url); if (r.ok) more[k] = await r.json(); else ctx.notes && ctx.notes.push("v1 " + k + " HTTP " + r.status); }
  const v1 = backfillPostsFrom(await res.json(), ctx.cfg, more);
  keepSeen(d, await livePostsFromX(d, ctx), ctx.cfg);
  // one copy per post; the live copy wins (it has the media)
  const byId = new Map(v1.map((p) => [p.id, p]));
  for (const p of d.seen.posts) byId.set(p.id, p);
  const posts = [...byId.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
  ctx.stats.backfillPosts = posts.length;
  await lookupMedia(d, posts, ctx);
  const oldEvents = d.events || [];
  // A re-run rebuilds the history from scratch (never doubles it): fresh seeded assignments, then every post again.
  d.events = [];
  ctx.seed();
  for (const k of ["newType", "unnamed", "rejected", "photoReview", "needsFill"]) d.review[k] = [];
  await processPosts(d, posts, { ...ctx, seeding: true, noDroppedList: true });
  d.events = keepKnownPlaces(oldEvents, d.events, ctx.cfg);
  // b42: a rebuild that lands on the same event keeps its first-seen stamps, so a re-run writes the same bytes.
  const strip = (e) => { const c = structuredClone(e); for (const k of ["createdAt", "updatedAt"]) delete c[k]; if (String(c.id).startsWith("seed-")) delete c.at; return JSON.stringify(c); };
  const oldById = new Map(oldEvents.map((e) => [e.id, e]));
  d.events = d.events.map((e) => { const o = oldById.get(e.id); if (!o || strip(o) !== strip(e)) return e; const c = { ...e, createdAt: o.createdAt, updatedAt: o.updatedAt }; if (String(e.id).startsWith("seed-")) c.at = o.at; return c; });

  d.state.backfill = { at: ctx.now, posts: posts.length, source: "v1 data/review-sources.json + vehicles.json + road.json + data/posts.json" };
  // Guide 9.2: the next live run starts after the newest post read here, not from 'now'.
  const newest = posts.reduce((m, p) => (!m || BigInt(p.id) > BigInt(m) ? p.id : m), null);
  if (newest && (!d.state.sinceId || BigInt(newest) > BigInt(d.state.sinceId))) d.state.sinceId = newest;
}
