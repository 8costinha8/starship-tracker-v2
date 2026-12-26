// The scrub alert carries the next try when it is known (Bernardo, 21 Dec, option 2A): 'Scrubbed for today. Next try 21 Dec · 21:00 UK'.
import { shortDate, londonParts, fill } from "./util.mjs";
import { trustedResult } from "./live.mjs";

const TIMED = ["hour", "minute", "second"];
const ms = (iso) => Date.parse(iso);
const ukDay = (iso) => { const p = londonParts(iso); return Date.UTC(p.y, p.mo - 1, p.d); };
const two = (n) => String(n).padStart(2, "0");

/**
 * The day after a scrub's own that a trusted scrub post named, else Launch Library's new date once it has moved past the scrub's day.
 * @param ev the scrub event  @param launch Launch Library's entry for its flight, or null
 * @returns { net, timed, text } or null when nobody has said
 */
export function nextTry(ev, launch, cfg) {
  const N = cfg.raw.steps.nextTry;
  if (!N || !N.enabled || ev.type !== "launch_status" || !ev.detail || ev.detail.state !== "scrub") return null;
  const posted = (ev.sources || []).map((s) => ms(s.postedAt)).filter(Number.isFinite);
  const scrubDay = ukDay(posted.length ? new Date(Math.min(...posted)).toISOString() : ev.createdAt || ev.at);
  const later = (iso) => iso && ukDay(iso) > scrubDay;
  const trusted = trustedResult({ ...ev, sources: (ev.sources || []).map((s) => ({ ...s, status: ev.status })) }, cfg);
  const pick = trusted && ev.status === "planned" && ["day", ...TIMED].includes(ev.atPrecision) && later(ev.at) ? { net: ev.at, precision: ev.atPrecision }
    : launch && later(launch.net) && ["day", ...TIMED].includes(String(launch.precision).toLowerCase()) ? { net: launch.net, precision: String(launch.precision).toLowerCase() } : null;
  if (!pick) return null;
  const timed = TIMED.includes(pick.precision), p = londonParts(pick.net);
  return { net: pick.net, timed, text: fill(timed ? N.timed : N.day, { date: shortDate(pick.net), time: two(p.h) + ":" + two(p.mi) }) };
}

/** Did a scrub alert already tell this date (dateShown, datenews.mjs)? Then the launch date alert has nothing new to say. */
export function toldByScrub(pushLog, flight, shown, minMinutes) {
  const last = (pushLog || []).filter((p) => p.type === "launch_status" && p.flight === flight && p.nextTry).pop();
  if (!last || !shown.day || ukDay(last.nextTry.net) !== ukDay(shown.net)) return false;
  return last.nextTry.timed ? !shown.confirmed || Math.abs(ms(last.nextTry.net) - ms(shown.net)) < minMinutes * 60000 : !shown.confirmed;
}
