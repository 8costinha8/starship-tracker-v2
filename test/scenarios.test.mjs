// Runs every scenario in tests/scenarios.json against src/core. `npm test` (node --test).
// To add a test: add a scenario to the JSON. Only add a new `fn` case here when a new kind of check is needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as core from "../src/core/index.mjs";
import { loadConfig } from "../src/core/load-config.node.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..");
const cfg = loadConfig(join(repo, "config"));
const file = JSON.parse(readFileSync(join(repo, "tests", "scenarios.json"), "utf8"));

/** Fill defaults so scenarios can stay short. */
const norm = (e) => ({ vehicle: null, place: null, flight: null, detail: {}, sources: [], certainty: "reported", photo: null, photoLock: false, ...e, detail: { ...(e.detail || {}) } });
const eventsOf = (sc) => [...(sc.use || []).flatMap((k) => file.fixtures[k]), ...(sc.events || [])].map(norm);

const RUN = {
  tileLines: (sc, ev) => { for (const [v, line] of Object.entries(sc.expect)) assert.equal(core.tileLine(core.trackerTile(ev, v, cfg, sc.now)), line, v); },
  trackerTile: (sc, ev) => {
    const t = core.trackerTile(ev, sc.input.vehicle, cfg, sc.now);
    for (const [k, v] of Object.entries(sc.expect)) assert.equal(t[k], v, `tracker.${k}`);
  },
  stepStates: (sc, ev) => {
    const s = core.stepStates(ev, sc.input.vehicle, cfg);
    if (sc.input.alsoVehicle) {
      const s2 = core.stepStates(ev, sc.input.alsoVehicle, cfg);
      for (const [k, v] of Object.entries(sc.expect)) { const [veh, step] = k.split("."); assert.equal((veh === sc.input.vehicle ? s : s2)[step].state, v, k); }
      return;
    }
    for (const [step, exp] of Object.entries(sc.expect)) for (const [k, v] of Object.entries(exp)) assert.equal(s[step][k], v, `${step}.${k}`);
  },
  vehicleCards: (sc, ev) => {
    const next = sc.input.useVehicleNext ? core.vehicleNext(ev, sc.input.vehicle, cfg, sc.now) : sc.input.nextStep || null;
    const cards = core.vehicleCards(ev, sc.input.vehicle, cfg, next);
    if (sc.expect.texts) assert.deepEqual(cards.map((c) => c.text), sc.expect.texts);
    if (sc.expect.first) { assert.equal(cards[0].text, sc.expect.first.text); assert.equal(cards[0].date, sc.expect.first.date); }
  },
  vehicleDots: (sc, ev) => {
    const d = core.vehicleDots(ev, sc.input.vehicle, cfg);
    if (sc.expect.order) assert.deepEqual(d.dots.map((x) => x.step), sc.expect.order);
    if (sc.expect.done !== undefined) assert.equal(d.done, sc.expect.done);
    if (sc.expect.total !== undefined) assert.equal(d.total, sc.expect.total);
  },
  nextMove: (sc, ev) => {
    const n = core.nextMove(ev, sc.input.flight, cfg, sc.now);
    if (sc.expect.before !== undefined) {
      assert.equal(n ? n.text : null, sc.expect.before, "before");
      const n2 = core.nextMove([...ev, norm(sc.input.thenAdd)], sc.input.flight, cfg, sc.now);
      assert.equal(n2 ? n2.text : null, sc.expect.after, "after");
      return;
    }
    assert.equal(n.text, sc.expect.text);
    if (sc.expect.imminent !== undefined) assert.equal(n.imminent, sc.expect.imminent);
  },
  vehicleNextCase: (sc, ev) => assert.deepEqual(sc.input.vehicles.map((v) => core.vehicleNext(ev, v, cfg, sc.now).text), sc.expect.texts),
  mergeSequence: (sc, ev) => {
    let events = ev, last = null;
    const start = events.length;
    const pushLog = [], pushes = [], bodies = [];
    const drafts = sc.input.postMediaRule ? core.applyPostMediaRule(sc.input.drafts) : sc.input.drafts;
    drafts.forEach((d0, i) => {
      const d = { ...d0 };
      if (sc.input.resolve && !d.vehicle) d.vehicle = core.resolveVehicle(d, events, [16, 17], cfg);
      if (i === 0 && "afterFirstVehicle" in sc.expect) assert.equal(d.vehicle, sc.expect.afterFirstVehicle, "first draft vehicle");
      last = core.mergeDraft(events, d, cfg, sc.now);
      events = last.events;
      if (sc.expect.pushes) {
        const p = core.pushDecision(last.prev, last.event, cfg, { now: sc.now, pushLog });
        if (p) pushLog.push({ eventId: last.event.id, status: last.event.status, rev: last.event.rev || 0, level: p.level, at: sc.now });
        pushes.push(p ? p.level : null);
        bodies.push(p ? p.body : null);
      }
    });
    if (sc.expect.pushes) assert.deepEqual(pushes, sc.expect.pushes, "push after each draft");
    if (sc.expect.pushBodies) assert.deepEqual(bodies, sc.expect.pushBodies, "push text after each draft");
    assert.equal(events.length - start, sc.expect.newEvents, "new events");
    if (sc.expect.uniqueIds) assert.equal(new Set(events.map((e) => e.id)).size, events.length, "every event has its own id");
    if (sc.expect.last) {
      const e = last.event, x = sc.expect.last;
      if (x.certainty) assert.equal(e.certainty, x.certainty);
      if (x.sources) assert.equal(e.sources.length, x.sources);
      if (x.photoUrl) assert.equal(e.photo && e.photo.url, x.photoUrl);
      if (x.vehicle) assert.equal(e.vehicle, x.vehicle);
      if (x.detail) for (const [k, v] of Object.entries(x.detail)) assert.equal(e.detail[k], v, `detail.${k}`);
      if (x.detailAbsent) for (const k of x.detailAbsent) assert.equal(e.detail[k], undefined, `detail.${k} should be gone`);
      if (x.place !== undefined) assert.equal(e.place, x.place, "place");
      if (x.status) assert.equal(e.status, x.status, "status");
    }
    if (sc.expect.photoOf) for (const [type, url] of Object.entries(sc.expect.photoOf)) assert.equal(events.find((e) => e.type === type && e.vehicle).photo.url, url, `photo of ${type}`);
    if (sc.expect.sourcesOf) for (const [type, n] of Object.entries(sc.expect.sourcesOf)) assert.equal(events.find((e) => e.type === type && e.vehicle).sources.length, n, `sources of ${type}`);
    if (sc.expect.lastPush) {
      const p = core.pushDecision(last.prev, last.event, cfg, { now: sc.now, pushLog: [] });
      assert.equal(p && p.level, sc.expect.lastPush);
    }
  },
  llVehicles: (sc, ev) => {
    core.llAssignments(ev, sc.input.launches, sc.input.flights, sc.now);
    if (sc.input.thenLaunches) core.llAssignments(ev, sc.input.thenLaunches, sc.input.flights, sc.now);
    for (const [f, ids] of Object.entries(sc.expect.flights)) assert.deepEqual(core.vehiclesForFlight(ev, Number(f)).filter((v) => !v.removed).map((v) => v.id), ids, "Flight " + f);
    if (sc.input.draft) assert.equal(core.resolveVehicle(norm(sc.input.draft), ev, sc.input.flights, cfg), sc.expect.unnamedGoesTo);
    assert.equal(ev.filter((e) => e.id && e.id.startsWith("ll-")).length, sc.expect.llEvents);
  },
  resolveVehicle: (sc, ev) => assert.equal(core.resolveVehicle(norm(sc.input.draft), ev, sc.input.flights, cfg), sc.expect.vehicle),
  photoSequence: (sc) => {
    let e = norm({ id: "p", type: "static_fire", status: "done", at: sc.input.eventAt });
    const got = [];
    sc.input.sources.forEach((s, i) => {
      e = { ...e, sources: [...e.sources, s] };
      if (i === 0 && sc.input.lockFirst) { e.photo = { url: s.media[0].url, rank: s.photoRank, postedAt: s.postedAt, pickedAt: sc.input.pickedAt || s.postedAt }; e.photoLock = true; } // Bernardo picks it
      e.photo = core.choosePhoto(e, cfg, sc.now);
      got.push(e.photo && e.photo.url);
    });
    assert.deepEqual(got, sc.expect.after);
  },
  photoStory: (sc, ev) => {
    // rounds: each adds events (by id, replacing) and rebuilds the stories; expect: slot id -> photo url per round
    const c = sc.input.enabled === false ? { ...cfg, cards: { ...cfg.cards, flightStory: { ...cfg.cards.flightStory, enabled: false } } } : cfg;
    let events = ev, stories = {};
    sc.input.rounds.forEach((r, i) => {
      const add = (r.events || []).map(norm);
      events = [...events.filter((e) => !add.some((a) => a.id === e.id)), ...add];
      stories = core.buildStories(events, [], stories, c, r.now);
      const shown = core.storySlots(stories, sc.input.flight, c);
      const got = shown && Object.fromEntries(shown.filter((x) => x.photo).map((x) => [x.id, x.photo.url]));
      assert.deepEqual(got, sc.expect[i], "round " + (i + 1));
      if (shown) assert.deepEqual(shown.map((x) => x.id), c.cards.flightStory.slots.map((x) => x.id), "all slots, in order");
    });
  },
  photoReviewCase: (sc) => {
    let e = norm(sc.input.event);
    e.photo = core.choosePhoto(e, cfg, sc.now);
    assert.equal(e.photo, sc.expect.photoBefore, "photo before");
    const item = core.photoReviewItem(e, cfg, sc.now);
    assert.equal(Boolean(item), sc.expect.flagged, "flagged");
    assert.deepEqual(item.candidates.map((c) => c.url), sc.expect.candidates);
    e = { ...e, sources: [...e.sources, sc.input.later] };
    e.photo = core.choosePhoto(e, cfg, sc.input.later.postedAt);
    assert.equal(e.photo && e.photo.url, sc.expect.photoAfter, "photo after");
    assert.equal(Boolean(core.photoReviewItem(e, cfg, sc.input.later.postedAt)), sc.expect.flaggedAfter, "flagged after");
  },
  postMediaRule: (sc) => assert.deepEqual(core.applyPostMediaRule(sc.input.drafts).map((d) => d.photoOfThis), sc.expect.photoOfThis),
  creditOf: (sc) => {
    const c = core.creditOf(sc.input.post, cfg);
    for (const [k, v] of Object.entries(sc.expect)) assert.equal(c[k], v, k);
  },
  passesFilter: (sc) => assert.deepEqual(sc.input.posts.map((p) => core.passesFilter(p, cfg).pass), sc.expect.pass),
  pushCases: (sc) => {
    const got = sc.input.cases.map((c) => { const p = core.pushDecision(c.prev && norm(c.prev), norm(c.ev), cfg, { now: sc.now, pushLog: c.pushLog || [] }); return p ? p.level : null; });
    assert.deepEqual(got, sc.expect.levels);
  },
  pushSequence: (sc) => {
    const log = [];
    const got = sc.input.steps.map((s) => {
      const ev = norm(s.ev), p = core.pushDecision(s.prev && norm(s.prev), ev, cfg, { now: s.now, pushLog: log, launchNet: s.launchNet, windows: s.windows, ...(s.events ? { events: s.events.map(norm) } : {}) });
      if (p) log.push(core.pushLogEntry(ev, p, s.now, cfg));
      return p ? p.title + " | " + p.body : null;
    });
    if (sc.expect.pushes) assert.deepEqual(got, sc.expect.pushes);
    if (sc.expect.count != null) assert.equal(got.filter(Boolean).length, sc.expect.count, JSON.stringify(got));
    (sc.expect.nullAt || []).forEach((i) => assert.equal(got[i], null, "step " + i + ": " + got[i]));
  },
  pushTextCases: (sc) => sc.input.cases.forEach((c, i) => {
    const t = core.pushText(norm(c), cfg, sc.now);
    assert.equal(t.title, sc.expect[i].title, "title " + i); assert.equal(t.body, sc.expect[i].body, "body " + i);
  }),
  liftoffCases: (sc, ev) => {
    const got = sc.input.cases.map((c) => core.liftoffDrafts([...ev, ...(c.events || []).map(norm)], c.ll2, 16, cfg, sc.now).map((d) => d.vehicle + " " + d.type + " " + d.status + " " + d.at));
    assert.deepEqual(got, sc.expect.drafts);
  },
  takeBackCases: (sc, ev) => {
    const got = sc.input.cases.map((c) => {
      const r = core.liftoffTakeBack(ev, sc.input.pushLog, c.ll2, 16, cfg, sc.now);
      if (!r) return null;
      const again = core.liftoffTakeBack(r.events, r.pushes, c.ll2, 16, cfg, sc.now);
      return { events: r.events.map((e) => [e.id, e.vehicle, e.status, e.at, e.sources.map((s) => s.handle).join("+")].join(" ")), pushes: r.pushes.map((p) => p.eventId), again };
    });
    assert.deepEqual(got, sc.expect.results);
  },
  resultCorrection: (sc) => {
    let events = [], log = [];
    const got = sc.input.drafts.map((d) => {
      const r = core.mergeDraft(events, d, cfg, sc.now);
      events = r.events;
      const p = core.pushDecision(r.prev, r.event, cfg, { now: sc.now, pushLog: log });
      if (p) log.push({ eventId: r.event.id, type: r.event.type, flight: r.event.flight, status: r.event.status, rev: p.rev });
      return p ? p.title + " | " + p.body : null;
    });
    assert.deepEqual(got, sc.expect.pushes);
  },
  pushText: (sc) => {
    const t = core.pushText(norm(sc.input.ev), cfg, sc.now);
    assert.equal(t.title, sc.expect.title); assert.equal(t.body, sc.expect.body);
  },
  recap: (sc) => {
    const r = core.recap(sc.input.pushLog, sc.now, sc.input.lastRecapDay);
    assert.equal(r.day, sc.expect.day); assert.equal(r.push.body, sc.expect.body);
  },
  recapCases: (sc) => {
    const got = sc.input.cases.map((c) => { const r = core.recap(c.pushLog, c.now, c.lastRecapDay); return !r ? "none" : r.push ? "push" : "quiet"; });
    assert.deepEqual(got, sc.expect.results);
  },
  launchDateCases: (sc) => {
    const got = sc.input.cases.map((c) => core.launchDateLine(c.ll2, c.trackers, cfg));
    assert.deepEqual(got.map((g) => g.text), sc.expect.texts);
    assert.deepEqual(got.map((g) => g.official), sc.expect.official);
  },
  launchDateRowCases: (sc) => {
    const got = sc.input.cases.map((c) => core.launchDateRow(c.ll2, c.trackers, cfg));
    assert.deepEqual(got.map((g) => g.text), sc.expect.texts);
    assert.deepEqual(got.map((g) => g.confirmed), sc.expect.confirmed);
  },
  cadenceCases: (sc) => assert.deepEqual(sc.input.cases.map((c) => core.cadenceMinutes(c, cfg)), sc.expect.minutes),
  fastWindowCases: (sc) => sc.input.cases.forEach((c, i) => assert.deepEqual(core.fastWindows(c.live, c.timeline, cfg).map((w) => w.id + " " + w.from.slice(11, 16) + "-" + w.to.slice(11, 16)), sc.expect[i], "case " + i)),
  tickCases: (sc) => assert.deepEqual(sc.input.cases.map((c) => core.shouldRunTick(c, cfg).run), sc.expect.run),
  cadenceInputsCase: (sc, ev) => {
    const got = core.cadenceInputs(ev, sc.input.ll2, sc.input.flight, sc.now, cfg);
    assert.equal(got.t0, sc.expect.t0); assert.equal(got.holdActive, sc.expect.holdActive); assert.equal(got.liftoffAt, sc.expect.liftoffAt);
    assert.equal(core.cadenceInputs(ev, sc.input.ll2, 17, sc.now, cfg).t0, sc.expect.flight17t0);
  },
  aiDraftCases: (sc) => sc.input.cases.forEach((c, i) => {
    const d = core.toMergeDraft(c.draft, c.post, cfg), x = sc.expect[i];
    assert.equal(d.vehicle, x.vehicle, "vehicle " + i);
    for (const [k, v] of Object.entries(x.detail)) assert.equal(d.detail[k], v, "detail." + k + " " + i);
    assert.equal(d.source.factTier, x.factTier, "factTier " + i); assert.equal(d.source.media.length, x.media, "media " + i);
  }),
  placeVariantCases: (sc, ev) => assert.deepEqual(sc.input.cases.map((c) => core.localisePlace({ vehicle: c.vehicle, place: c.place, detail: c.detail, at: c.at }, ev, cfg)), sc.expect.places),
  assignmentPlaceCase: (sc, ev) => {
    const r = core.mergeDraft(ev, sc.input.draft, cfg, sc.now);
    assert.equal(r.event.place, sc.expect.place); assert.equal(r.events.length, sc.expect.events);
  },
  roundupCases: (sc, ev) => {
    let events = ev; const got = { created: [], skipped: [], at: [], sources: [] };
    for (const c of sc.input.cases) {
      const before = events.length, r = core.mergeDraft(events, c.draft, cfg, sc.now);
      events = r.events;
      got.created.push(events.length > before); got.skipped.push(Boolean(r.skipped));
      const e = r.event && !r.created ? r.event : null;
      got.at.push(e ? e.at : null); got.sources.push(r.event ? r.event.sources.length : null);
    }
    assert.deepEqual(got, sc.expect);
  },
  recapDetectCases: (sc) => assert.deepEqual(sc.input.cases.map((c) => core.toMergeDraft({ post: "1", type: "static_fire", status: "done", at: "2026-12-06T21:00:00Z", recap: c.recap }, { handle: "TrackingTheSB", url: "https://x.com/a/status/1", createdAt: "2026-12-06T21:00:00Z", text: c.text, media: [] }, cfg).recap), sc.expect.recap),
  localTimeCases: (sc) => assert.deepEqual(sc.input.cases.map((c) => core.fixLocalTimes(c.post, [c.draft], cfg)[0].at.slice(0, 16)), sc.expect.at),
  unnamedPadCases: (sc) => assert.deepEqual(sc.input.cases.map((c) => core.fixUnnamedPads({ text: c.text }, [c.draft], cfg, (f) => sc.input.pads[f] || null)[0].place), sc.expect.places),
  noticeWindowCases: (sc) => assert.deepEqual(sc.input.cases.map((c) => core.toMergeDraft({ post: "1", type: "airspace_notice", status: c.status, at: "2026-12-22T01:05:07Z" }, { handle: "StarbaseInfos", url: "https://x.com/a/status/1", createdAt: "2026-12-22T01:05:07Z", text: c.text, media: [] }, cfg).detail.windowStart ?? null), sc.expect.windows),
  undatedPlanMerge: (sc) => {
    const events = sc.input.drafts.reduce((l, d) => core.mergeDraft(l, d, cfg, sc.now).events, []);
    assert.equal(events.length, sc.expect.count);
    assert.equal(events[0].at, sc.expect.at); assert.equal(events[0].atPrecision, sc.expect.atPrecision);
  },
  guardCases: (sc, ev) => {
    const got = sc.input.cases.map((d) => core.rejectReason(norm(d), { now: sc.now, lastFlownFlight: sc.input.lastFlownFlight, cfg, launchNet: sc.input.launchNet, launchHappened: sc.input.launchHappened, events: ev }) !== null);
    assert.deepEqual(got, sc.expect.rejected);
  },
  generalDateGlow: (sc, ev) => assert.deepEqual(sc.input.cases.map((ll2) => Boolean(core.generalCards(ev, sc.input.flight, cfg, sc.now, ll2, [])[0].confirmed)), sc.expect.glow),
  generalGlowCases: (sc, ev) => assert.deepEqual(sc.input.flights.map((f) => core.generalCards(ev, f, cfg, sc.now, null, []).filter((c) => c.milestone !== "pad").flatMap((c) => [c.milestone, Boolean(c.confirmed)])), sc.expect.glow),
  generalCards: (sc, ev) => {
    const cards = core.generalCards(ev, sc.input.flight, cfg, sc.now, sc.input.ll2, sc.input.trackers);
    assert.deepEqual(cards.map((c) => c.text), sc.expect.texts);
  },
  updatesFeed: (sc, ev) => {
    const g = core.updatesFeed(ev, sc.input.flights, cfg);
    assert.deepEqual(g.map((x) => x.day), sc.expect.days);
    assert.equal(g[0].items[0].text, sc.expect.first);
    assert.deepEqual(g.find((x) => x.day === "5 Dec").items.map((i) => i.text), sc.expect.day2);
  },
  updatesTexts: (sc, ev) => assert.deepEqual(core.updatesFeed(ev, sc.input.flights, cfg).flatMap((g) => g.items.map((i) => i.text)), sc.expect.texts),
  dateRowCases: (sc) => {
    const now = (c) => c.now || sc.now || "2026-12-18T12:00:00Z";
    assert.deepEqual(sc.input.cases.map((c) => core.chipState(c.ll2, c.dateLine, cfg, now(c))), sc.expect.chip, "chip state");
    assert.deepEqual(sc.input.cases.map((c) => core.dateRowShown(core.chipState(c.ll2, c.dateLine, cfg, now(c)), cfg)), sc.expect.dateRow, "date row");
    if (sc.expect.confirmed) assert.deepEqual(sc.input.cases.map((c) => core.dateConfirmed(c.ll2, cfg)), sc.expect.confirmed, "confirmed");
  },
  watchBadgeCases: (sc) => assert.deepEqual(sc.input.cases.map((c) => core.watchBadge(c.ll2, cfg, c.now, c.liftoff || null, Boolean(c.home))), sc.expect.badges),
  pickStreamCases: (sc) => assert.deepEqual(sc.input.cases.map((c) => core.pickStream(c.vids, sc.input.ll2, cfg, c.now, Boolean(c.webcastLive))), sc.expect.urls),
  countdownChipCases: (sc) => assert.deepEqual(sc.input.cases.map((c) => core.countdownChip(c.ll2, cfg, c.now, c.liftoff || null)), sc.expect.chips),
  liftoffTimeCases: (sc, ev) => assert.deepEqual(sc.input.cases.map((c) => core.liftoffTime(ev, c, sc.input.flight, cfg)), sc.expect.liftoff),
  overviewRow: (sc, ev) => {
    const row = core.overviewRows(ev, sc.input.flight, cfg, sc.now, null).find((r) => r.milestone === sc.input.milestone);
    assert.equal(row.text, sc.expect.text); assert.equal(row.state, sc.expect.state);
  },
  updateCount: (sc) => assert.deepEqual(sc.input.cases.map((k) => core.updateCount(k.map((kind) => ({ kind })), cfg)), sc.expect.texts),
  awayCases: (sc) => assert.deepEqual(sc.input.cases.map((c) => { const d = core.reshapeAway({ ...c, detail: {} }, cfg); return { type: d.type, status: d.status, place: d.place }; }), sc.expect.got),
  sectionCases: (sc) => assert.deepEqual(sc.input.cases.map((c) => core.addSections(c.post, c.drafts, cfg).map((d) => ({ vehicle: d.vehicle, place: d.place, status: d.status }))), sc.expect.got),
  locationRecap: (sc, ev) => assert.deepEqual(sc.input.drafts.map((d) => core.mergeDraft(ev, d, cfg, sc.now).created === true), sc.expect.created),
  versionCases: (sc, ev) => { let events = ev; for (const d of sc.input.drafts) events = core.mergeDraft(events, d, cfg, sc.now).events; assert.deepEqual((events[0].versions || []).map((v) => v.status), sc.expect.versions); },
  mergeThenTile: (sc, ev) => { let events = ev; for (const d of sc.input.drafts) events = core.mergeDraft(events, d, cfg, sc.now).events; const t = core.trackerTile(events, sc.input.vehicle, cfg, sc.now); for (const [k, v] of Object.entries(sc.expect)) assert.equal(t[k], v, k); },
  atAfterMerge: (sc, ev) => { let events = ev; const got = []; for (const d of sc.input.drafts) { const r = core.mergeDraft(events, d, cfg, sc.now); events = r.events; got.push(r.event.at); } assert.deepEqual(got, sc.expect.at); },
  datePill: (sc) => { assert.deepEqual(sc.input.cases.map((l) => core.launchDateRow(l, [], cfg).text), sc.expect.pill, "pill"); assert.deepEqual(sc.input.cases.map((l) => core.launchDateLine(l, [], cfg).text), sc.expect.text, "headline"); },
  launchDayRead: (sc) => assert.deepEqual(sc.input.cases.map((c) => { const r = core.launchDayOf(c.text, c.postedAt, cfg); return r && { net: r.net, flight: r.flight }; }), sc.expect.days),
  launchDateFromPostsAt: (sc) => assert.equal(core.addLaunchDates(sc.input.post, [], cfg, 16).find((d) => d.type === "launch_date").netAt, sc.expect.netAt),
  displayCardsCase: (sc, ev) => {
    const ph = (p) => (!p ? "none" : p.placeholder ? "placeholder: " + p.placeholder : (p.standard ? "standard: " : "real: ") + p.url);
    const got = core.displayCards(core.vehicleCards(ev, sc.input.vehicle, cfg), sc.input.vehicle, cfg, ev).filter((c) => c.kind !== "next").map((c) => [c.milestone, ph(c.photo)]);
    assert.deepEqual(got, sc.expect.cards);
  },
  photoLinksCase: (sc, ev) => {
    const got = core.displayCards(core.vehicleCards(ev, sc.input.vehicle, cfg), sc.input.vehicle, cfg, ev).filter((c) => c.kind !== "next" && c.photo && c.photo.url)
      .map((c) => [c.milestone, c.photo.credit, c.photo.creditUrl, (core.mainSource(c.event) || {}).url || null]);
    assert.deepEqual(got, sc.expect.cards);
  },
  generalSectionCase: (sc, ev) => {
    const g = core.generalSection(core.generalCards(ev, sc.input.flight, cfg, sc.now, sc.input.ll2, []), core.generalFromVehicles(sc.input.vehicles.map((id) => ({ id, cards: core.vehicleCards(ev, id, cfg) })), cfg, ev), cfg);
    assert.deepEqual(g.map((c) => c.milestone), sc.expect.milestones);
    assert.equal(g[0].text, sc.expect.text);
    assert.equal(g[0].history.length, sc.expect.history);
    assert.ok(Date.parse(g[0].history[0].at) > Date.parse(g[0].history[1].at), "earlier updates newest first");
    if (sc.expect.photoUrl) assert.equal(g[0].photo.url, sc.expect.photoUrl); else assert.equal(g[0].photo, sc.expect.photo);
  },
  padCardStages: (sc, ev) => {
    assert.deepEqual(sc.input.cases.map((extra) => core.overviewRows([...ev, ...extra], sc.input.flight, cfg, sc.now, sc.input.ll2).find((r) => r.milestone === "pad").text), sc.expect.pills);
    const last = core.overviewRows([...ev, ...sc.input.cases.at(-1)], sc.input.flight, cfg, sc.now, sc.input.ll2).find((r) => r.milestone === "pad");
    assert.equal(last.groups[0].items[0].text, sc.expect.pillTop); // stays on top of a newer test
    assert.deepEqual(sc.input.cases.map((extra) => {
    const evs = [...ev, ...extra], cards = sc.input.vehicles.map((id) => ({ id, cards: core.vehicleCards(evs, id, cfg) }));
    const g = core.generalSection(core.generalCards(evs, sc.input.flight, cfg, sc.now, sc.input.ll2, []), core.generalFromVehicles(cards, cfg, evs), cfg)[0];
    return [g.text, g.photo.url, (g.history || []).map((h) => h.text)];
  }), sc.expect.cases); },
  padTasksApart: (sc) => { let events = []; for (const d of sc.input.drafts) events = core.mergeDraft(events, d, cfg, sc.now).events; assert.deepEqual(events.map((e) => [e.detail.task, e.sources.length]), sc.expect.tasks); },
  generalFromVehiclesCase: (sc, ev) => {
    const got = core.generalFromVehicles(sc.input.vehicles.map((id) => ({ id, cards: core.vehicleCards(ev, id, cfg) })), cfg, ev).map((c) => [c.milestone, c.text, c.photo && (c.photo.placeholder || c.photo.url)]);
    assert.deepEqual(got, sc.expect.cards);
  },
  vehicleCardsHist: (sc, ev) => assert.deepEqual(core.vehicleCards(ev, sc.input.vehicle, cfg).filter((c) => c.kind !== "next").map((c) => [c.text, (c.history || []).map((h) => h.line)]), sc.expect.cards),
  generalPad: (sc, ev) => { const g = core.generalCards(ev, sc.input.flight, cfg, sc.now, sc.input.ll2 || null, []); assert.deepEqual(g.map((c) => c.kind), sc.expect.kinds); const p = g.find((c) => c.kind === "pad"); assert.equal(p.text, sc.expect.text); assert.deepEqual(p.history.map((h) => h.line), sc.expect.history); },
  historyRows: (sc, ev) => { const g = core.generalCards(ev, sc.input.flight, cfg, sc.now, sc.input.ll2 || null, []); const p = g.find((c) => c.kind === "pad"); assert.deepEqual(p.history.map((h) => [h.text, h.at, h.prec]), sc.expect.rows); },
  nextLineCases: (sc, ev) => { assert.deepEqual(sc.input.vehicles.map((v) => core.nextLine(ev, v, cfg, sc.now)), sc.expect.lines, "tiles"); assert.deepEqual(core.flightNextLines(ev, sc.input.flight, cfg, sc.now), sc.expect.flight, "card"); },
  flightSiteCases: (sc) => assert.deepEqual(sc.input.cases.map((l) => core.flightSite(l, cfg)), sc.expect.texts),
  launchHistory: (sc, ev) => assert.deepEqual(core.launchDateHistory(ev, sc.input.flight, cfg).map((h) => h.line), sc.expect.lines),
  arrivalCases: (sc) => assert.deepEqual(sc.input.cases.map((c) => core.addArrivals(c.post, c.drafts, cfg).filter((d) => d.type === "move").map((d) => ({ vehicle: d.vehicle, vehicleKind: d.vehicleKind ?? null, place: d.place, status: d.status }))), sc.expect.got),
  progressChip: (sc, ev) => {
    const c = core.progressChip(ev, sc.input.flight, cfg, sc.input.dateLine);
    assert.deepEqual(c.dots.map((d) => d.fill), sc.expect.fills);
    assert.equal(c.done, sc.expect.done); assert.equal(c.total, sc.expect.total);
  },
  journeyShape: (sc, ev) => {
    const c = core.journeyCards(ev, sc.input.vehicle, cfg)[0];
    assert.ok(c, "no journey card");
    const h = c.history.map((x) => x.text);
    assert.equal(c.text, sc.expect.title); assert.equal(h[h.length - 1], sc.expect.first); assert.ok(h[0].startsWith(sc.expect.lastStartsWith), h[0]);
    assert.ok(h.length >= sc.expect.min && h.length <= sc.expect.max, String(h.length));
  },
  matchFlightsCases: (sc) => {
    const wrong = sc.input.cases.map((c, i) => {
      const go = (known) => core.matchFlights(c.rows, { known, nextFlights: sc.input.nextFlights, events: (c.events || []).map(norm), now: sc.now }, cfg);
      const one = go(c.known || {}), two = go(one.known); // a second read of the same answer changes nothing
      return [c.case, one.rows.map((r) => r.flight), two.rows.map((r) => r.flight), sc.expect.flights[i]];
    }).filter(([, a, b, want]) => JSON.stringify(a) !== JSON.stringify(want) || JSON.stringify(b) !== JSON.stringify(want));
    assert.deepEqual(wrong, []);
  },
  ll2Keep: async (sc) => {
    const { refreshLaunchLibrary } = await import("../src/checker/feeds.mjs");
    const state = { ll2: { fetchedAt: "2000-01-01T00:00:00Z", launches: sc.input.before } };
    await refreshLaunchLibrary(state, { cfg, now: "2026-12-14T20:00:00Z", usage: { ll2Calls: 0 }, notes: [], fetch: async () => ({ ok: true, json: async () => ({ results: sc.input.answer }) }) });
    assert.deepEqual(state.ll2.launches.map((l) => l.pad), sc.expect.pads);
  },
  overviewGroups: (sc, ev) => {
    const row = core.overviewRows(ev, sc.input.flight, cfg, sc.now, null).find((r) => r.milestone === sc.input.milestone);
    assert.deepEqual(row.groups.map((g) => [g.vehicle, g.items.map((i) => i.text)]), sc.expect.groups);
    assert.deepEqual(row.groups.flatMap((g) => g.items.map((i) => i.label)), sc.expect.labels);
  },
  padOverview: (sc, ev) => {
    const rows = core.overviewRows(ev, sc.input.flight, cfg, sc.now, sc.input.ll2), row = rows.find((r) => r.milestone === "pad");
    const chip = core.progressChip(ev, sc.input.flight, cfg, null, sc.input.ll2);
    assert.equal(row.state, sc.expect.state); assert.equal(chip.dots.find((d) => d.milestone === "pad").fill, sc.expect.fill); assert.equal(row.text, sc.expect.text);
    assert.deepEqual(row.groups.map((g) => [g.vehicle, g.items.map((i) => i.text)]), sc.expect.groups);
  },
  histUrls: (sc, ev) => {
    const g = core.generalCards(ev, sc.input.flight, cfg, sc.now, { flight: 16, pad: "Orbital Launch Pad B" }, []);
    assert.deepEqual(g.find((c) => c.kind === "date").history.map((h) => h.url), sc.expect.date);
    assert.deepEqual(g.find((c) => c.kind === "pad").history.map((h) => h.url), sc.expect.pad);
  },
  generalPadSite: (sc, ev) => assert.deepEqual(sc.input.cases.map((c) => core.generalCards(ev, c.flight, cfg, sc.now, c.ll2, []).find((x) => x.kind === "pad").text), sc.expect.texts),
  backfillV1: async (sc) => {
    const { backfillPostsFrom } = await import("../src/checker/backfill.mjs");
    const posts = backfillPostsFrom(sc.input.review, cfg, { vehicles: sc.input.vehicles, road: sc.input.road });
    assert.deepEqual(posts.map((p) => [p.id, p.handle, p.media.length]), sc.expect.posts);
  },
  keepPlaces: async (sc, ev) => {
    const { keepKnownPlaces } = await import("../src/checker/backfill.mjs");
    const out = keepKnownPlaces(sc.input.old.map((e) => ({ ...e })), ev, cfg);
    assert.equal(core.currentPlace(out, sc.input.vehicles[0]), sc.expect.place);
  },
  byDrafts: (sc, ev) => {
    let events = ev; for (const d of sc.input.drafts) events = core.mergeDraft(events, d, cfg, sc.now).events;
    assert.deepEqual(events.filter((e) => e.type === "cryo").map((e) => [e.vehicle, e.at, e.sources.length]), sc.expect.cryo);
    for (const [v, txt] of Object.entries(sc.expect.texts)) assert.equal(core.vehicleCards(events, v, cfg).find((c) => c.type === "cryo").text, txt);
  },
  padTaskMerge: (sc) => assert.deepEqual(sc.input.cases.map((ds) => { let events = []; for (const x of ds) events = core.mergeDraft(events, x, cfg, sc.now).events; const e = events.find((y) => y.type === "pad_work"); return e && e.detail.task; }), sc.expect.tasks),
  tilePlaces: (sc, ev) => assert.deepEqual(sc.input.vehicles.map((v) => core.trackerTile(ev, v, cfg, sc.now).place), sc.expect.places),
  lookupMediaCase: async (sc) => {
    const { lookupMedia } = await import("../src/checker/backfill.mjs");
    const d = { state: {} }, urls = [];
    const ctx = { cfg, xToken: "t", stats: { xCalls: 0, xPosts: 0 }, fetch: async (u) => { urls.push(u); return { ok: true, json: async () => sc.input.answer }; } };
    const posts = sc.input.posts.map((p) => ({ ...p, media: [...p.media] }));
    await lookupMedia(d, posts, ctx);
    const again = sc.input.posts.map((p) => ({ ...p, media: [...p.media] }));
    await lookupMedia(d, again, ctx);
    assert.deepEqual(posts.map((p) => p.media.length), sc.expect.media);
    assert.deepEqual(again.map((p) => p.media.length), sc.expect.media);
    assert.deepEqual([urls.length, 0], sc.expect.calls);
    assert.equal(new URL(urls[0]).searchParams.get("ids"), sc.expect.ids);
  },
  needsFillCase: (sc, ev) => {
    assert.deepEqual(sc.input.photos.map((p) => core.needsFill(p, cfg)), sc.expect.flags);
    const p = core.choosePhoto(ev[0], cfg, sc.now);
    assert.deepEqual([p.width, p.height], sc.expect.chosen);
  },
  lookupCapCase: async (sc) => {
    const { lookupMedia } = await import("../src/checker/backfill.mjs");
    const urls = [], c2 = { ...cfg, checker: { ...cfg.checker, backfill: { ...cfg.checker.backfill, mediaLookupMax: sc.input.cap } } };
    await lookupMedia({ state: {} }, sc.input.posts.map((p) => ({ ...p })), { cfg: c2, xToken: "t", stats: { xCalls: 0, xPosts: 0 }, fetch: async (u) => { urls.push(u); return { ok: true, json: async () => ({ data: [] }) }; } });
    assert.equal(new URL(urls[0]).searchParams.get("ids"), sc.expect.ids);
  },
  nextStepOf: (sc, ev) => assert.equal((core.vehicleNext(ev, sc.input.vehicle, cfg, sc.now) || {}).step, sc.expect.step),
  categoryCards: (sc, ev) => assert.deepEqual(sc.input.cases.map((c) => core.vehicleCards(ev, c.vehicle, cfg).filter((x) => x.kind !== "next" && x.milestone === c.milestone)
    .map((x) => [x.text, (x.history || []).map((h) => h.line), (x.event && x.event.photo && x.event.photo.url) || null])), sc.expect.cards),
  dateDot: (sc, ev) => {
    const got = sc.input.cases.map((l) => { const dl = core.launchDateLine(l, [], cfg); return [core.progressChip(ev, sc.input.flight, cfg, dl, l).dots.find((d) => d.milestone === "date").fill, core.overviewRows(ev, sc.input.flight, cfg, sc.now, l).find((r) => r.milestone === "date").pill]; });
    assert.deepEqual(got.map((g) => g[0]), sc.expect.dots); assert.deepEqual(got.map((g) => g[1]), sc.expect.pills);
  },
  padTaskCase: (sc) => assert.deepEqual(sc.input.cases.map((c) => core.padTaskOf(c.text, c.task, cfg)), sc.expect.tasks),
  namedDayCase: (sc) => assert.deepEqual(sc.input.cases.map((c) => core.namesDay(c.text, c.net, c.at, cfg)), sc.expect.kept),
  overviewStory: (sc, ev) => {
    const row = core.overviewRows(ev, sc.input.flight, cfg, sc.now, null).find((r) => r.milestone === sc.input.milestone);
    assert.deepEqual((row.groups || []).flatMap((g) => g.items.map((i) => i.text.replace(/\.$/, ""))), sc.expect.texts);
  },
  overviewRows: (sc, ev) => {
    const rows = core.overviewRows(ev, sc.input.flight, cfg, sc.now, sc.input.ll2 || null);
    const x = sc.expect;
    assert.deepEqual(rows.map((r) => r.milestone), x.milestones);
    assert.deepEqual(rows.map((r) => r.state), x.states);
    assert.deepEqual(rows.map((r) => r.text), x.texts);
    if (x.datePill !== undefined) assert.equal(rows.find((r) => r.milestone === "date").pill, x.datePill);
    if (!sc.input.openRow) return;
    const open = rows.find((r) => r.milestone === sc.input.openRow);
    assert.deepEqual(open.lines.map((l) => l.text), x.lines);
    assert.equal(open.lines[0].link, x.firstLink);
    assert.deepEqual(rows.find((r) => r.milestone === "date").lines.map((l) => l.text), x.dateLines);
  },
  closureCases: (sc) => {
    const got = sc.input.cases.map((c) => { const d = core.toMergeDraft({ post: "1", type: "road_closure", status: c.aiStatus, at: c.at }, { handle: c.handle || "StarbaseInfos", url: "https://x.com/a/status/1", createdAt: c.at, text: c.text, media: [] }, cfg); return [d.status, d.detail.windowStart || null]; });
    assert.deepEqual(got, sc.expect.got);
  },
  noticeCases: (sc) => {
    const got = sc.input.cases.map((c) => core.addNotices(c.post, c.drafts, cfg, sc.input.nextFlight).filter((a) => a.type === "airspace_notice").map((a) => ({ type: a.type, flight: a.flight, forStep: a.forStep, windowStart: a.windowStart })));
    assert.deepEqual(got, sc.expect.got);
  },
  launchDateFromPosts: (sc, ev) => {
    let events = ev;
    for (const p of sc.input.posts) {
      for (const a of core.addLaunchDates(p.post, p.drafts, cfg, sc.input.flight)) {
        if (a.type !== "launch_date") continue;
        events = core.mergeDraft(events, core.toMergeDraft(a, p.post, cfg), cfg, sc.now).events;
      }
    }
    const trackers = core.trackerDatesOf(events, sc.input.flight);
    assert.equal(core.launchDateLine(sc.input.ll2, trackers, cfg).text, sc.expect.text);
    if (sc.expect.handles) assert.deepEqual([...new Set(trackers.filter((x) => x.net === sc.expect.net).map((x) => x.handle))].sort(), sc.expect.handles);
  },
  archivedRoad: (sc, ev) => assert.deepEqual(core.archivedRoad(ev, sc.input.flight, cfg), sc.expect),
  raptorRemoved: (sc) => {
    const r = core.shownRoad(sc.input.road, cfg), ev = eventsOf({ use: ["fleet", "f16"], events: sc.input.events });
    assert.deepEqual({ done: r.done, count: r.done.length + " of " + (r.total || r.done.length), boxes: r.boxes.map((x) => x.milestone),
      updates: core.updatesFeed(ev, [16], cfg).flatMap((g) => g.items.filter((i) => i.milestone === "engines").map((i) => i.text)) }, sc.expect);
  },
  fleetCases: (sc, ev) => {
    const v = core.vehiclesForFlight(ev, sc.input.flight);
    assert.deepEqual(v.map((x) => x.id), sc.expect.order);
    assert.equal(v.find((x) => x.id === "S43").removed, sc.expect.S43removed);
    assert.equal(core.trackerTile(ev, "S43", cfg, sc.now).phrase, sc.expect.S43phrase);
  },
};

