import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import PhoneHeader, { ABOUT_ICON, FEED_ICON } from "./Header.jsx";
import UpcomingCard from "./UpcomingCard.jsx";
import FlightCard from "./FlightCard.jsx";
import Connector from "./Connector.jsx";
import RoadPage from "./RoadPage.jsx";
import About from "./About.jsx";
import Lightbox from "./Lightbox.jsx";
import { flights as written } from "./flights.js";
import { useLiveData } from "./data.js";
import { liveModel, upcomingInfo } from "./live.js";
import { parseRoute } from "./route.js";
import { daysBetween, daysLabel } from "./format.js";
import { motion, reduceMotion } from "./theme.js";
import { storySlots } from "../core/story.mjs";
import { logFlights, upcomingFacts } from "../core/autolog.mjs";
import { flightVersion } from "../core/version.mjs";
import { shownRoad } from "../core/overview.mjs";
import { cfg } from "./cfg.js";

// The upcoming flight's version: Launch Library, else its vehicle numbers (config/cards.json > versions)
const upcomingVersion = (live, n) => (live && live.flight === n ? flightVersion(live.ll2, live.vehicles.filter((v) => !v.removed).map((v) => v.id), cfg) : null);

const WIDE = "(min-width: 900px)";
const { commitDistance: SWIPE_DIST, flickPxPerMs: SWIPE_FLICK, pageSlideMs: SLIDE_MS } = motion.swipe;
const CHIP_CHEVRON = <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;

function useMedia(q) {
  const [m, setM] = useState(() => matchMedia(q).matches);
  useEffect(() => { const mq = matchMedia(q); const on = () => setM(mq.matches); mq.addEventListener("change", on); return () => mq.removeEventListener("change", on); }, [q]);
  return m;
}
// After a horizontal drag: true = Road page open. Commits past SWIPE_DIST of the width, or on a quick flick.
function swipeCommit(from, p, vx) {
  if (from === 0) return vx < SWIPE_FLICK && (p > SWIPE_DIST || vx < -SWIPE_FLICK);
  return !(vx > -SWIPE_FLICK && (1 - p > SWIPE_DIST || vx > SWIPE_FLICK));
}

