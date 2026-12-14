// Photo choice without AI (agreed 9 + 13 Dec):
// - only the top sources (rank 1 SpaceX, rank 2 photographers) are shown automatically: no photo beats a dark,
//   confusing or mid-move one; rank 3-4 photos are kept as candidates for Bernardo to pick;
// - lower rank wins, SpaceX any time, rank 2 within the upgrade window, same rank -> newest post;
// - a hand-picked photo (photoLock) stays forever, except that a SpaceX photo posted AFTER the pick replaces it
//   (agreed 13 Dec). A hand-picked SpaceX photo never changes.
import { hoursBetween } from "./util.mjs";

/** Every usable photo attached to the event, best first (any rank). */
export function photoCandidates(ev, cfg) {
  const rules = cfg.photos;
  const out = [];
  for (const s of ev.sources || []) {
    if (s.photoRank == null) continue;
    for (const m of s.media || []) {
      if (!m || !m.url) continue;
      if (m.type === "video" && !rules.videoPreviewAllowed) continue;
      if (rules.minWidth && m.width && m.width < rules.minWidth) continue;
      if (rules.landscapeOnly && m.width && m.height && m.height > m.width) continue;
      out.push({ url: m.url, rank: s.photoRank, postedAt: s.postedAt, credit: s.credit || s.handle, creditUrl: s.creditUrl || s.url, ...(m.width && m.height ? { width: m.width, height: m.height } : {}) });
    }
  }
  return out.sort((a, b) => a.rank - b.rank || Date.parse(b.postedAt) - Date.parse(a.postedAt));
}

export function choosePhoto(ev, cfg, now) {
  if (ev.photoLock && ev.photo) return lockedPhoto(ev, cfg);
  const auto = cfg.photos.autoShowRanks || [1, 2];
  const best = photoCandidates(ev, cfg).find((c) => auto.includes(c.rank));
  const cur = ev.photo || null;
  if (!best) return cur;
  if (!cur) return best; // an empty card takes the first top-source photo whenever it arrives
  if (best.url === cur.url) return cur;
  const better = best.rank < cur.rank || (best.rank === cur.rank && Date.parse(best.postedAt) > Date.parse(cur.postedAt));
  if (!better) return cur;
  if (best.rank === 1) return best; // SpaceX: any time
  const win = cfg.photos.upgradeWindowHours[String(best.rank)];
  if (win == null || hoursBetween(ev.at, best.postedAt) <= win) return best;
  return cur;
}

/** Hand pick: only a SpaceX (rank 1) photo posted after the pick can replace it. Newest SpaceX shot wins. */
function lockedPhoto(ev, cfg) {
  const cur = ev.photo;
  if (cur.rank === 1) return cur;
  const pickedAt = Date.parse(cur.pickedAt || ev.updatedAt || 0);
  const sx = photoCandidates(ev, cfg).filter((c) => c.rank === 1 && Date.parse(c.postedAt) > pickedAt)[0];
  return sx || cur;
}

/**
 * Record card still without a photo `reviewAfterHours` after the event -> data/review.json > photoReview.
 * Returns null, or { eventId, candidates } (the rank 3-4 photos Bernardo can pick from; may be empty).
 */
export function photoReviewItem(ev, cfg, now) {
  if (ev.photo || ev.photoLock) return null;
  const def = cfg.eventTypes[ev.type];
  const isCard = (cfg.stepById[ev.type] && ev.status === "done") || (def && ["record", "both"].includes(def.layer) && !["none", "hidden"].includes(def.section) && ev.status === "done");
  if (!isCard) return null;
  if (hoursBetween(ev.at, now) < (cfg.photos.reviewAfterHours || 24)) return null;
  return { eventId: ev.id, candidates: photoCandidates(ev, cfg) };
}

/** Photo rules (14 Dec): too square for the 16:9 frame -> 'needs fill' (the card still crops to fill, never bars). */
export function needsFill(photo, cfg) {
  const r = cfg.photos.needsFillBelowRatio;
  return Boolean(photo && r && photo.width && photo.height && photo.width / photo.height < r);
}
