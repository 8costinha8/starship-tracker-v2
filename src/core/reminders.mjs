// Flight reminders (Bernardo, 22 Dec): one push shortly before a planned moment of the flight (the ship's catch), so it isn't missed live.
// The moment comes from Launch Library's liftoff time plus the mission's own timeline, never the typical minutes; a clock time in
// X posts (SpaceX's, or two core trackers agreeing) corrects it. The list: config/checker.json > pushes.reminders. Pure.
import { momentDue } from "./cadence.mjs";
import { trustedResult } from "./live.mjs";
import { missionFacts } from "./mission.mjs";
import { fill, londonParts } from "./util.mjs";

const MIN = 60000, ms = (t) => (t ? Date.parse(t) : NaN);
const shipLanding = (events, flight, status) => (events || []).find((e) => e.type === "landing" && e.flight === flight && e.vehicleKind === "ship" && e.status === status);

/** The minutes past the hour of every clock time a post states ('~1:47 PM Central' -> 47). '~60 minutes' is not a clock time. */
function clockMinutes(text, cfg) {
  return [...String(text || "").matchAll(new RegExp(cfg.checker.pushes.reminders.postTime.clock, "gi"))].map((m) => Number(m[1]));
}

/**
 * The ship's landing time as posts state it, or null. A stored answer counts when it is a planned ship landing, still ahead of its
 * post, whose minute the post really states as a clock time (so a guessed or relative time never counts). SpaceX, FAA or Elon count
 * alone; otherwise two core trackers must agree within agreeMinutes. The newest wins.
 */
export function postedLanding(posts, answers, launch, ship, cfg) {
  const P = cfg.checker.pushes.reminders.postTime;
  if (!P || !P.enabled || !launch) return null;
  const told = [];
  for (const p of posts || []) {
    if (!(ms(p.createdAt) > ms(launch.net))) continue;
    const said = clockMinutes(p.text, cfg);
    if (!said.length) continue;
    for (const a of (answers && answers[p.id] && answers[p.id].drafts) || []) {
      const at = ms(a.at);
      if (a.type !== "landing" || a.status !== "planned" || a.vehicleKind !== "ship" || a.recap) continue;
      if ((a.flight != null && a.flight !== launch.flight) || (a.vehicle && ship && a.vehicle !== ship)) continue;
      if (!["minute", "hour"].includes(a.atPrecision) || !(at > ms(p.createdAt)) || !said.includes(new Date(at).getUTCMinutes())) continue;
      told.push({ at, postedAt: ms(p.createdAt), handle: p.handle });
    }
  }
  told.sort((a, b) => b.postedAt - a.postedAt);
  const hit = told.find((x) => trustedResult({ status: "planned", sources: told.filter((y) => y.postedAt <= x.postedAt && Math.abs(y.at - x.at) <= P.agreeMinutes * MIN).map((y) => ({ handle: y.handle, status: "planned" })) }, cfg));
  return hit ? new Date(hit.at).toISOString() : null;
}

/** The newest official word (SpaceX, FAA, Elon) in the last hours is that the ship's return is delayed, with no go after it. */
export function returnDelayed(posts, launch, cfg, now) {
  const D = cfg.checker.pushes.reminders.delay;
  if (!D || !launch) return false;
  const from = Math.max(ms(launch.net), ms(now) - D.hours * 60 * MIN), is = (p, x) => new RegExp(x, "i").test(p.text || "");
  const word = (posts || []).filter((p) => ms(p.createdAt) > from && (is(p, D.said) || is(p, D.cleared)) && trustedResult({ status: "planned", sources: [{ handle: p.handle, status: "planned" }] }, cfg))
    .sort((a, b) => ms(b.createdAt) - ms(a.createdAt))[0];
  return !!word && is(word, D.said);
}

/**
 * The reminders due now.
 * @param ctx { launch: Launch Library's entry, events, ship: its id, posted: postedLanding(), delayed: returnDelayed(), pushLog, xOk: X was read this run, now }
 * @returns [{ key, due, level, title, body, link }]
 */
export function dueReminders(ctx, cfg) {
  const R = cfg.checker.pushes.reminders, { launch, events, ship, now } = ctx, out = [];
  if (!R || !R.enabled || !launch || !cfg.raw.steps.liveFlight.liftoffStatuses.includes(launch.status)) return out;
  if (shipLanding(events, launch.flight, "done")) return out; // home, or lost: nothing left to watch
  const coming = trustedResult(shipLanding(events, launch.flight, "happening"), cfg);
  for (const r of R.list) {
    if (r.onlyOnceComing && !coming && ctx.xOk) continue; // the burn was never reported; with X down nobody can say, so the plan counts
    if (r.notOnceComing && coming) continue;
    if (r.notWhenDelayed && ctx.delayed) continue;
    const due = (r.postTime && ctx.posted) || momentDue(launch, r.moment, cfg, r.match);
    const left = ms(due) - ms(now);
    if (!(left > 0) || left > r.minutesBefore * MIN + R.earlySeconds * 1000) continue;
    const news = "reminder|" + r.key + "|" + launch.flight;
    if ((ctx.pushLog || []).some((p) => p.news === news && Math.abs(ms(p.due) - ms(due)) < R.againAfterMinutes * MIN)) continue; // told already, unless the time really moved
    const facts = missionFacts(launch, cfg), kind = facts.shipCatch ? "catch" : facts.shipSplash ? "splashdown" : "landing";
    const p = londonParts(due), two = (n) => String(n).padStart(2, "0"), m = cfg.milestones[r.milestone] || {};
    const vars = { flight: launch.flight, ship: ship ? "Ship " + ship.slice(1) : "The ship", time: two(p.h) + ":" + two(p.mi), minutes: Math.max(1, Math.round(left / MIN)), icon: m.icon || "", label: m.label || "" };
    out.push({ key: r.key, news, due, level: r.level, title: fill(R.title, vars), body: fill(typeof r.text === "string" ? r.text : r.text[kind], vars), link: fill(R.link, vars) });
  }
  return out;
}
