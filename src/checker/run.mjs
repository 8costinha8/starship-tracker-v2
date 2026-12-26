// One checker run (guide section 12). Writes only the data branch checkout in DATA_DIR. Phase 5: pushes go to admin phones only (deliver.mjs).
// Order: cadence -> Launch Library / news (cached) -> X (since_id) -> filter -> AI -> resolve -> guards -> merge
// -> push decisions (recorded) -> daily dropped check -> archive flown flights -> save news -> send alerts -> write -> commit only if something changed.
import { readdirSync, readFileSync, appendFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadConfig } from "../core/load-config.node.mjs";
import { deorbitDue, cadenceInputs, shouldRunTick, fastWindows, fastInputs } from "../core/cadence.mjs";
import { vehicleKind } from "../core/util.mjs";
import { activeVehicles, llAssignments } from "../core/fleet.mjs";
import { flownFlights } from "../core/flown.mjs";
import { loadData, writeData, meaningful, gitCommit, readCache, writeCache, keepSeen, liveSinceOf } from "./store.mjs";
import { fetchPosts } from "./x.mjs";
import { ProviderFault } from "./ai.mjs";
import { refreshLaunchLibrary, refreshNews, refreshTimeline, refreshVehicles } from "./feeds.mjs";
import { processPosts, mergeLiftoff, takeBackLiftoff } from "./pipeline.mjs";
import { droppedCheck } from "./dropped.mjs";
import { archiveFlown } from "./archive.mjs";
import { autoFlown } from "../core/autolog.mjs";
import { updateStories } from "./story.mjs";
import { adminAlert } from "./alert.mjs";
import { deliver, deliverEarly, outbox } from "./deliver.mjs";
import { dateNews } from "../core/datenews.mjs";
import { dueReminders, postedLanding, returnDelayed } from "../core/reminders.mjs";
import { newCounters, flushUsage, countReposts } from "./usage.mjs";
import { backfill } from "./backfill.mjs";
import { seedAnswers, visibleLines, diffVisible } from "./answers.mjs";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const later = (a, b) => (!a ? b || null : !b ? a : Date.parse(a) >= Date.parse(b) ? a : b);
const fresher = (a, b) => (!a ? b || null : !b ? a : Date.parse(a.fetchedAt || 0) >= Date.parse(b.fetchedAt || 0) ? a : b);

export function lastFlownFlight(dir = join(repo, "content", "flights")) {
  return Math.max(0, ...readdirSync(dir).map((f) => Number((f.match(/^(\d+)\.json$/) || [])[1]) || 0));
}

/** The hand-written log cards: who flew on each flight. */
const logCards = (dir = join(repo, "content", "flights")) => readdirSync(dir).filter((f) => /^\d+\.json$/.test(f)).map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")));

/** Seed assignments (BUILD-PLAN Phase 3 item 2) when the record has none for that vehicle. */
export function seedAssignments(d, cfg, now) {
  for (const s of cfg.checker.seeds) {
    if (d.events.some((e) => e.type === "assignment" && e.vehicle === s.vehicle)) continue;
    d.events.push({ id: "seed-" + s.vehicle.toLowerCase(), vehicle: s.vehicle, vehicleKind: vehicleKind(s.vehicle), type: "assignment", status: "done", place: null, at: now, atPrecision: "day", flight: s.flight, detail: { flight: s.flight, seeded: true }, certainty: "confirmed", sources: [], photo: null, photoLock: false, createdAt: now, updatedAt: now });
  }
}

