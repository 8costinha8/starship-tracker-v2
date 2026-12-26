// Facts read straight from a post's words by fixed rules (no AI): launch days and road-closure notices.
// Patterns live in config/words.json > readers. Pure: text + the post time in, facts out.

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const monthOf = (s) => MONTHS.indexOf(String(s).slice(0, 3).toLowerCase());
const pad = (n) => String(n).padStart(2, "0");

/** The year of a day named without one (words.json > readers.yearTurn): the post's own, unless its month is so far behind the post's
 *  that it is next year's ('January 4' in December) or so far ahead that it is last year's ('Dec 30' in January). */
function yearFor(month, postedAt, cfg) {
  const p = new Date(postedAt), ahead = month - p.getUTCMonth(), Y = cfg.words.readers.yearTurn;
  return p.getUTCFullYear() + (ahead < -Y.nextYearOverMonthsBehind ? 1 : ahead > Y.lastYearOverMonthsAhead ? -1 : 0);
}

/** A launch day that was already over when the post went up (the day before still counts: it lasts longer in Texas than in UTC). */
export const dayGone = (net, postedAt) => Date.parse(net) < Date.parse(new Date(postedAt).toISOString().slice(0, 10)) - 86400000;

/** Sentences with their start offsets (a day is judged within its own sentence). */
export function sentences(text) {
  const out = []; const re = /(?:[^.!?\n]|[.!?](?=[^\s.!?]))+[.!?]*/g; let m; // "NG-4.1" or "v3.1" does not end a sentence
  while ((m = re.exec(text))) out.push({ s: m[0], i: m.index });
  return out;
}

/**
 * The launch day a post names: { net: 'YYYY-MM-DD', flight: n|null, via: 'context'|'notice' } or null (notice = a NOTAM start date).
 * A day counts when a launch word (readers.launchDate.context) or a notice word (noticeContext) comes up to contextChars
 * before it in the same sentence, it was not over when the post went up, and the sentence has no notIn word (road and beach closures list dates too) and names no
 * other rocket (otherRockets: "New Glenn ... delayed to NET February 10") unless it also names Starship or a flight number.
 */
export function launchDayOf(text, postedAt, cfg) {
  const R = cfg.words.readers.launchDate, t = String(text || "");
  const ctx = new RegExp(R.context, "i"), notice = new RegExp(R.noticeContext, "i"), notIn = new RegExp(R.notIn, "i");
  const flightRe = new RegExp(R.flight, "i"), other = R.otherRockets ? new RegExp(R.otherRockets, "i") : null;
  const dayRe = new RegExp("\\b" + MONTH + "\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b|\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+" + MONTH + "\\b", "gi");
  for (const { s } of sentences(t)) {
    if (notIn.test(s)) continue;
    if (other && other.test(s) && !flightRe.test(s) && !/\bstarship\b/i.test(s)) continue; // a day said about another rocket
    dayRe.lastIndex = 0; let m;
    while ((m = dayRe.exec(s))) {
      const month = monthOf(m[1] || m[4]), day = Number(m[2] || m[3]);
      if (month < 0 || day < 1 || day > 31) continue;
      const before = s.slice(Math.max(0, m.index - R.contextChars), m.index);
      const via = ctx.test(before) ? "context" : notice.test(before) ? "notice" : null;
      if (!via) continue;
      const net = yearFor(month, postedAt, cfg) + "-" + pad(month + 1) + "-" + pad(day);
      if (dayGone(net, postedAt)) continue; // 'slipped from December 28 to January 10'
      const fm = s.match(flightRe) || t.match(flightRe);
      return { net, flight: fm ? Number(fm[1]) : null, via };
    }
  }
  return null;
}

/**
 * One post's AI drafts, with the launch day read by rule: an AI launch_date draft gets the day the post names; a post that
 * names a day but got no launch_date draft gets one. The flight comes from the post, else from the post's other drafts,
 * else it is the next flight (a post about launch timing with no flight number is about the next one).
 */
export function addLaunchDates(post, drafts, cfg, nextFlight = null) {
  const found = launchDayOf(post.text, post.createdAt, cfg);
  if (!found) return drafts;
  const flight = found.flight ?? (drafts.find((d) => d.flight != null) || {}).flight ?? nextFlight;
  if (flight == null) return drafts;
  const netAt = launchTimeOf(post.text, found.net, cfg);
  if (drafts.some((d) => d.type === "launch_date")) return drafts.map((d) => (d.type === "launch_date" ? { ...d, net: found.net, flight: d.flight ?? flight, netAt } : d));
  return [...drafts, { post: post.id, photoOfThis: false, vehicle: null, vehicleKind: null, type: "launch_date", status: "planned", place: null, from: null, at: post.createdAt, atPrecision: "day", flight, net: found.net, netAt, official: false, recap: null }];
}

