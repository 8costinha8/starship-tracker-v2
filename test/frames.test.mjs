import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { cardPhoto, withFrame } from "../src/core/cards.mjs";

const cards = JSON.parse(readFileSync(new URL("../config/cards.json", import.meta.url)));
const cfg = { cards, milestones: {} };
const thumb = (id) => ({ url: `https://pbs.twimg.com/amplify_video_thumb/${id}/img/x.jpg`, rank: 1, credit: "SpaceX" });

test("a video post with a picked frame shows the frame, not X's thumbnail", () => {
  const p = cardPhoto({ milestone: "static_fire", event: { photo: thumb("2131794209266892800"), sources: [] } }, "B23", cfg);
  assert.equal(p.url, "images/frames/2131794209266892800.jpg");
  assert.equal(p.standard, false);
});

test("a video post with no picked frame keeps its thumbnail; photos are untouched", () => {
  assert.equal(withFrame(thumb("1"), cfg).url, thumb("1").url);
  const photo = { url: "https://pbs.twimg.com/media/abc.jpg", rank: 1 };
  assert.equal(withFrame(photo, cfg), photo);
});

test("every listed frame has its image file", () => {
  for (const id of cards.videoFrames) assert.ok(existsSync(new URL(`../public/images/frames/${id}.jpg`, import.meta.url)), id);
});

// ---- The checker picks frames for new video posts (cards.json > frameRules) ----
import { applyFrames } from "../src/core/cards.mjs";
import { videoOf } from "../src/checker/x.mjs";
import { frameCandidates, updateFrames } from "../src/checker/frames.mjs";
import { scoreFrame } from "../scripts/best-frame.mjs";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const full = loadConfig();
const vthumb = (id) => `https://pbs.twimg.com/amplify_video_thumb/${id}/img/t.jpg`;
const ev = (id, type, mediaId, rank = 1, at = "2026-12-19T10:00:00Z") => ({ id, type, vehicle: "B25", status: "done", at, updatedAt: at, photo: { url: vthumb(mediaId), rank } });
const post = (mediaId) => ({ id: mediaId + "0", media: [{ url: vthumb(mediaId), type: "video", video: `https://video.twimg.com/${mediaId}.mp4` }] });
const data = (events, posts, extra = {}) => ({ events, seen: { posts }, fast: { windows: [] }, ...extra });

test("a video post keeps its 720p file link from the read it already paid for", () => {
  const m = { type: "video", variants: [{ content_type: "application/x-mpegURL", url: "h.m3u8" }, { content_type: "video/mp4", bit_rate: 832000, url: "360.mp4" }, { content_type: "video/mp4", bit_rate: 2176000, url: "720.mp4" }, { content_type: "video/mp4", bit_rate: 10368000, url: "1080.mp4" }] };
  assert.equal(videoOf(m, 2500000).video, "720.mp4");
  assert.deepEqual(videoOf({ type: "photo" }), {});
});

test("static fires and launches are scored by flame, other updates by a clear frame, moves get none", () => {
  const d = data([ev("a", "static_fire", "11"), ev("b", "cryo", "12"), ev("c", "move", "13")], [post("11"), post("12"), post("13")]);
  const c = frameCandidates(d, full);
  assert.deepEqual(c.map((x) => [x.id, x.mode]).sort(), [["11", "flame"], ["12", "clear"]]);
});

test("each video is picked once, only for shown ranks, and only when the post came with its file", () => {
  const d = data([ev("a", "static_fire", "21"), ev("b", "cryo", "22", 3), ev("c", "cryo", "23")], [post("21"), post("22")], {});
  d.frames = { 21: { at: "x" } };
  assert.deepEqual(frameCandidates(d, full), []);
});

