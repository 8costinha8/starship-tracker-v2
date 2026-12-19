// Re-reads the launch day of every stored launch_date source by the current rule (config/words.json > readers.launchDate),
// from the post text already stored in posts.json: no X reads, no AI calls. Use after that rule changes.
// Dry run prints each change and the Launch date history before and after; --apply writes events.json.
// Usage: node scripts/reread-launch-days.mjs <data dir> [--apply]
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { launchDayOf } from "../src/core/readers.mjs";
import { launchDateHistory } from "../src/core/history.mjs";

const dir = process.argv[2], apply = process.argv.includes("--apply");
if (!dir) { console.error("usage: node scripts/reread-launch-days.mjs <data dir> [--apply]"); process.exit(1); }
const cfg = loadConfig(), file = join(dir, "events.json");
const doc = JSON.parse(readFileSync(file, "utf8"));
const posts = new Map(JSON.parse(readFileSync(join(dir, "posts.json"), "utf8")).posts.map((p) => [p.url, p]));
const flights = [...new Set(doc.events.filter((e) => e.type === "launch_date").map((e) => e.flight))];
const lines = (evs) => Object.fromEntries(flights.map((f) => [f, launchDateHistory(evs, f, cfg).map((h) => h.line)]));
const before = lines(doc.events);
let changed = 0;
for (const e of doc.events.filter((x) => x.type === "launch_date")) {
  for (const s of e.sources || []) {
    const p = posts.get(s.url);
    if (!p || !s.net) continue;
    const day = launchDayOf(p.text, p.createdAt, cfg);
    if (!day || day.net === s.net || (day.flight != null && day.flight !== e.flight)) continue;
    console.log(`Flight ${e.flight}: ${s.url} ${s.net} -> ${day.net}`);
    s.net = day.net; changed++;
  }
}
const after = lines(doc.events);
for (const f of flights) if (JSON.stringify(before[f]) !== JSON.stringify(after[f])) console.log(`Flight ${f} history before:\n  ${before[f].join("\n  ")}\nafter:\n  ${after[f].join("\n  ")}`);
console.log(`${changed} source(s) changed${apply && changed ? ", written" : apply ? "" : " (dry run)"}`);
if (apply && changed) writeFileSync(file, JSON.stringify(doc, null, 1) + "\n");
