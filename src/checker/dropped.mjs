// Daily second look at posts the free word filter dropped (guide 9.3): one AI call after 08:30 UK.
import { londonParts } from "../core/util.mjs";
import { askJson } from "./ai.mjs";
import { processPosts } from "./pipeline.mjs";

const SCHEMA = {
  type: "object", additionalProperties: false, required: ["relevant", "words"],
  properties: {
    relevant: { type: "array", items: { type: "string" }, description: "ids of posts that report Starship vehicle, pad, launch or flight progress" },
    words: { type: "array", items: { type: "object", additionalProperties: false, required: ["word", "why"], properties: { word: { type: "string" }, why: { type: "string" } } }, description: "short words or phrases from the relevant posts that a word filter should catch" },
  },
};

const dayOf = (iso) => { const p = londonParts(iso); return p.y + "-" + String(p.mo).padStart(2, "0") + "-" + String(p.d).padStart(2, "0"); };

export async function droppedCheck(d, ctx) {
  const st = d.state, list = st.dropped || [], c = ctx.cfg.checker.droppedCheck;
  if (!list.length) return;
  const p = londonParts(ctx.now), day = dayOf(ctx.now);
  const [hh, mm] = c.afterUk.split(":").map(Number);
  if (st.droppedCheckDay === day || p.h * 60 + p.mi < hh * 60 + mm) return;
  const prompt = [
    "These posts come from accounts that follow SpaceX Starship closely. A simple word filter dropped them.",
    "Return the ids of posts that DO report Starship progress (a vehicle, a test, a move, the pad, a launch date, a flight). Ignore greetings, merch, other rockets and opinions.",
    "Also return short words or phrases from those relevant posts that the word filter should have caught. Return JSON only.",
    "",
    ...list.map((x) => JSON.stringify({ id: x.id, by: x.handle, at: x.createdAt, text: x.text })),
  ].join("\n");
  const out = await askJson(ctx.ai, { prompt, schema: SCHEMA, name: "dropped_check", posts: list.map((x) => x.id) });
  const relevant = list.filter((x) => (out.relevant || []).includes(x.id));
  if (relevant.length) await processPosts(d, relevant, { ...ctx, skipFilter: true });
  for (const w of out.words || []) d.review.filterSuggestions.push({ day, word: w.word, why: w.why, posts: relevant.map((x) => x.url) });
  ctx.stats.droppedChecked = list.length; ctx.stats.droppedRelevant = relevant.length;
  st.dropped = []; st.droppedCheckDay = day;
}
