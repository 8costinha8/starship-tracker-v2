// How often the checker runs. Ported from v1 scripts/checker-cadence.js (pure, never throws). Numbers: config/checker.json > cadence.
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
  const home = ["booster", "ship"].map((k) => events.find((e) => e.type === "landing" && e.flight === flight && e.status === "done" && e.vehicleKind === k));
  const st = events.filter((e) => e.type === "launch_status" && e.flight === flight).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  const holdActive = Boolean(st && st.detail && st.detail.state === "hold" && hoursBetween(st.at, now) < cfg.checker.cadence.holdCountsForHours);
  const homeAt = home.every(Boolean) ? home.map((e) => e.at).sort().pop() : null;
  return { t0, holdActive, liftoffAt: lift ? lift.at : null, homeAt };
}
