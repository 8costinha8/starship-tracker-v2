// Stored AI answers (14 Dec, b42): once a post is read, its answer is kept (by post id and reading-rules version) and reused on
// every later refresh or backfill, so history never shifts on its own. Old posts are re-read only when the rules version in
// config is bumped, and then a visible change waits for approval (see reading-changes.json).
import * as core from "../core/index.mjs";

const rules = (cfg) => cfg.checker.readingRules || { version: 1 };

/** Seed an empty store from the AI log: the configured backfill's answers first, then later calls for posts it did not read. */
export function seedAnswers(d, cfg) {
  const R = rules(cfg), store = d.aiAnswers;
  if (store.answers && Object.keys(store.answers).length) return;
  store.answers = {}; store.rulesVersion = R.version;
  const calls = ((d.aiLog && d.aiLog.calls) || []).filter((c) => c.purpose === "drafts" && !c.error && c.answer);
  const seed = R.seedFromLogAt ? calls.filter((c) => c.at.startsWith(R.seedFromLogAt)) : [];
  const later = R.seedFromLogAt ? calls.filter((c) => !c.at.startsWith(R.seedFromLogAt) && c.at > R.seedFromLogAt) : calls;
  for (const group of [seed, later]) {
    const seen = new Set();
    for (const c of group) {
      let drafts = []; try { drafts = JSON.parse(c.answer).drafts || []; } catch { continue; }
      for (const p of c.posts || []) {
        if (store.answers[p]) continue;
        if (!seen.has(p)) { store.answers[p] = { v: R.version, at: c.at, drafts: [] }; seen.add(p); }
        store.answers[p].drafts.push(...drafts.filter((x) => x.post === p));
      }
    }
  }
  store.seededFrom = R.seedFromLogAt || null;
}

/** Drafts for a batch: stored answers for posts already read, the AI only for new posts (or all, when re-reading). */
export async function storedDraftsFor(d, batch, tracker, nextFlights, ctx, draftsFor) {
  const R = rules(cfgOf(ctx)), store = d.aiAnswers, out = [];
  const todo = ctx.reread ? batch : batch.filter((p) => !store.answers[p.id]);
  const fresh = todo.length ? await draftsFor(ctx.ai, todo, tracker, nextFlights) : [];
  const todoIds = new Set(todo.map((p) => p.id));
  for (const p of batch) {
    if (todoIds.has(p.id)) {
      const drafts = fresh.filter((x) => x.post === p.id);
      if (ctx.reread) (ctx.rereadNew = ctx.rereadNew || {})[p.id] = drafts;
      else store.answers[p.id] = { v: R.version, at: ctx.now, drafts };
      out.push(...drafts);
    } else out.push(...store.answers[p.id].drafts);
  }
  return out;
}
const cfgOf = (ctx) => ctx.cfg;

/** What the app would show from a record: one line per vehicle tile, vehicle card, General row and overview row. */
export function visibleLines(d, cfg, now) {
  const L = d.events, S = d.state || {}, out = [];
  for (const v of cfg.checker.seeds.map((s) => s.vehicle)) {
    const t = core.trackerTile(L, v, cfg, now);
    out.push([v + " tile", [t.place, t.since, core.nextLine ? core.nextLine(L, v, cfg, now) : ""].filter(Boolean).join(" · ")]);
    for (const c of core.vehicleCards(L, v, cfg)) out.push([v + " · " + c.milestone, [c.date, c.text, c.event && c.event.photo ? "photo" : ""].filter(Boolean).join(" ") + ((c.history || []).length ? " < " + c.history.map((h) => h.line).join(" | ") : "")]);
  }
  const flights = [...new Set(cfg.checker.seeds.map((s) => s.flight).filter(Boolean))].sort();
  for (const f of flights) {
    const l = ((S.ll2 && S.ll2.launches) || []).find((x) => x.flight === f) || null;
    for (const g of core.generalCards(L, f, cfg, now, l, core.trackerDatesOf(L, f))) out.push(["Flight " + f + " General · " + g.milestone, g.text + ((g.history || []).length ? " < " + g.history.map((h) => h.line).join(" | ") : "")]);
    for (const r of core.overviewRows(L, f, cfg, now, l)) out.push(["Flight " + f + " overview · " + r.milestone, r.state + ": " + r.text]);
    out.push(["Flight " + f + " next", JSON.stringify(core.flightNextLines(L, f, cfg, now))]);
  }
  return out;
}

export function diffVisible(before, after) {
  const key = (x) => x[0] + " = " + x[1];
  const b = new Set(before.map(key)), a = new Set(after.map(key));
  const out = [];
  const labels = [...new Set([...before, ...after].map((x) => x[0]))];
  for (const label of labels) {
    const bl = before.filter((x) => x[0] === label).map((x) => x[1]), al = after.filter((x) => x[0] === label).map((x) => x[1]);
    if (JSON.stringify(bl) !== JSON.stringify(al)) out.push({ where: label, before: bl.join(" / ") || "(none)", after: al.join(" / ") || "(none)" });
  }
  void b; void a;
  return out;
}
