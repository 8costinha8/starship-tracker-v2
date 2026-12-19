import { test } from "node:test";
import assert from "node:assert/strict";
import { linkedPanel, tapTile, sectionOpen } from "../src/app/panels.js";

const vehicles = [{ id: "B20" }, { id: "S43" }, { id: "S41", removed: true }];

test("tiles: all closed by default, tap opens one, tapping the other switches, tapping again closes", () => {
  let open = null;
  open = tapTile(open, "B20"); assert.equal(open, "B20");
  open = tapTile(open, "S43"); assert.equal(open, "S43");
  open = tapTile(open, "S43"); assert.equal(open, null);
});

test("deep link to an active vehicle opens its tile panel; General and removed vehicles do not", () => {
  assert.equal(linkedPanel("S43", vehicles), "S43");
  assert.equal(linkedPanel("general", vehicles), null);
  assert.equal(linkedPanel("S41", vehicles), null);
  assert.equal(linkedPanel(null, vehicles), null);
});

test("General and removed vehicle cards start closed, even on the next flight; a deep link opens them", () => {
  assert.equal(sectionOpen({}, 16, "general"), false);
  assert.equal(sectionOpen({}, 16, "S41"), false);
  assert.equal(sectionOpen({ "16|general": true }, 16, "general"), true);
});
