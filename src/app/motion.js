// v1's page-level motion layer (Energy v10), ported as-is: Home Screen vs browser classes, reduced motion,
// staggered entrance, haptic tick, instant press state, and the Road dots' reverse pop on close.
import { motion, reduceMotion } from "./theme.js";

export function initMotion() {
  const de = document.documentElement;
  const mq = matchMedia("(display-mode: standalone)");
  const syncStandalone = () => { const st = !!(navigator.standalone || mq.matches); de.classList.toggle("v-standalone", st); de.classList.toggle("v-browser", !st); };
  syncStandalone(); if (mq.addEventListener) mq.addEventListener("change", syncStandalone);
  const rm = matchMedia("(prefers-reduced-motion: reduce)");
  const syncRM = () => de.classList.toggle("v-rm", rm.matches);
  syncRM(); if (rm.addEventListener) rm.addEventListener("change", syncRM);
  de.classList.add("v-energy");

  // entrance: each batch of cards that scrolls in fans up revealStaggerMs apart (max 5 steps)
  const SEL = ".st-wrap > div > .card";
  const step = motion.revealStaggerMs;
  const reveal = (el) => el.setAttribute("data-v-in", "");
  const io = "IntersectionObserver" in window ? new IntersectionObserver((es) => {
    let k = 0;
    es.forEach((e) => { if (e.isIntersecting) { const t = e.target; t.style.setProperty("--d", Math.min(k++, 5) * step + "ms"); reveal(t); io.unobserve(t); setTimeout(() => t.style.removeProperty("--d"), 800); } });
  }, { rootMargin: "0px 0px -6% 0px" }) : null;
  const scan = () => document.querySelectorAll(SEL).forEach((el) => {
    if (el.__vSeen) return; el.__vSeen = 1;
    if (!io || de.classList.contains("v-rm")) return reveal(el);
    el.setAttribute("data-v-pending", ""); io.observe(el);
  });
  de.classList.add("v-ready");
  scan(); new MutationObserver(scan).observe(document.getElementById("root"), { childList: true, subtree: true });

  // haptic-like tick where the platform allows it
  const TAP = ".card-head, .road-head, .past-toggle, .hdr-p, .round-btn, .highlights-link, .gallery .photo-wide";
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest || !e.target.closest(TAP) || de.classList.contains("v-rm")) return;
    try { if (navigator.vibrate) navigator.vibrate(8); } catch (x) { /* not supported */ }
  }, { passive: true });

  // instant press feedback (pointerdown, not a delayed :active)
  const PRESS = "a, button, [role='button'], .card-head, .road-head, .past-toggle, .hdr-p, .round-btn, .highlights-link, .v-close";
  let cur = null;
  const release = () => { if (cur) { cur.classList.remove("is-pressed"); cur = null; } };
  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const t = e.target.closest && e.target.closest(PRESS);
    if (!t || t.classList.contains("highlights-soon")) return;
    if (cur && cur !== t) cur.classList.remove("is-pressed");
    t.classList.add("is-pressed"); cur = t;
  }, { passive: true });
  document.addEventListener("pointerup", release, { passive: true });
  document.addEventListener("pointercancel", release, { passive: true });
  document.addEventListener("pointerout", (e) => { if (cur && e.target === cur) release(); }, { passive: true });

  // Road dots: a uniform-scale reverse pop when a Road bar closes (one square clone per dot, reversed stagger)
  const playing = new WeakSet();
  const playClose = (el) => {
    if (!el || reduceMotion() || playing.has(el)) return;
    const orig = el.querySelectorAll(".road-dots .dot");
    if (!orig.length) return;
    playing.add(el);
    const host = document.createElement("div");
    host.setAttribute("data-v-dots-clone", "");
    host.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:9999;";
    const clones = []; let last = null;
    orig.forEach((o, i) => {
      const r = o.getBoundingClientRect(), size = Math.min(r.width, r.height) || 10, cs = getComputedStyle(o);
      const d = document.createElement("i");
      d.className = "dot"; d.setAttribute("aria-hidden", "true");
      d.style.cssText = ["position:fixed", "left:" + (r.left + r.width / 2 - size / 2) + "px", "top:" + (r.top + r.height / 2 - size / 2) + "px",
        "width:" + size + "px", "height:" + size + "px", "margin:0", "padding:0", "box-sizing:border-box", "display:block", "border-radius:50%",
        "transform-origin:50% 50%", "background:" + cs.background, "border:" + cs.border, "box-shadow:" + cs.boxShadow, "opacity:" + cs.opacity].join(";");
      host.appendChild(d); clones.push({ el: d, orig: o, size });
      if (d.animate) last = d.animate([{ transform: "scale(1)" }, { transform: "scale(.4)", offset: 0.4 }, { transform: "scale(1)" }],
        { duration: 420, delay: (orig.length - 1 - i) * 30, easing: "cubic-bezier(.34, 1.36, .64, 1)" });
    });
    de.appendChild(host);
    el.setAttribute("data-v-hiding-dots", "");
    let moving = true;
    const follow = () => {
      if (!moving) return;
      for (const c of clones) { if (!c.orig.isConnected) continue; const r = c.orig.getBoundingClientRect(); c.el.style.left = (r.left + r.width / 2 - c.size / 2) + "px"; c.el.style.top = (r.top + r.height / 2 - c.size / 2) + "px"; }
      requestAnimationFrame(follow);
    };
    requestAnimationFrame(follow);
    const done = () => { moving = false; host.remove(); el.removeAttribute("data-v-hiding-dots"); playing.delete(el); };
    const t0 = Date.now();
    if (last && last.finished) last.finished.then(() => { if (Date.now() - t0 >= 520) done(); });
    setTimeout(done, 700);
  };
  document.addEventListener("click", (e) => {
    const el = e.target.closest && e.target.closest(".past-toggle, .road-head");
    if (el && el.getAttribute("aria-expanded") === "true") playClose(el);
  }, true);
}