export default function App() {
  const [openId, setOpenId] = useState(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [lightbox, setLightbox] = useState(null);
  const [feedOpen, setFeedOpen] = useState(false);
  const [feedOn, setFeedOn] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [logGen, setLogGen] = useState(0); // bumps to rebuild the log folded
  const wide = useMedia(WIDE);
  // Live record (Phase 4): one model for the upcoming card, its overview, the Road page and the Updates page.
  const data = useLiveData();
  const [now, setNow] = useState(() => new Date().toISOString());
  useEffect(() => { const id = setInterval(() => setNow(new Date().toISOString()), 60000); return () => clearInterval(id); }, []);
  // The log: hand-written cards plus automatic ones once a mission ended (cards.json > autoLog); the next flight follows it.
  const flights = useMemo(() => logFlights(written, data && data.flightsAuto, (n) => data && storySlots(data.stories, n, cfg), upcomingInfo, cfg), [data]);
  const nextFlight = (flights.length ? flights[0].n : 0) + 1;
  const model = useMemo(() => liveModel(data, nextFlight, now), [data, nextFlight, now]);
  const shownFlights = useMemo(() => flights.map((f) => { const a = data && data.flightsAuto.find((x) => x.flight === f.n && x.road); const road = shownRoad(a ? a.road : f.road, cfg); return road === f.road ? f : { ...f, road }; }), [data, flights]);
  // Deep links: #/road/16/B23?m=static_fire&e=<id>, #/updates. A tap on a milestone line goes through the same path.
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  const goTo = useCallback((link) => {
    try { window.history.replaceState(null, "", link); } catch { /* file:// previews */ }
    setRoute({ ...parseRoute(link), at: Date.now() });
  }, []);
  useEffect(() => { const on = () => setRoute({ ...parseRoute(window.location.hash), at: Date.now() }); window.addEventListener("hashchange", on); return () => window.removeEventListener("hashchange", on); }, []);
  useEffect(() => { if (route.page !== "log" && !wide) setFeedOpen(true); }, [route, wide]);
  const closeRoad = useCallback(() => {
    setFeedOpen(false);
    try { window.history.replaceState(null, "", window.location.pathname + window.location.search); } catch { /* ignore */ }
    setRoute({ page: "log" });
  }, []);
  const rootRef = useRef(null), feedScroll = useRef(null);
  const cardEls = useRef({}), pending = useRef(null);
  const blocked = aboutOpen || !!lightbox;
  const closeAbout = useCallback(() => setAboutOpen(false), []);
  const closeLightbox = useCallback(() => setLightbox(null), []);

  // Every page opens clean. Phone: once the Road page covers the log, fold every open card, drawer and list.
  // Desktop: the log stays on screen, so it folds whenever you go to the Road column (chip, milestone or link).
  const foldLog = () => { pending.current = null; setOpenId(null); setLogGen((g) => g + 1); };
  useEffect(() => {
    if (!feedOpen || wide) return;
    const t = setTimeout(foldLog, SLIDE_MS + 30);
    return () => clearTimeout(t);
  }, [feedOpen, wide]);
  useEffect(() => { if (wide && route.at && route.page !== "log") foldLog(); }, [route]); // eslint-disable-line react-hooks/exhaustive-deps

  const register = (n, el) => { if (el) cardEls.current[n] = el; };
  // One card open at a time. Tapping the open card closes it in place.
  const handleTap = (n) => {
    if (openId === n) { pending.current = { open: null, close: n }; setOpenId(null); return; }
    const r = cardEls.current[n].getBoundingClientRect();
    const prev = openId != null ? cardEls.current[openId] : null;
    const pr = prev && prev.getBoundingClientRect();
    pending.current = { open: n, close: openId, startTop: r.top, startY: window.scrollY,
      oldAbove: !!pr && pr.top < r.top, oldVisible: !!pr && pr.bottom > 0 && pr.top < window.innerHeight };
    setOpenId(n);
  };
  // Heights and scroll move together, frame by frame, on one ease-out curve. Touching or scrolling hands control back.
  useLayoutEffect(() => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    const openEl = p.open != null ? cardEls.current[p.open] : null;
    const closeEl = p.close != null ? cardEls.current[p.close] : null;
    const openMore = openEl && openEl.querySelector(".more");
    const closeMore = closeEl && closeEl.querySelector(".more");
    const ms = reduceMotion() ? 0 : motion.expandMs;
    const ease = (t) => 1 - Math.pow(1 - t, 3);
    const hOf = (m) => (m ? m.querySelector(".more-inner").scrollHeight : 0);
    const openH = hOf(openMore), closeH = hOf(closeMore);
    const setHeights = (e) => {
      if (openMore) { openMore.style.display = "block"; openMore.style.overflow = "hidden"; openMore.style.height = openH * e + "px"; openMore.style.opacity = String(Math.min(1, e * 1.6)); }
      if (closeMore) { closeMore.style.display = "block"; closeMore.style.overflow = "hidden"; closeMore.style.height = closeH * (1 - e) + "px"; closeMore.style.opacity = String(Math.max(0, 1 - e * 1.8)); }
    };
    setHeights(0);
    let targetY = null;
    if (openEl && p.startTop != null) {
      const vh = window.innerHeight, m = 16;
      const oldShrink = p.oldAbove && closeEl ? closeEl.querySelector(".more-inner").offsetHeight : 0;
      const finalH = openEl.offsetHeight + openEl.querySelector(".more-inner").scrollHeight;
      const base = p.oldVisible ? p.startTop - oldShrink : p.startTop;
      let finalTop = Math.min(base, vh - m - finalH);
      finalTop = Math.max(finalTop, Math.min(base, m));
      targetY = p.startTop + p.startY - oldShrink - finalTop;
      if (Math.abs(targetY - p.startY) < 1) targetY = null;
    }
    let userTookOver = false, raf = 0;
    const takeOver = () => { userTookOver = true; };
    window.addEventListener("touchstart", takeOver, { passive: true, once: true });
    window.addEventListener("wheel", takeOver, { passive: true, once: true });
    const frame = (e) => { setHeights(e); if (targetY != null && !userTookOver) window.scrollTo(0, p.startY + (targetY - p.startY) * e); };
    const finish = () => { for (const m of [openMore, closeMore]) if (m) { m.style.display = ""; m.style.overflow = ""; m.style.height = ""; m.style.opacity = ""; } };
    if (ms === 0) { frame(1); finish(); }
    else {
      const t0 = performance.now();
      const tick = (now) => { const t = Math.min(1, (now - t0) / ms); frame(ease(t)); if (t < 1) raf = requestAnimationFrame(tick); else finish(); };
      raf = requestAnimationFrame(tick);
    }
    return () => { cancelAnimationFrame(raf); finish(); window.removeEventListener("touchstart", takeOver); window.removeEventListener("wheel", takeOver); };
  }, [openId]);

  // Road page (phone): keep it laid out while it slides, hide it once closed.
  useEffect(() => {
    if (feedOpen) { setFeedOn(true); return; }
    const t = setTimeout(() => setFeedOn(false), SLIDE_MS + 30);
    return () => clearTimeout(t);
  }, [feedOpen]);
  useEffect(() => {
    if (!feedOpen) return;
    const onEsc = (e) => e.key === "Escape" && !blocked && setFeedOpen(false);
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [feedOpen, blocked]);
  useEffect(() => { if (wide) setFeedOpen(false); }, [wide]);
  // Phone: while Road is open it owns the scroll; the Flight Log keeps its place for the way back.
  useEffect(() => {
    if (wide || !feedOpen) return;
    const de = document.documentElement, y = window.scrollY;
    de.style.setProperty("--lock-y", -y + "px");
    de.classList.add("feed-lock");
    return () => { de.classList.remove("feed-lock"); de.style.removeProperty("--lock-y"); if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y); };
  }, [wide, feedOpen]);

  // Swipe between the pages: the content follows the finger, then settles by distance or speed. Vertical scrolling is left alone.
  const swipe = useRef({});
  swipe.current.feedOpen = feedOpen; swipe.current.blocked = blocked; swipe.current.wide = wide;
  useEffect(() => {
    let g = null, raf = 0, pend = null;
    const setNow = (p) => { if (raf) { cancelAnimationFrame(raf); raf = 0; } if (rootRef.current) rootRef.current.style.setProperty("--fp", String(p)); };
    const setP = (p) => { pend = p; if (!raf) raf = requestAnimationFrame(() => { raf = 0; setNow(pend); }); };
    const start = (e) => {
      const s = swipe.current; g = null;
      if (s.wide || s.blocked || e.touches.length !== 1) return;
      if (e.target.closest && e.target.closest(".lightbox, .about, input, textarea, [data-noswipe], .gallery")) return;
      const t = e.touches[0];
      g = { x: t.clientX, y: t.clientY, from: s.feedOpen ? 1 : 0, mode: null, p: s.feedOpen ? 1 : 0, vx: 0, lx: t.clientX, lt: performance.now() };
    };
    const cancelDrag = () => {
      const from = g.from; g = null;
      setNow(from); setDragging(false); setFeedOpen(from === 1);
      if (from === 0) setTimeout(() => setFeedOn(false), SLIDE_MS + 30);
    };
    const move = (e) => {
      if (!g || g.mode === "no" || g.mode === "cancel") return;
      const t = e.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y;
      if (!g.mode) {
        if (!e.cancelable) { g.mode = "no"; return; }
        if (Math.abs(dy) >= 8 && Math.abs(dy) * 2.2 > Math.abs(dx)) { g.mode = "no"; return; }
        if (Math.abs(dx) < 16 || Math.abs(dx) < Math.abs(dy) * 2.2) return;
        if ((g.from === 0 && dx > 0) || (g.from === 1 && dx < 0)) { g.mode = "no"; return; }
        g.mode = "drag"; g.x = t.clientX; g.y0 = t.clientY;
        setFeedOn(true); setDragging(true);
      }
      const ddx = Math.abs(t.clientX - g.x), ddy = Math.abs(t.clientY - g.y0);
      if (ddy > 24 && ddy > ddx * 1.2) { g.mode = "cancel"; cancelDrag(); return; }
      if (e.cancelable) e.preventDefault();
      const now = performance.now();
      const inst = (t.clientX - g.lx) / Math.max(1, now - g.lt);
      g.vx = g.vx ? g.vx * 0.3 + inst * 0.7 : inst; g.lx = t.clientX; g.lt = now;
      g.p = Math.min(1, Math.max(0, g.from - (t.clientX - g.x) / window.innerWidth));
      setP(g.p);
    };
    const end = (e) => {
      if (g && g.mode === "drag" && e && e.type === "touchcancel") { cancelDrag(); return; }
      if (!g || g.mode !== "drag") { g = null; return; }
      const open = swipeCommit(g.from, g.p, g.vx), gp = g.p, gv = g.vx;
      g = null;
      const root = rootRef.current;
      if (root) { // carry the finger's speed into the settle
        const left = Math.abs((open ? 1 : 0) - gp) * window.innerWidth, v = Math.abs(gv);
        const ms = Math.round(Math.min(520, Math.max(240, v > 0.05 ? (2.25 * left) / v : 520)));
        const ease = ms + "ms cubic-bezier(.32,.72,0,1)";
        root.style.setProperty("--slide", ease); root.style.setProperty("--hdr-ease", ease);
        clearTimeout(swipe.current.easeT);
        swipe.current.easeT = setTimeout(() => { root.style.removeProperty("--slide"); root.style.removeProperty("--hdr-ease"); }, ms + 60);
      }
      setNow(open ? 1 : 0); setDragging(false); setFeedOpen(open);
    };
    window.addEventListener("touchstart", start, { passive: true });
    window.addEventListener("touchmove", move, { passive: false });
    window.addEventListener("touchend", end);
    window.addEventListener("touchcancel", end);
    return () => { window.removeEventListener("touchstart", start); window.removeEventListener("touchmove", move); window.removeEventListener("touchend", end); window.removeEventListener("touchcancel", end); };
  }, []);
  useEffect(() => { if (!dragging && rootRef.current) rootRef.current.style.setProperty("--fp", feedOpen ? "1" : "0"); }, [feedOpen, dragging]);

  // Phone: open the Road page. Desktop: Road is already on screen, so glide its column to the top and flash it.
  const openRoad = () => {
    if (!wide) { setFeedOpen(true); return; }
    foldLog();
    const p = feedScroll.current; if (!p) return;
    p.scrollTo({ top: 0, behavior: reduceMotion() ? "auto" : "smooth" });
    const pane = p.closest(".feed-pane");
    if (pane) { pane.classList.remove("hl"); void pane.offsetWidth; pane.classList.add("hl"); setTimeout(() => pane.classList.remove("hl"), 1600); }
  };
  const since = flights.length ? daysBetween(flights[0].date, new Date().toISOString()) : null;

  return (
    <div className={"st fx-xfade" + (feedOn ? " feed-on" : "") + (dragging ? " feed-drag" : "") + (feedOpen && !dragging ? " feed-open" : "")} ref={rootRef}>
      {!wide && <PhoneHeader flight={nextFlight} feedOpen={feedOpen} onAbout={() => setAboutOpen(true)} onFeed={() => setFeedOpen(true)} onBack={closeRoad} />}
      <div className="st-layout">
        <div className="st-wrap" aria-hidden={!wide && feedOpen ? true : undefined}>
          <header className="top">
            <button className="round-btn" onClick={() => setAboutOpen(true)} aria-label="Open about">{ABOUT_ICON}</button>
            <div className="brand-row">
              <div className="brand">Starship<span>Flight Log</span></div>
              <button className="road-chip" onClick={openRoad} aria-label={"Road to Flight " + nextFlight + ": open"}>{"Road to Flight " + nextFlight}{CHIP_CHEVRON}</button>
            </div>
            <button className="round-btn feed-btn" onClick={openRoad} aria-label={"Open Road to Flight " + nextFlight}>{FEED_ICON}</button>
          </header>
          <React.Fragment key={logGen}>
          <UpcomingCard info={upcomingFacts(upcomingInfo(nextFlight), nextFlight, upcomingVersion(model && model.flights[0], nextFlight), cfg)} live={model && model.flights[0]} onOpenLink={goTo} />
          {since !== null && <Connector dashed label={daysLabel(since) + " since the last flight"} />}
          {shownFlights.map((f, i) => (
            <div key={f.n}>
              <FlightCard f={f} story={data && storySlots(data.stories, f.n, cfg)} open={openId === f.n} onTap={handleTap} onPhotoTap={(src, alt) => setLightbox({ src, alt })} register={register} eager={i < 2} />
              {i < flights.length - 1 && <Connector label={daysLabel(daysBetween(flights[i + 1].date, f.date))} />}
            </div>
          ))}
          </React.Fragment>
          <p className="end">That's every flight so far.</p>
        </div>
        <RoadPage flight={nextFlight} model={model} wide={wide} shown={feedOn} onBack={closeRoad} scrollRef={feedScroll} route={route} now={now}
          onRoute={(r) => goTo(r.page === "updates" ? "#/updates" : "#/road/" + nextFlight)} />
      </div>
      <About open={aboutOpen} onClose={closeAbout} />
      <Lightbox src={lightbox && lightbox.src} alt={lightbox && lightbox.alt} onClose={closeLightbox} />
    </div>
  );
}
