import React, { useState } from "react";
import Gallery from "./Gallery.jsx";
import { asset, longDate } from "./format.js";

const OUTCOME = { success: "Success", partial: "Partial", failure: "Failure" };

/** ONE template for every past flight (guide 11.2). Data: content/flights/N.json. */
export default function FlightCard({ f, eager }) {
  const [open, setOpen] = useState(false);
  const vehicles = [f.booster, f.ship].filter(Boolean).join(" / ");
  return (
    <article className={"card fc" + (open ? " is-open" : "")}>
      <button type="button" className="fc-head" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <img className="fc-thumb" src={asset(f.photo.thumb)} alt="" width="72" height="72" loading={eager ? "eager" : "lazy"} decoding="async" />
        <span className="fc-info">
          <span className="fc-top">
            <span className="fc-title"><small>Flight</small> <b>{f.n}</b></span>
            <span className={"pill pill-" + f.outcome}>{OUTCOME[f.outcome]}</span>
          </span>
          <span className="fc-sub">{longDate(f.date)}</span>
          <span className="fc-sub">{`${f.pad}, ${f.site}`}</span>
          <span className="fc-sub">{vehicles ? `${f.block} · ${vehicles}` : f.block}</span>
        </span>
        <svg className="chev" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 5.5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && (
        <div className="fc-more">
          <h3 className="fc-headline">{f.headline}</h3>
          <p className="fc-story">{f.story}</p>
          <Gallery photos={f.photo.gallery} alt={`Starship Flight ${f.n}`} />
          {f.highlights ? (
            <a className="hl" href={f.highlights} target="_blank" rel="noopener noreferrer">
              <svg width="13" height="13" viewBox="0 0 13 13" aria-hidden="true"><path d="M4 2.5l7 4-7 4z" fill="currentColor" /></svg>
              Watch the flight highlights
            </a>
          ) : (
            <span className="hl hl-soon" aria-disabled="true">
              <svg width="13" height="13" viewBox="0 0 13 13" aria-hidden="true"><path d="M4 2.5l7 4-7 4z" fill="currentColor" /></svg>
              Highlights coming soon
            </span>
          )}
        </div>
      )}
    </article>
  );
}
