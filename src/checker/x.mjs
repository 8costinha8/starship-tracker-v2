// X API v2 recent search (guide 9.2): one query for every listed account, since_id, up to maxPagesPerRun pages.
import { fill } from "../core/util.mjs";

export function buildQuery(cfg) {
  const s = cfg.raw.sources;
  const handles = [...s.accounts.map((a) => a.handle), ...((s.floridaPhotographers && s.floridaPhotographers.accounts) || []).map((a) => a.handle)];
  const q = fill(s.x.queryTemplate, { fromList: handles.map((h) => "from:" + h).join(" OR ") });
  if (q.length >= 512) throw new Error("X query is " + q.length + " characters (limit 512): trim the account list");
  return q;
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
    .map((m) => ({ url: m.type === "photo" ? m.url : m.preview_image_url, width: m.width, height: m.height, type: m.type })).filter((m) => m.url);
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

/** { posts, newestId, calls, read }. Throws an Error with .status on HTTP errors. startTime / maxPages: the backfill's window. */
export async function fetchPosts({ cfg, token, sinceId, fetch, startTime = null, maxPages = null }) {
  const x = cfg.raw.sources.x;
  let next = null, newestId = null, calls = 0, dropSince = false;
  const posts = [];
  for (let page = 0; page < (maxPages || x.maxPagesPerRun); page++) {
    const p = new URLSearchParams({ query: buildQuery(cfg), max_results: String(x.pageSize), ...x.fields });
    if (sinceId && !dropSince) p.set("since_id", sinceId);
    if (startTime) p.set("start_time", startTime);
    if (next) p.set("next_token", next);
    const res = await fetch(x.endpoint + "?" + p.toString(), { headers: { authorization: "Bearer " + token } });
    calls++;
    const body = await res.text();
    if (res.status === 400 && /since_id/i.test(body) && !dropSince && page === 0) { dropSince = true; page--; continue; } // since_id older than 7 days
    if (!res.ok) throw Object.assign(new Error("X API error (HTTP " + res.status + "): " + body.slice(0, 300)), { status: res.status, provider: "X" });
    const json = JSON.parse(body);
    if (page === 0 && json.meta && json.meta.newest_id) newestId = json.meta.newest_id;
    posts.push(...normalise(json, x));
    next = json.meta && json.meta.next_token;
    if (!next) break;
  }
  posts.sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
  return { posts, newestId, calls, read: posts.length };
}
