import React from "react";
import { BACK_ICON } from "./Header.jsx";

/** Road page pane (v1's right column on desktop, second page on phones). Content arrives in Phase 4. */
export default function RoadPage({ flight, wide, shown, onBack, scrollRef }) {
  return (
    <aside className="feed-pane" aria-label={"Road to Flight " + flight} aria-hidden={!wide && !shown}>
      <div className="feed" ref={scrollRef}>
        <header className="feed-head">
          {wide ? <span /> : <button className="round-btn" onClick={onBack} aria-label="Back to the flight log" tabIndex={shown ? 0 : -1}>{BACK_ICON}</button>}
          <div className="brand">Road to<span>{"Flight " + flight}</span></div>
          <span />
        </header>
        <div className="feed-list">
          <article className="card road-soon">
            <h2>{"Road to Flight " + flight}</h2>
            <p>Coming soon</p>
          </article>
        </div>
      </div>
    </aside>
  );
}
