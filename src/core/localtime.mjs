// Corrections to what the AI read, made from the post's own words: wall times with no time zone, and pads no post named.
// Settings: config/words.json > readers.localTime. Pure: drafts in, drafts out; the stored AI answers are never changed.
import { sentences, toUtc } from "./readers.mjs";

/** The post's own words, without a post it quotes. */
const ownWords = (text) => String(text || "").split(/\n\s*@\w+: /)[0];
const esc = (s) => s.replace(/[.*+?^$()|[\]\\]/g, "\\$&");

/** Year, month (0-11), day and minutes of the day on the wall clock of an IANA zone. */
function wall(iso, timeZone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(iso)).map((x) => [x.type, Number(x.value)]));
  return { y: p.year, mo: p.month - 1, d: p.day, min: p.hour * 60 + p.minute };
}

/** The sentence that names this clock time ('10:00 PM' = 22:00), or null. */
function sentenceWithTime(text, h, mi) {
  for (const { s } of sentences(text)) {
    const rx = /(?<![\d:])(\d{1,2}):(\d{2})(?![\d:])(?:\s*([AaPp])\.?[Mm]\b)?/g;
    let m;
    while ((m = rx.exec(s))) {
      const hour = m[3] ? (+m[1] % 12) + (m[3].toLowerCase() === "p" ? 12 : 0) : +m[1];
      if (hour === h && +m[2] === mi) return s;
    }
  }
  return null;
}

/**
 * A planned draft whose clock time stands in the post with no time zone: the AI copies it as UTC, but it is the site's own wall time.
 * 'today', 'tonight' and 'tomorrow' count from the day it was there when the post went up; without one the AI's day stands.
 * whereIs(vehicle) -> the place id of a vehicle, for a draft that names no place.
 */
export function fixLocalTimes(post, drafts, cfg, whereIs = () => null) {
  const L = cfg.words.readers.localTime, text = ownWords(post.text);
  if (!L || new RegExp(L.zoneWords).test(text)) return drafts;
  return drafts.map((d) => {
    if (d.status !== "planned" || !d.at || !["hour", "minute"].includes(d.atPrecision) || L.notTypes.includes(d.type)) return d;
    const at = new Date(d.at), h = at.getUTCHours(), mi = at.getUTCMinutes(), s = sentenceWithTime(text, h, mi);
    if (!s) return d;
    const place = cfg.places[d.place || d.from || (d.vehicle && whereIs(d.vehicle))];
    const zone = (place && L.siteZones[place.site]) || L.defaultZone;
    const w = new RegExp(L.dayWords, "i").exec(s), here = wall(post.createdAt, L.zoneNames[zone]);
    let y = at.getUTCFullYear(), mo = at.getUTCMonth(), day = at.getUTCDate();
    if (w) {
      const word = w[1].toLowerCase(), night = word === "tonight" || Boolean(w[2]);
      ({ y, mo, d: day } = here);
      if (word === "tomorrow") day += 1;
      // 'tonight between 02:00 and 04:00' is after midnight, unless the post itself went up in those early hours
      if (night && h < L.nightEndsHour && !(word === "tonight" && here.min < h * 60 + mi)) day += 1;
    }
    return { ...d, at: toUtc(y, mo, day, h, mi, zone, cfg.words.readers.closure) };
  });
}

/** 'Super Heavy moved to the pad ahead of Flight 16' names no pad: it is the pad that flight launches from (padOf(flight), from Launch Library). */
export function fixUnnamedPads(post, drafts, cfg, padOf) {
  const isPad = (id) => Boolean(cfg.places[id] && cfg.places[id].kind === "pad"), text = String(post.text || "").toLowerCase();
  const named = Object.values(cfg.places).some((p) => p.kind === "pad" && (p.aliases || []).some((a) => new RegExp("(^|[^a-z0-9])" + esc(a) + "($|[^a-z0-9])").test(text)));
  if (named) return drafts;
  return drafts.map((d) => { const pad = isPad(d.place) && d.flight != null ? padOf(d.flight) : null; return pad ? { ...d, place: pad } : d; });
}
