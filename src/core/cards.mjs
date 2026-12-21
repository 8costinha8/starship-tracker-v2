// Road page display rules for vehicle cards (config/cards.json, 18 Dec). Display only: it never changes the record,
// the pill's rows or what the checker stores. Rules by milestone and vehicle type, so every future vehicle follows them.
import { vehicleKind, vehicleName, fill, byTimeDesc } from "./util.mjs";
import { oneCardPerCategory, histLine } from "./steps.mjs";

const rulesOf = (cfg) => cfg.cards || { categories: {} };
const catOf = (cfg, milestone) => rulesOf(cfg).categories[milestone] || {};
/** A category taken out of the whole app (cards.json categories.<m>.removed): no dot, overview row, Updates line or past Road box. */
export const removedCategory = (cfg, milestone) => catOf(cfg, milestone).removed === true;
const labelOf = (cfg, milestone) => ((cfg.milestones || {})[milestone] || {}).label || milestone;

/** The post a card's "View on X" link opens: the source that posted the card's own photo, else its first source. */
export function mainSource(ev) {
  if (!ev) return null;
  const srcs = ev.sources || [];
  const photoUrl = ev.photo && (ev.photo.sourceUrl || ev.photo.postUrl || ev.photo.creditUrl);
  return srcs.find((s) => s.url === photoUrl) || srcs[0] || null;
}

/**
 * A video post's photo is X's automatic thumbnail, often the opening second. When the frame picker
 * (scripts/best-frame.mjs) has saved a better frame for that video, listed in config/cards.json > videoFrames, show that instead.
 */
export function withFrame(p, cfg) {
  const id = p && videoThumbId(p.url);
  if (!id || !(rulesOf(cfg).videoFrames || []).includes(id)) return p;
  return { ...p, url: `images/frames/${id}.jpg`, videoThumb: p.url };
}

