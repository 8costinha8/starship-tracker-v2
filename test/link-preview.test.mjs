// The preview shown when the app's link is shared (tags in index.html, picture in public/images).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SITE = "https://8costinha8.github.io/starship-tracker-v2/";
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const tag = (name) => html.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`))?.[1];

test("link preview: the shared link carries the app's name, address and a large picture", () => {
  assert.equal(tag("og:title"), "Starship Tracker");
  assert.equal(tag("og:url"), SITE);
  assert.equal(tag("twitter:card"), "summary_large_image");
  assert.equal(tag("twitter:image"), tag("og:image"));
});

test("link preview: the picture is on this site and is the size the tags say", () => {
  const url = tag("og:image");
  assert.ok(url?.startsWith(SITE), "full address on this site");
  const png = readFileSync(new URL("../public/" + url.slice(SITE.length), import.meta.url));
  assert.equal(String(png.readUInt32BE(16)), tag("og:image:width"));
  assert.equal(String(png.readUInt32BE(20)), tag("og:image:height"));
});
