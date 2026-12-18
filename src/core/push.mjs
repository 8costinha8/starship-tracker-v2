// Push decisions. One push per event per status step UP (planned < happening < done). Implied never pushes.
// Levels: big | normal | silent (agreed 9 Dec). Plus the 08:45 UK overnight recap.
import { configuredPushLevel, statusRank, wordingOf, milestoneOf, purposeOf } from "./config.mjs";
import { hoursBetween, vehicleName, fill, relativeWhen, londonParts, londonToUtc, shortDate } from "./util.mjs";
import { stepSentence } from "./steps.mjs";
import { trustedResult } from "./live.mjs";

const MAX_AGE_HOURS = { planned: 48, happening: 6, done: 24, aborted: 24, cancelled: 12 };

/**
 * @param prev  the event as it was before this run (null if new)
 * @param ev    the event after merging this run's posts
 * @param ctx   { now, pushLog: [{eventId,status,level,at}], seeding: bool }
 * @returns { level, title, body, link } or null (no push)
 */
export function pushDecision(prev, ev, cfg, ctx) {
  if (ctx.seeding) return null;
  if (ev.certainty === "implied") return null;
  const def = cfg.stepById[ev.type] || cfg.eventTypes[ev.type] || {};
  const rev = ev.rev || 0; // a changed value (newerValueWins) is news again at the same status
  if (def.pushOncePerFlight && ev.flight != null && ctx.pushLog.some((p) => p.type === ev.type && p.flight === ev.flight)) return null; // liftoff: once per flight
  const sentForEvent = ctx.pushLog.filter((p) => p.eventId === ev.id && (p.rev || 0) === rev);
  const bestSent = Math.max(0, ...sentForEvent.map((p) => statusRank(cfg, p.status)));
  if (statusRank(cfg, ev.status) <= bestSent) return null; // same or lower status already pushed
  const needsTrust = (def.pushNeedsTrust || []).includes(ev.status);
  if (needsTrust && !trustedResult(ev, cfg)) return null; // a result needs SpaceX or two core trackers
  const nowTrusted = needsTrust && prev && prev.status === ev.status && !trustedResult(prev, cfg);
  if (prev && prev.status === ev.status && (prev.rev || 0) === rev && !nowTrusted) return null; // only new sources, no news
  if (ev.at && hoursBetween(ev.at, ctx.now) > (MAX_AGE_HOURS[ev.status] || 24)) return null; // stale (backfill, late post)

  let level = (def.pushByKind && def.pushByKind[ev.status] && def.pushByKind[ev.status][ev.vehicleKind]) || configuredPushLevel(cfg, ev.type, ev.status);
  level = applyRules(level, prev, ev, cfg, ctx, sentForEvent);
  if (!level || level === "silent") return null;
  const text = pushText(ev, cfg, ctx.now);
  if (!complete(text.body)) return null; // a missing name or place: say less, never send a broken sentence
  return { level, rev, ...text };
}

function applyRules(level, prev, ev, cfg, ctx, sentForEvent) {
  const d = ev.detail || {};
  switch (ev.type) {
    case "move": {
      const from = cfg.places[d.from], to = cfg.places[ev.place];
      if (from && to && from.site === to.site) return "silent"; // shuffle inside one site
      if (to && to.kind === "pad" && ev.status === "done") return "silent"; // the to_pad step pushes instead
      if (ev.status === "done") {
        const onTheMove = sentForEvent.find((p) => p.status === "happening");
        if (onTheMove && hoursBetween(onTheMove.at, ctx.now) < 2) return "silent";
      }
      return level;
    }
    case "road_closure":
      return d.forStep || d.forVehicle ? level : "silent";
    case "launch_status":
      return { scrub: "big", hold: "normal", recycle: "normal", go: "silent" }[d.state] || "silent";
    case "launch_date":
      return d.official ? level : "silent";
    case "assignment":
      if (d.seeded) return "silent";
      return d.replaces ? "big" : "normal";
    case "test_article":
      return d.notable ? "normal" : "silent";
    default:
      return level;
  }
}

/** A push body is sendable only when every slot was filled: no '{task}' left, no blank where a name or place goes. */
export function complete(body) {
  const b = String(body || "");
  return b.trim().length > 0 && !/\{\w+\}/.test(b) && !/\s{2}/.test(b) && b === b.trim() && !/^:/.test(b);
}

/** Title like v1: '💥 Static fires · Flight 16'. Body is a fixed wording pattern. */
export function pushText(ev, cfg, now) {
  const m = milestoneOf(cfg, ev.type);
  const title = `${m.icon} ${m.label}${ev.flight ? ` · Flight ${ev.flight}` : ""}`;
  const w = wordingOf(cfg, ev.type);
  const place = cfg.places[ev.place];
  const d = ev.detail || {};
  const vars = { vehicle: vehicleName(ev.vehicle), place: place ? place.name : "", flight: ev.flight, when: ev.at ? relativeWhen(ev.at, now) : "", purpose: purposeOf(cfg, d.forStep), what: d.what || "", reason: d.reason || "", date: d.net ? shortDate(d.net + "T12:00:00Z") : "" };
  let tpl = (ev.rev && w.moved) || w[ev.status] || w.done || "";
  if (ev.type === "launch_status" && w[d.state]) tpl = w[d.state];
  const link = ev.vehicle ? `#/road/${ev.flight || ""}/${ev.vehicle}` : "#/updates";
  const pushTpl = w["push" + ev.status[0].toUpperCase() + ev.status.slice(1)]; // a push-only sentence (live flight alerts)
  if (pushTpl) return { title, body: fill(pushTpl, vars), link };
  let body = fill(tpl, vars);
  if (cfg.stepById[ev.type] && (ev.status === "done" || ev.status === "aborted")) body = stepSentence(ev, ev.round || 1, cfg);
  if (ev.vehicle && cfg.stepById[ev.type] && ev.status !== "happening" && ev.status !== "planned" && !body.startsWith(vars.vehicle)) body = `${vars.vehicle}: ${body}`;
  const corrected = ev.rev && cfg.stepById[ev.type] && (cfg.stepById[ev.type].newerValueWins || []).length;
  return { title: corrected ? fill(cfg.raw.steps.pushTrust.correctionTitle, { title }) : title, body, link };
}

/**
 * Overnight recap. Sends once per London day, at the first run at or after 08:45 London,
 * covering big + normal pushes sent from 23:00 the previous evening. Nothing overnight -> no recap.
 * @param pushLog [{eventId,status,level,at,body}]  @param lastRecapDay 'YYYY-MM-DD' or null
 */
export function recap(pushLog, now, lastRecapDay) {
  const p = londonParts(now);
  const today = `${p.y}-${String(p.mo).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
  if (lastRecapDay === today) return null;
  if (p.h < 8 || (p.h === 8 && p.mi < 45)) return null;
  if (p.h >= 12) return null; // too late to be a morning recap
  const end = londonToUtc(p.y, p.mo, p.d, 8, 45);
  const y = new Date(Date.UTC(p.y, p.mo - 1, p.d) - 864e5);
  const start = londonToUtc(y.getUTCFullYear(), y.getUTCMonth() + 1, y.getUTCDate(), 23, 0);
  const items = pushLog.filter((x) => (x.level === "big" || x.level === "normal") && x.at >= start && x.at < end);
  if (!items.length) return { day: today, push: null };
  const shown = items.slice(0, 3).map((x) => x.body);
  const more = items.length - shown.length;
  return { day: today, push: { level: "normal", title: "☀️ Overnight at Starbase", body: shown.join(" · ") + (more > 0 ? ` and ${more} more` : ""), link: "#/updates" } };
}
