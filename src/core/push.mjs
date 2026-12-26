// Push decisions. One push per event per status step UP (planned < happening < done). Implied never pushes.
// Levels: big | normal | silent (agreed 9 Dec). Plus the 08:45 UK overnight recap.
import { configuredPushLevel, statusRank, wordingOf, purposeOf } from "./config.mjs";
import { hoursBetween, planEnds, vehicleName, fill, relativeWhen, londonParts, londonToUtc, shortDate } from "./util.mjs";
import { stepSentence } from "./steps.mjs";
import { trustedResult } from "./live.mjs";
import { recordText } from "./wording.mjs";
import { headline } from "./headline.mjs";
import { nextTry } from "./nexttry.mjs";

const MAX_AGE_HOURS = { planned: 48, happening: 6, done: 24, aborted: 24, cancelled: 12 };

/**
 * @param prev  the event as it was before this run (null if new)
 * @param ev    the event after merging this run's posts
 * @param ctx   { now, pushLog: [{eventId,status,level,at}], seeding: bool, launch: Launch Library's entry for the event's flight }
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
  if (sameNewsSent(ev, cfg, ctx)) return null; // another event or source already told this news
  if (quotesOldNews(ev, cfg, ctx)) return null; // a new post quoting news another event already has
  if (cancelsUntold(ev, cfg, ctx) || overtaken(ev, cfg, ctx)) return null; // called off before it was told; a hold after its scrub, closures lifted after liftoff
  const night = launchNight(cfg, ctx);
  if (night && !night.types.includes(ev.type)) return null; // launch night: only the launch itself
  const nightTrust = !!night && night.needsTrust.includes(ev.type);
  const needsTrust = nightTrust || (def.pushNeedsTrust || []).includes(ev.status);
  const trusted = (e) => trustedResult(nightTrust ? sameStatus(e) : e, cfg);
  if (needsTrust && !trusted(ev)) return null; // a result needs SpaceX or two core trackers
  const nowTrusted = needsTrust && prev && prev.status === ev.status && !trusted(prev);
  const nowNamed = prev && !prev.vehicle && ev.vehicle; // a nameless post could not be told; now one says who it is
  const nowDated = prev && undated(prev, cfg) && !undated(ev, cfg); // the plan has a day at last
  if (prev && prev.status === ev.status && (prev.rev || 0) === rev && !nowTrusted && !nowDated && !nowNamed) return null; // only new sources, no news
  if (ev.at && hoursBetween(ev.status === "planned" ? planEnds(ev) : ev.at, ctx.now) > (MAX_AGE_HOURS[ev.status] || 24)) return null; // stale (backfill, late post)

  const level = newsLevel(ev, cfg);
  if (!level || level === "silent") return null;
  const text = pushText(ev, cfg, ctx.now, ctx.launch);
  if (!complete(text.said) || !complete(text.body)) return null; // a missing name or place: say less, never send a broken sentence
  if (recentNews(ctx, cfg).some((p) => (p.said || p.body) === text.said)) return null; // the same sentence again, whatever event it came from
  return { level, rev, ...text };
}

/** What a push is about, so several events or sources telling the same news count once (steps.json > pushDedupe). */
export function newsKey(ev, cfg) {
  const D = cfg.raw.steps.pushDedupe;
  if (!D || !ev || !ev.type) return null;
  const group = newsGroup(ev, D);
  const fields = (D.groups[group] && D.groups[group].keyFields) || D.keyFields;
  if (fields.includes("vehicle") && !ev.vehicle) return null;
  const site = () => (cfg.places[ev.place] || {}).site; // one trip, whichever building of that site a post names
  return [group, ...fields.map((f) => (f === "site" ? site() : ev[f]) ?? "")].join("|");
}

