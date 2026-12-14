import React from "react";

export default function Header({ page, onPage, flight }) {
  return (
    <header className="hdr">
      <button type="button" className="round-btn" aria-label="Menu">
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 5h12M3 9h12M3 13h12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
      </button>
      <nav className="hdr-pills">
        <button type="button" className={"hdr-pill" + (page === 0 ? " is-on" : "")} aria-current={page === 0 ? "page" : undefined} onClick={() => onPage(0)}>
          <small>Starship</small><b>Flight Log</b>
        </button>
        <button type="button" className={"hdr-pill" + (page === 1 ? " is-on" : "")} aria-current={page === 1 ? "page" : undefined} onClick={() => onPage(1)}>
          <small>Road to</small><b>{`Flight ${flight}`}</b>
        </button>
      </nav>
    </header>
  );
}