for (const sc of file.scenarios) {
  test(sc.name, async () => {
    const fn = RUN[sc.fn];
    assert.ok(fn, `no runner for fn '${sc.fn}'`);
    await fn(sc, eventsOf(sc));
  });
}

// ---- Rules that protect the wording (agreed 9 Dec: no hedge words anywhere on screen or in pushes) ----
const BANNED = /\b(estimated|unconfirmed|unofficial|implied|likely|reportedly|rumou?r|possibly|apparently|expected|tbd|released|test flight mission)\b/i;
function allWording(obj, path = "", out = []) {
  if (typeof obj === "string") out.push([path, obj]);
  else if (obj && typeof obj === "object") for (const [k, v] of Object.entries(obj)) if (!k.startsWith("_")) allWording(v, `${path}.${k}`, out);
  return out;
}
test("wording: no hedge words in any wording pattern or tracker phrase", () => {
  const strings = [
    ...cfg.steps.flatMap((s) => allWording(s.wording, s.id)),
    ...Object.entries(cfg.eventTypes).filter(([k]) => k !== "_about").flatMap(([k, t]) => allWording(t.wording || {}, k)),
    ...Object.values(cfg.places).flatMap((p) => allWording({ a: p.tracker, b: p.trackerStacked, c: p.trackerWhileTesting, d: p.trackerToFlorida }, p.id)),
  ];
  const bad = strings.filter(([, s]) => BANNED.test(s));
  assert.deepEqual(bad, []);
});
test("config: every step has every wording key the code uses", () => {
  const keys = ["done", "doneBy", "next", "nextWhen", "happening", "planned", "aborted", "card"];
  for (const s of cfg.steps) for (const k of keys) assert.ok(s.wording[k] !== undefined, `${s.id}.wording.${k}`);
});
test("config: merge time windows live in config/steps.json (static fires 48 h)", () => {
  const m = cfg.raw.steps.merge;
  assert.ok(m && m.matchHours, "steps.json > merge.matchHours");
  assert.equal(m.matchHours.static_fire, 48);
  assert.doesNotMatch(readFileSync(join(repo, "src", "core", "merge.mjs"), "utf8"), /MATCH_HOURS\s*=\s*\{/);
});

test("config: every typicalPlace exists in places.json", () => {
  for (const s of cfg.steps) for (const list of Object.values(s.typicalPlaces || {})) for (const p of list) assert.ok(cfg.places[p], `${s.id} -> ${p}`);
});
test("config: the AI schema only offers ids that exist", () => {
  const schema = core.draftSchema(cfg);
  const item = schema.properties.drafts.items.properties;
  for (const t of item.type.enum) assert.ok(cfg.stepById[t] || cfg.eventTypes[t], t);
  for (const p of item.place.enum.filter(Boolean)) assert.ok(cfg.places[p], p);
});
test("content: every flight has the card fields, a highlights field and no hedge words", () => {
  const dir = join(repo, "content", "flights");
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  assert.ok(files.length > 0, "no flight files");
  for (const f of files) {
    const fl = JSON.parse(readFileSync(join(dir, f), "utf8"));
    for (const k of ["n", "date", "pad", "block", "outcome", "headline", "story", "highlights", "photo"]) assert.ok(fl[k] !== undefined, `${f}: ${k}`);
    assert.ok(["success", "partial", "failure"].includes(fl.outcome), `${f}: outcome`);
    assert.ok(fl.photo.thumb && Array.isArray(fl.photo.gallery), `${f}: photo`);
    assert.deepEqual(allWording({ h: fl.headline, s: fl.story }).filter(([, s]) => BANNED.test(s)), [], f);
  }
});
test("content: archived Road boxes use known milestones, have text and no hedge words", () => {
  const dir = join(repo, "content", "flights");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const fl = JSON.parse(readFileSync(join(dir, f), "utf8"));
    if (!fl.road) continue;
    for (const m of fl.road.done) assert.ok(cfg.milestones[m], f + ": done " + m);
    for (const b of fl.road.boxes) {
      assert.ok(cfg.milestones[b.milestone], f + ": box " + b.milestone);
      assert.ok(b.vehicle && b.lines.length, f + ": box text");
      assert.deepEqual(b.lines.filter((l) => BANNED.test(l)), [], f);
    }
  }
});

