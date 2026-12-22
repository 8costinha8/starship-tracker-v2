// Corrections to what the AI read, made from the post's own words: wall times with no time zone, and pads no post named.
// Settings: config/words.json > readers.localTime. Pure: drafts in, drafts out; the stored AI answers are never changed.
import { namesDay, sentences, toUtc } from "./readers.mjs";

/** The post's own words, without a post it quotes. */
const ownWords = (text) => String(text || "").split(/\n\s*@\w+: /)[0];
const esc = (s) => s.replace(/[.*+?^$()|[\]\\]/g, "\\$&");

/** Year, month (0-11), day and minutes of the day on the wall clock of an IANA zone. */
function wall(iso, timeZone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(iso)).map((x) => [x.type, Number(x.value)]));
  return { y: p.year, mo: p.month - 1, d: p.day, min: p.hour * 60 + p.minute };
}

/** The clock times a post states: [{ h, mi, zone, s }]; zone = the first one named after it on its line ('11:59 PM → 4:00 AM CT'), s = its sentence. */
function clockTimes(text, L) {
  const all = sentences(text);
  return [...text.matchAll(new RegExp(L.clock, "gi"))].map((m) => {
    const half = m[3] || m[5], h = Number(m[1] ?? m[4]), z = text.slice(m.index + m[0].length).split("\n")[0].match(new RegExp(L.zone, "i"));
    const said = all.find(({ s, i }) => m.index >= i && m.index < i + s.length);
    return { h: half ? (h % 12) + (half.toLowerCase() === "p" ? 12 : 0) : h, mi: Number(m[2] || 0), zone: z ? z[1].toUpperCase() : null, s: said ? said.s : "" };
  });
}

/** A plan with a day but no time: 'tomorrow' in a post from late evening there is the day the AI, counting in UTC, took for today. */
function fixDay(d, post, text, timeZone, cfg) {
  const L = cfg.words.readers.localTime, day = 86400000, at0 = (iso) => Date.parse(iso.slice(0, 10));
  const here = wall(post.createdAt, timeZone), there = Date.UTC(here.y, here.mo, here.d), posted = at0(post.createdAt), on = at0(d.at);
  if (there === posted || L.dayNotTypes.includes(d.type)) return d;
  const said = [...text.matchAll(new RegExp(L.dayWords, "gi"))].map((m) => (m[1].toLowerCase() === "tomorrow" ? 1 : 0));
  if (!said.includes((on - posted) / day) || namesDay(text, d.at.slice(0, 10), post.createdAt, cfg)) return d;
  return { ...d, at: new Date(on + there - posted).toISOString() };
}

/**
 * A planned draft whose clock time the post gives in the site's own wall time (no zone named, or Central/Eastern named on that line):
 * the AI copies it as UTC. A time whose zone is another one, or is named elsewhere in the post, is left alone.
 * 'today', 'tonight' and 'tomorrow' count from the day it was there when the post went up; without one the AI's day stands.
 * whereIs(vehicle) -> the place id of a vehicle, for a draft that names no place.
 */
export function fixLocalTimes(post, drafts, cfg, whereIs = () => null) {
  const L = cfg.words.readers.localTime, text = ownWords(post.text);
  if (!L) return drafts;
  const times = clockTimes(text, L), anyZone = new RegExp(L.zoneWords).test(text);
  return drafts.map((d) => {
    if (d.status !== "planned" || !d.at || d.at === post.createdAt) return d;
    const place = cfg.places[d.place || d.from || (d.vehicle && whereIs(d.vehicle))], site = (place && L.siteZones[place.site]) || L.defaultZone;
    if (!["hour", "minute"].includes(d.atPrecision)) return fixDay(d, post, text, L.zoneNames[site], cfg);
    if (L.notTypes.includes(d.type)) return d;
    const at = new Date(d.at), h = at.getUTCHours(), mi = at.getUTCMinutes(), same = times.filter((t) => t.h === h && t.mi === mi);
    const zones = new Set(same.map((t) => (t.zone ? L.zoneOf[t.zone] : anyZone ? null : site))), [zone] = zones;
    if (zones.size !== 1 || !zone) return d;
    const w = new RegExp(L.dayWords, "i").exec(same[0].s), here = wall(post.createdAt, L.zoneNames[zone]);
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
