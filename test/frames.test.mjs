import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { cardPhoto, withFrame } from "../src/core/cards.mjs";

const cards = JSON.parse(readFileSync(new URL("../config/cards.json", import.meta.url)));
const cfg = { cards, milestones: {} };
const thumb = (id) => ({ url: `https://pbs.twimg.com/amplify_video_thumb/${id}/img/x.jpg`, rank: 1, credit: "SpaceX" });

test("a video post with a picked frame shows the frame, not X's thumbnail", () => {
  const p = cardPhoto({ milestone: "static_fire", event: { photo: thumb("2131794209266892800"), sources: [] } }, "B23", cfg);
  assert.equal(p.url, "images/frames/2131794209266892800.jpg");
  assert.equal(p.standard, false);
});

test("a video post with no picked frame keeps its thumbnail; photos are untouched", () => {
  assert.equal(withFrame(thumb("1"), cfg).url, thumb("1").url);
  const photo = { url: "https://pbs.twimg.com/media/abc.jpg", rank: 1 };
  assert.equal(withFrame(photo, cfg), photo);
});

test("every listed frame has its image file", () => {
  for (const id of cards.videoFrames) assert.ok(existsSync(new URL(`../public/images/frames/${id}.jpg`, import.meta.url)), id);
});
