// The data branch's newest commit (config/app.json > data.headUrl). The app reads the data files at that commit,
// because the branch URL on raw.githubusercontent.com is cached for 5 minutes whatever the query string.
// GitHub answers 60 of these an hour per internet connection, shared by every phone and laptop on it.
const memo = { etag: null, sha: null };
const KEEP = 10, SLOWEST = 5 * 60000; // checks kept back for alerts and for opening the app; the longest wait between checks

const spent = (h, now) => h.left != null && h.reset * 1000 > now;

/** Newest commit sha (from memory on a 304); null if GitHub does not answer or the hour's checks are used up, so the caller falls back to the branch URL. */
export async function latestSha(url, fetchFn = fetch, h = memo, now = Date.now()) {
  if (spent(h, now) && h.left <= 0) return null;
  try {
    const headers = { Accept: "application/vnd.github.sha" };
    if (h.etag && h.sha) headers["If-None-Match"] = h.etag;
    const r = await fetchFn(url, { cache: "no-store", headers });
    const left = r.headers && r.headers.get("X-RateLimit-Remaining"), reset = r.headers && r.headers.get("X-RateLimit-Reset");
    if (left != null && reset != null) { h.left = Number(left); h.reset = Number(reset); }
    if (r.status === 304) return h.sha;
    if (!r.ok) return null;
    const sha = (await r.text()).trim();
    if (!/^[0-9a-f]{40}$/.test(sha)) return null;
    h.etag = r.headers.get("ETag"); h.sha = sha;
    return sha;
  } catch { return null; }
}

/** How long to wait before the next check: normally `normal` ms, longer when what is left of the hour's checks would run out. */
export function nextPollMs(h = memo, normal, now = Date.now()) {
  if (!spent(h, now)) return normal;
  const free = h.left - KEEP;
  return Math.min(SLOWEST, Math.max(normal, free > 0 ? (h.reset * 1000 - now) / free : SLOWEST));
}

/** One refresh: sha() -> the newest commit or null, read(sha) -> its files or null, show(data). Never shows older news than is on screen. */
export function makeLoader({ sha, read, show }) {
  let asked = 0, shownAt = 0, shown = null, stamp = null;
  return async () => {
    const mine = ++asked, at = await sha();
    if (at && at === shown) return;
    const d = await read(at);
    if (!d || mine < shownAt) return;
    const s = (d.state && d.state.lastRunAt) || null;
    if (!at && stamp && s && s < stamp) return; // the branch files can be a few minutes older than the commit already shown
    shownAt = mine; shown = at; stamp = s;
    show(d);
  };
}
