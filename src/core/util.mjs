// Small shared helpers. Pure functions only: no network, no files, no clock (callers pass `now`).

const HOUR = 3600e3;
export const hoursBetween = (a, b) => (Date.parse(b) - Date.parse(a)) / HOUR;

/** Vehicle ids: "Booster 23" / "B-23" / "b23" -> "B23"; "Ship 43" -> "S43"; test articles keep ".1".
 * "Ship 43-2" (the trackers' name after its first flight) is still Ship 43: one vehicle, one id. */
export function normaliseVehicle(raw) {
  if (!raw) return null;
  const m = String(raw).trim().match(/^(b|booster|s|ship)\s*-?\s*(\d{1,3})([-.]\d)?$/i);
  if (!m) return null;
  return (m[1][0].toUpperCase()) + m[2] + (m[3] && m[3][0] === "." ? m[3] : "");
}
/** The post wrote a flight count after the number ("Booster 23-2"): this vehicle has flown. */
export const saysReflown = (raw) => /\d-\d$/.test(String(raw || "").trim());
export const vehicleKind = (id) => (!id ? null : id[0] === "B" ? "booster" : id[0] === "S" ? "ship" : null);
export const isTestArticle = (id) => /\.\d$/.test(id || "");
export function vehicleName(id) {
  if (!id) return "";
  const kind = vehicleKind(id);
  const num = id.slice(1);
  return `${kind === "booster" ? "Booster" : "Ship"} ${num}`;
}

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
export const numberWord = (n) => (Number.isInteger(n) && n >= 0 && n <= 10 ? NUMBER_WORDS[n] : String(n));
export function ordinal(n) {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** Fill {tokens}. Missing tokens are an error in tests (returns the token in braces so it is easy to spot). */
export const fill = (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : `{${k}}`));

// ---------- Europe/London time (DST-aware, no libraries) ----------
const LONDON = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
export function londonParts(iso) {
  const p = Object.fromEntries(LONDON.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute };
}
/** The UTC instant of a London wall-clock time (handles BST/GMT). */
export function londonToUtc(y, mo, d, h, mi) {
  let guess = Date.UTC(y, mo - 1, d, h, mi);
  for (let i = 0; i < 2; i++) {
    const p = londonParts(new Date(guess).toISOString());
    const diff = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi) - Date.UTC(y, mo - 1, d, h, mi);
    guess -= diff;
  }
  return new Date(guess).toISOString();
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const shortDate = (iso) => { const p = londonParts(iso); return `${p.d} ${MONTHS[p.mo - 1]}`; };
export const monthName = (iso) => MONTHS_LONG[new Date(iso).getUTCMonth()];
/** A history row's day: '11 Dec', or just 'Jan' when the post named only the month (it never becomes the 1st). */
export const dayLabel = (iso, prec) => (prec === "month" ? MONTHS[new Date(iso).getUTCMonth()] : shortDate(iso));
/** When a plan's time is up: its own time, or the end of the month when only the month is known. */
export function planEnds(e) {
  if (e.atPrecision !== "month") return e.at;
  const d = new Date(e.at);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString();
}
/** 'today' / 'tonight' / 'tomorrow' / 'on 11 Dec' relative to now, in London time; 'in January' when only the month is known. */
export function relativeWhen(iso, now, prec = null) {
  if (prec === "month") return `in ${monthName(iso)}`;
  const a = londonParts(iso), n = londonParts(now);
  const dayA = Date.UTC(a.y, a.mo - 1, a.d), dayN = Date.UTC(n.y, n.mo - 1, n.d);
  const days = Math.round((dayA - dayN) / 864e5);
  if (days === 0) return a.h >= 18 ? "tonight" : "today";
  if (days === 1) return "tomorrow";
  return `on ${shortDate(iso)}`;
}
export const byTimeDesc = (a, b) => Date.parse(b.at) - Date.parse(a.at);
export const byTimeAsc = (a, b) => Date.parse(a.at) - Date.parse(b.at);