/** The X media id of a video's automatic thumbnail URL, else null. */
export const videoThumbId = (url) => ((url && /amplify_video_thumb\/(\d+)\//.exec(url)) || [])[1] || null;

/**
 * Frames picked for new video posts (src/checker/frames.mjs; frames.json and the frames/ folder on the data branch). Display only: each update whose photo is a picked video's thumbnail shows the frame instead.
 */
export function applyFrames(events, frames, base) {
  if (!frames || !Object.keys(frames).length) return events;
  return events.map((ev) => { const photo = framed(ev.photo, frames, base); return photo === ev.photo ? ev : { ...ev, photo }; });
}

/** The same for the flight log photo story (flights-auto.json > stories). */
export function applyStoryFrames(stories, frames, base) {
  if (!frames || !stories || !Object.keys(frames).length) return stories;
  return Object.fromEntries(Object.entries(stories).map(([k, s]) => [k, { ...s, slots: (s.slots || []).map((x) => ({ ...x, photo: framed(x.photo, frames, base) })) }]));
}

function framed(p, frames, base) {
  const id = p && videoThumbId(p.url), f = id && frames[id];
  return f && !f.failed ? { ...p, url: `${base}frames/${id}.jpg`, videoThumb: p.url } : p;
}

/**
 * The photo a card shows: { url, credit, creditUrl, standard } or { placeholder: text } or null (no photo box).
 * Real photo when its source rank is allowed, else the category's standard photo, else a labelled placeholder.
 */
export function cardPhoto(card, vehicle, cfg, events = []) {
  const R = rulesOf(cfg), cat = catOf(cfg, card.milestone);
  if (card.kind === "next") return null;
  if (cat.photo === "none") return null; // by category: a journey that ends at the pad is Pad activity and gets the pad photo
  const p = card.event && card.event.photo;
  const mine = p && p.url && photoAllowed(p, cfg) ? p : null;
  // A category can look back (useVehiclePhoto): when the card's own update has no allowed photo, the vehicle's newest allowed photo of that category
  // (SpaceX's roll-out post, even when it is no card of its own) still beats the standard.
  // Lower rank wins (SpaceX beats a photographer); a tie keeps the card's own photo.
  const back = cat.useVehiclePhoto ? vehiclePhoto(events, vehicle, card.milestone, cfg) : null;
  const best = mine && (!back || mine.rank <= back.rank) ? mine : back;
  if (best) return { ...withFrame(best, cfg), standard: false };
  const S = cat.standard || {}, std = vehicle ? S[vehicleKind(vehicle)] : S[card.photoKind] || S.general;
  // Standard photo (Bernardo, 19 Dec): the badge shows who took it, but tapping it opens the card's own milestone post.
  const post = mainSource(card.event);
  if (std && std.url) return { url: std.url, credit: std.credit || null, creditUrl: post ? post.url : null, standard: true };
  return { placeholder: fill(R.placeholder || "{label}", { label: labelOf(cfg, card.milestone) }) };
}

/** A stored photo may replace the standard when its rank is in realPhotoRanks; ranks in stillsOnlyRanks only with a still photo, never a video frame (Bernardo, 20 Dec). */
const photoAllowed = (p, cfg) => { const R = rulesOf(cfg);
  if (!(R.realPhotoRanks || [1]).includes(p.rank)) return false;
  return !((R.stillsOnlyRanks || []).includes(p.rank) && (p.videoThumb || videoThumbId(p.url))); };

const milestoneOfType = (cfg, type) => ((cfg.stepById || {})[type] || (cfg.eventTypes || {})[type] || {}).milestone;

/** The newest photo, from the vehicle's own events of this milestone, that may replace the standard (photoAllowed). */
function vehiclePhoto(events, vehicle, milestone, cfg) {
  const ok = (events || []).filter((e) => e.vehicle === vehicle && e.status !== "cancelled" && milestoneOfType(cfg, e.type) === milestone
    && e.photo && e.photo.url && photoAllowed(e.photo, cfg));
  ok.sort((a, b) => a.photo.rank - b.photo.rank || (Date.parse(b.photo.postedAt) || 0) - (Date.parse(a.photo.postedAt) || 0));
  return ok[0] ? ok[0].photo : null;
}

/** A vehicle's Road cards as shown: hidden categories left out (the dashed next card always stays), each card given its display photo. */
export function displayCards(cards, vehicle, cfg, events = []) {
  return cards.filter((c) => c.kind === "next" || catOf(cfg, c.milestone).show !== false).map((c) => ({ ...c, photo: cardPhoto(c, vehicle, cfg, events) }));
}

/** cards.json general.finalStack: this vehicle's Stacked card is the full stack, until it leaves that pad before launch. */
function isFinalStack(card, vehicle, events, cfg) {
  const kind = (rulesOf(cfg).general || {}).finalStack;
  if (!kind || vehicleKind(vehicle) !== kind || card.type !== "stacked") return false;
  if (!card.event) return card.kind === "implied"; // no Stacked post, but it launched
  if (card.event.status !== "done") return false;
  const t = (e) => Date.parse(e.at), after = events.filter((e) => e.vehicle === vehicle && t(e) > t(card.event) && ["done", "happening"].includes(e.status));
  const flew = Math.min(...after.filter((e) => e.type === "launch").map(t));
  return !after.some((e) => ["move", "to_pad", "return_for_work"].includes(e.type) && e.place !== card.event.place && t(e) < flew);
}

/** The full stack as one line, or null while there is none: { text, at, event }. The General card and the pill both say it. */
export function fullStack(events, vehicle, cards, cfg) {
  const c = cards.find((x) => isFinalStack(x, vehicle, events, cfg));
  if (!c) return null;
  const place = c.event && cfg.places[c.event.place];
  return { text: fill(rulesOf(cfg).general.finalStackLine, { place: place ? place.name : "" }).replace(/ on $/, ""), at: c.at, event: c.event };
}

/**
 * Cards whose category moved to the General card (Stacking), one card per category, each line naming its vehicle.
 * The full stack comes first (final), else the newest. Only the ship on top is a full stack: a stacked booster alone shows the booster photo.
 */
export function generalFromVehicles(vehicles, cfg, events = []) {
  const R = rulesOf(cfg);
  const cards = vehicles.flatMap((v) => v.cards.filter((c) => c.kind !== "next" && catOf(cfg, c.milestone).home === "general")
    .map((c) => {
      const full = fullStack(events, v.id, [c], cfg);
      const line = fill(R.generalLine || "{vehicle}: {text}", { vehicle: vehicleName(v.id), text: c.text });
      // The ship's own stacking is what makes the full stack, so it keeps its row under that headline (Bernardo, 21 Dec).
      const own = [...(full && c.event ? [histLine(line, c.at, cfg, urlOf(c), c.event.atPrecision)] : []), ...(c.history || [])];
      return { ...c, final: !!full, photoKind: vehicleKind(v.id), text: full ? full.text : line, history: own.length ? own : null };
    }));
  cards.sort((a, b) => b.final - a.final || byTimeDesc(a, b));
  return oneCardPerCategory(cards, cfg).map((c) => ({ ...c, photo: cardPhoto(c, null, cfg) }));
}

/**
 * The General card as shown (Bernardo, 19 Dec): a category in cards.json > general.joins folds into its host (Stacking into Pad activity),
 * so there is one card: the full stack once there is one (general.finalStack), else the newest update, is the headline and the rest are its earlier updates, newest first. Then general.order puts the rows
 * in place (Pad activity on top); rows it does not name keep their order after those.
 */
export function generalSection(rows, fromVehicles, cfg) {
  const G = rulesOf(cfg).general || {};
  let list = [...rows, ...fromVehicles];
  for (const [from, into] of Object.entries(G.joins || {})) {
    const host = list.find((c) => c.milestone === into), guests = list.filter((c) => c.milestone === from);
    if (!host || !guests.length) continue;
    const dated = [host, ...guests].filter((c) => c.at).sort(byTimeDesc), head = dated.find((c) => c.final) || dated[0];
    const lines = dated.flatMap((c) => [...(c === head ? [] : [histLine(c.text, c.at, cfg, urlOf(c), c.event && c.event.atPrecision)]), ...(c.history || [])]);
    const seen = new Set([head.text.trim().toLowerCase()]);
    const history = lines.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0))
      .filter((h) => { const k = (h.text || h.line || "").trim().toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
    // The headline's own photo (a Stacked headline shows the full stack), else the host's (Bernardo, 20 Dec).
    const own = head === host ? null : cardPhoto(head, null, cfg), photo = own && own.url ? own : host.photo ?? null;
    const merged = { ...head, kind: host.kind, milestone: into, history, photo };
    list = list.filter((c) => c.milestone !== from).map((c) => (c === host ? merged : c));
  }
  const order = G.order || [], rank = (c) => { const i = order.indexOf(c.milestone); return i < 0 ? order.length : i; };
  return list.map((c, i) => [c, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([c]) => c)
    .map((c) => { if (c.photo || c.kind === "next") return c; const p = cardPhoto(c, null, cfg); return p && p.url ? { ...c, photo: p } : c; }); // Pad activity always has a photo: the standard one
}
const urlOf = (c) => { const s = c.event && c.event.sources; return (s && s[0] && s[0].url) || null; };
