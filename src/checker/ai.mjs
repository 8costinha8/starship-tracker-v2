// xAI Responses API (guide 9.4). Strict json_schema, temperature 0, no storage. Credit/auth errors stop the run.
import { draftSchema, draftPrompt } from "../core/extract.mjs";

export class ProviderFault extends Error {}

/** Short fixed reason for credit / auth problems (ported from v1 writer.js), or null. Never includes headers or keys. */
export function providerFault(status, message) {
  const m = String(message || "");
  if (/credit balance is too low|used all available credits|out of credits|credits? (?:exhausted|depleted)|insufficient (?:credits|funds|balance)/i.test(m)) return "credits exhausted (HTTP " + status + ")";
  if (/spending limit/i.test(m)) return "spending limit reached (HTTP " + status + ")";
  if (status === 401) return "authentication failed (HTTP 401)";
  if (status === 402) return "payment required (HTTP 402)";
  if (status === 403) return "access forbidden (HTTP 403)";
  return null;
}

function outputText(json) {
  const parts = (json.output || []).filter((o) => o && o.type === "message").flatMap((o) => o.content || []).filter((c) => c.type === "output_text").map((c) => c.text);
  return parts.length ? parts.join("") : json.output_text;
}

/** One schema-bound call with retries. ctx = { cfg, key, model, fetch, usage, aiLog, now }. */
export async function askJson(ctx, { prompt, schema, name, posts }) {
  const a = ctx.cfg.checker.ai;
  const body = { model: ctx.model, input: [{ role: "user", content: prompt }], temperature: 0, max_output_tokens: a.maxOutputTokens, store: false, text: { format: { type: "json_schema", name, schema, strict: true } } };
  let last = null;
  for (let attempt = 0; attempt <= a.retries; attempt++) {
    const entry = { at: ctx.now, purpose: name, model: ctx.model, posts: posts || [], attempt, prompt };
    try {
      const res = await ctx.fetch(a.endpoint, { method: "POST", headers: { authorization: "Bearer " + ctx.key, "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(a.timeoutMs) });
      ctx.usage.aiCalls++;
      const raw = await res.text();
      let json = null; try { json = JSON.parse(raw); } catch { /* handled below */ }
      if (!res.ok || !json || (json.error && !json.output)) {
        const msg = json && json.error ? (typeof json.error === "string" ? json.error : json.error.message || JSON.stringify(json.error)) : raw;
        const fault = providerFault(res.status, msg);
        if (fault) throw new ProviderFault("xAI " + fault);
        throw new Error("xAI error (HTTP " + res.status + "): " + String(msg).slice(0, 300));
      }
      const u = json.usage || {};
      ctx.usage.inputTokens += u.input_tokens || 0; ctx.usage.outputTokens += u.output_tokens || 0;
      ctx.usage.reasoningTokens += (u.output_tokens_details && u.output_tokens_details.reasoning_tokens) || 0;
      const text = outputText(json);
      entry.answer = text; entry.usage = { input: u.input_tokens, output: u.output_tokens, reasoning: u.output_tokens_details && u.output_tokens_details.reasoning_tokens };
      log(ctx, entry);
      return JSON.parse(text);
    } catch (e) {
      entry.error = String(e.message).slice(0, 300); log(ctx, entry);
      if (e instanceof ProviderFault) throw e;
      last = e;
    }
  }
  throw last;
}

function log(ctx, entry) {
  ctx.aiLog.push(entry);
  const keep = ctx.cfg.checker.ai.logKeep;
  if (ctx.aiLog.length > keep) ctx.aiLog.splice(0, ctx.aiLog.length - keep);
}

/** Drafts for one batch of up to batchSize posts. */
export async function draftsFor(ctx, posts, tracker, nextFlights) {
  const prompt = draftPrompt({ posts, tracker, nextFlights, cfg: ctx.cfg });
  const out = await askJson(ctx, { prompt, schema: draftSchema(ctx.cfg), name: "drafts", posts: posts.map((p) => p.id) });
  return out.drafts || [];
}