/** The launch time a post gives for that day ('01:00 UTC', '7:00 PM CT'): one distinct time with a zone, else null. */
function launchTimeOf(text, net, cfg) {
  const R = cfg.words.readers, t = String(text || ""), y = +net.slice(0, 4), mo = +net.slice(5, 7) - 1, day = +net.slice(8, 10);
  const out = new Set(), rx = /\b(\d{1,2}):(\d{2})\s*(AM|PM)?\s*(UTC|GMT|CT|CST|CDT)\b/gi;
  let m;
  while ((m = rx.exec(t))) {
    const h = (+m[1] % (m[3] ? 12 : 24)) + (m[3] && m[3].toUpperCase() === "PM" ? 12 : 0), z = m[4].toUpperCase() === "GMT" ? "UTC" : m[4].toUpperCase();
    out.add(toUtc(y, mo, day, h, +m[2], z, R));
  }
  return out.size === 1 ? [...out][0] : null;
}

/**
 * A structured 'New NOTAM' notice (readers.notam) that got no airspace_notice draft gets one: the next flight, its window start,
 * forStep launch when it names a downrange area. Anything else is left to the AI.
 */
export function addNotices(post, drafts, cfg, nextFlight = null) {
  const R = cfg.words.readers.notam, t = String(post.text || "");
  if (!new RegExp(R.pattern, "i").test(t) || drafts.some((d) => d.type === "airspace_notice") || nextFlight == null) return drafts;
  const m = t.match(/([A-Z][a-z]{2})\s+(\d{1,2}),\s*(\d{1,2}):(\d{2})\s*(CT|CST|CDT|UTC)\b/);
  const mo = m ? monthOf(m[1]) : -1;
  const windowStart = m && mo >= 0 ? toUtc(yearFor(mo, post.createdAt, cfg), mo, +m[2], +m[3], +m[4], m[5], cfg.words.readers) : null;
  const launch = R.launchAreas.some((a) => t.toLowerCase().includes(a.toLowerCase()));
  return [...drafts, { post: post.id, photoOfThis: false, vehicle: null, vehicleKind: null, type: "airspace_notice", status: "planned", place: null, from: null, at: post.createdAt, atPrecision: "minute", flight: nextFlight, forStep: launch ? "launch" : null, windowStart, recap: null }];
}

/** The start of the window a lifted airspace notice was for (readers.notam.wasWindow); null when none or several are named. */
export function liftedWindow(text, postedAt, cfg) {
  const rx = new RegExp(cfg.words.readers.notam.wasWindow, "g"), out = new Set();
  let m;
  while ((m = rx.exec(String(text || "")))) { const mo = monthOf(m[1]); if (mo >= 0) out.add(toUtc(yearFor(mo, postedAt, cfg), mo, +m[2], +m[3], +m[4], m[5], cfg.words.readers)); }
  return out.size === 1 ? [...out][0] : null;
}

/** Hours a wall clock in an IANA zone is ahead of UTC at that moment. */
function zoneOffset(ms, timeZone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(ms)).map((x) => [x.type, Number(x.value)]));
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - ms) / 3600000);
}

/** UTC ISO for a wall time in a named zone. 'CT' and 'ET' follow the real clock changes (localTime.zoneNames); CST, CDT... are fixed (closure.zones). R = words.json > readers. */
export function toUtc(y, month, day, h, mi, zone, R) {
  const wall = Date.UTC(y, month, day, h, mi), name = R.localTime.zoneNames[zone];
  // the clock's offset at that moment: first taken as if in winter time, then checked at the time that gives
  const off = name ? zoneOffset(wall - zoneOffset(wall + 6 * 3600000, name) * 3600000, name) : R.closure.zones[zone] ?? 0;
  return new Date(wall - off * 3600000).toISOString();
}

/**
 * A road or beach closure notice: { status?, windowStart? }. Status: the first readers.closure.status pattern that matches.
 * Window: the notice's own start time (its UTC line, a 'Dec 12, 11:59 PM -> ... CT' line, or 'December 6th 2026 21:30 -> ... CST').
 * An old window ('Was: ...') is used only when no current one is given; several different windows -> none (a digest).
 */
