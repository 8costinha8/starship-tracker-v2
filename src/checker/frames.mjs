// Best video frames (config/cards.json > frameRules). Its own hourly job (.github/workflows/frames.yml), apart from
// the checker: it can never delay an alert, and it writes only data/frames.json and data/frames/*.jpg, files the
// checker never touches. Never during a launch-night window. No AI and no extra X read: the video file comes with
// the post (media.fields=variants, src/checker/x.mjs > videoOf, kept in posts.json).
// For each update whose photo is X's automatic video thumbnail, it picks the best frame (scripts/best-frame.mjs,
// scored by the update's milestone: flame or clear) and saves it. The app shows the frame in place of the thumbnail
// (core/cards.mjs > applyFrames). Each video is tried once; a failure is recorded, never retried. Off: frameRules.enabled false.
// Usage: node src/checker/frames.mjs [--check]   (--check prints todo=N for the workflow and writes nothing)
import { mkdirSync, existsSync, rmSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { videoThumbId } from "../core/cards.mjs";
import { loadConfig } from "../core/load-config.node.mjs";
import { loadData, gitCommit } from "./store.mjs";

const inWindow = (d, now) => ((d.fast && d.fast.windows) || []).some((w) => Date.parse(w.from) <= Date.parse(now) && Date.parse(now) <= Date.parse(w.to));
const milestoneKey = (cfg, type) => ((cfg.stepById || {})[type] || (cfg.eventTypes || {})[type] || {}).milestone || "other";

/** The updates and flight log story slots still waiting for a frame: [{ id, video, mode, event }], newest first, at most maxPerRun. d.frames: frames.json. */
export function frameCandidates(d, cfg) {
  const R = (cfg.cards && cfg.cards.frameRules) || {}, done = d.frames || {};
  const videos = new Map();
  for (const p of d.seen.posts || []) for (const m of p.media || []) if (m.video) videos.set(m.url, m.video);
  const out = [], seen = new Set();
  const events = [...d.events].sort((a, b) => Date.parse(b.updatedAt || b.at || 0) - Date.parse(a.updatedAt || a.at || 0));
  for (const ev of events) {
    const p = ev.photo, id = p && videoThumbId(p.url);
    if (!id || done[id] || seen.has(id) || !(R.ranks || [1]).includes(p.rank)) continue;
    const mode = (R.byMilestone || {})[milestoneKey(cfg, ev.type)] || R.default || "clear";
    if (mode === "none" || !videos.has(p.url)) continue;
    seen.add(id);
    out.push({ id, video: videos.get(p.url), mode, event: ev.id });
  }
  // flight log photo story (cards.json > flightStory): every filled slot is shown, so any rank; scored by slot
  for (const story of Object.values((d.flightsAuto && d.flightsAuto.stories) || {}).sort((a, b) => b.flight - a.flight)) {
    for (const slot of story.slots || []) {
      const p = slot.photo, id = p && videoThumbId(p.url);
      if (!id || done[id] || seen.has(id) || !videos.has(p.url)) continue;
      const mode = (R.bySlot || {})[slot.id] || R.default || "clear";
      if (mode === "none") continue;
      seen.add(id);
      out.push({ id, video: videos.get(p.url), mode, event: "story-" + story.flight + "-" + slot.id });
    }
  }
  return out.slice(0, R.maxPerRun ?? 2);
}

function hasFfmpeg() {
  try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); return true; } catch { return false; }
}

/** d: { events, seen, fast, frames }. o: { dataDir, now, notes, fetch, pick (tests: async (video, outJpg, mode) => { at, score }) }. Returns how many frames were saved. */
export async function updateFrames(d, cfg, o) {
  const R = (cfg.cards && cfg.cards.frameRules) || {};
  try {
    if (!R.enabled || inWindow(d, o.now)) return 0;
    const todo = frameCandidates(d, cfg);
    if (!todo.length) return 0;
    const pick = o.pick || (hasFfmpeg() ? realPick(o.fetch, R) : null);
    if (!pick) { o.notes.push("frames: ffmpeg missing, " + todo.length + " waiting"); return 0; }
    const dir = join(o.dataDir, "data", "frames");
    mkdirSync(dir, { recursive: true });
    let saved = 0;
    d.frames = d.frames || {};
    for (const c of todo) {
      try {
        const r = await pick(c.video, join(dir, c.id + ".jpg"), c.mode);
        d.frames[c.id] = { event: c.event, mode: c.mode, at: o.now, second: r.at };
        saved++;
      } catch (e) {
        d.frames[c.id] = { event: c.event, failed: String((e && e.message) || e).slice(0, 120), at: o.now };
        o.notes.push("frames " + c.id + ": " + d.frames[c.id].failed);
      }
    }
    return saved;
  } catch (e) {
    o.notes.push("frames: " + String((e && e.message) || e).slice(0, 200));
    return 0;
  }
}

function realPick(fetch, R) {
  return async (video, outJpg, mode) => {
    const { download, pickFrame } = await import("../../scripts/best-frame.mjs");
    const file = join(tmpdir(), "frame-" + Date.now() + ".mp4");
    try {
      await download(video, file, { fetch, maxBytes: (R.maxMB || 80) * 1e6, ms: (R.timeoutSeconds || 60) * 1000 });
      return pickFrame(file, outJpg, mode);
    } finally { if (existsSync(file)) rmSync(file); }
  };
}

async function main() {
  const env = process.env, dataDir = env.DATA_DIR || "data-branch", cfg = loadConfig(), now = new Date().toISOString();
  const file = join(dataDir, "data", "frames.json");
  const d = { ...loadData(dataDir), frames: existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {} };
  const R = cfg.cards.frameRules || {};
  if (process.argv.includes("--check")) {
    const n = R.enabled && !inWindow(d, now) ? frameCandidates(d, cfg).length : 0;
    console.log("todo=" + n);
    if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, "todo=" + n + "\n");
    return;
  }
  const notes = [], saved = await updateFrames(d, cfg, { dataDir, now, notes, fetch: globalThis.fetch });
  console.log(JSON.stringify({ saved, notes }));
  if (!d.frames || !Object.keys(d.frames).length) return;
  writeFileSync(file, JSON.stringify(d.frames, null, 1) + "\n");
  gitCommit(dataDir, "frames: " + saved + " saved");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
