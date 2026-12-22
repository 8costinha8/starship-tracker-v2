// How often the checker runs. Ported from v1 scripts/checker-cadence.js (pure, never throws). Numbers: config/checker.json > cadence.
import { trustedResult } from "./live.mjs";
import { hoursBetween } from "./util.mjs";

const MIN = 60000;
const ms = (v) => (v == null || v === "" ? NaN : typeof v === "number" ? v : Date.parse(v));

/**
 * 5 inside [t0 - beforeHours, end] or while a hold is active (and no liftoff yet), else 15.
 * end = (liftoffAt || t0) + afterHours; after a liftoff it stretches until both stages have a result (homeAt),
 * at most untilHomeMaxHours after liftoff (Bernardo, 18 Dec: the ship can come home a day later).
 */
export function cadenceMinutes({ now, t0, holdActive, liftoffAt, homeAt } = {}, cfg) {
  const c = cfg.checker.cadence;
  const n = ms(now), t = ms(t0), l = ms(liftoffAt), h = ms(homeAt);
  if (holdActive && !Number.isFinite(l)) return c.launchMinutes;
  if (Number.isFinite(l) && Number.isFinite(n) && !Number.isFinite(h) && n >= l && n <= l + c.untilHomeMaxHours * 3600e3) return c.launchMinutes;
  if (!Number.isFinite(n) || !Number.isFinite(t)) return c.normalMinutes;
  const end = (Number.isFinite(l) ? l : t) + c.afterHours * 3600e3;
  return t - c.beforeHours * 3600e3 <= n && n <= end ? c.launchMinutes : c.normalMinutes;
}

/** { run, cadence, reason }. On the normal cadence a tick runs when at least jitterGraceMinutes passed since the last real run. */
export function shouldRunTick(input = {}, cfg) {
  const c = cfg.checker.cadence;
  const cadence = cadenceMinutes(input, cfg);
  if (cadence === c.launchMinutes) return { run: true, cadence, reason: "launch window or hold: every " + cadence + " min" };
  const last = ms(input.lastRunAt);
  if (!Number.isFinite(last)) return { run: true, cadence, reason: "no previous run recorded" };
  const since = Math.round((ms(input.now) - last) / MIN);
  if (since >= c.jitterGraceMinutes) return { run: true, cadence, reason: since + " min since the last run" };
  return { run: false, cadence, reason: "only " + since + " min since the last run" };
}

/**
 * Cadence inputs from what the checker knows. ll2Launches = state.ll2.launches ([{ flight, net, precision }]).
 * t0 only from day precision or better; a hold counts for holdCountsForHours after its post.
 */
export function cadenceInputs(events, ll2Launches, flight, now, cfg) {
  const l = (ll2Launches || []).find((x) => x.flight === flight);
  const t0 = l && ["day", "hour", "minute", "second"].includes(l.precision) ? l.net : null;
  const lift = events.filter((e) => e.type === "launch" && e.flight === flight && (e.status === "done" || e.status === "happening")).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0];
  const home = ["booster", "ship"].map((k) => events.find((e) => e.type === "landing" && e.flight === flight && e.status === "done" && e.vehicleKind === k && trustedResult(e, cfg)));
  const st = events.filter((e) => e.type === "launch_status" && e.flight === flight).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  const holdActive = Boolean(st && st.detail && st.detail.state === "hold" && hoursBetween(st.at, now) < cfg.checker.cadence.holdCountsForHours);
  const homeAt = home.every(Boolean) ? home.map((e) => e.at).sort().pop() : null;
  return { t0, holdActive, liftoffAt: lift ? lift.at : null, homeAt };
}

/**
 * Bernardo, 18 Dec: the three 1-minute windows of a launch night ([{ id, from, to }], ISO times), from the mission's
 * timeline (Launch Library: [{ what, minutes }] after T-0) or config's typical minutes. Pure.
 * live = { t0, liftoffAt, boosterHomeAt, shipHomeAt, shipComingAt, shipLandingAt (a time stated in posts, reminders.mjs) }.
 */