export function closureFacts(text, postedAt, cfg) {
  const R = cfg.words.readers.closure, t = String(text || ""), out = {};
  const st = R.status.find((x) => new RegExp(x.pattern, "i").test(t));
  if (st) out.status = st.status;
  const wins = [];
  const add = (iso, at) => wins.push({ iso, was: /Was:\s*$/i.test(t.slice(Math.max(0, at - 6), at)) });
  let m;
  const utc = /🌐\s*([A-Z][a-z]{2})\s+(\d{1,2}),\s*(\d{1,2}):(\d{2})\s*→/g;
  while ((m = utc.exec(t))) { const mo = monthOf(m[1]); add(toUtc(yearFor(mo, postedAt, cfg), mo, +m[2], +m[3], +m[4], "UTC", cfg.words.readers), m.index); }
  const ampm = /([A-Z][a-z]{2})\s+(\d{1,2}),\s*(\d{1,2}):(\d{2})\s*(AM|PM)\s*→[^🌐\n]*?\b(CT|CST|CDT)\b/g;
  while ((m = ampm.exec(t))) { const mo = monthOf(m[1]), h = (+m[3] % 12) + (m[5] === "PM" ? 12 : 0); add(toUtc(yearFor(mo, postedAt, cfg), mo, +m[2], h, +m[4], m[6], cfg.words.readers), m.index); }
  const long = new RegExp(MONTH + "\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s+(\\d{4})\\s+(\\d{1,2}):(\\d{2})\\s*→[^\\n]*?\\b(CT|CST|CDT|UTC)\\b", "gi");
  while ((m = long.exec(t))) { const mo = monthOf(m[1]); add(toUtc(+m[3], mo, +m[2], +m[4], +m[5], m[6].toUpperCase(), cfg.words.readers), m.index); }
  const current = wins.filter((w) => !w.was), use = current.length ? current : wins;
  const distinct = [...new Set(use.map((w) => w.iso))];
  if (distinct.length === 1) out.windowStart = distinct[0];
  return out;
}

/**
 * readers.arrival: a plain arrival post the AI read no move from still becomes a finished move. Vehicle: the named one
 * ('Booster 24'), else its kind ('Super Heavy' -> booster). Place: the longest places.json alias in the words after 'arrived at'.
 */
export function addArrivals(post, drafts, cfg) {
  const R = cfg.words.readers.arrival, t = String(post.text || "");
  const m = new RegExp(R.pattern, "i").exec(t);
  if (!m || drafts.some((d) => d.type === "move")) return drafts;
  const after = t.slice(m.index + m[0].length, m.index + m[0].length + R.placeChars).toLowerCase();
  let place = null, len = 0;
  for (const p of Object.values(cfg.places)) for (const a of p.aliases || []) {
    if (a.length > len && new RegExp("(^|[^a-z0-9])" + a.replace(/[.*+?^$()|[\]\\]/g, "\\$&") + "($|[^a-z0-9])").test(after)) { place = p.id; len = a.length; }
  }
  if (!place) return drafts;
  const before = t.slice(0, m.index);
  let vehicle = null, vehicleKind = null;
  for (const v of R.vehicles) {
    const x = new RegExp(v.pattern, "i").exec(before);
    if (!x) continue;
    if (v.prefix) { vehicle = v.prefix + x[1]; vehicleKind = v.prefix === "B" ? "booster" : "ship"; } else vehicleKind = v.kind;
    break;
  }
  if (!vehicle && !vehicleKind) return drafts;
  return [...drafts, { post: post.id, photoOfThis: false, vehicle, vehicleKind, type: "move", status: "done", place, from: null, at: post.createdAt, atPrecision: "minute", flight: null, recap: null }];
}

/** readers.sections: 'Ship 44's A2:4 section rolled into MB2' -> a finished move there for Ship 44 (a location fact only). */
export function addSections(post, drafts, cfg) {
  const R = cfg.words.readers.sections, t = String(post.text || "");
  const out = [...drafts], rx = new RegExp(R.pattern, "gi");
  let m;
  while ((m = rx.exec(t))) {
    const vehicle = (m[1].toLowerCase() === "ship" ? "S" : "B") + m[2];
    const after = t.slice(m.index + m[0].length, m.index + m[0].length + R.placeChars).toLowerCase();
    let place = null, len = 0;
    for (const p of Object.values(cfg.places)) for (const a of p.aliases || []) {
      if (a.length > len && new RegExp("^\\W*" + a.replace(/[.*+?^$()|[\]\\]/g, "\\$&") + "($|[^a-z0-9])").test(after)) { place = p.id; len = a.length; }
    }
    if (!place || out.some((d) => d.vehicle === vehicle && d.type === "move")) continue;
    out.push({ post: post.id, photoOfThis: false, vehicle, vehicleKind: vehicle[0] === "B" ? "booster" : "ship", type: "move", status: "done", place, from: null, at: post.createdAt, atPrecision: "day", flight: null, recap: null, locationOnly: true });
  }
  return out;
}

