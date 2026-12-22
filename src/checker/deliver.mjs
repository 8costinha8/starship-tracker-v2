// Phase 5: sends this run's push decisions, the 08:45 recap and admin alerts to Bernardo's phone only.
// config/checker.json > pushes.send: "off" keeps recording only; "admin" sends to role "admin". PUBLIC_PUSHES stays off.
import { recap } from "../core/push.mjs";
import { fill } from "../core/util.mjs";
import { serviceAccount, accessToken, tokensFor, sendOne } from "./firebase.mjs";

/**
 * Builds what to send this run. Pure, so it can be tested.
 * News is this run's recorded pushes; past the burst limit the rest fold into one "more updates" push.
 */
export function outbox(d, cfg, now, early = false) {
  const P = cfg.checker.pushes, st = d.state;
  const fresh = d.pushes.pushes.filter((p) => p.at === now && !p.sent && !p.held)
    .sort((a, b) => (b.type === "reminder") - (a.type === "reminder")); // a reminder is only useful now, so it is never the one folded
  if (early) return { send: fresh, held: [], extra: [], recapDay: null }; // liftoff only: no fold, recap or alert
  const send = [], held = [];
  const room = fresh.length > P.maxPerRun ? P.maxPerRun - 1 : fresh.length;
  fresh.forEach((p, i) => (i < room ? send : held).push(p));
  const extra = [];
  if (held.length) extra.push({ type: "more", level: "normal", title: P.text.moreTitle, body: fill(P.text.moreBody, { n: held.length }), link: "#/updates" });
  const sent = d.pushes.pushes.filter((p) => p.sent);
  const r = recap(sent, now, st.lastRecapDay || null);
  if (r && r.push) extra.push({ type: "recap", ...r.push });
  const a = st.health && st.health.alert;
  if (a && !a.sent && a.at === now) extra.push({ level: "normal", title: P.text.alertTitle, body: fill(P.text.alertBody, { reason: a.reason }), link: "" });
  return { send, held, extra, recapDay: r ? r.day : null };
}

export async function deliver(d, o) {
  const { cfg, env, fetch, now, notes, early = false } = o;
  const P = cfg.checker.pushes;
  if (P.send !== "admin") return { sent: 0 };
  const box = outbox(d, cfg, now, early);
  if (!box.send.length && !box.extra.length) return { sent: 0 };
  const sa = serviceAccount(env.FIREBASE_SERVICE_ACCOUNT);
  if (!sa) { notes.push("pushes: FIREBASE_SERVICE_ACCOUNT missing or unreadable, nothing sent"); return { sent: 0 }; }
  const token = await accessToken(sa, fetch);
  const phones = await tokensFor("admin", sa, token, fetch);
  let sent = 0, gone = 0, failed = 0;
  const all = [...box.send, ...box.extra];
  for (const push of all) {
    let okOnce = false;
    for (const phone of phones) {
      const r = await sendOne(push, phone, sa, token, P.siteUrl, P.icon, fetch);
      if (r === "ok") okOnce = true; else if (r === "gone") gone++; else failed++;
    }
    if (okOnce) sent++;
    const result = { sent: okOnce, sentAt: okOnce ? now : null, note: okOnce ? "sent to admin" : "not delivered" };
    if (box.send.includes(push)) Object.assign(push, result);
    else if (push.type) d.pushes.pushes.push({ eventId: null, status: "done", rev: 0, ...push, at: now, ...result }); // the recap and 'more updates' are logged too
  }
  for (const p of box.held) Object.assign(p, { held: true, note: "folded into a 'more updates' push" });
  if (box.recapDay) d.state.lastRecapDay = box.recapDay;
  const a = d.state.health && d.state.health.alert;
  if (a && !a.sent && phones.length && box.extra.some((x) => x.title === P.text.alertTitle)) a.sent = true;
  notes.push(`pushes: ${sent} of ${all.length} sent to ${phones.length} admin phone(s)` + (gone ? `, ${gone} gone` : "") + (failed ? `, ${failed} failed` : ""));
  return { sent, phones: phones.length, gone, failed };
}

/**
 * Liftoff first (Bernardo, 20 Dec): Launch Library's liftoff push is sent before X and the AI are read, so a slow or
 * hanging X or AI can't hold it up, and saved at once (save), so a run that later fails or hangs never sends it twice.
 * Off switch: checker.json > pushes.earlyLiftoff.
 */
export async function deliverEarly(d, o) {
  const r = await deliver(d, { ...o, early: true });
  if (r.sent) await o.save("checker: liftoff sent");
  return r;
}
