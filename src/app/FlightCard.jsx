import React, { useState } from "react";
import PhotoCarousel from "./PhotoCarousel.jsx";
import StoryStrip from "./StoryStrip.jsx";
import { asset, longDate } from "./format.js";
import { writtenSlots } from "../core/slots.mjs";
import { milestoneVars, milestoneLabel, milestoneShort } from "./theme.js";

const OUTCOME = { success: "Success", partial: "Partial", failure: "Failure" };
const CHEV = <svg className="chev" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 5.5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const PLAY = <svg width="13" height="13" viewBox="0 0 13 13" aria-hidden="true"><path d="M4 2.5l7 4-7 4z" fill="currentColor" /></svg>;

/** A photo tile. Cover-cropped, never padded with flat bars. Source credit: logo badge comes in Phase 6 (no names in text). */
function PhotoSlot({ size, src, alt, onClick, eager }) {
  const sizes = size === "thumb" ? "120px" : "(max-width: 899px) 48vw, 220px";
  return (
    <div className={"photo photo-" + size + " has-img" + (onClick ? " tappable" : "")} onClick={onClick}>
      <img src={src} alt={alt || ""} loading={eager ? "eager" : "lazy"} decoding="async" fetchPriority={eager ? "high" : "low"} sizes={sizes} />
    </div>
  );
}

/** Archived Road to Flight N: dots, count and the boxes grid. Flights 1-15: content/flights road block; from Flight 16: archivedRoad() via flights-auto.json. */
function PastRoad({ f, open }) {
  const [pastOpen, setPastOpen] = useState(false);
  const r = f.road;
  const id = "past-" + f.n;
  return (
    <>
      <button type="button" className={"past-toggle" + (pastOpen ? " open" : "")} aria-expanded={pastOpen} aria-controls={id}
        tabIndex={open ? 0 : -1} onClick={(e) => { e.stopPropagation(); setPastOpen((v) => !v); }} onKeyDown={(e) => e.stopPropagation()}>
        <span className="past-toggle-title">{"Road to Flight " + f.n}</span>
        <span className="road-dots">{r.done.map((m) => <i key={m} className="dot dot-done" data-cat={m} style={milestoneVars(m)} role="img" aria-label={milestoneLabel(m) + ": done"} />)}</span>
        <span className="road-count"><span className="rc-full">{r.done.length + " of " + (r.total || r.done.length) + " done"}</span><span className="rc-slash">{r.done.length + "/" + (r.total || r.done.length)}</span></span>
        <svg className="past-chev" width="16" height="16" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 5.5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      <div className={"past-wrap" + (pastOpen ? " open" : "")} id={id} aria-hidden={!pastOpen}><div className="past-wrap-inner">
        <div className="past-sum" aria-label={"Road to Flight " + f.n}>
          {r.boxes.map((b, i) => (
            <div className="past-box" key={i} data-id={b.milestone} style={milestoneVars(b.milestone)}>
              <div className="past-box-top"><span className="past-veh">{b.vehicle}</span><span className="past-pill">{milestoneShort(b.milestone)}</span></div>
              <p className="past-text">{b.lines.map((l, k) => <React.Fragment key={k}>{k ? <br /> : null}{l}</React.Fragment>)}</p>
            </div>
          ))}
        </div>
      </div></div>
    </>
  );
}

/** ONE template for every past flight (guide 11.2). Data: content/flights/N.json. */
export default function FlightCard({ f, story, open, onTap, onPhotoTap, register, eager }) {
  const name = "Starship Flight " + f.n;
  // automatic cards (core/autolog.mjs) take their thumb from the flight story, or show an empty box
  const thumb = f.photo.thumbUrl || (f.photo.thumb ? asset(f.photo.thumb) : null);
  const onKey = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onTap(f.n); } };
  // closed: the thumb opens the card like the rest of the header; open: it opens the photo
  const strip = story || writtenSlots(f, asset);
  const thumbTap = open ? (e) => { e.stopPropagation(); onPhotoTap(f.photo.gallery[0] ? asset(f.photo.gallery[0]) : thumb, name); } : undefined;
  return (
    <article ref={(el) => register(f.n, el)} className={"card" + (open ? " is-open" : "")}>
      <div className="card-head" role="button" tabIndex={0} aria-expanded={open} onClick={() => onTap(f.n)} onKeyDown={onKey}>
        {thumb ? <PhotoSlot size="thumb" src={thumb} alt={name} onClick={thumbTap} eager={eager} /> : <div className="photo photo-thumb photo-empty" aria-hidden="true" />}
        <div className="info">
          <div className="info-top">
            <div className="title"><span className="t-word">Starship Flight</span> <span className="t-num">{f.n}</span></div>
            {f.outcome && <span className={"pill pill-" + f.outcome}>{OUTCOME[f.outcome]}</span>}
          </div>
          <div className="date">{longDate(f.date)}</div>
          <div className="sub">{f.pad + ", " + f.site}</div>
          <div className="sub">{f.block}{f.booster || f.ship ? " · " + (f.booster || "TBC") + " / " + (f.ship || "TBC") : null}</div>
        </div>
        {CHEV}
      </div>
      <div className="more">
        <div className="more-inner">
          <div className="more-pad">
            <h3 className="headline">{f.headline}</h3>
            <p className="story">{f.story}</p>
            {f.road && <PastRoad f={f} open={open} />}
            {open && strip ? <StoryStrip slots={strip} title={name} onPhotoTap={onPhotoTap} /> : open ? (
              <PhotoCarousel>
                {f.photo.gallery.map((p, i) => (
                  <PhotoSlot key={p} size="wide" src={asset(p)} eager={i < 2} alt={f.headline + " — photo " + (i + 1)}
                    onClick={() => onPhotoTap(asset(p), f.headline + " — photo " + (i + 1))} />
                ))}
              </PhotoCarousel>
            ) : null}
            {f.highlights ? (
              <a className="highlights-link" href={f.highlights} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>{PLAY}Watch the flight highlights</a>
            ) : (
              <span className="highlights-link highlights-soon" aria-disabled="true">{PLAY}Highlights coming soon</span>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
