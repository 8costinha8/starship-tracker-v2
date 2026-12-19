// The checker's data from the data branch (guide section 4): events.json, state.json, flights-auto.json, frames.json (picked video frames).
// Read on open, every refreshMinutes while open, and whenever the app comes back to the front.
import { useEffect, useState } from "react";
import app from "../../config/app.json";
import { applyFrames, applyStoryFrames } from "../core/cards.mjs";

const FILES = ["events.json", "state.json", "flights-auto.json", "frames.json"];

async function loadAll() {
  const [ev, st, fa, fr] = await Promise.all(FILES.map((f) => fetch(app.data.base + f + "?t=" + Date.now(), { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)));
  if (!ev) return null;
  return { events: applyFrames(ev.events || [], fr, app.data.base), state: st || {}, flightsAuto: (fa && fa.flights) || [], stories: applyStoryFrames((fa && fa.stories) || {}, fr, app.data.base), loadedAt: new Date().toISOString() };
}

/** null until the first answer arrives; a failed refresh keeps the last good data. */
export function useLiveData() {
  const [data, setData] = useState(null);
  useEffect(() => {
    let alive = true;
    const load = () => loadAll().then((d) => { if (alive && d) setData(d); });
    load();
    const id = setInterval(load, app.data.refreshMinutes * 60000);
    const back = () => { if (document.visibilityState === "visible") load(); };
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => { alive = false; clearInterval(id); window.removeEventListener("focus", back); document.removeEventListener("visibilitychange", back); };
  }, []);
  return data;
}
