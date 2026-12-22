// The checker's data from the data branch (guide section 4): events.json, state.json, flights-auto.json, frames.json (picked video frames).
// Read on open, every refreshMinutes while on screen, when the app comes back to the front, and when an alert arrives.
// Files are read at the data branch's newest commit (config/app.json > data.headUrl), because the branch URL is cached for 5 minutes.
import { useEffect, useState } from "react";
import app from "../../config/app.json";
import { applyFrames, applyStoryFrames } from "../core/cards.mjs";
import { latestSha, makeLoader, nextPollMs } from "./head.mjs";

const FILES = ["events.json", "state.json", "flights-auto.json", "frames.json"];
async function loadAll(sha) {
  const base = sha ? app.data.pinnedBase.replace("{sha}", sha) : app.data.base;
  const bust = sha ? "" : "?t=" + Date.now();
  const [ev, st, fa, fr] = await Promise.all(FILES.map((f) => fetch(base + f + bust, { cache: sha ? "default" : "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)));
  if (!ev) return null;
  return { events: applyFrames(ev.events || [], fr, app.data.base), state: st || {}, flightsAuto: (fa && fa.flights) || [], stories: applyStoryFrames((fa && fa.stories) || {}, fr, app.data.base), loadedAt: new Date().toISOString(), sha };
}

/** null until the first answer arrives; a failed refresh keeps the last good data. */
export function useLiveData() {
  const [data, setData] = useState(null);
  useEffect(() => {
    let alive = true, timer = null;
    const refresh = makeLoader({ sha: () => latestSha(app.data.headUrl), read: loadAll, show: (d) => { if (alive) setData(d); } });
    const load = async () => {
      clearTimeout(timer);
      await refresh();
      clearTimeout(timer);
      if (alive) timer = setTimeout(tick, nextPollMs(undefined, app.data.refreshMinutes * 60000));
    };
    const tick = () => { if (document.visibilityState === "visible") load(); }; // in the background it waits for back()
    const back = () => { if (document.visibilityState === "visible") load(); };
    load();
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    const worker = navigator.serviceWorker; // an alert that arrives while the app is open comes here: read its news at once
    if (worker) worker.addEventListener("message", load);
    return () => { alive = false; clearTimeout(timer); window.removeEventListener("focus", back); document.removeEventListener("visibilitychange", back); if (worker) worker.removeEventListener("message", load); };
  }, []);
  return data;
}
