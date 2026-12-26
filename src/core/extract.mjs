// The ONE AI job in v2: read a batch of posts and fill in event drafts using ONLY ids from the config.
// No sentences are written by the AI. This file builds the JSON schema (xAI Responses API, text.format json_schema,
// strict) and the prompt. The network call lives in the checker (src/checker/ai.mjs), not here.
import { creditOf } from "./sources.mjs";
import { normaliseVehicle, saysReflown, vehicleKind } from "./util.mjs";
import { closureFacts, liftedWindow } from "./readers.mjs";

const ids = (list) => Object.keys(list || {}).filter((k) => !k.startsWith("_"));

export function draftSchema(cfg) {
  const types = [...cfg.steps.map((s) => s.id), ...Object.keys(cfg.eventTypes).filter((k) => k !== "_about")];
  const places = Object.keys(cfg.places);
  // v1 proved xAI strict json_schema accepts type arrays (["string","null"]); keep that form.
  const nullable = (schema) => ({ ...schema, type: [schema.type, "null"], ...(schema.enum ? { enum: [...schema.enum, null] } : {}) });
  const draft = {
    type: "object", additionalProperties: false,
    required: ["post", "photoOfThis", "vehicle", "vehicleKind", "type", "status", "place", "from", "at", "atPrecision", "flight", "engines", "allEngines", "fullDuration", "result", "forStep", "forVehicle", "reason", "task", "what", "notable", "net", "official", "state", "phase", "recap", "vessel"],
    properties: {
      post: { type: "string", description: "id of the post this draft comes from" },
      photoOfThis: { type: "boolean", description: "true ONLY if the post's photo/video shows THIS event itself (e.g. the ship frosted during the cryo test). false if it shows something else (a later move, a rollback, the vehicle parked) or the post has no media." },
      vehicle: nullable({ type: "string", description: "B23, S43, B14-2, S43.1 ... null if the post does not name it" }),
      vehicleKind: nullable({ type: "string", enum: ["booster", "ship"] }),
      type: { type: "string", enum: types },
      status: { type: "string", enum: ["planned", "happening", "done", "aborted", "cancelled"] },
      place: nullable({ type: "string", enum: places }),
      from: nullable({ type: "string", enum: places }),
      at: { type: "string", description: "ISO 8601 UTC. For planned events the planned time; otherwise when it happened (default: the post time)." },
      atPrecision: { type: "string", enum: ["by", "month", "day", "hour", "minute"], description: "by = the post reports something already done without saying when (at = the post time)" },
      flight: nullable({ type: "integer" }),
      engines: nullable({ type: "integer" }),
      allEngines: nullable({ type: "boolean" }),
      fullDuration: nullable({ type: "boolean" }),
      result: nullable({ type: "string", enum: ["caught", "splashdown", "lost"] }),
      forStep: nullable({ type: "string", enum: cfg.steps.map((s) => s.id) }),
      forVehicle: nullable({ type: "string" }),
      reason: nullable({ type: "string", enum: ids(cfg.eventTypes.return_for_work.reasons), description: "only for return_for_work, and only if the post states why" }),
      task: nullable({ type: "string", enum: ids(cfg.eventTypes.pad_work.tasks), description: "only for pad_work: what kind of pad work (other if none fits)" }),
      what: nullable({ type: "string", description: "internal note for pad_work / mission_plan / test_article, max 10 words (never shown in the app)" }),
      notable: nullable({ type: "boolean" }),
      net: nullable({ type: "string", description: "launch_date only: YYYY-MM-DD" }),
      official: nullable({ type: "boolean" }),
      state: nullable({ type: "string", enum: ["go", "hold", "recycle", "scrub", "open", "closed"] }),
      recap: nullable({ type: "boolean", description: "true if the post is a roundup or recap (a weekly summary, 'this week at Starbase', 'week in review') that restates things that already happened on earlier days. false for a post reporting something as it happens or that was just done." }),
      vessel: nullable({ type: "string", description: "move only: the name of the ship or barge carrying the vehicle, exactly as the post writes it" }),
      phase: nullable({ type: "string", enum: cfg.eventTypes.flight_event.phases, description: "only for flight_event: ascent = climbing after liftoff, before hot staging" }),
    },
  };
  return { type: "object", additionalProperties: false, required: ["drafts"], properties: { drafts: { type: "array", items: draft } } };
}

