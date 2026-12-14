import React, { useState } from "react";
import Dots from "./Dots.jsx";
import { asset } from "./format.js";
import { milestoneVars, milestoneRow, roadStatusLabel } from "./theme.js";
import { cfg } from "./cfg.js";
import { launchDateRow } from "../core/dates.mjs";

const CHEV = <svg className="road-chev" width="16" height="16" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 5l4 4 4-4" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const STATE = { full: "done", half: "progress", empty: "none" };
/** Rows whose pill shows a value instead of a status word (steps.json milestones > overviewPill). */
const PILL = { launchDate: (u) => launchDateRow(u.launchDate.ll2, u.launchDate.trackers, cfg).text };

/** v1's quick overview: one row per key milestone. Phase 4 fills it from the Road page data and each row opens the Road page at that vehicle's card. */
function Overview({ u, open }) {
  const fill = Object.fromEntries(u.chip.dots.map((d) => [d.milestone, d.fill]));
  return (
    <div className="road-list"><div className="road-list-inner">
      {u.overview.map((row) => {
        const m = milestoneRow(row.milestone), st = STATE[fill[row.milestone]] || "none";
        return (
          <div key={row.milestone} className="callout callout-fixed" style={milestoneVars(row.milestone)} data-id={row.milestone}>
            <div className="callout-head callout-static">
              <span className="callout-icon">{m.iconImage ? <img className="cat-img" src={asset(m.iconImage)} alt="" aria-hidden="true" decoding="async" /> : m.icon}</span>
              <span className="callout-body"><span className="callout-name">{m.name}</span><span className="callout-latest">{row.text}</span></span>
              <span className={"badge badge-" + st}><span className="badge-txt">{PILL[m.pill] ? PILL[m.pill](u) : roadStatusLabel(row.milestone, st)}</span></span>
            </div>
          </div>
        );
      })}
    </div></div>
  );
}

/** The upcoming flight (v1 hero look). Guide changes: the amber 'next' line. The Road pill expands in place like v1. */
export default function UpcomingCard({ u }) {
  const [open, setOpen] = useState(false);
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
      <section className={"road" + (open ? " main-open" : "")} aria-label={title}>
        <button className="road-head" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <span className="road-title"><h2>{title}</h2></span>
          <span className="road-sum">
            <Dots dots={u.chip.dots} />
            <span className="road-count"><span className="rc-full">{u.chip.done + " of " + u.chip.total + " done"}</span><span className="rc-slash">{u.chip.done + "/" + u.chip.total}</span></span>
            {CHEV}
          </span>
        </button>
        <Overview u={u} open={open} />
      </section>
    </section>
  );
}