/** The news group of an event: a group listing its type, or a member matching its type, status and launch state; else its own type. */
function newsGroup(ev, D) {
  const st = ev.detail && ev.detail.state;
  const hit = (m) => m.type === ev.type && (!m.status || m.status === ev.status) && (!m.state || m.state === st);
  return Object.keys(D.groups).find((g) => (D.groups[g].types || []).includes(ev.type) || (D.groups[g].members || []).some(hit)) || ev.type;
}

const leads = (ev, D) => { const g = D.groups[newsGroup(ev, D)]; return !!g && (g.members || []).some((m) => m.lead && m.type === ev.type); };

/** The push log line for a decision, the same in the checker and the tests. */
export function pushLogEntry(ev, p, now, cfg) {
  return { eventId: ev.id, news: newsKey(ev, cfg), type: ev.type, flight: ev.flight ?? null, status: ev.status, rev: p.rev, level: p.level, title: p.title, body: p.body, said: p.said, link: p.link || null, at: now, sent: false, note: "recorded", ...(p.nextTry ? { nextTry: p.nextTry } : {}) };
}

const within = (p, ctx, cfg) => p.at && hoursBetween(p.at, ctx.now) < cfg.raw.steps.pushDedupe.windowHours;
const recentNews = (ctx, cfg) => ctx.pushLog.filter((p) => p.eventId && within(p, ctx, cfg));

function sameNewsSent(ev, cfg, ctx) {
  const D = cfg.raw.steps.pushDedupe, key = newsKey(ev, cfg);
  if (!D || !key) return false;
  const group = D.groups[key.split("|")[0]] || {};
  const ever = group.oncePerFlight && ev.flight != null; // no time limit: it can only happen once on a flight
  const same = ctx.pushLog.filter((p) => (p.news === key || p.eventId === ev.id) && (ever || within(p, ctx, cfg)));
  const rank = statusRank(cfg, ev.status);
  if (same.some((p) => p.eventId !== ev.id && (group.anyStatus || statusRank(cfg, p.status) >= rank))) return true;
  if (group.members && !leads(ev, D) && (ctx.events || []).some((e) => e.id !== ev.id && leads(e, D) && newsKey(e, cfg) === key && within({ at: e.updatedAt || e.createdAt || ctx.now }, ctx, cfg))) return true; // the lead tells it (the scrub, not the stopped load)
  const quiet = group.quietArrivalHours;
  return !!quiet && ev.status === "done" && same.some((p) => p.status === "happening" && hoursBetween(p.at, ctx.now) < quiet);
}

/** pushDedupe.cancelNeedsTold: something called off whose plan was never pushed is no news. */
function cancelsUntold(ev, cfg, ctx) {
  const C = cfg.raw.steps.pushDedupe && cfg.raw.steps.pushDedupe.cancelNeedsTold, key = newsKey(ev, cfg);
  if (!C || ev.status !== "cancelled" || C.exceptTypes.includes(ev.type)) return false;
  return !ctx.pushLog.some((p) => p.status !== "cancelled" && (p.eventId === ev.id || (key && ev.vehicle && p.news === key)));
}

/** Every source for this status is a post quoting another post, and that quoted post already told the same news on another event: old news, no push. */
function quotesOldNews(ev, cfg, ctx) {
  const D = cfg.raw.steps.pushDedupe, key = newsKey(ev, cfg) || ev.type;
  if (!D || !ctx.events) return false;
  const own = (ev.sources || []).filter((s) => !s.status || s.status === ev.status);
  const told = (url) => ctx.events.some((e) => e.id !== ev.id && (newsKey(e, cfg) || e.type) === key && (e.sources || []).some((s) => s.url === url && (s.status || e.status) === ev.status));
  return own.length > 0 && own.every((s) => s.creditUrl && s.creditUrl !== s.url && told(s.creditUrl));
}

/** steps.json > staleNews.undatedPlanWaits: a plan whose post named no day (its 'at' is only the post's time). */
const undated = (e, cfg) => Boolean(cfg.raw.steps.staleNews.undatedPlanWaits && e.status === "planned" && e.atPrecision === "by" && !(e.detail && e.detail.windowStart));

