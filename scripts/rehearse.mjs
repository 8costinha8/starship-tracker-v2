// Notifications rehearsal: plays a past stretch of real posts through today's checker and lists every push it would send.
// Free and safe: posts, AI readings, run times and Launch Library's answers all come from the data branch's own history, so it makes
// no X, Grok or Launch Library call, sends nothing to any phone and writes nothing outside a temporary folder.
//   node scripts/rehearse.mjs --from 2026-12-18T14:00 --to 2026-12-22T20:30 [--data origin/data] [--out result.json] [--notes]
//   ... --fixture tests/fixtures/flight16-week.json.gz   saves the stretch as a small test (test/flight16-week.test.mjs)
import { execFileSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { runChecker, lastFlownFlight } from "../src/checker/run.mjs";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
const git = (...a) => execFileSync("git", a, { cwd: repo, maxBuffer: 256 << 20, stdio: ["ignore", "pipe", "ignore"] }).toString();
const reply = (body, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(body), json: async () => body });
const FILES = ["events.json", "state.json", "pushes.json", "review.json", "flights-auto.json", "posts.json", "ai-answers.json", "fast.json"];

/** A stored post back in the shape X sends it (x.mjs normalise reads it again). */
export function asTweet(p) {
  const t = { id: p.id, author_id: p.authorId, text: p.text, created_at: p.createdAt, in_reply_to_user_id: p.inReplyToUserId || undefined };
  const media = (p.media || []).map((m, i) => ({ media_key: p.id + "_" + i, type: m.type, width: m.width, height: m.height, [m.type === "photo" ? "url" : "preview_image_url"]: m.url, ...(m.video ? { variants: [{ content_type: "video/mp4", bit_rate: 1, url: m.video }] } : {}) }));
  if (media.length) t.attachments = { media_keys: media.map((m) => m.media_key) };
  const q = p.quoted && { id: p.quoted.url.split("/").pop(), author_id: "q" + p.quoted.handle, handle: p.quoted.handle };
  if (q) t.referenced_tweets = [{ type: "quoted", id: q.id }];
  return { t, media, users: [{ id: p.authorId, username: p.handle }, ...(q ? [{ id: q.author_id, username: q.handle }] : [])], quoted: q ? [{ id: q.id, author_id: q.author_id, text: "" }] : [] };
}

/** Launch Library's answers over time, from the state.json of every data commit in the stretch: [{ at, launches }]. */
function launchHistory(ref, from, to) {
  const out = [];
  for (const c of git("log", ref, "--reverse", "--format=%H", "--since=" + from, "--until=" + to, "--", "data/state.json").split("\n").filter(Boolean)) {
    const ll = JSON.parse(git("show", c + ":data/state.json")).ll2;
    if (ll && (!out.length || out.at(-1).at !== ll.fetchedAt)) out.push({ at: ll.fetchedAt, launches: ll.launches });
  }
  return out;
}
const iso = (min) => (min < 0 ? "-" : "") + "PT" + Math.round(Math.abs(min) * 60) + "S";
const asLaunch = (l) => ({ id: l.id, name: l.name, net: l.net, net_precision: { name: l.precision }, status: { abbrev: l.status }, rocket: { configuration: { variant: String(l.version || "").replace(/^V/, "Version ") } },
  mission: { description: l.mission }, pad: l.pad ? { name: l.pad, location: { name: l.location } } : null, timeline: (l.timeline || []).map((x) => ({ type: { abbrev: x.what.split(" | ")[0], description: x.what.split(" | ")[1] }, relative_time: iso(x.minutes) })) });

