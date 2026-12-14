import React, { Children, useEffect, useRef } from "react";
import { motion, reduceMotion } from "./theme.js";

// v1's free-drag photo carousel: two 4:3 tiles visible, slow ping-pong autoplay that yields to touch,
// drag gain, momentum, rubber band and a critically damped snap. Numbers: config/theme.json motion.carousel.
export default function PhotoCarousel({ children, showDots = motion.carousel.showDotsOnPastCards }) {
  const vp = useRef(null), track = useRef(null), ind = useRef(null);
  const n = Children.count(children);
  useEffect(() => {
    const el = vp.current, tr = track.current, dd = ind.current;
    if (!el || !tr || n < 2) return;
    const { autoplayPxPerSec: AUTOPLAY_PX, rampMs: AUTOPLAY_RAMP_MS, resumeMs: AUTOPLAY_RESUME_MS } = motion.carousel;
    const GAP = 8, TAU = 240, OMEGA = 13;
    const dots = dd ? Array.from(dd.children) : [];
    const win = n > 5, PITCH = 13, HALF = 3.5;
    let maxOff = 0, snaps = [0], off = 0, gain = 1, raf = 0, drag = null, suppress = false, eager = false;
    let lastDir = 1, visible = true, pageVisible = !document.hidden, resumeTimer = 0, glide = null, lastTick = 0;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const lerpK = (d, xs, ys) => { if (d >= xs[xs.length - 1]) return ys[ys.length - 1]; for (let i = 1; i < xs.length; i++) if (d <= xs[i]) { const t = (d - xs[i - 1]) / (xs[i] - xs[i - 1]); return ys[i - 1] + (ys[i] - ys[i - 1]) * t; } return ys[0]; };
    const SIZE_X = [0, 1, 2, 3, 3.5], SIZE_Y = [1, 0.7, 0.58, 0.4, 0.2], OP_Y = [1, 0.6, 0.42, 0.24, 0];
    const idxAt = (x) => { if (x <= snaps[0]) return 0; for (let i = 1; i < snaps.length; i++) if (x <= snaps[i]) { const a = snaps[i - 1], b = snaps[i]; return i - 1 + (b === a ? 1 : (x - a) / (b - a)); } return snaps.length - 1; };
    const paintDots = (c) => {
      for (let k = 0; k < dots.length; k++) {
        const d = Math.abs(k - c), s = dots[k].style;
        if (win) {
          if (d > HALF) { s.opacity = "0"; continue; }
          s.opacity = String(lerpK(d, SIZE_X, OP_Y));
          s.transform = "translate3d(" + ((k - c) * PITCH).toFixed(2) + "px,0,0) scale(" + lerpK(d, SIZE_X, SIZE_Y).toFixed(3) + ")";
        } else {
          s.opacity = String(lerpK(Math.min(d, 1.5), [0, 1, 1.5], [1, 0.45, 0.45]));
          s.transform = "translate3d(" + ((k - (n - 1) / 2) * PITCH).toFixed(2) + "px,0,0) scale(" + lerpK(Math.min(d, 1), [0, 1], [1, 0.6]).toFixed(3) + ")";
        }
      }
    };
    const render = (x) => { off = x; tr.style.transform = "translate3d(" + (-x).toFixed(2) + "px,0,0)"; paintDots(idxAt(clamp(x, 0, maxOff))); };
    const measure = () => {
      const w = el.clientWidth; if (!w) return;
      const sw = Math.max(1, Math.round((w - 32 - GAP) / 2)); tr.style.setProperty("--sw", sw + "px");
      const P = sw + GAP, total = 32 + n * sw + (n - 1) * GAP;
      maxOff = Math.max(0, total - w);
      snaps = Array.from({ length: n }, (_, i) => Math.min(i * P, maxOff));
      gain = clamp(maxOff / (1.3 * Math.min(window.innerWidth, 430)) * 0.75, 1, 4.5);
      render(clamp(off, 0, maxOff));
    };
    const nearest = (x) => { let b = 0, bd = 1e9; for (let i = 0; i < snaps.length; i++) { const d = Math.abs(snaps[i] - x); if (d < bd) { bd = d; b = i; } } return snaps[b]; };
    const band = (raw) => {
      if (raw >= 0 && raw <= maxOff) return raw;
      const over = raw < 0 ? -raw : raw - maxOff, d = el.clientWidth, r = (1 - 1 / (over * 0.55 / d + 1)) * d;
      return raw < 0 ? -r : maxOff + r;
    };
    const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; el.classList.remove("v-animating"); };
    const canAutoplay = () => visible && pageVisible && !reduceMotion() && n >= 2 && maxOff > 0 && !drag;
    const clearResume = () => { if (resumeTimer) { clearTimeout(resumeTimer); resumeTimer = 0; } };
    const stopAutoplay = () => { clearResume(); glide = null; };
    const tickGlide = (now) => {
      if (!glide || !canAutoplay()) { raf = 0; return; }
      const dt = Math.min(34, now - lastTick) / 1000; lastTick = now;
      const t = Math.max(0, Math.min(1, (now - glide.ramp0) / AUTOPLAY_RAMP_MS));
      const ramp = t * t * (3 - 2 * t);
      let x = off + glide.dir * AUTOPLAY_PX * ramp * dt;
      if (x >= maxOff) { x = maxOff; glide.dir = lastDir = -1; }
      else if (x <= 0) { x = 0; glide.dir = lastDir = 1; }
      else lastDir = glide.dir;
      render(x);
      raf = requestAnimationFrame(tickGlide);
    };
    const startGlide = (ramp) => {
      clearResume();
      if (!canAutoplay()) { glide = null; return; }
      if (off >= maxOff - 0.5) lastDir = -1; else if (off <= 0.5) lastDir = 1;
      const now = performance.now();
      glide = { dir: lastDir, ramp0: ramp ? now : now - AUTOPLAY_RAMP_MS };
      lastTick = now;
      el.classList.add("v-animating");
      if (!raf) raf = requestAnimationFrame(tickGlide);
    };
    const scheduleResume = () => {
      clearResume(); glide = null;
      if (!canAutoplay()) return;
      resumeTimer = setTimeout(() => { resumeTimer = 0; startGlide(true); }, AUTOPLAY_RESUME_MS);
    };
    const spring = (x0, v0) => {
      const target = nearest(x0 + v0 * 100);
      const d0 = x0 - target; let v = v0 * 1000;
      if (d0 * (v + OMEGA * d0) < 0) v = -OMEGA * d0;
      const t0 = performance.now();
      const tick = (now) => {
        const t = (now - t0) / 1000, e = Math.exp(-OMEGA * t), x = target + (d0 + (v + OMEGA * d0) * t) * e;
        if (t > 0.9 || Math.abs(x - target) < 0.15) { render(target); raf = 0; el.classList.remove("v-animating"); scheduleResume(); return; }
        render(x); raf = requestAnimationFrame(tick);
      };
      el.classList.add("v-animating");
      raf = requestAnimationFrame(tick);
    };
    const coast = (v0) => {
      let v = clamp(v0 * 0.35, -4, 4), x = off, last = performance.now();
      const tick = (now) => {
        const dt = Math.min(34, now - last); last = now;
        x += v * dt; v *= Math.exp(-dt / TAU);
        if (x < 0 || x > maxOff) { x = clamp(x, -40, maxOff + 40); render(x); spring(x, v * 0.3); return; }
        if (Math.abs(v) < 0.4) { render(x); spring(x, v); return; }
        render(x); raf = requestAnimationFrame(tick);
      };
      el.classList.add("v-animating");
      raf = requestAnimationFrame(tick);
    };
    const onDown = (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      stop(); stopAutoplay(); suppress = false;
      if (!eager) { eager = true; tr.querySelectorAll("img").forEach((im) => { im.loading = "eager"; }); }
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, off0: off, st: "p", s: [[e.timeStamp, off]] };
    };
    const onMove = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
      if (drag.st === "p") {
        if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) { drag.st = "h"; drag.x0 = e.clientX; drag.off0 = off; suppress = true; try { el.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } el.classList.add("v-dragging"); }
        else if (Math.abs(dy) > 6) { drag = null; scheduleResume(); return; }
        else return;
      }
      const raw = drag.off0 - gain * (e.clientX - drag.x0);
      render(band(raw));
      drag.s.push([e.timeStamp, raw]); while (drag.s.length > 2 && e.timeStamp - drag.s[0][0] > 90) drag.s.shift();
    };
    const onUp = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null; el.classList.remove("v-dragging");
      if (d.st !== "h") { scheduleResume(); return; }
      const s = d.s, a = s[0], b = s[s.length - 1];
      let v = b[0] > a[0] ? (b[1] - a[1]) / (b[0] - a[0]) : 0;
      if (e.timeStamp - b[0] > 70) v = 0;
      if (reduceMotion()) { render(nearest(clamp(off + v * 150, 0, maxOff))); scheduleResume(); return; }
      if (off < 0 || off > maxOff) { spring(off, 0); return; }
      if (Math.abs(v) < 0.4) spring(off, v); else coast(v);
    };
    const onClick = (e) => { if (suppress) { e.preventDefault(); e.stopPropagation(); suppress = false; } };
    el.addEventListener("pointerdown", onDown, { passive: true }); el.addEventListener("pointermove", onMove, { passive: true });
    el.addEventListener("pointerup", onUp, { passive: true }); el.addEventListener("pointercancel", onUp, { passive: true });
    el.addEventListener("click", onClick, true);
    const onVis = () => { pageVisible = !document.hidden; if (!pageVisible) { stop(); stopAutoplay(); } else if (visible) startGlide(true); };
    document.addEventListener("visibilitychange", onVis);
    const io = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver((ents) => {
      const e = ents[ents.length - 1];
      const next = !!(e && e.isIntersecting && e.intersectionRatio > 0.12);
      if (next === visible) return;
      visible = next;
      if (!visible) { stop(); stopAutoplay(); } else startGlide(true);
    }, { threshold: [0, 0.12, 0.5] }) : null;
    if (io) io.observe(el);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null; if (ro) ro.observe(el);
    measure();
    startGlide(true);
    return () => { stop(); stopAutoplay(); if (ro) ro.disconnect(); if (io) io.disconnect(); document.removeEventListener("visibilitychange", onVis); el.removeEventListener("pointerdown", onDown); el.removeEventListener("pointermove", onMove); el.removeEventListener("pointerup", onUp); el.removeEventListener("pointercancel", onUp); el.removeEventListener("click", onClick, true); };
  }, [n]);
  return (
    <>
      <div className="gallery v-car" ref={vp}>
        <div className="v-track" ref={track}>{children}</div>
      </div>
      {showDots && n > 1 ? <div className={"v-ind" + (n > 5 ? " v-ind-win" : "")} ref={ind} aria-hidden="true">{Array.from({ length: n }, (_, k) => <i key={k} />)}</div> : null}
    </>
  );
}
