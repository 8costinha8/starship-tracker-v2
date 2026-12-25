// The real Flight 16 week (18 to 22 Dec 2026) played through today's checker: every alert it would send, in order (UTC = UK time).
// Made by scripts/rehearse.mjs from the data branch's history (real posts, real AI readings, real run times; nothing is called or sent).
// The same replay under the rules of that week gave 42 alerts. If a change alters this list on purpose, check the difference is what you meant, then update it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { rehearse } from "../scripts/rehearse.mjs";

const week = `
18T14:00 Booster 24: Rolled out to LC-39A
18T14:00 Road closure on 20 Dec for a launch
18T14:00 5 more updates
18T15:00 Booster 24 propellant loading test at LC-39A
18T15:30 Road closure tomorrow for a rollout
18T15:45 Booster 24: Loading test stopped early
18T17:00 Booster 23: Stacked on Pad 2
19T06:35 Ship 43 is on the move to Pad 2
19T08:50 (recap) Ship 43 is on the move to Pad 2
19T10:20 Ship 43: Stacking under way at Pad 2
19T12:05 Ship 43: Stacked on Pad 2
20T07:25 Booster 24 is on the move to the Gigabay
20T08:45 (recap) Booster 24 is on the move to the Gigabay
20T09:50 Booster 24 arrived at the Gigabay
20T20:55 Flight 16 scrubbed for today
20T21:00 Flight 16 moved to NET 21 Dec
20T22:10 Road closure tomorrow for a launch
20T22:10 Airspace closures posted for a launch tomorrow
21T01:15 Flight 16 confirmed for 21 Dec · 21:00 UK
21T08:45 (recap) Flight 16 confirmed for 21 Dec · 21:00 UK
21T21:15 Flight 16: Liftoff! Starship is on its way
21T21:21 Booster 23: Caught by the tower
22T01:30 Booster 23 moves to Mega Bay 2 today
22T08:45 (recap) Booster 23 moves to Mega Bay 2 today
22T10:05 Booster 23 is on the move to the production site
22T18:44 Ship 43 deorbit burn at about 18:49 UK. Watch live
22T19:36 Ship 43 catch at about 19:46 UK. Watch live
22T19:46 Ship 43: Caught by the tower`.trim().split("\n");

test("the Flight 16 week, replayed: one alert per piece of news, nothing wrong, late or twice", async () => {
  const input = JSON.parse(gunzipSync(readFileSync(new URL("../tests/fixtures/flight16-week.json.gz", import.meta.url))));
  const failed = [];
  const r = await rehearse({ ...input, base: { ...input.base, lastFlown: 15 }, log: (x) => failed.push(x) }); // 15 had flown; the flight log has grown since
  assert.deepEqual(r.pushes.filter((p) => p.sent).map((p) => p.at.slice(8, 16) + " " + (p.type === "recap" ? "(recap) " : "") + (p.said || p.body)), week);
  assert.deepEqual(failed.filter((x) => / failed: /.test(x)), []);
  const home = r.events.filter((e) => e.vehicle === "B23" && e.type === "move" && e.at > "2026-12-22").map((e) => [e.place, e.status]);
  assert.deepEqual(home, [["mega_bay_1", "done"]], "Booster 23's way home is one trip, to the bay it really went to");
});
