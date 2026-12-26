// Posts -> events: filter -> AI (batches) -> post media rule -> resolve -> guards -> merge -> push decision (recorded only).
import { passesFilter } from "../core/sources.mjs";
import { applyPostMediaRule, mergeDraft, resolveVehicle, stepOnRecord, localisePlace, currentPlace } from "../core/merge.mjs";
import { toMergeDraft } from "../core/extract.mjs";
import { addLaunchDates, addNotices, addArrivals, addSections, addPadTasks, keepNamedDays, fixMonthOnly } from "../core/readers.mjs";
import { caughtHere, filedLandings } from "../core/moves.mjs";
import { fixLocalTimes, fixUnnamedPads } from "../core/localtime.mjs";
import { flightPad } from "../core/dates.mjs";
import { rejectReason, reshapeAway } from "../core/guards.mjs";
import { ownFlight, lookBack } from "../core/flown.mjs";
import { pushDecision, pushLogEntry } from "../core/push.mjs";
import { liftoffDrafts, liftoffTakeBack } from "../core/live.mjs";
import { photoReviewItem, needsFill } from "../core/photos.mjs";
import { trackerTile } from "../core/tracker.mjs";
import { activeVehicles } from "../core/fleet.mjs";
import { draftsFor } from "./ai.mjs";
import { storedDraftsFor } from "./answers.mjs";
import { noteRepost } from "./usage.mjs";

const WORDS_DROP = new Set(["no Starship words", "not about Starship"]);
const cap = (arr, n) => { if (arr.length > n) arr.splice(0, arr.length - n); return arr; };

/**
 * ctx = { cfg, now, seeding, nextFlights, lastFlownFlight, flown (core/flown.mjs), ai (askJson ctx), skipFilter, stats }
 * Mutates d.events, d.pushes, d.review, d.state.dropped.
 */
export async function processPosts(d, posts, ctx) {
  const { cfg, now } = ctx, s = ctx.stats;
  const passed = [];
  for (const p of posts) {
    s.posts++;
    const f = ctx.skipFilter ? { pass: true } : passesFilter(p, cfg);
    if (f.pass) { passed.push(p); continue; }
    const known = (d.state.dropped || []).some((x) => x.id === p.id);
    if (WORDS_DROP.has(f.why) && !ctx.noDroppedList && !known) d.state.dropped = cap([...(d.state.dropped || []), { ...p }], cfg.checker.droppedCheck.keep);
  }
  s.passed += passed.length;
  const firstPrev = new Map(), touched = new Map(), fed = new Set(), news = new Set(); // news: events a post told as new, not only looking back
  const size = cfg.checker.ai.batchSize;
  const filed = filedLandings(d.archive, cfg, now); // a flight just archived: its ship may still stand on the pad
  for (let i = 0; i < passed.length; i += size) {
    const batch = passed.slice(i, i + size), byId = Object.fromEntries(batch.map((p) => [p.id, p]));
    const tracker = activeVehicles(d.events, ctx.nextFlights).map((v) => ({ vehicle: v, ...pick(trackerTile(d.events, v, cfg, now)) }));
    const raw = ctx.store ? await storedDraftsFor(d, batch, tracker, ctx.nextFlights, ctx, draftsFor) : await draftsFor(ctx.ai, batch, tracker, ctx.nextFlights);
    // launch days are read by rule as well (the AI can miss a day named in a long post)
    const padOf = (flight) => flightPad(((d.state.ll2 && d.state.ll2.launches) || []).find((l) => l.flight === flight), cfg);
    const drafts = applyPostMediaRule(batch.flatMap((p) => {
      const read = fixLocalTimes(p, fixMonthOnly(p, raw.filter((a) => a.post === p.id), cfg), cfg, (v) => currentPlace(d.events, v)); // wall times with no zone; a pad nobody named
      let ds = addLaunchDates(p, fixUnnamedPads(p, read, cfg, padOf), cfg, ctx.nextFlights[0]);
      ds = addArrivals(p, addNotices(p, ds, cfg, ctx.nextFlights[0]), cfg);
      ds = addPadTasks(p, keepNamedDays(p, ds, cfg), cfg); // pad work named from the post's words; launch days only when the post names them
      return addSections(p, ds, cfg);
    }));
    s.drafts += drafts.length;
    for (const a of drafts) {
      const post = byId[a.post];
      if (!post) continue;
      const about = { events: d.events, nextFlights: ctx.nextFlights, lastFlownFlight: ctx.lastFlownFlight, flown: ctx.flown, cfg, text: post.text };
      const m = ownFlight(reshapeAway(toMergeDraft(a, post, cfg), cfg), about); // "B18 flight 2" is not Starship Flight 2
      const known = [...filed, ...d.events], caught = caughtHere(m, known, cfg); // the vehicle just caught, being lowered onto the mount
      if (!m.vehicle) Object.assign(m, caught ? { vehicle: caught } : stepOnRecord(m, d.events, ctx.nextFlights, cfg, post.text)); // a nameless post repeating a finished step
      if (!m.vehicle && (m.vehicleKind || cfg.stepById[m.type])) m.vehicle = resolveVehicle(m, known, ctx.nextFlights, cfg);
      m.place = localisePlace(m, d.events, cfg); // Gigabay for a vehicle already in Florida = Gigabay, Florida
      const launchHappened = d.events.some((e) => e.type === "launch" && (e.status === "done" || e.status === "happening") && e.flight === ctx.lastFlownFlight + 1);
      const past = lookBack(m, about); // the flown flight it looks back at: never news, and no part of a story already closed
      const why = past && ctx.flown[past].card ? "looks back at a flight that has flown" : rejectReason(m, { now, lastFlownFlight: ctx.lastFlownFlight, cfg, launchHappened, launchNet: ctx.launchNet, deorbitAt: ctx.deorbitAt, events: d.events, text: post.text, caught });
      if (why) {
        s.rejected++;
        const item = { at: now, post: post.url, type: m.type, vehicle: m.vehicle, status: m.status, reason: why };
        cap(d.review[why.startsWith("unknown type") ? "newType" : "rejected"], cfg.checker.reviewKeep).push(item);
        continue;
      }
      const r = mergeDraft(d.events, m, cfg, now);
      if (r.skipped) { // a roundup post about an event nothing else recorded: never creates one, goes to review
        s.rejected++;
        cap(d.review.rejected, cfg.checker.reviewKeep).push({ at: now, post: post.url, type: m.type, vehicle: m.vehicle, status: m.status, reason: "roundup post: event not recorded yet (review)" });
        continue;
      }
      d.events = r.events; s.merged++;
      if (post.reposted) { fed.add(post.id); noteRepost(d.usage, post, r.event, now, cfg); }
      if (!firstPrev.has(r.event.id)) firstPrev.set(r.event.id, r.prev);
      touched.set(r.event.id, r.event);
      if (!past) news.add(r.event.id);
    }
  }
  for (const p of passed) if (p.reposted && !fed.has(p.id)) noteRepost(d.usage, p, null, now, cfg); // read, but no news from it
  recordPushes(d, touched, firstPrev, ctx, news);
}