/** Prompt for one batch. `tracker` = current tile per active vehicle, so the AI reasons like the app does. */
export function draftPrompt({ posts, tracker, nextFlights, cfg }) {
  const steps = cfg.steps.map((s) => `${s.id} (${s.kind}, ${s.appliesTo.join("/")})`).join(", ");
  const evTypes = Object.keys(cfg.eventTypes).filter((k) => k !== "_about").join(", ");
  const places = Object.values(cfg.places).map((p) => `${p.id} = ${p.siteName || p.name} [${p.aliases.slice(0, 4).join(", ")}]${p.hint ? " - " + p.hint : ""}`).join("\n");
  return [
    "You read posts about SpaceX Starship and turn them into structured drafts for a tracker app.",
    "Return JSON only, matching the schema. Use ONLY the ids listed. Never invent facts that are not in the post.",
    "One post can give 0, 1 or several drafts. A post with no Starship progress gives 0 drafts.",
    "",
    "RULES",
    "- vehicle: the id the post names (Booster 23 -> B23, Ship 43 -> S43). If the post only says 'Super Heavy', 'the booster', 'the ship': vehicle = null and set vehicleKind.",
    "- status: planned = scheduled/announced for later; happening = under way now (rolling, testing, on the move); done = finished; aborted = attempt stopped; cancelled = called off.",
    "- Words like 'preparing to', 'scheduled to', 'set to', 'will' mean planned, NOT done.",
    "- A vehicle movement is type 'move' with place = destination and from = origin. If it ends at a pad, ALSO add a 'to_pad' draft.",
    "- Road closures / beach closures -> road_closure with forStep/forVehicle only if the post says what they are for.",
    "- Airspace closures, TFRs, hazard notices -> airspace_notice with forStep (static_fire or launch).",
    "- Pad work: set task to the closest id (other if none fits). Return for work: set reason only from its list and only if the post says why.",
    "- Static fires: set engines (1, 6, 33 ...) and fullDuration only if the post says so.",
    "- A launch date named by a tracker -> launch_date with net and official=false. Only SpaceX/FAA/Launch Library make official=true.",
    "- Test tanks, test articles, '43.1' style sections -> test_article (notable=true only for Moon/HLS/depot/first-of-its-kind).",
    "- Roundups and recaps (weekly summaries, 'this week at Starbase', 'week in review'): set recap=true. They restate earlier events; give each event the day it happened if the post says so, otherwise the post time.",
    "- A post reporting something already done without saying when it happened ('Booster 24 completed a cryo test'): status done, at = the post time, atPrecision=by. If the post says when, use that day and its precision.",
    "- Moves by sea: put the ship or barge's name in vessel, exactly as the post writes it (e.g. You'll Thank Me Later). Never guess a name.",
    "- News headlines and summaries that sum up milestones already reported ('SpaceX has achieved a double milestone by shipping Booster 24 to KSC..., while Booster 23 has completed its static fire') are recaps too: recap=true. Never turn their wording into a new move or test.",
    "- Anything that does not fit any type -> type 'unknown' (it goes to a human).",
    "- photoOfThis: true only if the attached photo/video shows THIS event itself. Example: 'Ship 43 rolled back to Mega Bay 2 after completing its cryo test' + a photo of the rollback -> the move draft gets photoOfThis=true, the cryo draft gets photoOfThis=false.",
    "- No outcome (landing, flight_event) for a flight that has not launched.",
    "- Flight results: a booster or ship caught by the tower, splashed down, or lost -> landing, status done, with result. A completed deorbit burn, or the ship heading home for its catch or splashdown -> landing, status happening, for the ship.",
    "",
    `STEPS: ${steps}`,
    `OTHER TYPES: ${evTypes}`,
    `PLACES:\n${places}`,
    `NEXT FLIGHTS: ${nextFlights.join(", ")}`,
    `WHERE VEHICLES ARE NOW (use this to reason, do not copy it): ${JSON.stringify(tracker)}`,
    "",
    "POSTS:",
    ...posts.map((p) => JSON.stringify({ id: p.id, by: p.handle, at: p.createdAt, text: p.text, hasMedia: Boolean(p.media && p.media.length) })),
  ].join("\n");
}

const DETAIL_KEYS = ["from", "engines", "allEngines", "fullDuration", "result", "forStep", "forVehicle", "reason", "task", "what", "notable", "net", "official", "state", "phase", "windowStart", "locationOnly", "vessel"];

/**
 * One AI draft + its post -> the draft mergeDraft() takes: flat AI fields go into detail, vehicle ids are normalised,
 * the post becomes the source (credit, factTier, photo rank). Only a confirmed source (SpaceX, FAA) can make a date official.
 */
export function toMergeDraft(a, post, cfg) {
  const detail = {};
  for (const k of DETAIL_KEYS) if (a[k] !== null && a[k] !== undefined) detail[k] = a[k];
  if (a.type === "assignment" && a.flight != null) detail.flight = a.flight;
  const c = creditOf(post, cfg);
  if (detail.official && c.factTier !== "confirmed") detail.official = false;
  const vehicle = normaliseVehicle(a.vehicle);
  if (saysReflown(detail.forVehicle)) detail.forVehicle = normaliseVehicle(detail.forVehicle) || detail.forVehicle;
  let status = a.status;
  if (a.type === "road_closure") { // the notice's own status and window beat the AI's reading
    const f = closureFacts(post.text, post.createdAt, cfg);
    if (f.status) { status = f.status; detail.statusFrom = "post"; }
    if (f.windowStart) detail.windowStart = f.windowStart;
  }
  const lifted = a.type === "airspace_notice" && status === "cancelled" ? liftedWindow(post.text, post.createdAt, cfg) : null;
  if (lifted) detail.windowStart = lifted;
  return {
    post: a.post, photoOfThis: a.photoOfThis, recap: a.recap === true || isRecapPost(post.text, cfg),
    vehicle, vehicleKind: vehicle ? vehicleKind(vehicle) : a.vehicleKind || null,
    ...(vehicle && saysReflown(a.vehicle) ? { reflown: true } : {}),
    type: a.type, status, place: a.place || null,
    at: a.at || post.createdAt, atPrecision: a.atPrecision || "minute",
    flight: a.flight ?? null, detail,
    source: { handle: post.handle, url: post.url, postedAt: post.createdAt, credit: c.credit, creditUrl: c.creditUrl, media: post.media || [], factTier: c.factTier, photoRank: c.photoRank, ...(a.type === "launch_date" && detail.net ? { net: detail.net, ...(a.netAt ? { netAt: a.netAt } : {}) } : {}) },
  };
}

/** A roundup / recap post: the title patterns in config/words.json > recapPosts (the AI's own recap flag is checked first). */
export function isRecapPost(text, cfg) {
  const pats = (cfg.words.recapPosts && cfg.words.recapPosts.patterns) || [];
  return pats.some((p) => new RegExp(p, "i").test(String(text || "")));
}
