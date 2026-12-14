import React, { useState } from "react";
import Dots from "./Dots.jsx";
import { asset } from "./format.js";
import { milestoneVars, milestoneRow, roadStatusLabel } from "./theme.js";
import { T, fill, ukTime } from "./live.js";

const CHEV = <svg className="road-chev" width="16" height="16" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 5l4 4 4-4" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/**
 * v1's quick overview: one row per key milestone, from the same record as the Road page (overviewRows).
 * Tapping a row opens its milestones in place (v1's drawer); tapping a milestone opens the Road page at that vehicle's card.
 */
function Overview({ rows, main, onOpenLink }) {
  const [open, setOpen] = useState(null);
  return (
    <div className="road-list"><div className="road-list-inner">
      {rows.map((row) => {
        const m = milestoneRow(row.milestone), canOpen = row.lines.length > 0, isOpen = canOpen && open === row.milestone;
        const Head = canOpen ? "button" : "div";
        const head = canOpen ? { className: "callout-head", tabIndex: main ? 0 : -1, "aria-expanded": isOpen, onClick: () => setOpen(isOpen ? null : row.milestone) } : { className: "callout-head callout-static" };
        return (
          <div key={row.milestone} className={"callout" + (isOpen ? " open" : "") + (canOpen ? "" : " callout-fixed")} style={milestoneVars(row.milestone)} data-id={row.milestone}>
            <Head {...head}>
              <span className="callout-icon">{m.iconImage ? <img className="cat-img" src={asset(m.iconImage)} alt="" aria-hidden="true" decoding="async" /> : m.icon}</span>
              <span className="callout-body"><span className="callout-name">{m.name}</span><span className="callout-latest">{row.text}</span></span>
              <span className={"badge badge-" + row.state}><span className="badge-txt">{row.pill || roadStatusLabel(row.milestone, row.state)}</span></span>
            </Head>
            {canOpen && <div className="callout-hist"><div className="callout-hist-inner">
              {row.lines.map((l) => (
                <button type="button" key={l.link + l.text} className="ov-line" tabIndex={isOpen ? 0 : -1} data-link={l.link} onClick={() => onOpenLink(l.link)}>{l.text}</button>
              ))}
            </div></div>}
          </div>
        );
      })}
    </div></div>
  );
}

/**
 * The upcoming flight (v1 hero look). Facts from content/upcoming/N.json; date, vehicles, the 'next' line, the pill and its
 * overview from the live record (live.js). 'as of' = the checker's last good run.
 */
export default function UpcomingCard({ info, live, asOf, onOpenLink }) {
  const [open, setOpen] = useState(false);
  const n = info.flight, title = "Road to Flight " + n;
  const date = live ? live.dateLine.text : T.loading;
  const names = live ? live.vehicles.filter((v) => !v.removed).map((v) => v.name).join(", ") : "";
  return (
    <section className="next" aria-label={"Next flight: Flight " + n}>
      <div className="next-top"><div className="cd"><span className="cd-val cd-tbc">{live ? date : "NET"}</span></div></div>
      <div className="next-title"><span className="t-word">Starship Flight</span><span className="t-num">{n}</span></div>
      <dl className="facts">
        <dt>Date</dt><dd>{date}</dd>
        {info.site && <><dt>Site</dt><dd>{info.site}</dd></>}
        {names && <><dt>{info.vehicleLabel || "Vehicles"}</dt><dd>{names}</dd></>}
      </dl>
      {live && live.next && <p className="next-line">{"→ " + live.next.text}</p>}
      {info.note && <p className="next-note">{info.note}</p>}
      {asOf && <p className="next-upd next-asof">{fill(T.asOf, { time: ukTime(asOf) })}</p>}
      {live && <section className={"road" + (open ? " main-open" : "")} aria-label={title}>
        <button className="road-head" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <span className="road-title"><h2>{title}</h2></span>
          <span className="road-sum">
            <Dots dots={live.chip.dots} />
            <span className="road-count"><span className="rc-full">{live.chip.done + " of " + live.chip.total + " done"}</span><span className="rc-slash">{live.chip.done + "/" + live.chip.total}</span></span>
            {CHEV}
          </span>
        </button>
        <Overview rows={live.rows} main={open} onOpenLink={onOpenLink} />
      </section>}
    </section>
  );
}