/** Launch Library went back from In Flight to a pre-launch status: its liftoff is taken back (core/live.mjs). Returns the admin alert text, or null. */
export function takeBackLiftoff(d, ll2Launches, ctx) {
  const r = liftoffTakeBack(d.events, d.pushes.pushes, ll2Launches, ctx.nextFlights[0], ctx.cfg, ctx.now);
  if (!r) return null;
  d.events = r.events; d.pushes.pushes = r.pushes;
  return r.alert;
}

/** Live flight alerts: Launch Library's liftoff merges like a post (core/live.mjs), then the same push rules. Returns how many pushes it recorded. */
export function mergeLiftoff(d, ll2Launches, ctx) {
  const { cfg, now } = ctx, firstPrev = new Map(), touched = new Map();
  for (const m of liftoffDrafts(d.events, ll2Launches, ctx.nextFlights[0], cfg, now)) {
    const r = mergeDraft(d.events, m, cfg, now);
    if (!r.event) continue;
    d.events = r.events; ctx.stats.merged++;
    if (!firstPrev.has(r.event.id)) firstPrev.set(r.event.id, r.prev);
    touched.set(r.event.id, r.event);
  }
  const before = ctx.stats.pushesRecorded;
  if (touched.size) recordPushes(d, touched, firstPrev, ctx);
  return ctx.stats.pushesRecorded - before;
}

function recordPushes(d, touched, firstPrev, ctx, news = touched) {
  const { cfg, now } = ctx, s = ctx.stats;
  for (const [id, ev] of touched) {
    const p = news.has(id) && pushDecision(firstPrev.get(id), ev, cfg, { now, pushLog: d.pushes.pushes, seeding: ctx.seeding, events: d.events, launchNet: ctx.launchNet, launch: ((d.state.ll2 && d.state.ll2.launches) || []).find((l) => l.flight != null && l.flight === ev.flight) || null, windows: d.fast && d.fast.windows });
    if (p) { d.pushes.pushes.push(pushLogEntry(ev, p, now, cfg)); s.pushesRecorded++; }
    const item = photoReviewItem(ev, cfg, now);
    d.review.photoReview = d.review.photoReview.filter((x) => x.eventId !== id);
    if (item) d.review.photoReview.push(item);
    d.review.needsFill = (d.review.needsFill || []).filter((x) => x.eventId !== id);
    if (needsFill(ev.photo, cfg)) d.review.needsFill.push({ eventId: id, type: "needs-fill", image: ev.photo.url, post: ev.photo.creditUrl || null, at: now });
  }
  cap(d.pushes.pushes, cfg.checker.pushesKeep);
  d.review.unnamed = d.events.filter((e) => !e.vehicle && e.vehicleKind).map((e) => ({ eventId: e.id, type: e.type, vehicleKind: e.vehicleKind, at: e.at, post: e.sources[0] && e.sources[0].url }));
}

const pick = (t) => (t ? { phrase: t.phrase, place: t.place || null, since: t.since || null } : {});