/** steps.json > staleNews: events have moved on. A trusted later state replaced this one, or this flight's launch closures end because it has flown. */
function overtaken(ev, cfg, ctx) {
  const S = cfg.raw.steps.staleNews, d = ev.detail || {}, all = ctx.events || [];
  if (ev.flight == null) return false;
  if (ev.type === "launch_status") {
    const by = S.overtakenStates[d.state] || [];
    const first = (e) => { const t = (e.sources || []).map((s) => Date.parse(s.postedAt)).filter(Number.isFinite); return t.length ? Math.min(...t) : Date.parse(e.at); };
    return all.some((e) => e.id !== ev.id && e.type === ev.type && e.flight === ev.flight && e.status !== "cancelled" && e.detail && by.includes(e.detail.state) && first(e) >= first(ev) && trustedResult(sameStatus(e), cfg));
  }
  return S.launchClosureTypes.includes(ev.type) && d.forStep === "launch" && ["cancelled", "done"].includes(ev.status) && all.some((e) => e.type === "launch" && e.flight === ev.flight && ["happening", "done"].includes(e.status));
}

/** steps.json > launchNight, while now is inside its hours around Launch Library's NET for the next flight, or around the ship's return
 * (the 1-minute windows named in shipWindows, data/fast.json), where only shipTypes push; else null. */
function launchNight(cfg, ctx) {
  const N = cfg.raw.steps.launchNight;
  if (!N || !N.enabled) return null;
  const near = (w) => N.shipWindows.includes(w.id) && hoursBetween(ctx.now, w.from) <= N.shipHours && hoursBetween(w.to, ctx.now) <= N.shipHours;
  const h = ctx.launchNet ? hoursBetween(ctx.now, ctx.launchNet) : NaN; // hours still to go
  if (h <= N.fromHours && h >= -N.toHours) return N;
  return (ctx.windows || []).some(near) ? { ...N, types: N.shipTypes } : null;
}

/** Every source counts for the event's status: a scrub told as 'happening' by one and 'planned' (the retry) by another is one scrub. */
const sameStatus = (e) => ({ ...e, sources: (e.sources || []).map((x) => ({ ...x, status: e.status })) });

/** How big this news is at its current status: big | normal | silent | null, whatever was already sent. The Updates page lists what is not silent. */
export function newsLevel(ev, cfg) {
  const def = cfg.stepById[ev.type] || cfg.eventTypes[ev.type] || {};
  return applyRules((def.pushByKind && def.pushByKind[ev.status] && def.pushByKind[ev.status][ev.vehicleKind]) || configuredPushLevel(cfg, ev.type, ev.status), ev, cfg);
}

