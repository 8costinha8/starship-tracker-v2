// One test push to admin phones (Bernardo), from the "Test push" workflow. Same path as live pushes; writes no data.
import { pathToFileURL } from "node:url";
import { loadConfig } from "../core/load-config.node.mjs";
import { serviceAccount, accessToken, tokensFor, sendOne } from "./firebase.mjs";

export async function testPush({ cfg, env, fetch }) {
  const P = cfg.checker.pushes, T = P.text;
  const sa = serviceAccount(env.FIREBASE_SERVICE_ACCOUNT);
  if (!sa) return { ok: false, note: "FIREBASE_SERVICE_ACCOUNT missing or unreadable" };
  const token = await accessToken(sa, fetch);
  const phones = await tokensFor("admin", sa, token, fetch);
  const push = { title: T.testTitle, body: T.testBody, link: T.testLink };
  const results = [];
  for (const phone of phones) results.push(await sendOne(push, phone, sa, token, P.siteUrl, P.icon, fetch));
  const sent = results.filter((r) => r === "ok").length;
  return { ok: sent > 0, note: `test push: ${sent} of ${phones.length} admin phone(s)` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = await testPush({ cfg: loadConfig(), env: process.env, fetch });
  console.log(r.note);
  if (!r.ok) process.exit(1);
}
