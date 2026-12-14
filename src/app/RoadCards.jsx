import React from "react";
import Dots from "./Dots.jsx";
import { asset } from "./format.js";
import { milestoneVars, milestoneRow, reduceMotion } from "./theme.js";
import { T, fill, whenText, mainSource, isX } from "./live.js";

const LINK = <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.5h5v5M9.5 2.5 3 9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const CHEVRON = (open) => <svg className={"rtf-chevron" + (open ? " open" : "")} width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.25 4.25 L6 8 L9.75 4.25" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/** v1's milestone chip: icon + label in the milestone colour. */
export function Chip({ milestone }) {
  const m = milestoneRow(milestone);
  return <span className={"chip chip-" + milestone}><span className="chip-i">{m.iconImage ? <img className="chip-img" src={asset(m.iconImage)} alt="" aria-hidden="true" /> : m.icon}</span>{m.name}</span>;
}

export function SourceLink({ url }) {
  if (!url) return null;
  return <div className="xm-foot post-credit src-link"><a href={url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}><span className="sl-t">{isX(url) ? T.viewOnX : T.viewSource}</span>{LINK}</a></div>;
}

/** 'Earlier updates': the event's other posts, newest first (time + link; no source names in card text). */
function Earlier({ ev, main }) {
  const rows = (ev.sources || []).filter((s) => s.url && s !== main).sort((a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt));
  if (!rows.length) return null;
  return (
    <details className="buildup feed-bu" onClick={(e) => e.stopPropagation()}>
      <summary>{T.earlier}</summary>
      <ul>{rows.map((s) => (
        <li key={s.url} className="bu-pill bu-ext"><a href={s.url} target="_blank" rel="noopener noreferrer">
          <div className="bu-top"><span className="bu-date">{whenText(s.postedAt, "minute")}</span></div>
          <div className="bu-text">{isX(s.url) ? T.viewOnX : T.viewSource}</div>
        </a></li>
      ))}</ul>
    </details>
  );
}

/** One Road card: next (dashed), done (milestone tint) or plain. Photo 16:9 cover, never padded. */
export function RoadPost({ c, hl }) {
  const ev = c.event, main = mainSource(ev);
  const done = ["step", "implied", "event"].includes(c.kind) && !c.aborted;
  const date = ev ? whenText(ev.at, ev.atPrecision) : c.date || "";
  return (
    <article className={"post" + (c.kind === "next" ? " post-next" : done ? " post-done" : "") + (hl ? " hl" : "")} style={milestoneVars(c.milestone)}
      data-ms={c.milestone} data-step={c.type || undefined} data-entry={ev ? ev.id : undefined}>
      <div className="post-top"><Chip milestone={c.milestone} />{date && <span className="post-date">{date}</span>}</div>
      <p className="post-text">{c.text}</p>
      {ev && ev.photo && ev.photo.url && <div className="post-photo"><img src={ev.photo.url} alt="" loading="lazy" decoding="async" /></div>}
      {ev && (main || (ev.sources || []).length > 1) && <div className="card-foot"><SourceLink url={main && main.url} /><Earlier ev={ev} main={main} /></div>}
    </article>
  );
}

/** One vehicle (or the General card) in v1's Road section look: header pill, then its cards under a divider. */
export function Section({ id, title, pill, dots, open, onToggle, children }) {
  const count = dots ? fill(T.count, { done: dots.done, total: dots.total }) : null;
  return (
    <div className={"feed-section rfs road-sec" + (open ? " is-open" : "")} data-vehicle={id}>
      <button type="button" className={"feed-pill" + (open ? " open" : "")} onClick={onToggle} aria-expanded={open}>
        <span className="feed-pill-title">{title}</span>
        {pill && <span className="badge badge-none sec-pill">{pill}</span>}
        {dots && <Dots dots={dots.dots} />}
        <span className="road-count">{count}</span>
        <span className="feed-pill-action">{open ? T.close : T.open}{CHEVRON(open)}</span>
      </button>
      <div className={"deck-wrap" + (open ? " open" : "") + (reduceMotion() ? " deck-no-motion" : " deck-animate")} aria-hidden={!open}>
        <div className="deck-inner"><div className="rfs-feed">{children}</div></div>
      </div>
    </div>
  );
}
