// The Watch live badge's streams: the flight's Launch Library record (vid_urls), read from the phone only while the badge is red,
// at most every dates.watch.streams.refreshMinutes (the free tier allows 15 calls an hour per phone). The last answer is kept in
// localStorage, so reopening the app does not spend a call and a failed call keeps the last list (never blank known information).
import { useState, useEffect } from "react";
import steps from "../../config/steps.json";
import sources from "../../config/sources.json";

const S = steps.dates.watch.streams, KEY = "watchStreams";
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode */ } };

/** { vids, webcastLive } for Launch Library launch id, refreshed while on is true; null before the first answer. */
export function useStreams(id, on) {
  const [got, setGot] = useState(() => { const c = read(); return c && c.id === id ? c : null; });
  useEffect(() => {
    if (!id || !on) return undefined;
    let stop = false;
    const tick = async () => {
      const c = read();
      if (c && c.id === id && Date.now() - c.at < S.refreshMinutes * 60000) { if (!stop) setGot(c); return; }
      try {
        const r = await fetch(sources.apis.launchLibrary.detailUrl.replace("{id}", id), { cache: "no-store" });
        if (!r.ok) return;
        const j = await r.json();
        const v = { id, at: Date.now(), vids: j.vid_urls || [], webcastLive: Boolean(j.webcast_live) };
        write(v); if (!stop) setGot(v);
      } catch { /* keep the last list */ }
    };
    tick();
    const t = setInterval(tick, 60000);
    const vis = () => { if (document.visibilityState === "visible") tick(); };
    document.addEventListener("visibilitychange", vis);
    return () => { stop = true; clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [id, on]);
  return got;
}
