// X API v2 recent search (guide 9.2): one query for the listed accounts, plus one keyword search per filtered account
// (sources.x.filteredSearches, 18 Dec). Each search keeps its own since_id; up to maxPagesPerRun pages each.
import { fill } from "../core/util.mjs";

const LIMIT = 512;
const check = (key, q) => { if (q.length >= LIMIT) throw new Error("X query " + key + " is " + q.length + " characters (limit " + LIMIT + "): trim it"); return q; };
const term = (w) => (/\s/.test(w) ? '"' + w + '"' : w);

/** [{ key, query }]: 'all' for the unfiltered accounts, then one per filtered account. vehicles: the active fleet's ids, added to every keyword list. */
export function buildQueries(cfg, vehicles = []) {
  const s = cfg.raw.sources, F = (s.x.filteredSearches && s.x.filteredSearches.accounts) || {};
  const filtered = Object.keys(F);
  const handles = [...s.accounts.map((a) => a.handle), ...((s.floridaPhotographers && s.floridaPhotographers.accounts) || []).map((a) => a.handle)]
    .filter((h) => !filtered.includes(h));
  const ids = [...new Set(vehicles.map((v) => String(v).toLowerCase()))];
  const out = [{ key: "all", query: check("all", fill(s.x.queryTemplate, { fromList: handles.map((h) => "from:" + h).join(" OR ") })) }];
  for (const h of filtered) {
    const words = [...F[h].map(term), ...ids.filter((id) => !F[h].includes(id))].join(" OR ");
    out.push({ key: h, query: check(h, fill(s.x.filteredSearches.template, { handle: h, words })) });
  }
  return out;
}

/** The unfiltered accounts' query (kept for callers and tests that need one string). */
export const buildQuery = (cfg) => buildQueries(cfg)[0].query;

/**
 * A video's file (media.fields=variants, free with the read): the sharpest MP4 at or under videoMaxBitRate, else the smallest.
 * The frame picker (src/checker/frames.mjs) reads it to replace X's automatic thumbnail.
 */
export function videoOf(m, maxBitRate = 2500000) {
  const mp4 = (m.variants || []).filter((v) => v.content_type === "video/mp4" && v.url).sort((a, b) => (a.bit_rate || 0) - (b.bit_rate || 0));
  if (!mp4.length) return {};
  return { video: ([...mp4].reverse().find((v) => (v.bit_rate || 0) <= maxBitRate) || mp4[0]).url };
}

/**
 * X response -> normalised posts, oldest first. References (14 Dec, sources.x.references): a repost is read as the original
 * (full text, photos) credited to the original poster (quoted); a quote and a reply carry the original's words after their own.
 */
export function normalise(json, xcfg = {}) {
  const R = xcfg.references || {}, join = R.join || "{text}\n\n@{handle}: {original}";
  const inc = json.includes || {};
  const users = Object.fromEntries((inc.users || []).map((u) => [u.id, u.username]));
  const media = Object.fromEntries((inc.media || []).map((m) => [m.media_key, m]));
  const tweets = Object.fromEntries((inc.tweets || []).map((t) => [t.id, t]));
  const url = (handle, id) => "https://x.com/" + handle + "/status/" + id;
  const textOf = (t) => (t.note_tweet && t.note_tweet.text) || t.text || "";
  const mediaOf = (t) => ((t.attachments && t.attachments.media_keys) || []).map((k) => media[k]).filter(Boolean)
    .map((m) => ({ url: m.type === "photo" ? m.url : m.preview_image_url, width: m.width, height: m.height, type: m.type, ...videoOf(m, xcfg.videoMaxBitRate) })).filter((m) => m.url);
  const ref = (t, type) => { const r = (t.referenced_tweets || []).find((x) => x.type === type), o = r && tweets[r.id]; return o ? { id: r.id, t: o, handle: users[o.author_id] || null } : null; };
  return (json.data || []).map((t) => {
    const handle = users[t.author_id] || "unknown";
    const rt = ref(t, "retweeted"), q = ref(t, "quoted"), rp = t.in_reply_to_user_id && t.in_reply_to_user_id !== t.author_id ? ref(t, "replied_to") : null;
    const orig = rt || q;
    let text = rt ? textOf(rt.t) : textOf(t);
    if (!rt && q && textOf(q.t)) text = fill(join, { text, handle: q.handle || "", original: textOf(q.t) });
    if (rp && textOf(rp.t)) text = fill(join, { text, handle: rp.handle || "", original: textOf(rp.t) });
    return {
      id: t.id, url: url(handle, t.id), handle, authorId: t.author_id, text,
      createdAt: t.created_at, inReplyToUserId: t.in_reply_to_user_id || null,
      media: rt ? mediaOf(rt.t) : mediaOf(t),
      quoted: orig && orig.handle ? { handle: orig.handle, url: url(orig.handle, orig.id) } : null,
      ...(rt ? { reposted: true } : {}), ...(rp ? { replyContext: true } : {}),
    };
  }).sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
}

/**
 * { posts, newestId, newestIds, calls, read }. Throws an Error with .status on HTTP errors. sinceIds: { searchKey: id }, with
 * sinceId as the fallback for a search that has none yet. startTime / maxPages: the backfill's window.
 */
export async function fetchPosts({ cfg, token, sinceId = null, sinceIds = {}, vehicles = [], fetch, startTime = null, maxPages = null }) {
  const x = cfg.raw.sources.x;
  const posts = [], newestIds = {}, seen = new Set();
  let calls = 0;
  for (const { key, query } of buildQueries(cfg, vehicles)) {
    const since = (sinceIds && sinceIds[key]) || sinceId;
    let next = null, dropSince = false;
    for (let page = 0; page < (maxPages || x.maxPagesPerRun); page++) {
      const p = new URLSearchParams({ query, max_results: String(x.pageSize), ...x.fields });
      if (since && !dropSince) p.set("since_id", since);
      if (startTime) p.set("start_time", startTime);
      if (next) p.set("next_token", next);
      const res = await fetch(x.endpoint + "?" + p.toString(), { headers: { authorization: "Bearer " + token } });
      calls++;
      const body = await res.text();
      if (res.status === 400 && /since_id/i.test(body) && !dropSince && page === 0) { dropSince = true; page--; continue; } // since_id older than 7 days
      if (!res.ok) throw Object.assign(new Error("X API error (HTTP " + res.status + "): " + body.slice(0, 300)), { status: res.status, provider: "X" });
      const json = JSON.parse(body);
      if (page === 0 && json.meta && json.meta.newest_id) newestIds[key] = json.meta.newest_id;
      for (const post of normalise(json, x)) if (!seen.has(post.id)) { seen.add(post.id); posts.push(post); }
      next = json.meta && json.meta.next_token;
      if (!next) break;
    }
  }
  posts.sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
  const ids = Object.values(newestIds);
  const newestId = ids.length ? ids.reduce((a, b) => (BigInt(a) > BigInt(b) ? a : b)) : null;
  return { posts, newestId, newestIds, calls, read: posts.length };
}
