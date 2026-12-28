// The Map's feed (checker.yml, the step after Run): writes the Tracker's own numbers to one line of Bernardo's "Map feed" list in
// Notion, which his Map reads. Runs after a real check, also a quiet one that saved nothing. Off until the secret NOTION_FEED_TOKEN
// exists; config: checker.json > mapFeed. Its own step with continue-on-error, so a fault here can never stop a check or an alert.
import { pathToFileURL } from "node:url";
import { loadConfig } from "../core/load-config.node.mjs";
import { londonParts } from "../core/util.mjs";
import { loadData, readCache } from "./store.mjs";
import { flushUsage } from "./usage.mjs";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], two = (n) => String(n).padStart(2, "0");
const dayOf = (iso) => { const p = londonParts(iso); return p.y + "-" + two(p.mo) + "-" + two(p.d); };
const said = (day) => Number(day.slice(8)) + " " + MON[Number(day.slice(5, 7)) - 1];
const clock = (iso) => { const p = londonParts(iso); return two(p.h) + ":" + two(p.mi); };
const some = (n, one) => one + (n === 1 ? "" : "s");

/** What the Map shows, in the shape its Starship tower already reads. d = loadData(), cache = readCache(). Pure. */
export function mapFeed(d, cache, cfg, now) {
  const usage = structuredClone(d.usage);
  // a quiet check waits in the cache, not in the data; rows already saved are not counted twice
  const saved = new Set((usage.runs || []).map((r) => r.at));
  flushUsage(usage, (cache.pending || []).filter((r) => !saved.has(r.at)), cfg);
  const h = d.state.health || {}, fails = h.failuresInRow || 0;
  const last = [h.lastRun, cache.lastRunAt].filter(Boolean).sort().at(-1) || now;
  const good = usage.runs.filter((r) => r.ok).map((r) => r.at).concat(h.lastSuccess || []).sort().at(-1) || null;
  const ok = !fails, today = dayOf(last), on = "on " + said(today), t = usage.days[today] || {};
  const days = Object.keys(usage.days).sort(), n = (k) => usage.days[k].aiCalls || 0;
  const top = days.slice(1).reduce((a, b) => (a && n(a) >= n(b) ? a : b), null) || today; // the first day was the import of old posts
  const full = days.filter((k) => k < today).at(-1);
  const total = (f) => usage.runs.filter((r) => dayOf(r.at) === full).reduce((a, r) => a + (r[f] || 0), 0);
  const l = ((d.state.ll2 && d.state.ll2.launches) || [])[0], told = (d.state.dateNews && d.state.dateNews.shown) || {};
  const date = told.confirmed ? "date confirmed" : told.line ? told.line.replace("NET ", "not before ") + ", not confirmed" : "no date yet";
  const next = l ? [l.flight ? "Flight " + l.flight : "A launch with no flight number", "is next, " + date] : ["No flight", "on the launch list right now"];
  const count = (c) => d.events.filter((e) => e.certainty === c).length;
  const sent = d.pushes.pushes.filter((p) => p.sent), first = sent.map((p) => p.sentAt).filter(Boolean).sort()[0];
  const doc = {
    readAt: now, lastCheck: last, ok,
    label: ok ? "Finished and running" : "Checks are failing, " + fails + " in a row",
    line: next.join(" ") + ". " + (ok ? "Last check " + said(today) + " at " + clock(last) + ", all fine." : good ? "Last good check " + said(dayOf(good)) + " at " + clock(good) + "." : "No good check yet."),
    blocks: {
      sources: { now: [[String(cfg.raw.sources.accounts.length), "X accounts trusted"], [String(t.xPosts || 0), "X " + some(t.xPosts || 0, "post") + " read " + on], next] },
      checker: { now: [[String(t.runs || 0), some(t.runs || 0, "check") + " " + on + ", by " + clock(last)], [String(fails), "failures in a row"], [clock(last), "last check, " + said(today) + (ok ? ", all fine" : "")]] },
      "ai-reader": { now: [[String(t.aiCalls || 0), "AI " + some(t.aiCalls || 0, "call") + " " + on], [String((usage.days[top] || {}).aiCalls || 0), "on " + said(top) + ", the busiest day"], [Math.round(((t.inputTokens || 0) + (t.outputTokens || 0)) / 1000) + "k", "tokens used " + on]] },
      "facts-store": { now: [[String(d.events.length), "events right now"], [String(count("confirmed")), "confirmed officially"], [String(count("reported")), "reported by trackers"]] },
    },
  };
  if (full) doc.blocks.rules = { fun: ["What happened to " + said(full) + "’s posts", [["Posts read", total("posts")], ["Had Starship news", total("passed")], ["Facts found", total("drafts")], ["Kept", total("merged")], ["Rejected", total("rejected")]]] };
  if (first) doc.blocks.alerts = { now: [[String(sent.length), "alerts sent since " + said(dayOf(first))], [String(sent.filter((p) => p.level === "big").length), "of them big"]] };
  return doc;
}

/** Notion hands text back with backslashes before brackets and quotes, so Data travels as base64, which has none. */
export const pack = (doc) => Buffer.from(JSON.stringify(doc), "utf8").toString("base64");

/** Notion takes at most 2,000 characters in one piece of text. */
const text = (s) => ({ rich_text: (s.match(/[\s\S]{1,1900}/g) || []).map((content) => ({ type: "text", text: { content } })) });

export async function sendFeed(doc, { token, pageId, version, fetch }) {
  const r = await fetch("https://api.notion.com/v1/pages/" + pageId, {
    method: "PATCH", signal: AbortSignal.timeout(20000),
    headers: { authorization: "Bearer " + token, "notion-version": version, "content-type": "application/json" },
    body: JSON.stringify({ properties: { "In short": text(doc.line), Checked: { date: { start: doc.lastCheck } }, "All fine": { checkbox: doc.ok }, Data: text(pack(doc)) } }),
  });
  if (!r.ok) throw new Error("Notion HTTP " + r.status); // never the body: it can quote the request
}

async function main() {
  const env = process.env, cfg = loadConfig(), F = cfg.checker.mapFeed;
  if (!F.enabled) return console.log("map feed is off");
  if (!env.NOTION_FEED_TOKEN) return console.log("map feed: no key yet, nothing sent");
  const doc = mapFeed(loadData(env.DATA_DIR || "data-branch"), readCache(env.CACHE_DIR || ".checker-cache"), cfg, new Date().toISOString());
  await sendFeed(doc, { token: env.NOTION_FEED_TOKEN, pageId: F.pageId, version: F.notionVersion, fetch: globalThis.fetch });
  console.log("map feed sent: " + doc.line);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
