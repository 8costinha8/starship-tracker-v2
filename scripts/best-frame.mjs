// Best frame from an X video post, with no AI and no X API read.
// Usage: node scripts/best-frame.mjs [--clear] <outDir> <postId> [postId ...]
// The checker uses pickFrame for new video posts (src/checker/frames.mjs).
// For each post: finds the video file through X's public embed data, samples
// frames every 0.5 s, scores them (sharp, well exposed, with a bright plume or
// sky; dark and split-screen frames only when there is nothing else), and saves the best one at full size as <outDir>/<postId>.jpg plus a
// contact sheet <postId>-sheet.jpg of every sampled frame for checking.
// Needs ffmpeg on the PATH. Frames near the start and end are skipped
// (title cards and fades).
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const FPS = 2, W = 160, EDGE = 0.06;

export function embedToken(id) {
  return ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, "");
}

// The video file of a post, from the official X API (one post read).
export async function videoUrl(id) {
  const token = process.env.X_BEARER_TOKEN;
  if (token) {
    const r = await fetch(`https://api.x.com/2/tweets/${id}?expansions=attachments.media_keys&media.fields=variants,type`, { headers: { authorization: "Bearer " + token } });
    if (!r.ok) throw new Error(`x ${id}: ${r.status}`);
    const media = ((await r.json()).includes?.media || []).find((m) => m.variants);
    const mp4 = (media?.variants || []).filter((v) => v.content_type === "video/mp4");
    mp4.sort((a, b) => (b.bit_rate || 0) - (a.bit_rate || 0));
    return mp4[0]?.url || null;
  }
  const r = await fetch(`https://cdn.syndication.twimg.com/tweet-result?id=${id}&token=${embedToken(id)}`);
  if (!r.ok) throw new Error(`embed ${id}: ${r.status}`);
  const j = await r.json();
  const media = (j.mediaDetails || []).find((m) => m.video_info);
  const mp4 = (media?.video_info?.variants || []).filter((v) => v.content_type === "video/mp4");
  mp4.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
  return mp4[0]?.url || null;
}

// Scores one frame (RGB pixels, width w). mode "flame" (static fires, launches):
// the most visible flame, orange-yellow pixels, in a sharp, well exposed frame;
// smoke alone is white, so it does not count as flame. mode "clear" (everything
// else): the sharpest well exposed frame.
export function scoreFrame(px, w, mode = "flame") {
  const n = px.length / 3, h = n / w, grey = new Float32Array(n);
  let sum = 0, fire = 0;
  for (let i = 0; i < n; i++) {
    const r = px[3 * i], g = px[3 * i + 1], b = px[3 * i + 2];
    grey[i] = 0.299 * r + 0.587 * g + 0.114 * b; sum += grey[i];
    if (r > 190 && g > 70 && g < 215 && b < 150 && r - b > 90) fire++;
  }
  const mean = sum / n;
  let lap = 0, m = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, d = 4 * grey[i] - grey[i - 1] - grey[i + 1] - grey[i - w] - grey[i + w];
    lap += d * d; m++;
  }
  const sharp = lap / m, flame = fire / n;
  const exposure = mean < 35 || mean > 225 ? 0.2 : 1;
  const weight = mode === "clear" ? 1 : flame + 0.002;
  return { mean, sharp, flame, score: weight * Math.sqrt(sharp) * exposure };
}

