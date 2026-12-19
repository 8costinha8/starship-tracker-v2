// Vehicle version (config/cards.json > versions): Launch Library first, then the first-number table, never copied from the card before.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { llVersion, tableVersion, flightVersion, isNewVersion } from "../src/core/version.mjs";
import { logFlights } from "../src/core/autolog.mjs";
import { archiveFlown } from "../src/checker/archive.mjs";
import { refreshLaunchLibrary } from "../src/checker/feeds.mjs";

const cfg = loadConfig();

test("version: Launch Library's variant is used when it is a version", () => {
  assert.equal(llVersion("V3", cfg), "V3");
  assert.equal(llVersion("v4", cfg), "V4");
  assert.equal(llVersion("N/A", cfg), null);
  assert.equal(llVersion(undefined, cfg), null);
});

test("version: the table matches every past flight's hand-written label, reflights included", () => {
  const past = [["B7", "S24", "V1"], ["B13", "S31", "V1"], ["B14", "S33", "V2"], ["B14-2", "S35", "V2"], ["B15-2", "S38", "V2"], ["B19", "S39", "V3"], ["B23", "S43", "V3"]];
  for (const [b, s, v] of past) assert.equal(flightVersion(null, [b, s], cfg), v, b + "/" + s);
  assert.equal(tableVersion("B3", cfg), null);
});

test("version: Launch Library wins over the table; mixed or unknown vehicles show none", () => {
  assert.equal(flightVersion({ version: "V4" }, ["B30", "S50"], cfg), "V4");
  assert.equal(flightVersion(null, ["B13", "S39"], cfg), null);
  assert.equal(flightVersion(null, [], cfg), null);
  assert.equal(isNewVersion("V4", cfg), true);
  assert.equal(isNewVersion("V3", cfg), false);
});

test("version: a V4 flight's log card says V4, not the V3 copied from the card before", () => {
  const written = [{ n: 15, block: "V3" }];
  const fa = [{ flight: 24, launchedAt: "2027-06-01T00:00:00Z", vehicles: ["B30", "S50"], version: "V4", log: { pad: null, results: [] } }];
  assert.equal(logFlights(written, fa, () => null, (n) => ({ flight: n }), cfg)[0].block, "V4");
  const noVersion = [{ ...fa[0], version: null, vehicles: [] }];
  assert.equal(logFlights(written, noVersion, () => null, (n) => ({ flight: n }), cfg)[0].block, "");
});

const ll = (variant) => ({ ok: true, json: async () => ({ results: [{ id: "a", name: "Starship | X (Starship Flight 24)", net: "2027-06-01T00:00:00Z", rocket: { configuration: { variant } } }] }) });
const ctx = (variant, now) => ({ cfg, now, notes: [], usage: { ll2Calls: 0 }, fetch: async () => ll(variant) });

test("version: a new version from Launch Library alerts Bernardo once and is kept for the archive", async () => {
  const state = {};
  await refreshLaunchLibrary(state, ctx("V4", "2027-05-01T00:00:00Z"));
  assert.equal(state.ll2.launches[0].version, "V4");
  assert.match(state.health.alert.reason, /Flight 24 as V4/);
  state.health.alert = null;
  await refreshLaunchLibrary(state, ctx("V4", "2027-05-02T00:00:00Z"));
  assert.equal(state.health.alert, null);
  // the flight leaves the upcoming list after launch: its version stays for the archive
  state.ll2.launches = []; state.ll2.fetchedAt = "2027-06-01T00:00:00Z";
  const ev = (o) => ({ id: o.type + (o.vehicle || ""), status: "done", certainty: "confirmed", flight: 24, detail: {}, sources: [], place: null, ...o });
  const d = { state, archive: {}, flightsAuto: { flights: [] }, events: [
    ev({ type: "assignment", vehicle: "B30", vehicleKind: "booster", at: "2027-05-01T00:00:00Z", detail: { flight: 24 } }),
    ev({ type: "launch", at: "2027-06-01T00:00:00Z" }),
    ev({ type: "landing", vehicle: "B30", vehicleKind: "booster", at: "2027-06-01T00:07:00Z", detail: { result: "caught" } }),
  ] };
  archiveFlown(d, cfg, "2027-06-04T00:00:00Z");
  assert.equal(d.flightsAuto.flights[0].version, "V4");
});

test("version: Launch Library's V3 for a known flight sends no alert", async () => {
  const state = {};
  await refreshLaunchLibrary(state, ctx("V3", "2027-05-01T00:00:00Z"));
  assert.equal(state.health, undefined);
});
