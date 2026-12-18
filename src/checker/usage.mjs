// data/usage.json: one row per real run plus daily totals (UK days), so real X and Grok costs can be reported.
import { londonParts } from "../core/util.mjs";

const SUM = ["xCalls", "xPosts", "xRepostReads", "aiCalls", "inputTokens", "outputTokens", "reasoningTokens", "ll2Calls", "newsCalls"];

export const newCounters = (mode, now) => ({ at: now, mode, xCalls: 0, xPosts: 0, xRepostReads: 0, aiCalls: 0, inputTokens: 0, outputTokens: 0, reasoningTokens: 0, ll2Calls: 0, newsCalls: 0, posts: 0, passed: 0, drafts: 0, merged: 0, rejected: 0, pushesRecorded: 0, pushesSent: 0 });

export function flushUsage(u, rows, cfg) {
  u._about = "One row per real checker run (skipped ticks make no calls and are not listed). days = UK-day totals.";
  u.runs = u.runs || []; u.days = u.days || {};
  for (const r of rows) {
    u.runs.push(r);
    const p = londonParts(r.at), day = p.y + "-" + String(p.mo).padStart(2, "0") + "-" + String(p.d).padStart(2, "0");
    const t = (u.days[day] = u.days[day] || { runs: 0, ...Object.fromEntries(SUM.map((k) => [k, 0])) });
    t.runs++;
    for (const k of SUM) t[k] += r[k] || 0;
  }
  if (u.runs.length > cfg.checker.usage.keepRuns) u.runs.splice(0, u.runs.length - cfg.checker.usage.keepRuns);
}

/** X reads spent on reposts (Bernardo, 14 Dec: reviewed on Thursday 17 Dec, rolled back if they rarely bring news first). */
export function countReposts(counters, posts) { counters.xRepostReads = (counters.xRepostReads || 0) + posts.filter((p) => p.reposted).length; }

/**
 * usage.reposts.items: one row per repost that passed the filter: the event it fed (or null) and whether it brought the news
 * first (no other source of that event was posted before it). The same repost read again (backfill) replaces its row.
 */
export function noteRepost(u, post, ev, now, cfg) {
  if (!post.reposted) return;
  const R = (u.reposts = u.reposts || { _about: "Reposts by tracked accounts: event = the event it fed (null = no news); first = posted before every other source of that event.", items: [] });
  const first = Boolean(ev) && !(ev.sources || []).some((s) => s.url !== post.url && Date.parse(s.postedAt) < Date.parse(post.createdAt));
  const row = { at: now, post: post.url, original: post.quoted ? post.quoted.url : null, postedAt: post.createdAt, event: ev ? ev.id : null, first };
  const i = R.items.findIndex((x) => x.post === post.url);
  if (i === -1) R.items.push(row);
  else if (ev || !R.items[i].event) R.items[i] = row;
  const keep = (cfg.checker.usage && cfg.checker.usage.keepReposts) || 1000;
  if (R.items.length > keep) R.items.splice(0, R.items.length - keep);
}
