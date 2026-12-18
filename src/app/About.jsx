import React, { useEffect } from "react";
import NotifyCard from "./NotifyCard.jsx";
import { tapVersion } from "./notify.js";

/** v1's menu drawer, with the notifications card (Phase 5). */
export default function About({ open, onClose }) {
  useEffect(() => {
    if (!open) return;
    const onEsc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [open, onClose]);
  return (
    <>
      <div className={"scrim" + (open ? " show" : "")} onClick={onClose} role="button" aria-label="Close menu" />
      <aside className={"about" + (open ? " show" : "")} aria-label="About">
        <div className="about-head"><h2>About</h2><button type="button" className="v-close" aria-label="Close menu" onClick={onClose}>✕</button></div>
        <p>A personal log of every Starship flight. No ads, no tracking.</p>
        <NotifyCard />
        <dl>
          <dt>Photos</dt><dd>Each photo is credited to whoever published it.</dd>
          <dt>Next flight</dt><dd>Launch dates move often. The countdown runs off the best known date and is tagged NET until SpaceX confirms the exact time.</dd>
        </dl>
        <button type="button" className="about-foot about-version" onClick={() => tapVersion()}>Version 2</button>
      </aside>
    </>
  );
}
