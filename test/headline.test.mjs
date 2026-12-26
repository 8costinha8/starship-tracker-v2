// Push titles say who, then the news (Bernardo, 21 Dec, option 1A).
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { headline, pushDecision, pushLogEntry, recap } from "../src/core/index.mjs";

const cfg = loadConfig();
const show = (said, who) => { const h = headline(said, who, cfg); return h.title + " | " + h.body; };

test("push titles: the title says who, the body says the news, and nothing is said twice", () => {
  const S43 = { type: "move", vehicle: "S43", flight: 16 };
  assert.equal(show("Ship 43 is on the move to Pad 2", S43), "Ship 43 · Flight 16 | On the move to Pad 2");
  assert.equal(show("Ship 43: Caught by the tower", S43), "Ship 43 · Flight 16 | Caught by the tower");
  assert.equal(show("Ship 39 has been scrapped", { type: "scrapped", vehicle: "S39", flight: null }), "Ship 39 | Scrapped");
  assert.equal(show("Ship 43: Lost during Flight 16", S43), "Ship 43 | Lost during Flight 16");
  assert.equal(show("Booster 25 is lined up for Flight 18", { type: "assignment", vehicle: "B25", flight: 18 }), "Booster 25 | Lined up for Flight 18");
  assert.equal(show("FAA licence granted for Flight 17", { type: "licence", flight: 17 }), "Flight 17 | FAA licence granted");
  assert.equal(show("Flight 17 scrubbed for today", { type: "launch_status", vehicle: "S44", flight: 17 }), "Flight 17 | Scrubbed for today");
  assert.equal(show("Road closure tomorrow for a rollout", { type: "road_closure", flight: null }), "Starbase | Road closure tomorrow for a rollout");
});

test("push titles: two vehicles with the same news both push, and the recap still names each", () => {
  const now = "2026-12-23T03:55:00.000Z", log = [];
  for (const v of ["B25", "S45"]) {
    const ev = { id: "e" + v, type: "move", status: "happening", vehicle: v, vehicleKind: v[0] === "B" ? "booster" : "ship", place: "masseys", flight: null, at: now, atPrecision: "minute", detail: {}, certainty: "confirmed", sources: [] };
    const p = pushDecision(null, ev, cfg, { now, pushLog: log, seeding: false });
    assert.ok(p, v + " pushes");
    log.push({ ...pushLogEntry(ev, p, now, cfg), sent: true });
  }
  assert.equal(log[0].body, log[1].body);
  assert.equal(recap(log, "2026-12-23T08:46:00.000Z", null).push.body, "Booster 25 is on the move to Massey's · Ship 45 is on the move to Massey's");
});