test("app text: the About drawer keeps the Next flight line; app and overview wording has no hedge words or source names", () => {
  const about = readFileSync(join(repo, "src", "app", "About.jsx"), "utf8");
  assert.match(about, /<dt>Next flight<\/dt>/);
  assert.deepEqual(allWording({ a: about.replace(/<[^>]+>/g, " ") }).filter(([, t]) => BANNED.test(t)), []);
  // Phase 4: the overview is built from the record (overviewRows); only site / vehicle label / note are hand-written
  assert.equal(existsSync(join(repo, "src", "app", "fixtures", "upcoming.json")), false, "no stand-in overview");
  const app = JSON.parse(readFileSync(join(repo, "config", "app.json"), "utf8"));
  const ups = readdirSync(join(repo, "content", "upcoming")).map((f) => JSON.parse(readFileSync(join(repo, "content", "upcoming", f), "utf8")));
  const texts = allWording({ app: app.text, up: ups, ov: cfg.raw.steps.progressChip.overview, ar: cfg.raw.steps.archivedRoad });
  assert.deepEqual(texts.filter(([, x]) => BANNED.test(x)), [], "no hedge words");
  const handles = Object.keys(cfg.accounts);
  assert.deepEqual(texts.filter(([, x]) => handles.some((h) => x.toLowerCase().includes(h))), [], "no source names in app text");
});
test("theme: both Road pill styles exist and every milestone has a done label and an overview name", () => {
  const theme = JSON.parse(readFileSync(join(repo, "config", "theme.json"), "utf8"));
  for (const where of ["upcomingCard", "pastCard"]) assert.ok(theme.pills.styles[theme.pills[where]], "pill style for " + where);
  assert.notEqual(theme.pills.upcomingCard, theme.pills.pastCard);
  for (const st of ["done", "progress", "none"]) assert.ok(theme.roadStatus[st], "roadStatus." + st);
  for (const id of ["cryo", "engines", "static", "pad", "licence", "date"]) assert.ok(cfg.milestones[id].doneLabel, id + ".doneLabel");
  assert.deepEqual(Object.values(theme.roadStatus).filter((t) => BANNED.test(t)), []);
});

