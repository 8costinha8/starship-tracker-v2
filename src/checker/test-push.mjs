// One test push to admin phones (Bernardo), from the "Test push" workflow. Same path as live pushes; writes no data.
import { pathToFileURL } from "node:url";
import { loadConfig } from "../core/load-config.node.mjs";
import { autoFlown } from "../core/autolog.mjs";
import { loadData } from "./store.mjs";
import { lastFlownFlight } from "./run.mjs";
import { serviceAccount, accessToken, tokensFor, sendOne } from "./firebase.mjs";

export async function testPush({ cfg, env, fetch, flight }) {
  const P = cfg.checker.pushes, T = P.text;
  const sa = serviceAccount(env.FIREBASE_SERVICE_ACCOUNT);
  if (!sa) return { ok: false, note: "FIREBASE_SERVICE_ACCOUNT missing or unreadable" };
  const token = await accessToken(sa, fetch);
  const phones = await tokensFor("admin", sa, token, fetch);
  const fill = (t) => t.replaceAll("{flight}", String(flight)); // the next flight to launch, so the text never goes stale
  const push = { title: fill(T.testTitle), body: fill(T.testBody), link: fill(T.testLink) };
  const results = [];
  for (const phone of phones) results.push(await sendOne(push, phone, sa, token, P.siteUrl, P.icon, fetch));
  const sent = results.filter((r) => r === "ok").length;
  return { ok: sent > 0, note: `test push: ${sent} of ${phones.length} admin phone(s)` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cfg = loadConfig();
  // Same rule as the checker: the flight after the last one flown or auto-logged (data branch when checked out).
  const d = process.env.DATA_DIR ? loadData(process.env.DATA_DIR) : null;
  const flight = Math.max(lastFlownFlight(), d ? autoFlown(d.flightsAuto.flights, cfg) : 0) + 1;
  const r = await testPush({ cfg, env: process.env, fetch, flight });
  console.log(r.note);
  if (!r.ok) process.exit(1);
}
