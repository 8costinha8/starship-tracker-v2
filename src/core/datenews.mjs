// Launch date pushes (Bernardo, 21 Dec): when Launch Library moves the next flight's date or time, one push with the new
// date and time in UK time, the same line the Launch date row shows. Free: uses the Launch Library list the checker already reads.
// Small wobbles never push: a move on the same day needs checker.json > pushes.dateChange.minMinutes, and a new value
// must be seen on two Launch Library reads in a row before it pushes, so a value that flips back never goes out.
import { launchDateLine, dateConfirmed } from "./dates.mjs";
import { londonParts, fill } from "./util.mjs";
import { headline } from "./headline.mjs";
import { toldByScrub } from "./nexttry.mjs";

const FINE = ["day", "hour", "minute", "second"];

/** What the push compares: the UK day (null until Launch Library gives a day), the exact time and the shown line. */
export function dateShown(l, cfg) {
  const fine = FINE.includes(String(l.precision).toLowerCase());
  const p = fine ? londonParts(l.net) : null;
  return { net: l.net, day: p ? `${p.y}-${String(p.mo).padStart(2, "0")}-${String(p.d).padStart(2, "0")}` : null, confirmed: dateConfirmed(l, cfg), line: launchDateLine(l, [], cfg).text };
}

/** later | earlier | set | confirmed, or null when nothing a person needs to hear about changed. */
export function dateNewsKind(was, now, C) {
  if (!now.day) return null; // lost its day: say less
  if (!was.day) return "set";
  const way = Date.parse(now.net) > Date.parse(was.net) ? "later" : "earlier";
  if (now.day !== was.day) return way;
  if (!now.confirmed) return null; // same day, no confirmed time: nothing new
  if (!was.confirmed) return "confirmed";
  return Math.abs(Date.parse(now.net) - Date.parse(was.net)) >= C.minMinutes * 60000 ? way : null;
}

/**
 * @param launch  the next flight's Launch Library entry (state.ll2.launches), or null
 * @param memo    state.dateNews from the last run: { flight, shown, pending } or undefined
 * @param fetchedAt  when Launch Library was last read (two different reads must agree)
 * @param pushLog  what was pushed: a date the scrub alert gave as the next try is not told again
 * @returns { memo, push } push is null or { level, title, body, link, kind }
 */
export function dateNews(launch, memo, cfg, fetchedAt, quiet = false, now = fetchedAt, pushLog = []) {
  const C = cfg.checker.pushes.dateChange;
  if (!C || !C.enabled || !launch || !launch.net) return { memo, push: null };
  if ((C.skipStatuses || []).includes(launch.status)) return { memo, push: null }; // lifted off: the flight alerts take over
  const cur = dateShown(launch, cfg);
  if (!memo || memo.flight !== launch.flight || quiet) return { memo: { flight: launch.flight, shown: cur, pending: null, pushedAt: null }, push: null }; // new flight: start quietly
  const kind = dateNewsKind(memo.shown, cur, C);
  if (!kind) return { memo: { ...memo, pending: null }, push: null };
  if (toldByScrub(pushLog, launch.flight, cur, C.minMinutes)) return { memo: { ...memo, shown: cur, pending: null, log: logged(memo, cur, kind, now) }, push: null }; // the scrub alert gave this date
  const p = memo.pending;
  if (!p || p.net !== cur.net || p.line !== cur.line) return { memo: { ...memo, pending: { net: cur.net, line: cur.line, at: fetchedAt } }, push: null };
  if (p.at === fetchedAt) return { memo, push: null }; // the same read again: wait for the next one
  if (memo.pushedAt && Date.parse(now) - Date.parse(memo.pushedAt) < C.calmHours * 3600000) return { memo, push: null }; // kept calm: the latest date goes out when the gap is up
  const vars = { flight: launch.flight, line: cur.line };
  return { memo: { flight: launch.flight, shown: cur, pending: null, pushedAt: now, log: logged(memo, cur, kind, now) }, push: { kind, level: C.level, ...headline(fill(C.text[kind], vars), { type: "launch_date", flight: launch.flight }, cfg), link: fill(C.link, vars) } };
}

/** Every date told for this flight, for the Launch date card and the Updates page (history.mjs). Newest 20. */
const logged = (memo, cur, kind, at) => [...(memo.log || []), { at, kind, line: cur.line, day: cur.day, newDay: cur.day !== memo.shown.day }].slice(-20);