// ---- Golden rule 4 (Bernardo, 14 Dec): no AI-written text on screen. Every visible line is a config pattern filled with structured fields. ----
const AI = "QQ-AI-FREE-TEXT";
test("screen text: no card, line, row or tile ever shows the AI's own words", () => {
  const ev = eventsOf({ use: ["fleet", "f16"] }).concat([
    { id: "pw", type: "pad_work", status: "done", place: "pad_2", flight: 16, at: "2026-12-11T04:27:00Z", detail: { what: AI, task: "deluge_test", notable: AI } },
    { id: "pw2", type: "pad_work", status: "done", place: "pad_2", flight: 16, at: "2026-12-12T23:09:00Z", detail: { what: AI } },
    { id: "rw", vehicle: "S43", vehicleKind: "ship", type: "return_for_work", status: "done", place: "mega_bay_2", flight: 16, at: "2026-12-07T07:34:00Z", detail: { reason: AI } },
    { id: "rw2", vehicle: "B23", vehicleKind: "booster", type: "return_for_work", status: "done", place: "mega_bay_1", flight: 16, at: "2026-12-12T17:34:00Z", detail: { reason: "final_work" } },
    { id: "mp", type: "mission_plan", status: "done", flight: 16, at: "2026-12-10T10:00:00Z", detail: { what: AI } },
    { id: "ta", vehicle: "S43.1", type: "test_article", status: "done", place: "masseys", at: "2026-12-02T00:12:00Z", detail: { what: AI } },
  ].map(norm));
  const now = "2026-12-13T12:00:00Z", ll2 = { net: "2026-12-31T00:00:00Z", precision: "month" };
  const out = JSON.stringify([
    ["B23", "S43", "B24", "S44"].map((v) => [core.vehicleCards(ev, v, cfg, core.vehicleNext(ev, v, cfg, now)), core.trackerTile(ev, v, cfg, now)]),
    core.generalCards(ev, 16, cfg, now, ll2, core.trackerDatesOf(ev, 16)).map((c) => c.text),
    core.updatesFeed(ev, [16, 17], cfg).flatMap((g) => g.items.map((i) => i.text)),
    core.overviewRows(ev, 16, cfg, now, ll2).map((r) => [r.text, r.pill, r.lines.map((l) => l.text)]),
    core.nextMove(ev, 16, cfg, now), core.archivedRoad(ev, 16, cfg),
  ]);
  assert.ok(!out.includes(AI), "AI text reached the screen");
  assert.ok(out.includes("Deluge test at Pad 2"), "pad work uses the config wording");
  assert.ok(!JSON.stringify(["B23", "S43"].map((v) => core.vehicleCards(ev, v, cfg))).includes("Back at Mega Bay 1"), "vehicle cards hold the next step and done milestones only (14 Dec)");
  const pats = [...Object.entries(cfg.eventTypes).filter(([k]) => k !== "_about").flatMap(([k, d]) => allWording(d.wording || {}, k)), ...cfg.steps.flatMap((s) => allWording(s.wording, s.id))];
  for (const [p, s] of pats) assert.ok(!/\{(what|notable|text|summary)\}/.test(s), p + " fills in AI free text: " + s);
});

