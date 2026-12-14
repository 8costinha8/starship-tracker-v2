import React from "react";
import Dots from "./Dots.jsx";

export default function UpcomingCard({ u, onRoad }) {
  return (
    <article className="card up">
      <div className="up-top">
        <div>
          <div className="up-label">Starship Flight</div>
          <div className="up-num">{u.flight}</div>
        </div>
        <div className="net-badge"><small>NET</small><b>{u.net}</b></div>
      </div>
      <dl className="up-rows">
        <div><dt>Date</dt><dd>{`NET ${u.net}`}</dd></div>
        <div><dt>Site</dt><dd>{u.site}</dd></div>
        <div><dt>Vehicle</dt><dd>{u.vehicles}</dd></div>
      </dl>
      {u.next && <p className="up-next">{`→ ${u.next}`}</p>}
      <button type="button" className="road-chip" onClick={onRoad} aria-label={`Road to Flight ${u.flight}: ${u.chip.done} of ${u.chip.total} done`}>
        <span>{`Road to Flight ${u.flight}`}</span>
        <Dots dots={u.chip.dots} />
        <span className="chip-count">{`${u.chip.done} of ${u.chip.total} done`}</span>
      </button>
    </article>
  );
}