/** Plays the stretch and returns { pushes, events, archived, review }. `inputs` = the files and histories read below, so tests can pass their own. */
export async function rehearse({ base: full, posts, answers, runs, launches, cfg: rules = loadConfig(), log = () => {} }) {
  // Quick: logs stay short, and the old posts and readings are left out (nothing reads them; every post read here has its answer in `answers`).
  const cfg = { ...rules, checker: { ...rules.checker, ai: { ...rules.checker.ai, logKeep: 1 }, usage: { ...rules.checker.usage, keepRuns: 5 } } };
  const base = { ...full, "posts.json": { posts: [] }, "ai-answers.json": { rulesVersion: rules.checker.readingRules.version, answers: {} } };
  const dir = mkdtempSync(join(tmpdir(), "rehearse-")), data = join(dir, "data", "data");
  mkdirSync(data, { recursive: true });
  for (const [f, v] of Object.entries(base)) writeFileSync(join(data, f), JSON.stringify(v));
  const key = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" });
  const env = { X_BEARER_TOKEN: "x", XAI_API_KEY: "k", FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ client_email: "rehearsal", private_key: key, project_id: "rehearsal" }) };
  let now = null;
  const llNow = () => { let hit = launches[0]; for (const h of launches) if (h.at <= now) hit = h; return hit ? hit.launches : []; };
  const fetch = async (url, o = {}) => {
    url = String(url);
    if (url.startsWith("https://api.x.com/")) {
      const q = new URL(url).searchParams, since = q.get("since_id"), from = [...q.get("query").matchAll(/from:(\w+)/g)].map((m) => m[1].toLowerCase());
      const hit = posts.filter((p) => p.createdAt <= now && (!since || BigInt(p.id) > BigInt(since)) && from.includes(p.handle.toLowerCase())).reverse().map(asTweet);
      if (!hit.length) return reply({ meta: { result_count: 0 } });
      return reply({ data: hit.map((h) => h.t), includes: { users: hit.flatMap((h) => h.users), media: hit.flatMap((h) => h.media), tweets: hit.flatMap((h) => h.quoted) }, meta: { newest_id: hit[0].t.id, result_count: hit.length } });
    }
    if (url.startsWith("https://api.x.ai/")) { // a post the real run read has its stored answer; one it never read reads as nothing
      const asked = posts.filter((p) => String(o.body).includes(p.id));
      return reply({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ drafts: asked.flatMap((p) => (answers[p.id] ? answers[p.id].drafts : [])) }) }] }] });
    }
    if (url === cfg.raw.sources.apis.launchLibrary.url) return reply({ results: llNow().map(asLaunch) });
    const one = llNow().find((l) => l.id && url.includes(l.id));
    if (one) return reply({ ...asLaunch(one), rocket: { launcher_stage: one.vehicles && one.vehicles.booster ? [{ launcher: { serial_number: one.vehicles.booster } }] : [], spacecraft_stage: one.vehicles && one.vehicles.ship ? [{ spacecraft: { serial_number: one.vehicles.ship } }] : [] } });
    if (url.startsWith("https://oauth2.googleapis.com/")) return reply({ access_token: "t" });
    if (url.includes("documents:runQuery")) return reply([{ document: { name: "subscribers/rehearsal" } }]);
    return reply({ results: [] }); // phones and news: accepted, nothing leaves this machine
  };
  try {
    for (const at of runs) {
      now = at;
      const r = await runChecker({ cfg, dataDir: join(dir, "data"), cacheDir: join(dir, "cache"), env, fetch, now, force: true, lastFlownFlight: base.lastFlown ?? lastFlownFlight(), commit: async () => true, log: () => {} });
      if (r.error) log(at + " failed: " + r.error);
      for (const n of r.notes || []) if (!/^pushes: \d+ of/.test(n)) log(at + " " + n);
    }
    const read = (f) => JSON.parse(readFileSync(join(data, f), "utf8"));
    const old = new Set((base["pushes.json"].pushes || []).map((p) => p.at + p.body));
    return { pushes: read("pushes.json").pushes.filter((p) => !old.has(p.at + p.body)), events: read("events.json").events, archived: read("flights-auto.json").flights || [], review: read("review.json"), state: read("state.json") };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** The rehearsal's inputs from the data branch's history. */
export function fromHistory({ from, to, ref = "origin/data" }) {
  const start = git("log", ref, "-1", "--format=%H", "--until=" + from).trim();
  const at = (c, f) => { try { return JSON.parse(git("show", c + ":data/" + f)); } catch { return null; } };
  const base = {};
  for (const f of FILES) { const v = at(start, f); if (v) base[f] = v; }
  const posts = at(ref, "posts.json").posts, answers = at(ref, "ai-answers.json").answers;
  const real = at(ref, "usage.json").runs.filter((r) => r.at >= from && r.at <= to && r.mode === "run");
  return { base, posts, answers, runs: real.map((r) => r.at), launches: launchHistory(ref, from, to) };
}

/** The same stretch, small enough to keep as a test: posts that gave no reading go, and so do the quiet runs between posts. Kept: every run with
 * a new post, the runs after a Launch Library change (two reads must agree), the minutes before a planned return, and the morning recap's run. */
export function trimmed({ base, posts, answers, runs, launches, to }) {
  const since = BigInt(base["state.json"].sinceId || 0);
  const read = posts.filter((p) => BigInt(p.id) > since && p.createdAt <= to && answers[p.id] && answers[p.id].drafts.length);
  const changes = launches.filter((h, i) => !i || JSON.stringify(h.launches) !== JSON.stringify(launches[i - 1].launches));
  const kept = [], recapped = new Set();
  let last = "", settle = 0;
  for (const at of runs) {
    const fresh = (t) => t > last && t <= at;
    if (changes.some((h) => fresh(h.at))) settle = 3;
    const ll = changes.filter((h) => h.at <= at).at(-1), next = ll && ll.launches[0];
    const due = next && (next.timeline || []).some((x) => { const min = (Date.parse(next.net) + x.minutes * 60000 - Date.parse(at)) / 60000; return /deorbit|catch|landing/i.test(x.what) && min > -2 && min < 13; });
    const recap = at.slice(11, 16) >= "08:45" && !recapped.has(at.slice(0, 10));
    if (!read.some((p) => fresh(p.createdAt)) && !due && !recap && settle <= 0) continue;
    if (recap) recapped.add(at.slice(0, 10));
    kept.push(at); last = at; settle--;
  }
  const slim = (e) => ({ ...e, photo: null, versions: undefined, sources: (e.sources || []).map((s) => ({ ...s, media: [] })) });
  const few = { "events.json": { events: base["events.json"].events.map(slim) }, "state.json": { ...base["state.json"], mediaCache: undefined, dropped: undefined, news: undefined }, "pushes.json": base["pushes.json"], "flights-auto.json": base["flights-auto.json"] || { flights: [] } };
  return { base: few, posts: read.map((p) => ({ ...p, media: [] })), answers: Object.fromEntries(read.map((p) => [p.id, { drafts: answers[p.id].drafts }])), runs: kept, launches: changes };
}

async function main() {
  const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i === -1 ? d : process.argv[i + 1]; };
  const from = arg("from"), to = arg("to", new Date().toISOString());
  if (!from) throw new Error("say when to start, e.g. --from 2026-12-18T14:00");
  const z = (s) => new Date(/Z$|[+-]\d\d:\d\d$/.test(s) ? s : s + "Z").toISOString();
  let input = fromHistory({ from: z(from), to: z(to), ref: arg("data", "origin/data") });
  if (arg("fixture")) { input = trimmed({ ...input, to: z(to) }); writeFileSync(arg("fixture"), gzipSync(JSON.stringify(input), { level: 9 })); }
  const r = await rehearse({ ...input, log: process.argv.includes("--notes") ? console.error : undefined });
  if (arg("out")) writeFileSync(arg("out"), JSON.stringify(r, null, 1));
  for (const p of r.pushes) console.log(p.at.slice(5, 16).replace("T", " "), p.sent ? "SENT" : p.held ? "held" : " -- ", (p.type || "").padEnd(15), p.title, "|", p.body);
  console.log(r.pushes.filter((p) => p.sent).length + " pushes over " + input.runs.length + " runs, " + input.posts.filter((p) => p.createdAt >= z(from) && p.createdAt <= z(to)).length + " posts");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
