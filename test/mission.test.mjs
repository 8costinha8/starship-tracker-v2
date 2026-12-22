// The mission goal on the upcoming card (config/cards.json > mission), from Launch Library's real descriptions.
import test from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/core/load-config.node.mjs";
import { missionStory } from "../src/core/mission.mjs";
import { refreshLaunchLibrary } from "../src/checker/feeds.mjs";

const cfg = loadConfig();
const TX = "SpaceX Starbase, TX, USA", FL = "Kennedy Space Center, FL, USA";
const F16 = "16th test flight of the two-stage Starship launch vehicle and 5th flight of Starship V3. 3rd Starship flight to deploy Starlink satellites (Starlink Group 31-3) into Low Earth Orbit. Both the booster and the ship are planned to be returned to their launch site at Pad 2 of Starbase by catching.\r\n\r\nThe ship is expected to fly at an altitude approximately 275 km above Earth and complete approximately 14 orbits around the planet for more than 22 hours, with the ship expected to attempt returning back to Starbase, Texas on its launch pad by pad arms catching.\r\n\r\nThe booster’s primary objective on Flight 16 will be executing a successful launch, ascent, stage separation, boostback burn, and return to the launch site for catch.\r\n\r\nStarship will deliver 24 Starlink V3 satellites to orbit, which aim to greatly expand the network's capacity and user speeds. 3 of the satellites have been modified with a suite of cameras.";
const F14 = "14th test flight of the two-stage Starship launch vehicle.\r\n\r\nThe ship is expected to fly at an altitude approximately 275 km above Earth and complete approximately 6 orbits around the planet for nearly 10 hours, with splashdown targeted in the Pacific Ocean west of Chile.\r\n\r\nThe booster’s primary test objective on Flight 14 will be executing a successful launch, ascent, stage separation, boostback burn, and landing burn at an offshore landing point in the Gulf.";
const F17 = "17th test flight of the two-stage Starship launch vehicle and 6th flight of Starship V3. 4th Starship flight to deploy Starlink satellites (Starlink Group 30-1) into Low Earth Orbit. Currently planned to be the first ever Starship launch from Cape Canaveral, Florida.";
const story = (flight, mission, location = TX, events = []) => missionStory({ flight, mission, location }, events, cfg);
const landed = (vehicleKind, result) => ({ type: "landing", flight: 16, status: "done", vehicleKind, detail: { result } });

test("mission: real plans read as the agreed stories", () => {
  assert.equal(story(16, F16), "The booster comes home minutes after launch. The ship follows a day later. The tower will try to catch them both.");
  assert.equal(story(17, F17, FL), "Starship leaves Texas behind. It lifts off from Florida for the first time, then carries Starlink satellites to orbit.");
  assert.equal(story(14, F14), "The booster splashes down minutes after launch. The ship flies on and splashes down in the Pacific Ocean.");
});

test("mission: a changed plan changes the story", () => {
  assert.equal(story(17, F17, TX), "The ship carries Starlink satellites to orbit.", "moved back to Texas");
  assert.equal(story(20, "The booster will be caught by the tower, while the ship splashes down in the Indian Ocean."), "The booster comes home minutes after launch, and the tower will try to catch it. The ship flies on and splashes down in the Indian Ocean.");
  assert.equal(story(20, "The ship will not attempt a catch. The booster returns for a catch."), "The booster comes home minutes after launch, and the tower will try to catch it.");
});

test("mission: an unknown or contradictory plan says nothing", () => {
  assert.equal(story(18, null), null);
  assert.equal(story(18, "18th test flight of the two-stage Starship launch vehicle."), null);
  assert.equal(story(18, "Follows the booster catch on Flight 16."), null, "another flight's news");
  assert.equal(story(18, "The ship will be caught. The ship targets a splashdown in the Indian Ocean."), null);
});

test("mission: the story follows the landings", () => {
  assert.equal(story(16, F16, TX, [landed("booster", "caught")]), "The tower caught the booster. The ship comes home next, and the tower will try to catch it too.");
  assert.equal(story(16, F16, TX, [landed("booster", "caught"), landed("ship", "caught")]), "The tower caught them both, first the booster, then the ship.");
  assert.equal(story(16, F16, TX, [landed("booster", "caught"), landed("ship", "lost")]), null);
  assert.equal(story(16, F16, TX, [landed("booster", "lost")]), null);
});

test("mission: the satellites join the story once Launch Library says they are out", () => {
  const during = (status, mission = F16, events = [landed("booster", "caught")]) => missionStory({ flight: 16, mission, location: TX, status }, events, cfg);
  const without = "The tower caught the booster. The ship comes home next, and the tower will try to catch it too.";
  const out = "The tower caught the booster. All 24 satellites are in orbit. The ship comes home next, and the tower will try to catch it too.";
  assert.equal(during("In Flight"), without);
  assert.equal(during("Deployed"), out);
  assert.equal(during("Success"), out);
  assert.equal(during("Deployed", F16.replace("deliver 24 Starlink V3", "deliver Starlink V3")), without, "no number, no sentence");
  assert.equal(during("Deployed", F16, [landed("booster", "caught"), landed("ship", "caught")]), "The tower caught them both, first the booster, then the ship.");
});

test("mission: the checker replaces a changed plan and never blanks a known one", async () => {
  const state = {};
  const read = (hour, description) => refreshLaunchLibrary(state, { cfg, now: `2027-01-02T${hour}:00:00Z`, usage: { ll2Calls: 0 }, notes: [], fetch: async () => ({ ok: true, json: async () => ({ results: [{ name: "Starship | Flight 17", net: "2027-01-31T00:00:00Z", mission: description && { description } }] }) }) });
  await read("10", "Plan A"); assert.equal(state.ll2.launches[0].mission, "Plan A");
  await read("11", "Plan B"); assert.equal(state.ll2.launches[0].mission, "Plan B");
  await read("12", null); assert.equal(state.ll2.launches[0].mission, "Plan B");
});
