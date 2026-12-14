import React from "react";

/** Placeholder until Phase 4 (Road page on real data). */
export default function RoadPage({ flight }) {
  return (
    <div className="col">
      <article className="card road-empty">
        <h2>{`Road to Flight ${flight}`}</h2>
        <p>Coming soon</p>
      </article>
    </div>
  );
}
