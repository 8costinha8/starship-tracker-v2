import React from "react";
import Dots from "./Dots.jsx";

const CHEV = <svg className="road-chev" width="16" height="16" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 5l4 4 4-4" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/** The upcoming flight (v1 hero look). Guide changes: the amber 'next' line, and the Road bar opens the Road page. */
export default function UpcomingCard({ u, onRoad }) {
  const title = "Road to Flight " + u.flight;
  return (
    <section className="next" aria-label={"Next flight: Flight " + u.flight}>
      <div className="next-top"><div className="cd"><span className="cd-val cd-tbc">{"NET " + u.net}</span></div></div>
      <div className="next-title"><span className="t-word">Starship Flight</span><span className="t-num">{u.flight}</span></div>
      <dl className="facts">
        <dt>Date</dt><dd>{"NET " + u.net}</dd>
        <dt>Site</dt><dd>{u.site}</dd>
        <dt>{u.vehicleLabel}</dt><dd>{u.vehicles}</dd>
      </dl>
      {u.next && <p className="next-line">{"→ " + u.next}</p>}
      {u.note && <p className="next-note">{u.note}</p>}
      <section className="road" aria-label={title}>
        <button className="road-head" onClick={onRoad} aria-label={title + ": " + u.chip.done + " of " + u.chip.total + " done. Open the Road page"}>
          <span className="road-title"><h2>{title}</h2></span>
          <span className="road-sum">
            <Dots dots={u.chip.dots} />
            <span className="road-count"><span className="rc-full">{u.chip.done + " of " + u.chip.total + " done"}</span><span className="rc-slash">{u.chip.done + "/" + u.chip.total}</span></span>
            {CHEV}
          </span>
        </button>
      </section>
    </section>
  );
}
