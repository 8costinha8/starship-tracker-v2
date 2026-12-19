import React, { useLayoutEffect, useRef, useState } from "react";
import { reduceMotion } from "./theme.js";

const EASE = "cubic-bezier(.22,.9,.24,1)";
const OUT_MS = 150, H_MS = 420;

/** One shared panel under the tiles. Opening grows it out of the tiles, switching cross-fades and re-sizes, closing folds it away. */
export function MorphPanel({ openId, col, render }) {
  const outer = useRef(null), inner = useRef(null);
  const [shownId, setShownId] = useState(openId);
  const [phase, setPhase] = useState("idle");
  const prev = useRef(openId);
  useLayoutEffect(() => {
    const el = outer.current; if (!el) return;
    const from = prev.current; prev.current = openId;
    if (from === openId) return;
    const still = reduceMotion();
    const grow = (to) => {
      const h0 = el.getBoundingClientRect().height;
      setShownId(to);
      requestAnimationFrame(() => {
        const h1 = to ? inner.current.offsetHeight : 0;
        el.style.transition = "none"; el.style.height = h0 + "px"; void el.offsetHeight;
        el.style.transition = still ? "none" : `height ${H_MS}ms ${EASE}, opacity ${H_MS}ms ${EASE}, transform ${H_MS}ms ${EASE}`;
        el.style.height = h1 + "px";
        el.classList.toggle("vx-closed", !to);
        setPhase(to ? "in" : "idle");
        const done = () => { if (prev.current === to) { el.style.transition = "none"; el.style.height = to ? "auto" : "0px"; } };
        setTimeout(done, still ? 0 : H_MS + 30);
      });
    };
    if (from && openId && !still) { setPhase("out"); setTimeout(() => { if (prev.current === openId) grow(openId); }, OUT_MS); }
    else grow(openId);
  }, [openId]);
  return (
    <div ref={outer} className={"vx-panel" + (openId ? "" : " vx-closed")} style={{ height: openId ? "auto" : 0 }} aria-hidden={!openId}>
      <span className="vx-caret" style={{ left: col === 1 ? "75%" : "25%" }} />
      <div ref={inner} className={"vx-inner vx-" + phase} key={shownId || "none"}>{shownId ? render(shownId) : null}</div>
    </div>
  );
}

export const TILE_CHEV = (open) => (
  <svg className={"vx-chev" + (open ? " up" : "")} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
);
