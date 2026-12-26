// Corrects stored arrivals that only an old quoted post told (steps.json > staleNews.quotedArrival): the post joins the arrival it was about,
// and what the event's other posts said is merged again under the same id. From stored posts and AI answers: no X reads, no AI calls.
// Dry run prints each change; --apply writes events.json. Running it twice changes nothing the second time.
// Usage: node scripts/fold-quoted-arrivals.mjs <data dir> [--apply]
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { mergeDraft, toMergeDraft } from "../src/core/index.mjs";
import { postTime, quotedArrival } from "../src/core/jumps.mjs";

const dir = process.argv[2], apply = process.argv.includes("--apply");
if (!dir) { console.error("usage: node scripts/fold-quoted-arrivals.mjs <data dir> [--apply]"); process.exit(1); }
const read = (f) => JSON.parse(readFileSync(join(dir, f), "utf8"));
const cfg = loadConfig(), doc = read("events.json"), ai = read("ai-answers.json"), answers = ai.answers || ai;
const posts = new Map(read("posts.json").posts.map((p) => [p.url, p]));
const gap = (a, b) => Math.abs(Date.parse(a) - Date.parse(b));
const line = (e) => `${e.vehicle || "unnamed " + e.vehicleKind} ${e.type} ${e.status} ${e.place} ${e.at.slice(0, 16)} (${e.sources.length} sources)`;
let events = doc.events, changed = 0;

for (const e of doc.events) {
  if (e.type !== "move" || e.status !== "done") continue;
  const others = events.filter((x) => x.id !== e.id);
  const old = e.sources.filter((s) => posts.has(s.url) && quotedArrival({ ...e, at: s.postedAt, source: s }, { events: others, text: posts.get(s.url).text, cfg }));
  const rest = e.sources.filter((s) => !old.includes(s));
  if (!old.length || rest.some((s) => !posts.has(s.url))) continue;
  // each quoting post joins the arrival it quotes
  let list = structuredClone(others);
  for (const s of old) {
    const told = postTime(s.creditUrl);
    const home = list.filter((x) => x.type === "move" && x.status === "done" && x.vehicle === e.vehicle && x.place === e.place).sort((a, b) => gap(a.at, told) - gap(b.at, told))[0];
    if (!home.sources.some((x) => x.url === s.url)) home.sources.push(s);
    console.log(`${e.id}: ${s.url} -> ${home.id}, ${line(home)}`);
  }
  // the other posts, read again: the AI's draft for the plan or trip this event began as
  let kept = null;
  for (const s of rest) {
    const p = posts.get(s.url), v = (e.versions || []).find((x) => x.post === s.url);
    const a = ((answers[p.id] || {}).drafts || []).find((x) => x.type === "move" && v && x.status === v.status && Date.parse(x.at) === Date.parse(v.at));
    if (!a) { console.error(`${e.id}: no stored answer for ${s.url}, left as it is`); process.exit(1); }
    const r = mergeDraft(kept ? [kept] : [], { ...toMergeDraft(a, p, cfg), id: e.id }, cfg, e.createdAt);
    kept = r.event;
  }
  console.log(`${e.id}: ${line(e)} -> ${kept ? line(kept) : "folded"}`);
  events = kept ? doc.events.map((x) => (x.id === e.id ? kept : list.find((y) => y.id === x.id))).filter(Boolean) : list;
  changed++;
}
console.log(`${changed} event(s) changed${apply && changed ? ", written" : apply ? "" : " (dry run)"}`);
if (apply && changed) writeFileSync(join(dir, "events.json"), JSON.stringify({ ...doc, events }, null, 1) + "\n");