test("the checker saves the frame, lists it, and the app shows it instead of X's thumbnail", async () => {
  const d = data([ev("a", "static_fire", "31")], [post("31")]);
  const calls = [];
  const n = await updateFrames(d, full, { dataDir: mkdtempSync(join(tmpdir(), "fr-")), now: "2026-12-19T11:00:00Z", notes: [], pick: async (v, out, mode) => { calls.push([v, mode]); return { at: 4.5 }; } });
  assert.equal(n, 1);
  assert.deepEqual(calls, [["https://video.twimg.com/31.mp4", "flame"]]);
  assert.equal(d.frames["31"].second, 4.5);
  const shown = applyFrames(d.events, d.frames, "https://data/");
  assert.equal(shown[0].photo.url, "https://data/frames/31.jpg");
  assert.equal(shown[0].photo.videoThumb, vthumb("31"));
});

test("a failed pick is noted, tried once and never shown; the run carries on", async () => {
  const d = data([ev("a", "static_fire", "41"), ev("b", "cryo", "42", 1, "2026-12-19T09:00:00Z")], [post("41"), post("42")]);
  const notes = [];
  const n = await updateFrames(d, full, { dataDir: mkdtempSync(join(tmpdir(), "fr-")), now: "2026-12-19T11:00:00Z", notes, pick: async (v) => { if (v.includes("41")) throw new Error("video 404"); return { at: 1 }; } });
  assert.equal(n, 1);
  assert.match(notes[0], /41: video 404/);
  assert.deepEqual(frameCandidates(d, full), []);
  assert.equal(applyFrames(d.events, d.frames, "b/")[0].photo.url, vthumb("41"));
});

test("no frame work during a launch-night window, or when switched off", async () => {
  const win = { windows: [{ from: "2026-12-20T20:55:00Z", to: "2026-12-20T21:37:00Z" }] };
  const pick = async () => { throw new Error("must not run"); };
  const d = data([ev("a", "static_fire", "51")], [post("51")], { fast: win });
  assert.equal(await updateFrames(d, full, { dataDir: "/nope", now: "2026-12-20T21:00:00Z", notes: [], pick }), 0);
  const off = { ...full, cards: { ...full.cards, frameRules: { ...full.cards.frameRules, enabled: false } } };
  assert.equal(await updateFrames(data(d.events, d.seen.posts), off, { dataDir: "/nope", now: "2026-12-19T11:00:00Z", notes: [], pick }), 0);
});

test("clear mode picks the sharp frame; flame mode prefers the frame with flame", () => {
  const w = 8, flat = new Uint8Array(w * w * 3).fill(120);
  const edgy = flat.map((_, i) => ((Math.floor(i / 3) % 2) ? 200 : 60));
  const fire = flat.map((_, i) => [240, 140, 40][i % 3]);
  assert.ok(scoreFrame(edgy, w, "clear").score > scoreFrame(flat, w, "clear").score);
  assert.ok(scoreFrame(fire.map((v, i) => (Math.floor(i / 3) % 3 ? v : 0)), w, "flame").score > scoreFrame(edgy, w, "flame").score);
});

test("flight log story slots with a video get a frame too, scored by slot, and the strip shows it", async () => {
  const { applyStoryFrames } = await import("../src/core/cards.mjs");
  const story = { flight: 16, slots: [{ id: "rollout", photo: { url: vthumb("61"), rank: 3 } }, { id: "liftoff", photo: { url: vthumb("62"), rank: 4 } }, { id: "climbing", photo: null }] };
  const d = data([], [post("61"), post("62")], { flightsAuto: { stories: { 16: story } } });
  assert.deepEqual(frameCandidates(d, full).map((c) => [c.id, c.mode]), [["61", "clear"], ["62", "flame"]]);
  await updateFrames(d, full, { dataDir: mkdtempSync(join(tmpdir(), "fr-")), now: "2026-12-21T11:00:00Z", notes: [], pick: async () => ({ at: 2 }) });
  const shown = applyStoryFrames(d.flightsAuto.stories, d.frames, "https://data/");
  assert.equal(shown[16].slots[1].photo.url, "https://data/frames/62.jpg");
  assert.equal(shown[16].slots[2].photo, null);
});
