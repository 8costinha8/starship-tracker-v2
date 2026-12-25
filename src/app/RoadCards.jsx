import React from "react";
import { asset } from "./format.js";
import { milestoneVars, milestoneRow, reduceMotion } from "./theme.js";
import { T, fill, whenText, ukTime, dayLabel, mainSource, isX } from "./live.js";
import avatars from "../../public/icons/avatars/index.json";

/** Photo rules (14 Dec): a small logo badge of the photo's credited source, bottom-right; never its name. Unknown -> initial. */
function PhotoBadge({ photo }) {
  const h = String(photo.credit || "").replace(/^@/, "").toLowerCase(), a = (avatars.avatars || {})[h];
  return <a className="src-badge" href={photo.creditUrl || undefined} target="_blank" rel="noopener noreferrer" aria-label="Photo source" onClick={(e) => e.stopPropagation()}>
    {a ? <img src={asset(a.file)} alt="" /> : <span className="src-init">{h.charAt(0).toUpperCase()}</span>}</a>;
}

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

/** Tap anywhere on a card (20 Dec, Bernardo): opens or closes its Earlier updates, or opens its post when it has none.
 * Links, the Earlier updates word and the list keep their own taps (the list stops its clicks from reaching the card). */
export function cardTap(e) {
  if (e.target.closest("a, summary") || (window.getSelection && String(window.getSelection()))) return;
  const d = e.currentTarget.querySelector("details.feed-bu");
  if (d) { d.open = !d.open; return; }
  const a = e.currentTarget.querySelector(".src-link a");
  if (a) a.click();
}

/** Earlier updates (14 Dec; timeline 19 Dec): one item's changes, newest first. Each row: date over time, a dot on a line, what happened,
 * and an arrow; the whole row opens its post. Time only when known (hour/minute); a row with no time on record keeps its pattern line. Rows end without a full stop, like the timeline lines. */
function HistRow({ h }) {
  const timed = h.at && h.text, body = timed ? <>
    <span className="bu-when"><b>{dayLabel(h.at, h.prec)}</b>{["hour", "minute"].includes(h.prec || "minute") && <i>{ukTime(h.at)}</i>}</span>
    <span className="bu-text">{h.text.replace(/\.$/, "")}</span></> : <span className="bu-text bu-only">{h.line}</span>;
  return <li className={"bu-row" + (timed ? "" : " bu-untimed")}>{h.url
    ? <a href={h.url} target="_blank" rel="noopener noreferrer" aria-label={(h.line || h.text) + ", " + (isX(h.url) ? T.viewOnX : T.viewSource)}>{body}<span className="bu-go">{LINK}</span></a>
    : <div className="bu-nolink">{body}</div>}</li>;
}
/** Updates page row: the same timeline row, with the time on the left (its day is the heading), the category in its colour and the news. */
export function UpdateRow({ it }) {
  const body = <><span className="bu-when">{it.timed && <b>{ukTime(it.at)}</b>}</span><span className="bu-text"><span className="upd-cat">{it.label}</span>{it.text}</span></>;
  return <li className="bu-row" style={milestoneVars(it.milestone)} data-entry={it.event && it.event.id}>{it.url
    ? <a href={it.url} target="_blank" rel="noopener noreferrer" aria-label={it.label + ": " + it.text + ", " + (isX(it.url) ? T.viewOnX : T.viewSource)}>{body}<span className="bu-go">{LINK}</span></a>
    : <div className="bu-nolink">{body}</div>}</li>;
}
function History({ items }) {
  if (!items || !items.length) return null;
  return (
    <details className="buildup feed-bu" onClick={(e) => e.stopPropagation()}>
      <summary>{T.earlier}</summary>
      <ul className="bu-line">{items.map((h, i) => <HistRow key={i} h={h} />)}</ul>
    </details>
  );
}

/** The card's photo (config/cards.json): a real or standard photo with its source badge, or a labelled placeholder. */
function CardPhoto({ photo }) {
  if (!photo) return null;
  if (photo.placeholder) return <div className="post-photo post-ph"><span>{photo.placeholder}</span></div>;
  if (!photo.url) return null;
  return <div className="post-photo"><img src={/^https?:/.test(photo.url) ? photo.url : asset(photo.url)} alt="" loading="lazy" decoding="async" />{photo.credit && <PhotoBadge photo={photo} />}</div>;
}

/** One Road card: next (dashed), done (milestone tint) or plain. Photo 16:9 cover, never padded. */
export function RoadPost({ c, hl }) {
  const ev = c.event, main = mainSource(ev);
  const done = (["step", "implied", "event", "journey"].includes(c.kind) || c.confirmed) && !c.aborted; // General cards glow once their news is in: date confirmed, licence granted, airspace notice posted (19 Dec)
  const date = ev ? whenText(ev.at, ev.atPrecision) : c.date || "";
  const photo = c.photo !== undefined ? c.photo : ev && ev.photo, slim = !(photo && (photo.placeholder || photo.url));
  const link = ev && main && <SourceLink url={main.url} />, tap = !!(link || (c.history && c.history.length));
  return (
    <article onClick={tap ? cardTap : undefined} className={"post" + (tap ? " post-tap" : "") + (c.kind === "next" ? " post-next" : done ? " post-done" : "") + (slim ? " post-slim" + (c.history && c.history.length && !date ? " slim-bu-top" : "") : "") + (hl ? " hl" : "")} style={milestoneVars(c.milestone, done)}
      data-ms={c.milestone} data-step={c.type || undefined} data-entry={ev ? ev.id : undefined}>
      <div className="post-top"><Chip milestone={c.milestone} />{date && <span className="post-date">{date}</span>}</div>
      {slim ? <>
        {/* No photo (19 Dec): the arrow sits beside the sentence; Earlier updates takes the date's top-right spot (under the text if the card has a date), so slim cards share one height. */}
        <div className="slim-row"><p className="post-text">{c.text}</p>{link}</div>
        {c.history && c.history.length ? <div className="card-foot slim-foot"><History items={c.history} /></div> : null}
      </> : <>
        <p className="post-text">{c.text}</p>
        <CardPhoto photo={photo} />
        {link || (c.history && c.history.length) ? <div className="card-foot">{link}<History items={c.history} /></div> : null}
      </>}
    </article>
  );
}

/** One vehicle (or the General card) in v1's Road section look: header pill, then its cards under a divider. */
export function Section({ id, title, pill, count, open, onToggle, children }) {
  return (
    <div className={"feed-section rfs road-sec" + (open ? " is-open" : "")} data-vehicle={id}>
      <button type="button" className={"feed-pill" + (open ? " open" : "")} onClick={onToggle} aria-expanded={open}>
        <span className="feed-pill-title">{title}</span>
        {pill && <span className="badge badge-none sec-pill">{pill}</span>}
        <span className="road-count">{count}</span>
        <span className="feed-pill-action" aria-hidden="true">{CHEVRON(open)}</span>
      </button>
      <div className={"deck-wrap" + (open ? " open" : "") + (reduceMotion() ? " deck-no-motion" : " deck-animate")} aria-hidden={!open}>
        <div className="deck-inner"><div className="rfs-feed">{children}</div></div>
      </div>
    </div>
  );
}
