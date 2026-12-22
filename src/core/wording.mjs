// The words on a record card (not a step): the event type's config pattern filled with structured fields only.
// The AI's own words (detail.what, notes) never reach the screen (golden rule 4): pad work and reasons are ids with config labels.
import { vehicleName, shortDate, relativeWhen, fill } from "./util.mjs";
import { purposeOf } from "./config.mjs";

/** Can this record event have a card? (return_for_work only with a reason from its config list.) */
export function recordShown(def, e) {
  if (!def.recordOnlyIfReasonKnown) return true;
  const r = e.detail && e.detail.reason;
  return Boolean(r && def.reasons && Object.hasOwn(def.reasons, r) && !r.startsWith("_"));
}

/** Text for a record event: wording[status] (or done) filled with config labels and names. */
export function recordText(def, e, cfg, opts = {}) {
  const d = e.detail || {}, place = cfg.places[e.place];
  const label = (list, id, other) => (list && id && !String(id).startsWith("_") && list[id]) || (list && other ? list[other] : "") || "";
  return fill((def.wording && (def.wording[e.status] || def.wording.done)) || "", {
    vehicle: e.vehicle ? vehicleName(e.vehicle) : "",
    place: opts.place ?? (place ? place.name : ""),
    flight: opts.flight ?? e.flight,
    task: label(def.tasks, d.task, "other"),
    reason: label(def.reasons, d.reason, null),
    purpose: purposeOf(cfg, d.forStep),
    when: opts.now ? (d.windowStart ? relativeWhen(d.windowStart, opts.now) : relativeWhen(e.at, opts.now, e.atPrecision)) : "",
    date: d.net ? shortDate(d.net + "T12:00:00Z") : "",
  });
}