export async function runChecker(o) {
  const { cfg, dataDir, cacheDir, env, fetch, mode = "run", commit } = o;
  const now = o.now || new Date().toISOString(), log = o.log || console.log, started = Date.now();
  const d = loadData(dataDir), cache = readCache(cacheDir), st = d.state;
  st.lastRunAt = later(st.lastRunAt, cache.lastRunAt);
  st.ll2 = fresher(st.ll2, cache.ll2); st.news = fresher(st.news, cache.news);
  if (!st.ll2) delete st.ll2;
  if (!st.news) delete st.news;
  // the newest log card: hand-written (content/flights) or automatic once a mission ended (cards.json > autoLog)
  const lastFlown = Math.max(o.lastFlownFlight ?? lastFlownFlight(), autoFlown(d.flightsAuto.flights, cfg)), nextFlights = [lastFlown + 1, lastFlown + 2];
  seedAssignments(d, cfg, now);
  const tick = shouldRunTick({ ...cadenceInputs(d.events, st.ll2 && st.ll2.launches, nextFlights[0], now, cfg), now, lastRunAt: st.lastRunAt }, cfg);
  if (mode === "run" && !o.force) {
    if (!tick.run) { log("skip: " + tick.reason); return { ran: false, reason: tick.reason }; }
    log("run: " + tick.reason);
  }
  const before = meaningful(loadData(dataDir));
  const usage = newCounters(mode, now), notes = [];
  const seeding = env.SEEDING === "1" || mode === "backfill" || !st.sinceId;
  const ai = { cfg, key: env.XAI_API_KEY, model: env.AI_MODEL || cfg.checker.ai.model, fetch, usage, aiLog: d.aiLog.calls, now };
  seedAnswers(d, cfg);
  const RR = cfg.checker.readingRules || { version: 1 };
  const dryRun = env.DRY_RUN === "1" || mode === "dry-run";
  const bump = d.aiAnswers.rulesVersion != null && d.aiAnswers.rulesVersion !== RR.version;
  const snap = structuredClone(d), visBefore = bump || dryRun ? visibleLines(d, cfg, now) : null;
  const ctx = { store: true, reread: bump, cfg, now, xToken: env.X_BEARER_TOKEN, seeding, nextFlights, lastFlownFlight: lastFlown, flown: flownFlights(logCards(), d.flightsAuto.flights), launchNet: launchNetOf(st, nextFlights[0]), deorbitAt: deorbitDueOf(st, nextFlights[0], cfg), ai, stats: usage, fetch, notes, seed: () => seedAssignments(d, cfg, now) };
  let ok = true, error = null;
  try {
    if (!env.XAI_API_KEY) throw new ProviderFault("XAI_API_KEY is not set");
    if (mode === "backfill") await backfill(d, ctx);
    else {
      if (!env.X_BEARER_TOKEN) throw new ProviderFault("X_BEARER_TOKEN is not set");
      const feeds = { cfg, fetch, now, usage, notes, nextFlights, events: d.events, launchWindow: tick.cadence === cfg.checker.cadence.launchMinutes };
      await refreshLaunchLibrary(st, feeds).catch((e) => notes.push("Launch Library: " + e.message));
      ctx.launchNet = launchNetOf(st, nextFlights[0]); // fresh NET: a post can't call liftoff hours before it
      ctx.deorbitAt = deorbitDueOf(st, nextFlights[0], cfg); // nor the ship's return hours before its burn
      await refreshNews(st, feeds).catch((e) => notes.push("news: " + e.message));
      await refreshVehicles(st, feeds, nextFlights).catch((e) => notes.push("Launch Library vehicles: " + e.message));
      llAssignments(d.events, st.ll2 && st.ll2.launches, nextFlights, now); // before the posts: unnamed ones can then find their vehicle
      if (feeds.launchWindow) await refreshTimeline(st, feeds, nextFlights[0]).catch((e) => notes.push("Launch Library timeline: " + e.message));
      launchDateNews(d, st, nextFlights[0], cfg, now, seeding || dryRun || bump, usage); // a new date or time from Launch Library: one push
      const takenBack = takeBackLiftoff(d, st.ll2 && st.ll2.launches, ctx); // Launch Library went back from In Flight: undo its liftoff
      if (takenBack) { adminAlert(st, takenBack, now); notes.push(takenBack); }
      const lifted = mergeLiftoff(d, st.ll2 && st.ll2.launches, ctx); // Launch Library says it lifted off: 'Liftoff!' even if X fails below
      if (lifted && cfg.checker.pushes.earlyLiftoff && !dryRun && !bump && !seeding) { // sent and saved now, before X and the AI
        const save = async (msg) => { writeData(dataDir, d); return commit(msg); };
        await deliverEarly(d, { cfg, env, fetch, now, notes, save }).then((r) => { usage.pushesSent += r.sent || 0; }).catch((e) => notes.push("early pushes: " + String(e.message || e).slice(0, 200)));
      }
      const x = await fetchPosts({ cfg, token: env.X_BEARER_TOKEN, sinceId: st.sinceId, sinceIds: st.sinceIds, vehicles: activeVehicles(d.events, nextFlights), fetch });
      usage.xCalls += x.calls; usage.xPosts += x.read; countReposts(usage, x.posts);
      keepSeen(d, x.posts, cfg);
      if (!st.liveSince) st.liveSince = liveSinceOf(d) || now; // when live checking began
      await processPosts(d, x.posts, ctx);
      // only after the posts are merged: a failed run reads them again
      if (x.newestId) { st.sinceIds = { ...(st.sinceIds || {}), ...x.newestIds }; if (!st.sinceId || BigInt(x.newestId) > BigInt(st.sinceId)) st.sinceId = x.newestId; }
      await droppedCheck(d, ctx);
    }
    const archived = archiveFlown(d, cfg, now);
    if (archived.length) notes.push("archived flights " + archived.join(", "));
  } catch (e) {
    ok = false; error = String(e.message || e).slice(0, 300);
    if (e.status === 401 || e.status === 402 || e.status === 403) e = new ProviderFault(error);
    st.health = st.health || {};
    const fails = (st.health.failuresInRow || 0) + 1;
    if (e instanceof ProviderFault || fails >= 3) adminAlert(st, error, now);
  }
  updateStories(d, cfg, now, notes); // flight log photo story: own try/catch, can never stop the windows or pushes below
  // read by keeper.yml; written even when X or the AI failed this run (never blank the launch-night windows)
  const fl = (st.ll2 && st.ll2.launches || []).find((x) => x.flight === nextFlights[0]);
  const shipLandingAt = shipLandingPosted(d, fl, cfg, notes);
  d.fast = { flight: nextFlights[0], windows: fastWindows({ shipLandingAt, ...fastInputs(d.events, st.ll2 && st.ll2.launches, nextFlights[0], cfg) }, fl && fl.timeline, cfg), timeline: fl && fl.timeline ? "Launch Library" : "typical" };
  if (ok && (bump || dryRun)) {
    // rules-version gate: re-read answers are compared; a visible change waits for approval
    const visAfter = visibleLines(d, cfg, now);
    const visible = diffVisible(visBefore, visAfter);
    const apply = bump && !dryRun && (!visible.length || env.APPLY_READING === "1");
    const changes = { at: now, dryRun, fromVersion: snap.aiAnswers.rulesVersion, toVersion: RR.version, status: !bump ? "dry run" : apply ? "applied" : "waiting for yes", visible };
    if (!apply) {
      const keepChanges = changes;
      for (const k of Object.keys(d)) delete d[k];
      Object.assign(d, snap);
      d.readingChanges = keepChanges;
    } else {
      for (const [id, drafts] of Object.entries(ctx.rereadNew || {})) d.aiAnswers.answers[id] = { v: RR.version, at: now, drafts };
      d.aiAnswers.rulesVersion = RR.version;
      d.readingChanges = changes;
    }
    notes.push("reading rules: " + changes.status + ", " + visible.length + " visible differences");
  } else if (ok && d.aiAnswers.rulesVersion == null) d.aiAnswers.rulesVersion = RR.version;
  if (!dryRun && !seeding && mode === "run") {
    try { flightReminders(d, fl, cfg, now, shipLandingAt, ok, usage); } catch (e) { notes.push("reminders: " + String(e.message || e).slice(0, 200)); }
    const box = cfg.checker.pushes.send === "admin" ? outbox(d, cfg, now) : null;
    if (box && box.send.length) { // the news is saved first, so an app opened from the alert already shows it; liftoff goes out before this (deliverEarly)
      try { writeData(dataDir, d); await commit("checker: news saved, alerts next"); } catch (e) { notes.push("save before alerts: " + String(e.message || e).slice(0, 200)); }
    }
    try { const r = await deliver(d, { cfg, env, fetch, now, notes }); usage.pushesSent += r.sent || 0; }
    catch (e) { notes.push("pushes: " + String(e.message || e).slice(0, 200)); }
  }
  const h = (st.health = st.health || {});
  h.lastRun = now; h.lastRunMs = Date.now() - started;
  if (ok) { h.lastSuccess = now; h.failuresInRow = 0; } else { h.failuresInRow = (h.failuresInRow || 0) + 1; h.lastError = error; h.lastErrorAt = now; }
  st.lastRunAt = now;
  const row = { ...usage, ok, ms: Date.now() - started };
  cache.pending = [...(cache.pending || []), row];
  const changed = meaningful(d) !== before;
  const oldest = cache.pending[0];
  const flushDue = oldest && Date.parse(now) - Date.parse(oldest.at) >= cfg.checker.usage.flushMinutes * 60000;
  let committed = false;
  if (changed || flushDue || mode === "backfill") {
    flushUsage(d.usage, cache.pending, cfg);
    cache.pending = [];
    writeData(dataDir, d);
    const what = changed ? [usage.merged + " drafts merged", usage.pushesRecorded + " pushes recorded", usage.pushesSent ? usage.pushesSent + " sent" : null, ok ? null : "failed"].filter(Boolean).join(", ") : "usage";
    committed = await commit((mode === "backfill" ? "backfill: " : "checker: ") + what);
  }
  cache.lastRunAt = now; cache.ll2 = st.ll2 || null; cache.news = st.news || null;
  writeCache(cacheDir, cache);
  log("done: " + JSON.stringify({ ok, error, seeding, changed, committed, ...row, notes }));
  return { ran: true, ok, error, seeding, changed, committed, usage: row, notes };
}

