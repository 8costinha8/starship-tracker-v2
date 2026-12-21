// Re-reads the task of every stored pad_work event by the current rules (steps.json > pad_work: taskPatterns, wordsRequired,
// differentTasksApart), from the post text and AI answers already stored: no X reads, no AI calls. Use after those rules change.
// Dry run prints each change; --apply writes events.json. Running it twice changes nothing the second time.
// Usage: node scripts/reread-pad-tasks.mjs <data dir> [--apply]
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { padTaskOf } from "../src/core/readers.mjs";

const dir = process.argv[2], apply = process.argv.includes("--apply");
if (!dir) { console.error("usage: node scripts/reread-pad-tasks.mjs <data dir> [--apply]"); process.exit(1); }
const read = (f) => JSON.parse(readFileSync(join(dir, f), "utf8"));
const cfg = loadConfig(), doc = read("events.json"), ai = read("ai-answers.json"), answers = ai.answers || ai;
const posts = new Map(read("posts.json").posts.map((p) => [p.url, p]));
const taskOf = (e) => (e.detail && e.detail.task) || "other";

/** What the rules say this source reports: { task, at, prec }, or null when its post is no longer stored. */
function reading(e, s) {
  const p = posts.get(s.url);
  if (!p) return null;
  const d = ((answers[p.id] && answers[p.id].drafts) || []).find((x) => x.type === "pad_work");
  return { task: padTaskOf(p.text, d ? d.task : taskOf(e), cfg), at: (d && d.at) || p.createdAt, prec: (d && d.atPrecision) || "minute", posted: p.createdAt };
}

/** The first post to report this task dates it. */
const firstOf = (reads, task) => reads.map((x) => x.r).filter((r) => r.task === task).sort((a, b) => Date.parse(a.posted) - Date.parse(b.posted))[0];
const out = [], say = (e, was, now) => console.log(`${e.id} ${e.vehicle || e.place} ${e.at.slice(0, 16)}: ${was} -> ${now}`);
let changed = 0;
for (const e of doc.events) {
  out.push(e);
  if (e.type !== "pad_work") continue;
  const was = taskOf(e), reads = e.sources.map((s) => ({ s, r: reading(e, s) }));
  if (!reads.length || reads.some((x) => !x.r)) continue; // the words are gone: keep the record as it is
  const named = [...new Set(reads.map((x) => x.r.task).filter((t) => t !== "other"))];
  const first = named.includes(was) ? was : named[0] || "other";
  const rest = named.filter((t) => t !== first);
  if (first === was && !rest.length) continue;
  changed++;
  for (const t of rest) {
    const mine = reads.filter((x) => x.r.task === t), { at, prec } = firstOf(reads, t), id = `${e.id}-${t}`;
    if (doc.events.some((x) => x.id === id)) continue;
    const { forStep, what, ...detail } = e.detail;
    out.push({ ...structuredClone(e), id, at, atPrecision: prec, detail: { ...detail, task: t }, sources: mine.map((x) => x.s), photo: null });
    say({ ...e, id, at }, "(inside " + was + ")", t);
  }
  e.sources = reads.filter((x) => !rest.includes(x.r.task)).map((x) => x.s);
  if (first !== was) { say(e, was, first); e.detail.task = first; if (first !== "other") { const r = firstOf(reads, first); e.at = r.at; e.atPrecision = r.prec; } }
}
console.log(`${changed} event(s) changed${apply && changed ? ", written" : apply ? "" : " (dry run)"}`);
if (apply && changed) writeFileSync(join(dir, "events.json"), JSON.stringify({ ...doc, events: out }, null, 1) + "\n");
