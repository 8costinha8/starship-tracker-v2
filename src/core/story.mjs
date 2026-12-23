// The flight log photo story (Bernardo, 19 Dec 2026): 8 slots per flown flight, filled ONLY by new X photos.
// Rules live in config/cards.json > flightStory. No AI looks at images: a photo reaches a slot through the event
// it was attached to (draft.photoOfThis), the slot's match list (event type, phase, vehicle kind) and its time window.
// - any ranked source can fill a slot; lower photoRank wins, so SpaceX (1) replaces any lower-ranked photo;
// - equal rank: a photo beats a video frame, then the cleaner one, read as the larger landscape image (more pixels); a tie keeps the photo in place;
// - a photo Bernardo picked (flightStory.picks) is final: no rule replaces it, and it goes in even after the story is frozen;
// - a slot with no photo stays empty (never a standard photo); a photo already in a slot is never removed;
// - slots change only until openHours after liftoff, then the story is frozen.
import { photoCandidates } from "./photos.mjs";
import { vehiclesForFlight } from "./fleet.mjs";
import { vehicleKind } from "./util.mjs";
import { account } from "./config.mjs";
import { creditOf } from "./sources.mjs";

const H = 3600000;
const pixels = (p) => (p.width && p.height ? p.width * p.height : 0);
const isStill = (p) => !/video_thumb\//.test(p.url || ""); // X's thumbnail of a video, shown as a frame of it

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

/** Photos of official posts that name the slot's moment in their own words (slot.words), whatever the AI made of the post. */
function saidCandidates(posts, slot, cfg) {
  if (!slot.words) return [];
  const rx = new RegExp(slot.words, "i");
  return posts.filter((p) => (p.media || []).length && (account(cfg, p.handle) || {}).photoRank === 1 && rx.test(String(p.text || "").split(/\n\s*@\w+: /)[0]))
    .flatMap((p) => photoCandidates({ sources: [{ ...creditOf(p, cfg), handle: p.handle, url: p.url, postedAt: p.createdAt, media: p.media }] }, cfg)).map((c) => ({ ...c, said: true }));
}

/** Best candidate for one slot from the given events and posts, or null. Photos already used by an earlier slot are skipped. */
function slotCandidate(events, posts, slot, lift, conf, cfg, used) {
  const from = lift - (slot.beforeHours || 0) * H, to = lift + conf.openHours * H;
  const ranks = conf.photoRanks || [1, 2, 3, 4];
  const told = (ev) => ev.status === "done" || (ev.status === "happening" && (conf.momentTypes || []).includes(ev.type));
  const open = (c, start) => { const t = Date.parse(c.postedAt); return ranks.includes(c.rank) && t >= start && t <= to && !used.has(c.url); };
  const all = [...saidCandidates(posts, slot, cfg).filter((c) => open(c, lift)), ...events.filter((ev) => eventFitsSlot(ev, slot) && told(ev)).flatMap((ev) => photoCandidates(ev, cfg)).filter((c) => open(c, from))];
  all.sort((a, b) => a.rank - b.rank || Boolean(b.said) - Boolean(a.said) || isStill(b) - isStill(a) || pixels(b) - pixels(a) || Date.parse(a.postedAt) - Date.parse(b.postedAt) || (a.creditUrl === b.creditUrl ? 0 : a.url < b.url ? -1 : 1));
  return all[0] || null;
}

/** Keep the photo in place unless the new one has a lower rank, or at the same rank names the moment, or is as sure and is a photo instead of a video frame, or has more pixels. */
export function betterStoryPhoto(cur, cand) {
  if (!cand) return cur || null;
  if (!cur) return cand;
  if (cand.url === cur.url) return cur;
  if (cand.rank < cur.rank) return cand;
  if (cand.rank === cur.rank && Boolean(cand.said) !== Boolean(cur.said)) return cand.said ? cand : cur;
  if (cand.rank === cur.rank && isStill(cand) !== isStill(cur)) return isStill(cand) ? cand : cur;
  if (cand.rank === cur.rank && pixels(cand) > pixels(cur)) return cand;
  return cur;
}

/** Bernardo's pick for a slot ({ post, photo: 1 = the post's first }), read from the stored post. Null when there is none, or the post is not stored. */
function pickedPhoto(posts, pick, cfg) {
  const p = pick && posts.find((x) => x.id === pick.post), m = p && (p.media || [])[pick.photo - 1];
  if (!m) return null;
  const { credit, creditUrl } = creditOf(p, cfg);
  return { url: m.url, rank: (account(cfg, p.handle) || {}).photoRank, postedAt: p.createdAt, credit: credit || p.handle, creditUrl: creditUrl || p.url, width: m.width, height: m.height, picked: pick.post + "/" + pick.photo };
}

/** posts: the stored posts (data/posts.json), for slot.words and picks. One flight's story: { flight, liftoffAt, slots: [{ id, photo }] }. prev = the stored story (kept, only improved). */
export function buildStory(events, flight, prev, cfg, now, posts = []) {
  const conf = cfg.cards.flightStory;
  const lift = liftoffAt(events, flight);
  if (!lift) return prev || null;
  const liftMs = Date.parse(lift);
  const picks = (conf.picks || {})[String(flight)] || {};
  const before = Object.fromEntries(((prev && prev.slots) || []).map((s) => [s.id, s.photo || null]));
  // A pick already in place stays, also once its post is no longer stored
  const kept = (slot) => { const pick = picks[slot.id], cur = before[slot.id]; return pick && cur && cur.picked === pick.post + "/" + pick.photo ? cur : pickedPhoto(posts, pick, cfg); };
  const picked = Object.fromEntries(conf.slots.map((slot) => [slot.id, kept(slot)]));
  if (prev && Date.parse(now) > liftMs + conf.openHours * H) { // frozen: the flight is over, only picks still go in
    return { ...prev, slots: prev.slots.map((s) => (picked[s.id] ? { ...s, photo: picked[s.id] } : s)) };
  }
  const vehicles = vehiclesForFlight(events, flight).map((v) => v.id);
  const mine = events.filter((e) => e.flight === flight || (e.vehicle && vehicles.includes(e.vehicle)));
  const used = new Set(Object.values(picked).filter(Boolean).map((p) => p.url));
  const slots = conf.slots.map((slot) => {
    if (picked[slot.id]) return { id: slot.id, photo: picked[slot.id] };
    const cur = before[slot.id] || null;
    const photo = betterStoryPhoto(cur, slotCandidate(mine, posts, slot, liftMs, conf, cfg, used));
    if (photo) used.add(photo.url);
    return { id: slot.id, photo };
  });
  return { flight, liftoffAt: lift, slots };
}

/** Every flown flight from conf.fromFlight on, from the live record and its archive. Returns the stories map. */
export function buildStories(events, archived, prevStories, cfg, now, posts = []) {
  const conf = cfg.cards && cfg.cards.flightStory;
  const out = { ...(prevStories || {}) };
  if (!conf || !conf.enabled) return out;
  const all = [...events, ...archived];
  const flights = [...new Set(all.filter((e) => e.type === "launch" && e.status === "done" && e.flight >= conf.fromFlight).map((e) => e.flight))];
  for (const f of flights.sort((a, b) => a - b)) {
    const s = buildStory(all, f, out[String(f)] || null, cfg, now, posts);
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
