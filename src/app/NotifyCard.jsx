import React, { useEffect, useState } from "react";
import app from "../../config/app.json";
import "./notify.css";
import { readAdminSwitch, showCard, pushState, turnOn, turnOff, isAdmin } from "./notify.js";

const T = app.notify.text;

/** Notifications on/off in the menu (Phase 5). Shown only on the admin phone while pushes go to Bernardo only. */
export default function NotifyCard() {
  const [shown, setShown] = useState(false);
  const [state, setState] = useState("off");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const sync = () => { setShown(showCard()); setState(pushState()); };
    readAdminSwitch(); sync();
    window.addEventListener("stv2-admin", sync);
    return () => window.removeEventListener("stv2-admin", sync);
  }, []);
  if (!shown) return null;
  const flip = async () => {
    setBusy(true); setFailed(false);
    try { setState(await (state === "on" ? turnOff() : turnOn())); } catch (e) { console.warn("push", e); setFailed(true); }
    setBusy(false);
  };
  const canFlip = state === "on" || state === "off";
  return (
    <section className="notify-card" aria-label={T.title}>
      <div className="notify-head">
        <h3>{T.title}</h3>
        {isAdmin() && <span className="notify-tag">{T.admin}</span>}
      </div>
      <p>{busy ? T.working : failed ? T.failed : T[state]}</p>
      {canFlip && <button type="button" className="notify-btn" disabled={busy} onClick={flip}>{state === "on" ? T.turnOff : T.turnOn}</button>}
    </section>
  );
}
