// The checker's data from the data branch (guide section 4): events.json, state.json, flights-auto.json, frames.json (picked video frames).
// Read on open, every refreshMinutes while open, and whenever the app comes back to the front.
// Files are read at the data branch's newest commit (config/app.json > data.headUrl), because the branch URL is cached for 5 minutes.
import { useEffect, useState } from "react";
import app from "../../config/app.json";
import { applyFrames, applyStoryFrames } from "../core/cards.mjs";
import { latestSha } from "./head.mjs";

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
    let alive = true, shown = null;
    const load = async () => {
      const sha = await latestSha(app.data.headUrl);
      if (sha && sha === shown) return;
      const d = await loadAll(sha);
      if (alive && d) { shown = sha; setData(d); }
    };
    load();
    const id = setInterval(load, app.data.refreshMinutes * 60000);
    const back = () => { if (document.visibilityState === "visible") load(); };
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => { alive = false; clearInterval(id); window.removeEventListener("focus", back); document.removeEventListener("visibilitychange", back); };
  }, []);
  return data;
}
