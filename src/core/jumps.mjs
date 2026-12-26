// Moves that cannot be true: an old post quoted again, and a jump between Texas and Florida nobody saw. Called from guards.mjs.
// Rules: config/steps.json > staleNews.quotedArrival and placeJumps; regions in config/places.json. Guide 04.
import { account } from "./config.mjs";
import { currentPlace } from "./moves.mjs";
import { hoursBetween } from "./util.mjs";

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** When a post was made, from its X link (the id holds the time), or null. */
export function postTime(url) {
  const m = /\/status\/(\d{15,})/.exec(String(url || ""));
  return m ? new Date(Number((BigInt(m[1]) >> 22n) + 1288834974657n)).toISOString() : null;
}

/**
 * 24 Dec: a reply to a fan quoted its author's own month-old 'Booster 24 has returned to Megabay 1', and the booster 'moved' from Florida to Texas.
 * An arrival told only in the words of an older quoted post, and on record from that time, is not a new arrival.
 */
export function quotedArrival(d, { events, text, cfg }) {
  const Q = cfg.raw.steps.staleNews.quotedArrival, s = d.source;
  if (!Q || d.type !== "move" || d.status !== "done" || !d.vehicle || !d.place || !events || !s || !s.creditUrl || s.creditUrl === s.url) return false;
  const told = postTime(s.creditUrl), cut = String(text || "").indexOf(`\n\n@${s.credit}: `);
  if (!told || cut === -1 || hoursBetween(told, s.postedAt || d.at) < Q.olderThanHours) return false;
  const own = text.slice(0, cut), def = cfg.places[d.place];
  if ((def.aliases || []).some((a) => new RegExp(`(^|[^a-z0-9])${esc(a)}($|[^a-z0-9])`, "i").test(own))) return false; // its own words name the place
  return events.some((e) => e.type === "move" && e.vehicle === d.vehicle && e.place === d.place && e.status === "done" && Math.abs(hoursBetween(e.at, told)) <= Q.onRecordWithinHours);
}

const regionOf = (cfg, place) => (place && cfg.places[place] ? Object.entries(cfg.raw.places.regions).find(([k, r]) => !k.startsWith("_") && (r.sites.includes(cfg.places[place].site) || r.places.includes(place)))?.[0] || null : null);

/**
 * A vehicle in Florida is not suddenly in Texas (or back): the trip takes days by barge. It is believed when the vehicle was last at a port or
 * on the barge, when a trip there is under way, or when SpaceX or a core tracker says so. Anything else waits in the review list.
 */
export function impossibleJump(d, { events, cfg }) {
  const J = cfg.raw.steps.placeJumps;
  if (!J || !J.enabled || !d.vehicle || !d.place || !events || !["happening", "done"].includes(d.status) || J.notFor.includes(d.type)) return false;
  const here = currentPlace(events, d.vehicle, d.at), from = regionOf(cfg, here), to = regionOf(cfg, d.place);
  if (!from || !to || from === to || J.crossingPlaces.includes(here)) return false;
  const s = d.source || {}, acc = account(cfg, s.handle);
  if (s.factTier === "confirmed" || (acc && J.trustedRoles.includes(acc.role))) return false;
  const mine = events.filter((e) => e.vehicle === d.vehicle && Date.parse(e.at) <= Date.parse(d.at));
  if (mine.some((e) => e.type === "launch" && ["happening", "done"].includes(e.status))) return false; // it flew: it can land anywhere
  const since = Math.max(...mine.filter((e) => e.place === here).map((e) => Date.parse(e.at)));
  return !mine.some((e) => e.type === "move" && e.status === "happening" && Date.parse(e.at) >= since && regionOf(cfg, e.place) === to);
}
