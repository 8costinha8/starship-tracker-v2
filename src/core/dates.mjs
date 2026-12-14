// Launch date line. 'Say it plainly or say less' (agreed 9 Dec): never 'estimated'/'unofficial'.
import { shortDate, monthName } from "./util.mjs";

/**
 * @param ll2  { net, precision: 'month'|'day'|'hour'|'minute'|'second', status } from Launch Library (may be null)
 * @param trackerDates [{ net: 'YYYY-MM-DD', handle }] from launch_date events with official=false
 * @returns { text, official, day: 'YYYY-MM-DD'|null }
 */
export function launchDateLine(ll2, trackerDates, cfg) {
  const fine = ll2 && ["day", "hour", "minute", "second"].includes(String(ll2.precision).toLowerCase());
  if (fine) return { text: `NET ${shortDate(ll2.net)}`, official: true, day: ll2.net.slice(0, 10) };
  const need = cfg.dates.minTrustedSourcesForDay;
  const byDay = {};
  for (const t of trackerDates || []) (byDay[t.net] = byDay[t.net] || new Set()).add(String(t.handle).toLowerCase());
  const agreed = Object.entries(byDay).filter(([, s]) => s.size >= need).sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]))[0];
  if (agreed) return { text: `NET ${shortDate(agreed[0] + "T12:00:00Z")}`, official: false, day: agreed[0] };
  if (ll2 && ll2.net) return { text: `NET ${monthName(ll2.net)}`, official: false, day: null };
  return { text: "No date yet", official: false, day: null };
}

/** Convert Launch Library 2.3.0 net_precision ({ name: 'Month' } or v1's 'M') into a word. */
export function ll2Precision(p) {
  const v = typeof p === "object" && p ? p.name || p.abbrev : p;
  const s = String(v || "").toLowerCase();
  if (s.startsWith("sec") || s === "s") return "second";
  if (s.startsWith("min")) return "minute";
  if (s.startsWith("hour") || s === "h" || s === "hr") return "hour";
  if (s.startsWith("day") || s === "d") return "day";
  if (s.startsWith("month") || s === "m") return "month";
  return "month";
}