/** pad_work task 'other' -> the task the post's own words name (pad_work.taskPatterns, first match wins).
 * Only the post's own words count, not a post it quotes. pad_work.wordsWin patterns beat the AI's pick.
 * A task in pad_work.wordsRequired stands only when the post's words match its pattern, whoever picked it. */
export function padTaskOf(text, task, cfg) {
  const P = cfg.eventTypes.pad_work.taskPatterns || {}, strict = cfg.eventTypes.pad_work.wordsRequired || [];
  const own = String(text || "").split(/\n\s*@\w+: /)[0], says = (id) => new RegExp(P[id], "i").test(own);
  const sure = (cfg.eventTypes.pad_work.wordsWin || []).find(says);
  if (sure) return sure;
  if (task && task !== "other" && !(strict.includes(task) && !says(task))) return task;
  for (const id of Object.keys(P)) if (id !== "_about" && says(id)) return id;
  return "other";
}
/** A post's pad_work drafts take the task its words name when the AI left 'other'. */
export function addPadTasks(post, drafts, cfg) {
  return drafts.map((d) => (d.type === "pad_work" ? { ...d, task: padTaskOf(post.text, d.task, cfg) } : d));
}

const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
/** words.json readers.launchDate.namedDay: the post names that calendar day (day next to its month, ordinal day, or numeric date). */
export function namesDay(text, net, postedAt, cfg) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(net || ""))) return false;
  const t = String(text || "").toLowerCase(), mo = Number(net.slice(5, 7)), day = Number(net.slice(8, 10));
  const name = MONTH_NAMES[mo - 1], mon = "(?:" + name.slice(0, 3) + "(?:" + name.slice(3) + ")?\\.?)";
  const ord = "(?:st|nd|rd|th)?";
  const pats = [mon + "\\s+" + day + ord + "\\b", "\\b" + day + ord + "\\s+(?:of\\s+)?" + mon, "\\b" + mo + "[/.]" + day + "\\b", "\\b" + day + "[/.]" + mo + "\\b"];
  if (pats.some((p) => new RegExp(p, "i").test(t))) return true;
  // an ordinal day alone ('the 16th') names the day when its month is the post's month or the next
  const pm = new Date(postedAt || Date.now()).getUTCMonth() + 1;
  return new RegExp("\\b" + day + "(?:st|nd|rd|th)\\b", "i").test(t) && (mo === pm || mo === pm % 12 + 1);
}
/** Drops launch_date drafts whose day the post never names (e.g. 'mid-December' read as the 15th). */
export function keepNamedDays(post, drafts, cfg) {
  return drafts.filter((d) => d.type !== "launch_date" || !d.net || namesDay(post.text, d.net, post.createdAt, cfg));
}

/** 'A static fire in January' is that month, not the 1st: a plan the AI put on the 1st of a month the post names without that day. */
export function fixMonthOnly(post, drafts, cfg) {
  return drafts.map((d) => {
    if (d.status !== "planned" || !["day", "hour", "minute"].includes(d.atPrecision) || !/^\d{4}-\d{2}-01(?:T00:00|$)/.test(String(d.at || ""))) return d;
    const text = String(post.text || ""), net = d.at.slice(0, 10), name = MONTH_NAMES[Number(net.slice(5, 7)) - 1];
    if (!new RegExp("\\b" + name + "\\b", "i").test(text) || namesDay(text, net, post.createdAt, cfg) || new RegExp(cfg.words.readers.firstOfMonth, "i").test(text)) return d;
    return { ...d, atPrecision: "month" };
  });
}

/** What a post's words say about the ship's deorbit burn: "done", "ahead" (still to come, held or delayed) or null (words.json > readers.deorbitBurn). */
export function burnReported(text, cfg) {
  const R = cfg.words.readers.deorbitBurn, t = String(text || "");
  if (new RegExp(R.ahead, "i").test(t)) return "ahead";
  return new RegExp(R.done, "i").test(t) ? "done" : null;
}
