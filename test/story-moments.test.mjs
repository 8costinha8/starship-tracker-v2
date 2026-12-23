// Flight log photo story: every moment SpaceX or a tracker showed gets its picture (Flight 16, 21 and 22 Dec 2026).
// Before: liftoff, hot staging and reentry stayed empty, and the card's picture was a dark split screen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/core/load-config.node.mjs";
import * as core from "../src/core/index.mjs";

const cfg = loadConfig(), LIFT = "2026-12-21T21:13:56Z", NOW = "2026-12-22T22:00:00Z";
const pic = (url, width = 3840, height = 2160, type = "video") => ({ url, width, height, type });
const src = (handle, postedAt, media, photoRank) => ({ handle, url: "https://x.com/" + handle + "/" + postedAt, postedAt, credit: handle, media, photoRank });
const ev = (type, vehicle, status, at, detail, ...sources) => ({ id: type + at, type, vehicle, vehicleKind: vehicle ? core.vehicleKind(vehicle) : null, status, at, flight: 16, detail, sources });
const launch = [ev("launch", "B23", "done", LIFT, {}), ev("launch", "S43", "done", LIFT, {})];
const post = (postedAt, text, ...media) => ({ id: postedAt, handle: "SpaceX", createdAt: postedAt, url: "https://x.com/SpaceX/" + postedAt, text, media });
const story = (events, posts = [], prev = {}) => Object.fromEntries(core.buildStories(events, [], prev, cfg, NOW, posts)["16"].slots.map((s) => [s.id, s.photo && s.photo.url]));

test("moments of the flight are told as they happen, so 'happening' fills hot staging, reentry and liftoff", () => {
  const s = story([...launch,
    ev("launch", null, "happening", "2026-12-21T21:14:00Z", {}, src("NASASpaceflight", "2026-12-21T21:14:10Z", [pic("nsf-liftoff")], 2)),
    ev("flight_event", null, "happening", "2026-12-21T21:16:00Z", { phase: "hot_staging" }, src("TrackingTheSB", "2026-12-21T21:16:40Z", [pic("staging")], 4)),
    ev("flight_event", "S43", "happening", "2026-12-22T19:26:00Z", { phase: "reentry" }, src("SpaceX", "2026-12-22T19:26:18Z", [pic("plasma")], 1))]);
  assert.deepEqual([s.liftoff, s.hot_staging, s.reentry], ["nsf-liftoff", "staging", "plasma"]);
});

test("a landing under way is not the landing: only a finished one fills its slot", () => {
  assert.equal(story([...launch, ev("landing", "S43", "happening", "2026-12-22T18:50:00Z", {}, src("LabPadre", "2026-12-22T19:00:00Z", [pic("empty-tower")], 3))]).landing, null);
});

test("SpaceX's own words name the moment, even when the AI read nothing or filed the post as a recap", () => {
  const posts = [
    post("2026-12-21T21:14:21Z", "Liftoff of Starship! https://t.co/a", pic("liftoff-video")),
    post("2026-12-21T21:21:26Z", "Super Heavy has been caught by Mechazilla! https://t.co/b", pic("booster-catch")),
    post("2026-12-22T00:25:32Z", "Liftoff and return of Super Heavy Booster 23, the first V3 booster to launch and return for catch", pic("still-1", 4096, 2731, "photo"), pic("a-still-2", 4096, 2731, "photo")),
    post("2026-12-22T19:46:57Z", "Mechazilla catches Starship! https://t.co/c", pic("ship-catch")),
    post("2026-12-22T19:50:00Z", "Teams are hiring in Bastrop", pic("factory")),
  ];
  const banking = ev("landing", "S43", "done", "2026-12-22T19:45:48Z", {}, src("SpaceX", "2026-12-22T19:44:10Z", [pic("split-screen")], 1));
  const s = story([...launch, banking], posts);
  assert.deepEqual([s.liftoff, s.booster_return, s.landing], ["still-1", "booster-catch", "ship-catch"], "a still beats a video frame, in the post's own order");
  const before = core.buildStories([...launch, banking], [], {}, cfg, NOW, []);
  assert.equal(before["16"].slots.at(-1).photo.url, "split-screen");
  assert.equal(story([...launch, banking], posts, before).landing, "ship-catch", "it also replaces one already in place");
  assert.equal(story(launch, [{ ...posts[3], handle: "VickiCocks15" }]).landing, null, "only official accounts are read by their words");
  assert.equal(story(launch, [{ ...posts[0], createdAt: "2026-12-20T17:05:00Z" }]).liftoff, null, "nothing from before the flight");
});

test("SpaceX's photos posted the day after replace the webcast frames of both catches", () => {
  const frame = (id) => pic("https://pbs.twimg.com/amplify_video_thumb/" + id + "/img/x.jpg");
  const night = [post("2026-12-21T21:21:35Z", "Super Heavy has been caught by Mechazilla!", frame(1)), post("2026-12-22T19:46:57Z", "Mechazilla catches Starship!", frame(2))];
  const later = [
    post("2026-12-23T16:34:10Z", "Catching the Super Heavy booster on Starship Flight 16", frame(3)),
    post("2026-12-23T16:36:18Z", "Super Heavy Booster 23 returning to the pad at Starbase for catch", pic("booster-photo", 2048, 1152, "photo")),
    post("2026-12-23T16:50:50Z", "Starship 43 landing burn and catch on Flight 16", frame(4)),
    post("2026-12-23T16:53:47Z", "Catching Starship 43 and completing the first full recovery of an orbital launch system", pic("ship-photo", 2048, 1365, "photo")),
  ];
  const now = "2026-12-23T18:00:00Z", open = { ...cfg, cards: { ...cfg.cards, flightStory: { ...cfg.cards.flightStory, picks: {} } } };
  const first = core.buildStories(launch, [], {}, open, NOW, night), url = (st, id) => st["16"].slots.find((s) => s.id === id).photo.url;
  const after = core.buildStories(launch, [], first, open, now, [...night, ...later]);
  assert.deepEqual([url(after, "booster_return"), url(after, "landing")], ["booster-photo", "ship-photo"]);
  assert.deepEqual(core.buildStories(launch, [], after, open, now, [...night, ...later]), after, "two refreshes are the same");
});

test("a photo Bernardo picked is final: over any rule, after the story froze, and once its post is gone", () => {
  const posts = [post("2026-12-22T19:46:57Z", "Mechazilla catches Starship!", pic("auto", 4096, 2731, "photo")), { ...post("2026-12-23T16:53:47Z", "More views", pic("one"), pic("two")), id: "77" }];
  const withPick = { ...cfg, cards: { ...cfg.cards, flightStory: { ...cfg.cards.flightStory, picks: { 16: { landing: { post: "77", photo: 2 } } } } } };
  const without = { ...cfg, cards: { ...cfg.cards, flightStory: { ...cfg.cards.flightStory, picks: {} } } };
  const landing = (st) => st["16"].slots.at(-1).photo.url, LATE = "2026-12-30T00:00:00Z";
  assert.equal(landing(core.buildStories(launch, [], {}, withPick, NOW, posts)), "two");
  const frozen = core.buildStories(launch, [], {}, without, NOW, posts);
  assert.equal(landing(frozen), "auto");
  const late = core.buildStories(launch, [], frozen, withPick, LATE, posts);
  assert.equal(landing(late), "two");
  assert.deepEqual(core.buildStories(launch, [], late, withPick, LATE, []), late);
});
