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
  test("Flight " + n + ": every gallery photo is in one slot, and the rest are empty named boxes", () => {
    const f = card(n), slots = writtenSlots(f);
    assert.deepEqual(slots.filter((s) => s.photo).map((s) => s.photo.url).sort(), [...f.photo.gallery].sort());
    for (const p of f.photo.gallery) assert.ok(existsSync(new URL("../public/" + p, import.meta.url)));
    assert.ok(slots.some((s) => !s.photo) && slots.every((s) => s.label));
    assert.equal(new Set(slots.map((s) => s.id)).size, slots.length);
  });
}

test("a card with no slots keeps its plain gallery", () => assert.equal(writtenSlots(card(15)), null));
