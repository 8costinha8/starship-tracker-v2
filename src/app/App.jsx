import React, { useRef, useState } from "react";
import Header from "./Header.jsx";
import FlightLogPage from "./FlightLogPage.jsx";
import RoadPage from "./RoadPage.jsx";
import upcoming from "./fixtures/upcoming.json";

export default function App() {
  const pagesRef = useRef(null);
  const [page, setPage] = useState(0);
  const go = (i) => {
    const el = pagesRef.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    setPage(i);
  };
  const onScroll = (e) => {
    const el = e.currentTarget;
    if (!el.clientWidth) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i !== page) setPage(i);
  };
  return (
    <div className="app">
      <Header page={page} onPage={go} flight={upcoming.flight} />
      <main className="pages" ref={pagesRef} onScroll={onScroll}>
        <section className="page" aria-label="Flight Log"><FlightLogPage upcoming={upcoming} onRoad={() => go(1)} /></section>
        <section className="page" aria-label={`Road to Flight ${upcoming.flight}`}><RoadPage flight={upcoming.flight} /></section>
      </main>
    </div>
  );
}