async function main() {
  const env = process.env;
  const dataDir = env.DATA_DIR || "data-branch";
  const r = await runChecker({
    cfg: loadConfig(), dataDir, cacheDir: env.CACHE_DIR || ".checker-cache", env, fetch: globalThis.fetch,
    mode: env.MODE || "run", force: env.FORCE === "true", commit: async (msg) => gitCommit(dataDir, msg),
  });
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, "ran=" + Boolean(r.ran) + "\n");
  if (r.ran && !r.ok) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

/** Launch Library's NET for the next flight, so a post can't call liftoff hours early (guards.mjs). */
function launchNetOf(st, flight) {
  const l = ((st.ll2 && st.ll2.launches) || []).find((x) => x.flight === flight);
  return (l && l.net) || null;
}

/** When the next flight's ship is due to start its deorbit burn (cadence.mjs), from Launch Library's timeline; null when unknown. */
function deorbitDueOf(st, flight, cfg) { // a function, not a const: main() above runs before a const here exists
  return deorbitDue(((st.ll2 && st.ll2.launches) || []).find((x) => x.flight === flight), cfg);
}

/** Launch date pushes: compares the next flight's Launch Library date with the last one told (state.dateNews). */
function launchDateNews(d, st, flight, cfg, now, quiet, usage) {
  const l = ((st.ll2 && st.ll2.launches) || []).find((x) => x.flight === flight) || null;
  const r = dateNews(l, st.dateNews, cfg, st.ll2 && st.ll2.fetchedAt, quiet, now, d.pushes.pushes);
  if (r.memo) st.dateNews = r.memo;
  if (!r.push) return;
  const { kind, ...p } = r.push;
  d.pushes.pushes.push({ eventId: null, news: "launch_date|" + flight, type: "launch_date", flight, status: "done", rev: 0, ...p, at: now, sent: false, note: "Launch Library " + kind });
  usage.pushesRecorded++;
}

