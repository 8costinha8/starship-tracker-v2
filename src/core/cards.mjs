// Road page display rules for vehicle cards (config/cards.json, 18 Dec). Display only: it never changes the record,
// the pill's rows or what the checker stores. Rules by milestone and vehicle type, so every future vehicle follows them.
import { vehicleKind, vehicleName, fill, byTimeDesc } from "./util.mjs";
import { oneCardPerCategory } from "./steps.mjs";

const rulesOf = (cfg) => cfg.cards || { categories: {} };
const catOf = (cfg, milestone) => rulesOf(cfg).categories[milestone] || {};
const labelOf = (cfg, milestone) => ((cfg.milestones || {})[milestone] || {}).label || milestone;

/**
 * The photo a card shows: { url, credit, creditUrl, standard } or { placeholder: text } or null (no photo box).
 * Real photo when its source rank is allowed, else the category's standard photo, else a labelled placeholder.
 */
export function cardPhoto(card, vehicle, cfg) {
  const R = rulesOf(cfg), cat = catOf(cfg, card.milestone);
  if (card.kind === "next") return null;
  if (cat.photo === "none") return null; // by category: a journey that ends at the pad is Pad activity and gets the pad photo
  const p = card.event && card.event.photo;
  if (p && p.url && (R.realPhotoRanks || [1]).includes(p.rank)) return { ...p, standard: false };
  const std = (cat.standard || {})[vehicleKind(vehicle)];
  if (std && std.url) return { url: std.url, credit: std.credit || null, creditUrl: null, standard: true };
  return { placeholder: fill(R.placeholder || "{label}", { label: labelOf(cfg, card.milestone) }) };
}

/** A vehicle's Road cards as shown: hidden categories left out (the dashed next card always stays), each card given its display photo. */
export function displayCards(cards, vehicle, cfg) {
  return cards.filter((c) => c.kind === "next" || catOf(cfg, c.milestone).show !== false).map((c) => ({ ...c, photo: cardPhoto(c, vehicle, cfg) }));
}

/** Cards whose category moved to the General card (Stacking), one card per category, each line naming its vehicle. */
export function generalFromVehicles(vehicles, cfg) {
  const R = rulesOf(cfg);
  const cards = vehicles.flatMap((v) => v.cards.filter((c) => c.kind !== "next" && catOf(cfg, c.milestone).home === "general")
    .map((c) => ({ ...c, kind: c.kind, text: fill(R.generalLine || "{vehicle}: {text}", { vehicle: vehicleName(v.id), text: c.text }), history: c.history || null })));
  cards.sort(byTimeDesc);
  return oneCardPerCategory(cards, cfg).map((c) => ({ ...c, photo: cardPhoto(c, null, cfg) }));
}
