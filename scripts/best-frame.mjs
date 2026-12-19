// Best frame from an X video post, with no AI and no X API read.
// Usage: node scripts/best-frame.mjs <outDir> <postId> [postId ...]
// For each post: finds the video file through X's public embed data, samples
// frames every 0.5 s, scores them (sharp, well exposed, with a bright plume or
// sky), and saves the best one at full size as <outDir>/<postId>.jpg plus a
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

// Scores one frame (RGB pixels, width w). A static fire's best moment is the
// most visible flame: orange-yellow pixels, in a sharp, well exposed frame.
// Smoke alone is white, so it does not count as flame.
export function scoreFrame(px, w) {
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
  return { mean, sharp, flame, score: (flame + 0.002) * Math.sqrt(sharp) * exposure };
}

export function pickBest(scores) {
  const lo = Math.floor(scores.length * EDGE), hi = Math.ceil(scores.length * (1 - EDGE));
  let best = -1;
  for (let i = lo; i < hi; i++) if (best < 0 || scores[i].score > scores[best].score) best = i;
  return best;
}

async function run(outDir, arg) {
  const [id, direct] = arg.split("=");
  const url = direct || await videoUrl(id);
  if (!url) return { id, error: "no video" };
  const file = join(tmpdir(), `${id}.mp4`);
  writeFileSync(file, Buffer.from(await (await fetch(url)).arrayBuffer()));
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vf", `fps=${FPS},scale=${W}:-2,format=rgb24`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 28 });
  const probe = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vf", `scale=${W}:-2`, "-frames:v", "1", "-f", "image2pipe", "-vcodec", "ppm", "-"]);
  const h = Number(probe.toString("latin1").split(/\s+/)[2]);
  const size = W * h * 3, scores = [];
  for (let o = 0; o + size <= raw.length; o += size) scores.push(scoreFrame(raw.subarray(o, o + size), W));
  const best = pickBest(scores), at = best / FPS;
  execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(at), "-i", file, "-frames:v", "1", "-q:v", "2", join(outDir, `${id}.jpg`)]);
  const cols = 8, rows = Math.ceil(scores.length / cols);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", file, "-vf", `fps=${FPS},scale=240:-2,tile=${cols}x${rows}`, "-frames:v", "1", "-q:v", "4", join(outDir, `${id}-sheet.jpg`)]);
  return { id, video: url, frames: scores.length, best, at, score: scores[best] };
}

if (process.argv[1]?.endsWith("best-frame.mjs")) {
  const [outDir, ...ids] = process.argv.slice(2);
  mkdirSync(outDir, { recursive: true });
  const results = [];
  for (const id of ids) {
    try { results.push(await run(outDir, id)); } catch (e) { results.push({ id, error: String(e.message || e) }); }
    console.log(JSON.stringify(results.at(-1)));
  }
  writeFileSync(join(outDir, "results.json"), JSON.stringify(results, null, 1));
}
