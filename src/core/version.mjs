// Vehicle version (V1, V2, V3...) for a flight (Bernardo, 19 Dec 2026): config/cards.json > versions.
// Order: Launch Library's variant for that flight, else the first-number table by booster/ship number, else none (never a guess).
const conf = (cfg) => cfg.cards.versions;
const num = (id) => { const m = String(id || "").match(/^([BS])(\d+)/); return m ? { kind: m[1], n: Number(m[2]) } : null; };

/** Launch Library's variant ("V3") when it is a version; "N/A" or empty gives null. */
export function llVersion(variant, cfg) {
  const v = String(variant || "").trim().toUpperCase();
  return new RegExp(conf(cfg).llPattern).test(v) ? v : null;
}

/** The version a vehicle number belongs to in the table (reflights such as B14-2 keep their version). */
export function tableVersion(id, cfg) {
  const p = num(id);
  if (!p) return null;
  const key = p.kind === "B" ? "booster" : "ship";
  const rows = conf(cfg).table.filter((r) => r[key] != null && p.n >= r[key]).sort((a, b) => b[key] - a[key]);
  return rows.length ? rows[0].version : null;
}

/** A flight's version: ll = its Launch Library entry ({ version }), vehicles = its vehicle ids. */
export function flightVersion(ll, vehicles, cfg) {
  if (!conf(cfg).enabled) return null;
  if (ll && ll.version) return ll.version;
  const found = [...new Set((vehicles || []).map((id) => tableVersion(id, cfg)).filter(Boolean))];
  return found.length === 1 ? found[0] : null;
}

/** True when a version is newer than every row in the table, so Bernardo is told once. */
export function isNewVersion(version, cfg) {
  return Boolean(version) && !conf(cfg).table.some((r) => r.version === version);
}
