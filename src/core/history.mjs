// Earlier updates (Bernardo, 14 Dec): only for following ONE item as it changes. Each entry says what changed and when;
// repeat posts of the same news never show. Built only from data already held (each source's own value); nothing invented.
import { shortDate, fill, londonParts } from "./util.mjs";
const hhmm = (iso) => { const p = londonParts(iso); return String(p.h).padStart(2, "0") + ":" + String(p.mi).padStart(2, "0"); };

/**
 * Launch date history for a flight, newest first: [{ line, when, text, at, prec, net, eventId, url }].
 * Walks every source of the flight's launch_date events in posting order; a source counts for the day IT named (sources[].net).
 */
export function launchDateHistory(events, flight, cfg, dateLog = null) {
  const H = cfg.eventTypes.launch_date.history;
  const rows = events.filter((e) => e.type === "launch_date" && e.flight === flight && e.status !== "cancelled" && e.detail && e.detail.net)
    .flatMap((e) => (e.sources || []).map((s) => ({ net: s.net || e.detail.net, netAt: s.netAt || null, at: s.postedAt || e.at, id: e.id, url: s.url || null })))
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.net) && r.at)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const out = [];
  let prev = null;
  const seen = new Set();
  for (const r of rows) {
    if (seen.has(r.net)) continue; // the same news again (or an old day reposted after it was replaced): never shown
    const date = shortDate(r.net + "T12:00:00Z"), when = shortDate(r.at);
    const k = prev == null ? "first" : r.net > prev ? "later" : "earlier";
    const time = r.netAt ? hhmm(r.netAt) : null, kk = time ? k + "At" : k; // a post that gave the time shows it
    out.push({ line: fill(H[kk], { date, when, time }), text: fill(H[k + "Text" + (time ? "At" : "")], { date, time }), when, at: r.at, prec: "minute", net: r.net, eventId: r.id, url: r.url }); // at = when the source posted it
    prev = r.net;
    seen.add(r.net);
  }
  return [...out, ...fromLaunchLibrary(out, flight, H, dateLog)].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** Launch Library's own moves (state.dateNews: { flight, log }), which no post may have told. A day a post already gave within a day is that post's row; a new time on the same day is news. */
function fromLaunchLibrary(rows, flight, H, dateLog) {
  if (!dateLog || dateLog.flight !== flight) return [];
  const told = (l) => l.newDay && rows.some((r) => r.net === l.day && Math.abs(Date.parse(r.at) - Date.parse(l.at)) <= 24 * 3600e3);
  return (dateLog.log || []).filter((l) => !told(l)).map((l) => ({ line: fill(H.libraryLine, { text: fill(H.library[l.kind], { line: l.line }), when: shortDate(l.at) }), text: fill(H.library[l.kind], { line: l.line }) + ".", when: shortDate(l.at), at: l.at, prec: "minute", net: l.day, eventId: null, url: null }));
}
