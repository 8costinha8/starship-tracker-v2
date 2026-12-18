// The data branch on disk (a checkout of the 'data' branch) and its git commit. The checker never touches main.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { execFileSync } from "node:child_process";

const FILES = {
  events: ["events.json", { events: [] }], state: ["state.json", {}], pushes: ["pushes.json", { pushes: [] }],
  review: ["review.json", {}], usage: ["usage.json", { runs: [], days: {} }], aiLog: ["ai-log.json", { calls: [] }],
  flightsAuto: ["flights-auto.json", { flights: [] }], seen: ["posts.json", { posts: [] }],
  aiAnswers: ["ai-answers.json", { rulesVersion: null, answers: {} }], readingChanges: ["reading-changes.json", {}], fast: ["fast.json", { windows: [] }],
};
const REVIEW_KEYS = ["newType", "unnamed", "rejected", "photoReview", "needsFill", "filterSuggestions", "conflicts"];

const readJson = (p, dflt) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : structuredClone(dflt));

/** Everything the checker works with, read from <dataDir>/data. */
export function loadData(dataDir) {
  const d = {};
  for (const [k, [f, dflt]] of Object.entries(FILES)) d[k] = readJson(join(dataDir, "data", f), dflt);
  d.events = d.events.events || []; // events.json is { events: [...] }; the checker works on the list
  for (const k of REVIEW_KEYS) d.review[k] = d.review[k] || [];
  d.archive = {};
  const adir = join(dataDir, "data", "archive");
  if (existsSync(adir)) for (const f of readdirSync(adir)) if (/^flight-\d+\.json$/.test(f)) d.archive[f] = readJson(join(adir, f), {});
  return d;
}

/** path -> text, the exact bytes that would be written. */
export function serialise(d) {
  const out = {};
  for (const [k, [f]] of Object.entries(FILES)) out["data/" + f] = JSON.stringify(k === "events" ? { events: d.events } : d[k], null, 1) + "\n";
  for (const [f, v] of Object.entries(d.archive)) out["data/archive/" + f] = JSON.stringify(v, null, 1) + "\n";
  return out;
}

/** Same as serialise() minus what changes on every run (run times, cache stamps, usage, the AI log). */
export function meaningful(d) {
  const c = structuredClone(d);
  delete c.state.lastRunAt; delete c.usage; delete c.aiLog;
  if (c.state.health) { delete c.state.health.lastRun; delete c.state.health.lastRunMs; delete c.state.health.lastSuccess; }
  if (c.state.ll2) delete c.state.ll2.fetchedAt;
  if (c.state.news) delete c.state.news.fetchedAt;
  return JSON.stringify(c);
}

export function writeData(dataDir, d) {
  for (const [p, text] of Object.entries(serialise(d))) {
    const full = join(dataDir, p);
    mkdirSync(dirname(full), { recursive: true });
    if (!existsSync(full) || readFileSync(full, "utf8") !== text) writeFileSync(full, text);
  }
}

/** git add data/ + commit + push to the data branch; on a rejected push: pull --rebase and retry (3 tries). Never forces. */
export function gitCommit(dataDir, message, run = (args) => execFileSync("git", args, { cwd: dataDir, stdio: "pipe" }).toString()) {
  run(["add", "data"]);
  try { run(["diff", "--cached", "--quiet"]); return false; } catch { /* there are staged changes */ }
  run(["commit", "-q", "-m", message]);
  for (let i = 0; i < 3; i++) {
    try { run(["push", "-q", "origin", "HEAD:data"]); return true; } catch (e) {
      if (i === 2) throw e;
      run(["pull", "-q", "--rebase", "origin", "data"]);
    }
  }
  return true;
}

/** When live checking began: saved in state, else the first live run in the usage log (quiet runs commit nothing). */
export function liveSinceOf(d) {
  return d.state.liveSince || ((d.usage && d.usage.runs) || []).find((u) => u.mode === "run")?.at || null;
}

/** The Actions cache file (run times and usage rows not yet written), so quiet runs need no commit. */
export function readCache(cacheDir) {
  return readJson(join(cacheDir, "checker-cache.json"), { pending: [] });
}
export function writeCache(cacheDir, c) {
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(join(cacheDir, "checker-cache.json"), JSON.stringify(c));
}

/** data/posts.json: every post the live checker read, so a rebuild (backfill) never loses a live-found post. */
export function keepSeen(d, posts, cfg) {
  const have = new Set(d.seen.posts.map((p) => p.id));
  d.seen.posts.push(...posts.filter((p) => !have.has(p.id)));
  d.seen.posts.sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
  if (d.seen.posts.length > cfg.checker.seenKeep) d.seen.posts.splice(0, d.seen.posts.length - cfg.checker.seenKeep);
}
