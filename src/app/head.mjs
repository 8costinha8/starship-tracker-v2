// The data branch's newest commit (config/app.json > data.headUrl). The app reads the data files at that commit,
// because the branch URL on raw.githubusercontent.com is cached for 5 minutes whatever the query string.
const memo = { etag: null, sha: null };

/** Newest commit sha; a 304 (free, no rate limit) when unchanged; null if GitHub does not answer, so the caller falls back to the branch URL. */
export async function latestSha(url, fetchFn = fetch, h = memo) {
  try {
    const headers = { Accept: "application/vnd.github.sha" };
    if (h.etag && h.sha) headers["If-None-Match"] = h.etag;
    const r = await fetchFn(url, { cache: "no-store", headers });
    if (r.status === 304) return h.sha;
    if (!r.ok) return null;
    const sha = (await r.text()).trim();
    if (!/^[0-9a-f]{40}$/.test(sha)) return null;
    h.etag = r.headers.get("ETag"); h.sha = sha;
    return sha;
  } catch { return null; }
}
