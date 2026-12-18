// Firebase without the SDK: a service-account token (signed here with node:crypto), the admin
// subscribers from Firestore, and one FCM HTTP v1 message per phone. The key never leaves memory.
import { createSign } from "node:crypto";

const SCOPES = "https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/datastore";
const b64 = (s) => Buffer.from(s).toString("base64url");

/** Reads FIREBASE_SERVICE_ACCOUNT (the JSON file's contents). Returns null when unset or unreadable. */
export function serviceAccount(raw) {
  if (!raw) return null;
  try {
    const sa = JSON.parse(raw);
    return sa.client_email && sa.private_key && sa.project_id ? sa : null;
  } catch { return null; }
}

export async function accessToken(sa, fetch, now = Date.now()) {
  const iat = Math.floor(now / 1000);
  const head = b64(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64(JSON.stringify({ iss: sa.client_email, scope: SCOPES, aud: "https://oauth2.googleapis.com/token", iat, exp: iat + 3600 }));
  const sig = createSign("RSA-SHA256").update(head + "." + claim).sign(sa.private_key, "base64url");
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=" + head + "." + claim + "." + sig,
  });
  if (!r.ok) throw new Error("Firebase sign-in failed: HTTP " + r.status);
  return (await r.json()).access_token;
}

/** Tokens of subscribers with the given role (Phase 5: "admin" only). */
export async function tokensFor(role, sa, token, fetch) {
  const url = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents:runQuery`;
  const r = await fetch(url, {
    method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "subscribers" }], where: { fieldFilter: { field: { fieldPath: "role" }, op: "EQUAL", value: { stringValue: role } } } } }),
  });
  if (!r.ok) throw new Error("Firestore read failed: HTTP " + r.status);
  const rows = await r.json();
  return rows.filter((x) => x.document).map((x) => x.document.name.split("/").pop());
}

/** One message to one phone. Returns "ok", "gone" (the phone unsubscribed) or "error". */
export async function sendOne(push, phone, sa, token, siteUrl, icon, fetch) {
  const link = siteUrl + (push.link || "");
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: JSON.stringify({ message: { token: phone, webpush: { notification: { title: push.title, body: push.body, icon: siteUrl + icon }, fcm_options: { link } }, data: { link } } }),
  });
  if (r.ok) return "ok";
  return r.status === 404 || r.status === 410 ? "gone" : "error";
}
