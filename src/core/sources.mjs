// The free word filter (no AI) and credit/rank of a post. Input `post` is normalised from the X API:
// { id, url, handle, text, createdAt, inReplyToUserId, authorId, media:[{url,width,height,type}],
//   quoted: { handle, url } | null }
import { account } from "./config.mjs";

let compiled = null;
function rx(cfg) {
  if (compiled && compiled.cfg === cfg) return compiled;
  const w = cfg.words;
  const pats = Object.entries(w.patterns).filter(([k]) => k !== "_about").map(([, v]) => new RegExp(v, "i"));
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const phrases = [...w.placeAliases, ...Object.values(w.phrasesFromV1).flat()].map((p) => p.toLowerCase());
  const phraseRx = new RegExp(`(?:^|[^a-z0-9])(?:${phrases.map(esc).join("|")})(?:$|[^a-z0-9])`, "i");
  compiled = { cfg, pats, phraseRx, elon: new RegExp(w.starshipWordsForElon, "i") };
  return compiled;
}

/** { pass: bool, why } — generous on purpose; dropped posts are re-checked once a day in one AI batch. */
export function passesFilter(post, cfg) {
  const acc = account(cfg, post.handle);
  if (!acc) return { pass: false, why: "not a listed account" };
  const withContext = post.replyContext && ((cfg.raw.sources.x.references || {}).repliesToOthers === "withContext"); // a reply carrying the original's words is read
  if (post.inReplyToUserId && post.inReplyToUserId !== post.authorId && !withContext) return { pass: false, why: "reply to someone else" };
  const r = rx(cfg);
  if (acc.starshipOnly) return r.elon.test(post.text || "") ? { pass: true, why: "Starship post" } : { pass: false, why: "not about Starship" };
  if (acc.alwaysPass) return { pass: true, why: "official" };
  if (acc.passWithMedia && post.media && post.media.length) return { pass: true, why: "core tracker with media" };
  const t = post.text || "";
  if (r.pats.some((p) => p.test(t)) || r.phraseRx.test(t)) return { pass: true, why: "matched words" };
  return { pass: false, why: "no Starship words" };
}

/** Who gets the credit + link, and the photo rank (better of original and poster). */
export function creditOf(post, cfg) {
  const poster = account(cfg, post.handle);
  let handle = null, url = null;
  if (post.quoted && post.quoted.handle) { handle = post.quoted.handle; url = post.quoted.url; }
  if (!handle) {
    for (const p of cfg.credit.patterns) {
      const m = (post.text || "").match(new RegExp(p, "iu"));
      if (m) { handle = m[1]; break; }
    }
  }
  if (!handle) handle = post.handle;
  const orig = account(cfg, handle);
  const ranks = [orig && orig.photos ? orig.photoRank : null, poster && poster.photos ? poster.photoRank : null].filter((x) => x != null);
  return {
    credit: handle,
    creditUrl: url || post.url,
    photoRank: ranks.length ? Math.min(...ranks) : null,
    factTier: (orig && orig.factTier === "confirmed") || (poster && poster.factTier === "confirmed") ? "confirmed" : "reported",
  };
}
