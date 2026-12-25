// The watchdog (watchdog.yml): a second loop, apart from the checker and its keeper, that notices when no check has
// finished for a while (a crash at start, a broken keeper, a stuck queue) and tells Bernardo's phone, once when it stops
// and once when it is back. Config: checker.json > watchdog. Writes no data. It can't see GitHub Actions itself being down.
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { loadConfig } from "../core/load-config.node.mjs";
import { fill, londonParts } from "../core/util.mjs";
import { serviceAccount, accessToken, tokensFor, sendOne } from "./firebase.mjs";

const min = (a, b) => (Date.parse(a) - Date.parse(b)) / 60000;
const clock = (iso) => { const p = londonParts(iso); return String(p.h).padStart(2, "0") + ":" + String(p.mi).padStart(2, "0"); };

/**
 * What to tell, if anything. Pure. lastOk = when the last good check finished; toldFor = the lastOk of the stop already
 * told, or null; alert = the checker's own last alert (state.health.alert); blind = GitHub did not answer just now.
 */
export function judge({ lastOk, toldFor = null, windows = [], alert = null, blind = false, now }, cfg) {
  const W = cfg.checker.watchdog;
  if (!lastOk) return { say: null, toldFor };
  if (toldFor && Date.parse(lastOk) > Date.parse(toldFor))
    return { say: { title: W.text.backTitle, body: fill(W.text.backBody, { from: clock(toldFor), to: clock(lastOk) }) }, toldFor: null };
  const live = windows.some((w) => w.from <= now && now <= w.to);
  const limit = blind ? W.blindMinutes : live ? W.windowMinutes : W.silentMinutes;
  if (toldFor || min(now, lastOk) < limit) return { say: null, toldFor };
  if (alert && alert.sent && Date.parse(alert.at) > Date.parse(lastOk)) return { say: null, toldFor }; // the checker told this one itself
  return { say: { title: W.text.stopTitle, body: fill(W.text.stopBody, { from: clock(lastOk) }) }, toldFor: lastOk };
}

const gh = (repo, env, fetch) => async (path, init = {}) => {
  const r = await fetch("https://api.github.com/repos/" + repo + path, { ...init, signal: AbortSignal.timeout(20000),
    headers: { authorization: "Bearer " + env.GH_TOKEN, accept: "application/vnd.github+json", ...init.headers } });
  if (!r.ok) throw new Error("GitHub HTTP " + r.status + " for " + path.split("?")[0]);
  return r;
};

async function send(say, { cfg, env, fetch }) {
  const P = cfg.checker.pushes;
  if (P.send !== "admin") return true; // pushes are off: nothing to deliver
  const sa = serviceAccount(env.FIREBASE_SERVICE_ACCOUNT);
  if (!sa) throw new Error("FIREBASE_SERVICE_ACCOUNT missing or unreadable");
  const token = await accessToken(sa, fetch);
  const phones = await tokensFor("admin", sa, token, fetch);
  const got = await Promise.all(phones.map((p) => sendOne({ ...say, link: "" }, p, sa, token, P.siteUrl, P.icon, fetch)));
  return got.includes("ok");
}

/** One look. memo { lastOk, toldFor } is carried from look to look; an alert that reached no phone is tried again next time. */
export async function look(memo, o) {
  const { cfg, env, fetch, now, log = console.log } = o;
  const api = gh(env.REPO, env, fetch);
  const file = async (f) => (await api("/contents/data/" + f + "?ref=data", { headers: { accept: "application/vnd.github.raw+json" } })).json();
  let blind = false;
  try {
    const run = (await (await api("/actions/workflows/checker.yml/runs?status=success&per_page=1")).json()).workflow_runs[0];
    if (run && (!memo.lastOk || Date.parse(run.updated_at) > Date.parse(memo.lastOk))) memo.lastOk = run.updated_at;
  } catch (e) { blind = true; log("can't see the runs: " + e.message); }
  const windows = await file("fast.json").then((f) => f.windows || [], () => []);
  let r = judge({ ...memo, windows, blind, now }, cfg);
  // the checker's own alert is only looked up when there is a stop to tell
  if (r.say && r.toldFor) r = judge({ ...memo, windows, blind, now, alert: await file("state.json").then((s) => (s.health || {}).alert, () => null) }, cfg);
  if (r.say) {
    log(r.say.title + ": " + r.say.body);
    if (!(await send(r.say, o).catch((e) => { log("not sent: " + e.message); return false; }))) return memo;
  }
  memo.toldFor = r.toldFor;
  return memo;
}

async function main() {
  const env = process.env, cfg = loadConfig(), W = cfg.checker.watchdog;
  if (!W.enabled) return console.log("watchdog is off");
  const end = Date.now() + W.loopMinutes * 60000;
  const memo = { lastOk: null, toldFor: env.TOLD_FOR || null };
  while (Date.now() < end) {
    await look(memo, { cfg, env, fetch, now: new Date().toISOString() });
    await new Promise((done) => setTimeout(done, W.everyMinutes * 60000));
  }
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, "next=true\ntold_for=" + (memo.toldFor || "") + "\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
