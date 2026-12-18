// npm run status: five short lines from state.json and usage.json. No network, no git.
import { test } from "node:test";
import assert from "node:assert/strict";
import { statusLines } from "../src/status.mjs";

const now = Date.parse("2026-12-18T14:10:00Z");
const usage = { days: { "2026-12-18": { runs: 3, xCalls: 4, xPosts: 9, aiCalls: 2 } } };
const ll2 = { fetchedAt: "2026-12-18T14:00:00Z", launches: [{ name: "Flight 16", status: "Go", net: "2026-12-20T21:00:00Z" }] };

test("status: healthy checker gives five lines with today's usage and next launch", () => {
  const lines = statusLines({ health: { lastRun: "2026-12-18T14:00:00Z", lastSuccess: "2026-12-18T14:00:00Z", failuresInRow: 0, lastError: "old" }, ll2 }, usage, now);
  assert.equal(lines.length, 5);
  assert.match(lines[0], /^Checker: OK\. Last run 10 min ago/);
  assert.equal(lines[1], "Last error: none since the last success.");
  assert.match(lines[2], /3 runs, 4 X calls, 9 X posts, 2 AI calls/);
  assert.match(lines[3], /Flight 16, Go, 2026-12-20T21:00:00Z/);
});

test("status: failing checker shows the run count and the error", () => {
  const lines = statusLines({ health: { lastRun: "2026-12-18T14:00:00Z", lastSuccess: "2026-12-18T11:30:00Z", failuresInRow: 61, lastError: "X API error (HTTP 402)" } }, {}, now);
  assert.match(lines[0], /FAILING \(61 in a row\).*last success 2 h 40 min ago/);
  assert.equal(lines[1], "Last error: X API error (HTTP 402)");
  assert.equal(lines[3], "Next launch: none known.");
});
