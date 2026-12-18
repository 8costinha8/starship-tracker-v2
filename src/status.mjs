// `npm run status`: the checker's health in five lines, read from the data branch.
// Made so a Claude session can answer "did the last run work?" without reading logs (token saving, 18 Dec).
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { londonParts } from "./core/util.mjs";

const ago = (iso, now) => {
  const m = Math.round((now - Date.parse(iso)) / 60000);
  return m < 60 ? m + " min ago" : Math.floor(m / 60) + " h " + (m % 60) + " min ago";
};

/** Builds the five lines from data/state.json and data/usage.json. Pure, so it can be tested. */
export function statusLines(state, usage, now = Date.now()) {
  const h = state.health || {};
  const p = londonParts(new Date(now).toISOString());
  const day = p.y + "-" + String(p.mo).padStart(2, "0") + "-" + String(p.d).padStart(2, "0");
  const t = (usage.days || {})[day] || {};
  const next = ((state.ll2 || {}).launches || [])[0];
  const ok = h.failuresInRow ? "FAILING (" + h.failuresInRow + " in a row)" : "OK";
  return [
    "Checker: " + ok + ". Last run " + (h.lastRun ? ago(h.lastRun, now) : "never") + ", last success " + (h.lastSuccess ? ago(h.lastSuccess, now) : "never") + ".",
    "Last error: " + (h.failuresInRow && h.lastError ? h.lastError.slice(0, 120) : "none since the last success."),
    "Today (UK): " + (t.runs || 0) + " runs, " + (t.xCalls || 0) + " X calls, " + (t.xPosts || 0) + " X posts, " + (t.aiCalls || 0) + " AI calls.",
    "Next launch: " + (next ? next.name + ", " + next.status + ", " + next.net : "none known."),
    "Launch feed fetched " + ((state.ll2 || {}).fetchedAt ? ago(state.ll2.fetchedAt, now) : "never") + ".",
  ];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const read = (f) => JSON.parse(execFileSync("git", ["show", "origin/data:data/" + f], { encoding: "utf8", maxBuffer: 64 << 20 }));
  execFileSync("git", ["fetch", "-q", "origin", "data"]);
  console.log(statusLines(read("state.json"), read("usage.json")).join("\n"));
}
