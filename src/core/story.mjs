// The flight log photo story (Bernardo, 19 Dec 2026): 8 slots per flown flight, filled ONLY by new X photos.
// Rules live in config/cards.json > flightStory. No AI looks at images: a photo reaches a slot through the event
// it was attached to (draft.photoOfThis), the slot's match list (event type, phase, vehicle kind) and its time window.
// - any ranked source can fill a slot; lower photoRank wins, so SpaceX (1) replaces any lower-ranked photo;
// - equal rank: the cleaner photo, read as the larger landscape image (more pixels); a tie keeps the photo in place;
// - a slot with no photo stays empty (never a standard photo); a photo already in a slot is never removed;
// - slots change only until openHours after liftoff, then the story is frozen.
import { photoCandidates } from "./photos.mjs";
import { vehiclesForFlight } from "./fleet.mjs";
import { vehicleKind } from "./util.mjs";

const H = 3600000;
const pixels = (p) => (p.width && p.height ? p.width * p.height : 0);

/** Does this event belong to the slot? match: [{ type, phase?, vehicleKind? }]. */
export function eventFitsSlot(ev, slot) {
  const phase = ev.detail && ev.detail.phase;
  const kind = ev.vehicleKind || (ev.vehicle ? vehicleKind(ev.vehicle) : null);
  return (slot.match || []).some((m) => m.type === ev.type && (!m.phase || m.phase === phase) && (!m.vehicleKind || m.vehicleKind === kind));
}

/** The flight's liftoff time: the earliest done launch event of that flight, or null if it has not flown. */
export function liftoffAt(events, flight) {
  const t = events.filter((e) => e.type === "launch" && e.status === "done" && e.flight === flight && e.at).map((e) => Date.parse(e.at));
  return t.length ? new Date(Math.min(...t)).toISOString() : null;
}

/** Best candidate for one slot from the given events, or null. Photos already used by an earlier slot are skipped. */
function slotCandidate(events, slot, lift, conf, cfg, used) {
  const from = lift - (slot.beforeHours || 0) * H, to = lift + conf.openHours * H;
  const ranks = conf.photoRanks || [1, 2, 3, 4];
  const all = [];
  for (const ev of events) {
    if (!eventFitsSlot(ev, slot) || ev.status !== "done") continue;
    for (const c of photoCandidates(ev, cfg)) {
      const t = Date.parse(c.postedAt);
      if (!ranks.includes(c.rank) || !(t >= from && t <= to) || used.has(c.url)) continue;
      all.push(c);
    }
  }
  all.sort((a, b) => a.rank - b.rank || pixels(b) - pixels(a) || Date.parse(a.postedAt) - Date.parse(b.postedAt) || (a.url < b.url ? -1 : 1));
  return all[0] || null;
}

/** Keep the photo in place unless the new one has a lower rank, or the same rank and more pixels. */
export function betterStoryPhoto(cur, cand) {
  if (!cand) return cur || null;
  if (!cur) return cand;
  if (cand.url === cur.url) return cur;
  if (cand.rank < cur.rank) return cand;
  if (cand.rank === cur.rank && pixels(cand) > pixels(cur)) return cand;
  return cur;
}

/** One flight's story: { flight, liftoffAt, slots: [{ id, photo }] }. prev = the stored story (kept, only improved). */
export function buildStory(events, flight, prev, cfg, now) {
  const conf = cfg.cards.flightStory;
  const lift = liftoffAt(events, flight);
  if (!lift) return prev || null;
  const liftMs = Date.parse(lift);
  if (prev && Date.parse(now) > liftMs + conf.openHours * H) return prev; // frozen: the flight is over
  const vehicles = vehiclesForFlight(events, flight).map((v) => v.id);
  const mine = events.filter((e) => e.flight === flight || (e.vehicle && vehicles.includes(e.vehicle)));
  const before = Object.fromEntries(((prev && prev.slots) || []).map((s) => [s.id, s.photo || null]));
  const used = new Set();
  const slots = conf.slots.map((slot) => {
    const cur = before[slot.id] || null;
    const photo = betterStoryPhoto(cur, slotCandidate(mine, slot, liftMs, conf, cfg, used));
    if (photo) used.add(photo.url);
    return { id: slot.id, photo };
  });
  return { flight, liftoffAt: lift, slots };
}

/** Every flown flight from conf.fromFlight on, from the live record and its archive. Returns the stories map. */
export function buildStories(events, archived, prevStories, cfg, now) {
  const conf = cfg.cards && cfg.cards.flightStory;
  const out = { ...(prevStories || {}) };
  if (!conf || !conf.enabled) return out;
  const all = [...events, ...archived];
  const flights = [...new Set(all.filter((e) => e.type === "launch" && e.status === "done" && e.flight >= conf.fromFlight).map((e) => e.flight))];
  for (const f of flights.sort((a, b) => a - b)) {
    const s = buildStory(all, f, out[String(f)] || null, cfg, now);
    if (s) out[String(f)] = s;
  }
  return out;
}

/** What the app shows for a flight: [{ id, label, photo }] in slot order, or null (switched off, or not flown yet). */
export function storySlots(stories, flight, cfg) {
  const conf = cfg.cards && cfg.cards.flightStory;
  const s = stories && stories[String(flight)];
  if (!conf || !conf.enabled || !s) return null;
  const byId = Object.fromEntries((s.slots || []).map((x) => [x.id, x.photo || null]));
  return conf.slots.map((slot) => ({ id: slot.id, label: slot.label, photo: byId[slot.id] || null }));
}