// Why a frame should not be shown, or null (25 Dec 2026, after Flight 16's log).
// "dark": the picture is dim and nothing in it is lit. A lit ship against black space passes. The webcast's
// dials along the bottom are left out, because their white numbers would make any frame look lit.
// "split": two or more cameras side by side. Either black bars above and below with one straight seam between
// them (SpaceX), or a thin, evenly bright line from top to bottom (NSF). A seam alone is not enough: a tower or a
// rocket close up makes one too.
export function frameFlaw(px, w) {
  const h = px.length / 3 / w, g = (x, y) => { const i = 3 * (y * w + x); return 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]; };
  const y0 = Math.floor(h * 0.08), y1 = Math.floor(h * 0.7), pic = [];
  for (let y = y0; y < Math.floor(h * 0.82); y++) for (let x = 0; x < w; x++) pic.push(g(x, y));
  pic.sort((a, b) => a - b);
  const mean = pic.reduce((a, b) => a + b, 0) / pic.length;
  if (mean < 60 && pic[Math.floor(pic.length * 0.98)] < 100) return "dark";

  const black = (y) => { let n = 0; for (let x = 0; x < w; x++) if (g(x, y) >= 16) n++; return n <= w * 0.03; };
  let bar = 0;
  while (bar < h && black(bar)) bar++;
  const from = Math.max(bar + 1, y0), rows = y1 - from;
  if (rows < h * 0.2) return null;
  const side = (a, b) => { let t = 0; for (let y = from; y < y1; y++) for (let x = a; x < b; x++) t += g(x, y); return t / (rows * (b - a)); };
  for (let x = 8; x < w - 8; x++) {
    let up = 0, down = 0;
    const line = []; // rows where this column, or it and the next, is brighter than both sides
    for (let y = from; y < y1; y++) {
      const v = Math.max(g(x, y), g(x + 1, y)), d = g(x, y) - g(x - 1, y);
      if (d > 8) up++;
      if (d < -8) down++;
      if (v - g(x - 1, y) > 8 && v - g(x + 2, y) > 8) line.push(v);
    }
    line.sort((a, b) => a - b);
    if (line.length >= rows * 0.95 && line[Math.floor(line.length * 0.9)] - line[Math.floor(line.length * 0.1)] < 25) return "split";
    if (bar >= h * 0.12 && Math.max(up, down) >= rows * 0.8 && side(0, x) >= 16 && side(x, w) >= 16) return "split";
  }
  return null;
}

// The highest score among clean frames that are not next to a flawed one (a cut or a fade), else among
// clean frames, else among all: a video that is split-screen throughout still gives its best frame.
export function pickBest(scores) {
  const lo = Math.floor(scores.length * EDGE), hi = Math.ceil(scores.length * (1 - EDGE));
  const clean = (i) => !scores[i]?.flaw;
  for (const ok of [(i) => clean(i - 1) && clean(i) && clean(i + 1), clean, () => true]) {
    let best = -1;
    for (let i = lo; i < hi; i++) if (ok(i) && (best < 0 || scores[i].score > scores[best].score)) best = i;
    if (best >= 0) return best;
  }
  return -1;
}

// Downloads a video to a temp file. Refuses one over maxBytes or slower than ms.
export async function download(url, file, { fetch = globalThis.fetch, maxBytes = 80e6, ms = 60000 } = {}) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`video ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > maxBytes) throw new Error(`video too large (${Math.round(buf.length / 1e6)} MB)`);
  writeFileSync(file, buf);
}

// The best frame of a video file, saved full size as outJpg. Returns { frames, best, at, score }.
export function pickFrame(file, outJpg, mode = "flame") {
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vf", `fps=${FPS},scale=${W}:-2,format=rgb24`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 28 });
  const probe = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vf", `scale=${W}:-2`, "-frames:v", "1", "-f", "image2pipe", "-vcodec", "ppm", "-"]);
  const h = Number(probe.toString("latin1").split(/\s+/)[2]);
  const size = W * h * 3, scores = [];
  for (let o = 0; o + size <= raw.length; o += size) {
    const px = raw.subarray(o, o + size);
    scores.push({ ...scoreFrame(px, W, mode), flaw: frameFlaw(px, W) });
  }
  if (!scores.length) throw new Error("no frames");
  const best = pickBest(scores), at = best / FPS;
  execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(at), "-i", file, "-frames:v", "1", "-q:v", "2", outJpg]);
  return { frames: scores.length, best, at, score: scores[best] };
}

async function run(outDir, arg, mode) {
  const [id, direct] = arg.split("=");
  const url = direct || await videoUrl(id);
  if (!url) return { id, error: "no video" };
  const file = join(tmpdir(), `${id}.mp4`);
  await download(url, file, { maxBytes: 1e9, ms: 300000 });
  const picked = pickFrame(file, join(outDir, `${id}.jpg`), mode);
  const cols = 8, rows = Math.ceil(picked.frames / cols);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", file, "-vf", `fps=${FPS},scale=240:-2,tile=${cols}x${rows}`, "-frames:v", "1", "-q:v", "4", join(outDir, `${id}-sheet.jpg`)]);
  return { id, video: url, ...picked };
}

if (process.argv[1]?.endsWith("best-frame.mjs")) {
  const args = process.argv.slice(2), mode = args[0] === "--clear" ? (args.shift(), "clear") : "flame";
  const [outDir, ...ids] = args;
  mkdirSync(outDir, { recursive: true });
  const results = [];
  for (const id of ids) {
    try { results.push(await run(outDir, id, mode)); } catch (e) { results.push({ id, error: String(e.message || e) }); }
    console.log(JSON.stringify(results.at(-1)));
  }
  writeFileSync(join(outDir, "results.json"), JSON.stringify(results, null, 1));
}