function applyRules(level, ev, cfg) {
  const d = ev.detail || {};
  switch (ev.type) {
    case "move": {
      const from = cfg.places[d.from], to = cfg.places[ev.place];
      if (from && to && from.site === to.site) return "silent"; // shuffle inside one site
      if (to && to.kind === "pad" && ev.status === "done") return "silent"; // the to_pad step pushes instead
      return level;
    }
    case "road_closure":
      return d.forStep || d.forVehicle ? level : "silent";
    case "launch_status":
      return { scrub: "big", hold: "normal", recycle: "normal", go: "silent" }[d.state] || "silent";
    case "launch_date":
      return d.official ? level : "silent";
    case "assignment":
      if (d.seeded || d.launchLibrary) return "silent";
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
  return b.trim().length > 0 && !/\{\w+\}/.test(b) && !/\s{2}/.test(b) && b === b.trim() && !/^:/.test(b) && !/\b[a-z]+_[a-z_]+\b/.test(b); // no raw id like engine_work
}

/** Every vehicle push says who it is about (steps.json > pushWho): its vehicle, else its flight (in the title), else nothing is sent. */
function namesWho(body, ev, cfg) {
  const W = cfg.raw.steps.pushWho;
  if (!W || !body || !(cfg.stepById[ev.type] || W.types.includes(ev.type))) return body;
  const vehicle = ev.vehicle ? vehicleName(ev.vehicle) : "";
  if (vehicle) return body.includes(vehicle) ? body : fill(W.vehicle, { vehicle, body });
  return ev.flight != null ? body : ""; // the title names the flight; nobody named at all: never send it
}

/** A place inside a sentence: 'the production site', 'the Gigabay', 'Pad 2' (places.json > inText, the). */
const placeInText = (p) => (!p ? "" : p.inText || (p.the ? "the " : "") + p.name);

/** Title = who ('Ship 43 · Flight 16'), body = the news, both from one fixed wording pattern (headline.mjs). */
export function pushText(ev, cfg, now, launch = null) {
  const w = wordingOf(cfg, ev.type);
  const place = cfg.places[ev.place];
  const d = ev.detail || {};
  const vars = { vehicle: vehicleName(ev.vehicle), place: placeInText(place), flight: ev.flight, when: d.windowStart ? relativeWhen(d.windowStart, now) : ev.at && !undated(ev, cfg) ? relativeWhen(ev.at, now, ev.atPrecision) : "", purpose: purposeOf(cfg, d.forStep), date: d.net ? shortDate(d.net + "T12:00:00Z") : "" };
  let tpl = (ev.rev && w.moved) || w[ev.status] || w.done || "";
  if (ev.type === "launch_status" && w[d.state]) tpl = w[d.state];
  const link = ev.vehicle ? `#/road/${ev.flight || ""}/${ev.vehicle}` : "#/updates";
  const pushTpl = w["push" + ev.status[0].toUpperCase() + ev.status.slice(1)]; // a push-only sentence (live flight alerts)
  if (pushTpl) return { ...headline(fill(pushTpl, vars), ev, cfg), link };
  const def = cfg.eventTypes[ev.type] || {};
  let body = def.layer === "record" ? recordText(def, ev, cfg, { now, place: placeInText(place) }) : fill(tpl, vars); // record ids (reason, task) become their config words
  if (cfg.stepById[ev.type] && (ev.status === "done" || ev.status === "aborted")) body = stepSentence(ev, ev.round || 1, cfg);
  body = namesWho(body, ev, cfg);
  const corrected = ev.rev && cfg.stepById[ev.type] && (cfg.stepById[ev.type].newerValueWins || []).length;
  const retry = nextTry(ev, launch, cfg); // a scrub: when it tries again
  if (retry && body) body = fill(retry.text, { said: body });
  const h = headline(body, ev, cfg);
  return { ...h, title: corrected ? fill(cfg.raw.steps.pushTrust.correctionTitle, { title: h.title }) : h.title, link, ...(retry ? { nextTry: { net: retry.net, timed: retry.timed } } : {}) };
}

/**
 * Overnight recap. Sends once per London day, at the first run at or after 08:45 London,
 * covering big + normal pushes sent from 23:00 the previous evening, each piece of news once. Nothing overnight -> no recap.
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
  const night = pushLog.filter((x) => !["recap", "more", "reminder"].includes(x.type) && (x.level === "big" || x.level === "normal") && x.at >= start && x.at < end);
  const latest = new Map(); // each piece of news once, by its latest sentence
  for (const x of [...night].sort((m, n) => (m.at < n.at ? -1 : 1))) { const k = x.news || x.eventId || x.said || x.body; latest.delete(k); latest.set(k, x); }
  const items = [...latest.values()];
  if (!items.length) return { day: today, push: null };
  const shown = items.slice(0, 3).map((x) => x.said || x.body); // whole sentences: one push, several names
  const more = items.length - shown.length;
  return { day: today, push: { level: "normal", title: "☀️ Overnight at Starbase", body: shown.join(" · ") + (more > 0 ? ` and ${more} more` : ""), link: "#/updates" } };
}