export function fastWindows(live = {}, timeline, cfg) {
  const F = cfg.checker.cadence.fast;
  if (!F) return [];
  const base = ms(live.liftoffAt) || ms(live.t0);
  if (!Number.isFinite(base)) return [];
  const at = (key) => {
    const re = new RegExp(F.timelineMatch[key], "i");
    const hit = (timeline || []).filter((x) => Number.isFinite(x.minutes) && x.minutes > 0 && re.test(x.what || "")).sort((a, b) => a.minutes - b.minutes);
    const m = hit.length ? hit[hit.length - 1].minutes : null; // the latest match: "Stage 1 Landing" after its burn, "Starship Catch" after the flip
    return base + (m != null ? m : F.typicalMinutes[key]) * MIN;
  };
  const iso = (t) => new Date(t).toISOString().replace(".000Z", "Z");
  const doneOr = (t, cap) => (Number.isFinite(ms(t)) ? Math.min(ms(t), cap) : cap);
  const b = at("boosterLanding"), d = at("deorbit"), s = ms(live.shipLandingAt) || at("shipLanding");
  const w = [
    { id: "launch", from: base - F.launch.beforeMinutes * MIN, to: doneOr(live.boosterHomeAt, b + F.launch.maxAfterMinutes * MIN) },
    { id: "deorbit", from: d - F.deorbit.beforeMinutes * MIN, to: doneOr(live.shipComingAt, d + F.deorbit.maxAfterMinutes * MIN) },
    { id: "shipLanding", from: s - F.shipLanding.beforeMinutes * MIN, to: doneOr(live.shipHomeAt, s + F.shipLanding.maxAfterMinutes * MIN) },
  ];
  const c = ms(live.shipComingAt);
  if (Number.isFinite(c)) w.push({ id: "shipComing", from: c, to: doneOr(live.shipHomeAt, c + F.shipLanding.reportedMaxMinutes * MIN) });
  return w.filter((x) => x.to > x.from).map((x) => ({ id: x.id, from: iso(x.from), to: iso(x.to) }));
}

/** When a moment of the flight (a key of cadence.fast.timelineMatch) is due: Launch Library's net plus its timeline (never the typical
 * minutes). match: "first" or "last" of the rows it matches. null when either is unknown. */
export function momentDue(launch, key, cfg, match = "last") {
  const F = cfg.checker.cadence.fast, t = launch && launch.net ? ms(launch.net) : NaN;
  if (!F || !Number.isFinite(t)) return null;
  const re = new RegExp(F.timelineMatch[key], "i");
  const m = (launch.timeline || []).filter((x) => Number.isFinite(x.minutes) && x.minutes > 0 && re.test(x.what || "")).map((x) => x.minutes);
  return m.length ? new Date(t + (match === "first" ? Math.min(...m) : Math.max(...m)) * MIN).toISOString() : null;
}

/** When the ship is due to start its deorbit burn. */
export const deorbitDue = (launch, cfg) => momentDue(launch, "deorbit", cfg, "first");

/** The latest "heading home" report (an early one can come an hour before the deorbit burn). */
const comingAt = (e) => (!e ? null : (e.sources || []).filter((x) => x.status === "happening" && x.postedAt).map((x) => x.postedAt).sort().pop() || e.at);

/** Launch-night inputs for fastWindows from the record. A stage is home only on a trusted result, the same one that pushes (21 Dec: one
 * tracker's early catch report ended the 1-minute checks, so the booster push waited for the next 5-minute one). */
export function fastInputs(events, ll2Launches, flight, cfg) {
  const l = (ll2Launches || []).find((x) => x.flight === flight);
  const mine = events.filter((e) => e.flight === flight);
  const first = (pred) => mine.filter(pred).map((e) => e.at).sort()[0] || null;
  return {
    t0: l && ["hour", "minute", "second"].includes(l.precision) ? l.net : null,
    liftoffAt: first((e) => e.type === "launch" && (e.status === "done" || e.status === "happening")),
    boosterHomeAt: first((e) => e.type === "landing" && e.status === "done" && e.vehicleKind === "booster" && trustedResult(e, cfg)),
    shipHomeAt: first((e) => e.type === "landing" && e.status === "done" && e.vehicleKind === "ship" && trustedResult(e, cfg)),
    shipComingAt: comingAt(mine.find((e) => e.type === "landing" && e.status === "happening" && e.vehicleKind === "ship")),
  };
}
