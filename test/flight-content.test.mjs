// Hand-written flight log cards (content/flights/N.json): Flights 1 to 14 have the same structure as the newer cards.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { writtenSlots } from "../src/core/slots.mjs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const card = (n) => JSON.parse(read("content/flights/" + n + ".json"));
const sources = read("content/flights-sources.md");

for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]) {
  test("Flight " + n + ": the Road has both vehicles, the full stack and the licence, and every date has a source", () => {
    const { road, ship, booster } = card(n), name = { ship: "Ship " + ship.slice(1), booster: "Booster " + booster.slice(1).split("-")[0] };
    assert.deepEqual(road.boxes.map((b) => b.milestone + ":" + b.vehicle), ["cryo:" + name.ship, "cryo:" + name.booster, "static:" + name.ship, "static:" + name.booster, "pad:Full stack", "licence:Licence"]);
    const section = sources.split("## Flight ").find((s) => s.startsWith(n + "\n"));
    for (const b of road.boxes) assert.ok(section.includes("| " + b.vehicle + " | " + b.lines.join(", ") + " |"), n + ": no source row for " + b.vehicle + ", " + b.lines.join(", "));
  });
  if (n > 4 && n < 9) continue; // Flights 5 to 8 get their photos in PR 128
  test("Flight " + n + ": every moment has a photo, and the two first photos are still there", () => {
    const f = card(n), slots = writtenSlots(f), urls = slots.map((s) => s.photo && s.photo.url);
    assert.equal(f.photo.gallery.length, 2);
    for (const p of f.photo.gallery) assert.ok(urls.includes(p), p + " is missing");
    for (const u of urls) assert.ok(u && existsSync(new URL("../public/" + u, import.meta.url)), String(u));
    assert.equal(new Set(urls).size, urls.length);
    assert.equal(new Set(slots.map((s) => s.id)).size, slots.length);
  });
}

test("a card with no slots keeps its plain gallery", () => assert.equal(writtenSlots(card(15)), null));
test("a moment with no photo is an empty named box", () => assert.deepEqual(writtenSlots({ photo: { slots: [{ id: "landing", label: "Landing" }] } }), [{ id: "landing", label: "Landing", photo: null }]));