test("live layer: moves and road closures never appear as Road update cards; the Updates stream has them (21 Dec, option 3A)", () => {
  const ev = eventsOf({ use: ["fleet", "f16"] }).concat([
    { id: "rc", type: "road_closure", status: "planned", place: "highway_4", flight: 16, at: "2026-12-08T13:00:00Z", detail: { forStep: "to_pad", forVehicle: "B23" } },
    { id: "rc2", type: "road_closure", status: "done", place: "highway_4", flight: 16, at: "2026-12-08T13:00:00Z", detail: {} },
  ].map(norm));
  const now = "2026-12-08T14:00:00Z";
  const types = [
    ...["B23", "S43", "B24", "S44"].flatMap((v) => core.vehicleCards(ev, v, cfg).map((c) => c.event && c.event.type)),
    ...core.generalCards(ev, 16, cfg, now, null, []).map((c) => c.event && c.event.type),
  ];
  assert.ok(!types.includes("move") && !types.includes("road_closure"), "a live-layer item became a card: " + types.join());
  const stream = core.updatesFeed(ev, [16, 17], cfg).flatMap((g) => g.items.map((i) => i.event.id));
  assert.ok(stream.includes("rc") && !stream.includes("rc2"), "a closure for a known reason is news, one for none is not");
  assert.equal(core.trackerTile(ev, "B24", cfg, now).place, "LC-39A", "moves still feed the tiles");
});
