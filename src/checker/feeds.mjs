// Launch Library (max every ll2EveryMinutes) and Spaceflight News (every newsEveryMinutes). Results are cached in state.
import { ll2Precision } from "../core/dates.mjs";

const due = (at, minutes, now) => !at || Date.parse(now) - Date.parse(at) >= minutes * 60000;

export async function refreshLaunchLibrary(state, ctx) {
  const every = ctx.launchWindow ? ctx.cfg.checker.ll2LaunchMinutes : ctx.cfg.checker.ll2EveryMinutes;
  if (!due(state.ll2 && state.ll2.fetchedAt, every, ctx.now)) return false;
  const res = await ctx.fetch(ctx.cfg.raw.sources.apis.launchLibrary.url, { headers: { accept: "application/json" } });
  ctx.usage.ll2Calls++;
  if (!res.ok) { ctx.notes.push("Launch Library HTTP " + res.status + " (kept the last answer)"); return false; }
  const json = await res.json();
  const launches = (json.results || []).map((l) => {
    const m = String(l.name || "").match(/Flight (\d+)/i);
    return { flight: m ? Number(m[1]) : null, name: l.name, net: l.net, precision: ll2Precision(l.net_precision), status: (l.status && (l.status.abbrev || l.status.name)) || null, pad: (l.pad && (typeof l.pad === "string" ? l.pad : l.pad.name)) || null,
      location: (l.pad && l.pad.location && l.pad.location.name) || (typeof l.location === "string" ? l.location : null) || null };
  }).filter((l) => l.flight);
  // Never blank known information (14 Dec): an answer without a pad keeps the last known pad and location for that flight.
  const before = (state.ll2 && state.ll2.launches) || [];
  for (const l of launches) {
    const old = before.find((b) => b.flight === l.flight);
    if (!l.pad && old && old.pad) { l.pad = old.pad; l.location = old.location || null; l.padFrom = old.padFrom || (state.ll2 && state.ll2.fetchedAt) || null; }
  }
  state.ll2 = { fetchedAt: ctx.now, launches };
  return true;
}

export async function refreshNews(state, ctx) {
  if (!due(state.news && state.news.fetchedAt, ctx.cfg.checker.newsEveryMinutes, ctx.now)) return false;
  const api = ctx.cfg.raw.sources.apis.spaceflightNews;
  const res = await ctx.fetch(api.url, { headers: { accept: "application/json" } });
  ctx.usage.newsCalls++;
  if (!res.ok) { ctx.notes.push("news API HTTP " + res.status); return false; }
  const json = await res.json();
  const trusted = new Set(api.trustedSites.map((s) => s.toLowerCase()));
  const articles = (json.results || []).filter((a) => trusted.has(String(a.news_site || "").toLowerCase()))
    .slice(0, ctx.cfg.checker.newsKeep).map((a) => ({ id: a.id, title: a.title, url: a.url, site: a.news_site, publishedAt: a.published_at }));
  state.news = { fetchedAt: ctx.now, articles };
  return true;
}