/** The next flight's ship, as its vehicle id ("S43"), or null. */
function shipOf(d, flight) {
  return activeVehicles(d.events, [flight]).find((v) => vehicleKind(v) === "ship") || null;
}

/** The ship's landing time stated in X posts (reminders.mjs), or null. A fault here can never stop the windows or the pushes. */
function shipLandingPosted(d, launch, cfg, notes) {
  try { return launch ? postedLanding(d.seen.posts, d.aiAnswers.answers, launch, shipOf(d, launch.flight), cfg) : null; }
  catch (e) { notes.push("landing time from posts: " + String(e.message || e).slice(0, 200)); return null; }
}

/** Reminders shortly before a planned moment of the flight (checker.json > pushes.reminders), once per flight and time. */
function flightReminders(d, launch, cfg, now, posted, xOk, usage) {
  if (!launch) return;
  for (const { key, ...p } of dueReminders({ launch, events: d.events, ship: shipOf(d, launch.flight), posted, delayed: returnDelayed(d.seen.posts, launch, cfg, now), pushLog: d.pushes.pushes, xOk, now }, cfg)) {
    d.pushes.pushes.push({ eventId: null, type: "reminder", flight: launch.flight, status: "planned", rev: 0, ...p, at: now, sent: false, note: "reminder: " + key });
    usage.pushesRecorded++;
  }
}
