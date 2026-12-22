import React, { useEffect, useState } from "react";
import { BACK_ICON } from "./Header.jsx";
import { Section, RoadPost, Chip, SourceLink, cardTap } from "./RoadCards.jsx";
import { milestoneVars, reduceMotion } from "./theme.js";
import { T, fill, agoText, ukTime, mainSource } from "./live.js";
import { tileLine } from "../core/index.mjs";
import { MorphPanel, TILE_CHEV } from "./VehicleMorph.jsx";
import { linkedPanel, tapTile, sectionOpen } from "./panels.js";

/** A General card row as a Road card (date line, licence, notices). */
const generalCard = (g) => ({ history: g.history || null, kind: g.kind, confirmed: g.confirmed, milestone: g.milestone, text: g.text, date: g.date || "", event: g.event || null, photo: g.photo, type: g.event ? g.event.type : g.milestone === "date" ? "launch_date" : g.milestone });

/** Updates page (#/updates): record entries, newest first, grouped by London day. */
function UpdatesList({ groups, onRoad, flight }) {
  return (
    <>
      <button type="button" className="all-upd" onClick={onRoad}>{fill(T.backToRoad, { flight })}</button>
      {groups.length ? groups.map((g) => (
        <React.Fragment key={g.day}>
          <div className="fdiv"><span><b>{g.day}</b></span></div>
          {g.items.map((it, i) => (
            <article key={i} onClick={cardTap} className="post post-done upd-row post-tap" style={milestoneVars(it.milestone)} data-entry={it.event ? it.event.id : undefined}>
              <div className="post-top"><Chip milestone={it.milestone} /><span className="post-date">{ukTime(it.at)}</span></div>
              <p className="post-text">{it.text}</p>
              <div className="card-foot"><SourceLink url={(mainSource(it.event) || {}).url} /></div>
            </article>
          ))}
        </React.Fragment>
      )) : <p className="rtf-soon">{T.nothingYet}</p>}
    </>
  );
}

/** Road page (guide 07): flight switch, where they are now (tiles open each vehicle's cards), removed vehicles, General card. Deep links open and highlight a card. */
export default function RoadPage({ flight, model, wide, shown, onBack, scrollRef, route, onRoute, now }) {
  const [sel, setSel] = useState(0);
  const [openMap, setOpenMap] = useState({});
  const [hl, setHl] = useState(null);
  const [tile, setTile] = useState({ flight: null, id: null }); // the open tile panel, per flight
  const [gen, setGen] = useState(0); // bumps to rebuild the cards folded
  const updates = route && route.page === "updates";
  const ready = !!model;
  // Every page and flight opens clean: fold tiles, sections and earlier updates when you move away.
  const fold = () => { setOpenMap({}); setTile({ flight: null, id: null }); setGen((g) => g + 1); };
  useEffect(fold, [updates]); // runs before the deep-link effect below, so a linked card still opens
  useEffect(() => { if (!shown && !wide) { fold(); setSel(0); } }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!ready || !route || route.page !== "road") return;
    const i = model.flights.findIndex((f) => f.flight === route.flight);
    if (i >= 0) setSel(i);
    if (!route.who) return;
    const linked = i >= 0 ? linkedPanel(route.who, model.flights[i].vehicles) : null;
    if (linked) setTile({ flight: route.flight, id: linked });
    else setOpenMap((m) => ({ ...m, [route.flight + "|" + route.who]: true }));
    setHl({ ...route, at: Date.now() });
  }, [route, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // scroll the deep-linked card into view, then light it up (v1's highlight)
    if (!hl || !scrollRef.current) return;
    const pane = scrollRef.current;
    const t = setTimeout(() => {
      const sec = pane.querySelector('[data-vehicle="' + hl.who + '"]');
      if (!sec) return;
      const target = (hl.e && sec.querySelector('[data-entry="' + hl.e + '"]')) || (hl.m && sec.querySelector('[data-step="' + hl.m + '"]')) || sec;
      const top = target.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop - (wide ? 24 : 120); // phone: clear the fixed header
      pane.scrollTo({ top: Math.max(0, top), behavior: reduceMotion() ? "auto" : "smooth" });
      if (target.classList.contains("post")) setTimeout(() => { target.classList.remove("hl"); void target.offsetWidth; target.classList.add("hl"); }, reduceMotion() ? 0 : 420);
    }, 380);
    return () => clearTimeout(t);
  }, [hl, scrollRef, wide]);
  const fm = ready ? model.flights[sel] : null;
  const isOpen = (id) => sectionOpen(openMap, fm.flight, id);
  const toggle = (id) => setOpenMap((m) => ({ ...m, [fm.flight + "|" + id]: !sectionOpen(m, fm.flight, id) }));
  const active = fm ? fm.vehicles.filter((v) => !v.removed) : [];
  const vOpen = fm && tile.flight === fm.flight && active.some((v) => v.id === tile.id && v.news) ? tile.id : null; // nothing to open without news
  const feed = (v) => (v.cards.length ? v.cards.map((c, i) => <RoadPost key={(c.event ? c.event.id : c.kind + c.type) + i} c={c} />) : <p className="rtf-soon">{T.nothingYet}</p>);
  const panel = (id) => { const v = active.find((x) => x.id === id); return v ? <><div className="vx-head"><b>{v.name}</b><span>{v.count}</span></div><div className="vx-feed" data-vehicle={v.id}>{feed(v)}</div></> : null; };
  return (
    <aside className="feed-pane" aria-label={updates ? T.updatesTitle : "Road to Flight " + flight} aria-hidden={!wide && !shown}>
      <div className="feed" ref={scrollRef}>
        <header className="feed-head">
          {wide ? <span /> : <button className="round-btn" onClick={onBack} aria-label="Back to the flight log" tabIndex={shown ? 0 : -1}>{BACK_ICON}</button>}
          <div className="brand">{updates ? <>{T.updatesTitle}<span>{fill(T.updatesSub, { a: flight, b: flight + 1 })}</span></> : <>Road to<span>{"Flight " + flight}</span></>}</div>
          <span />
        </header>
        <div className="feed-list">
          {!ready ? <p className="rtf-soon">{T.loading}</p> : updates ? <UpdatesList key={gen} groups={model.updates} flight={flight} onRoad={() => onRoute({ page: "road" })} /> : <React.Fragment key={gen}>
            <div className="flight-switch" role="tablist">
              {model.flights.map((f, i) => (
                <button key={f.flight} type="button" role="tab" aria-selected={i === sel} className={"fs-seg" + (i === sel ? " on" : "")} onClick={() => { if (i !== sel) { setSel(i); fold(); } }}>
                  {fill(T.flightTab, { flight: f.flight })}
                </button>
              ))}
            </div>
            {fm.flight !== model.flights[0].flight && <p className="road-site"><span>{T.siteLabel}</span>{fm.site}</p>}
            {active.length ? <h3 className="tiles-title">{T.tilesTitle}</h3> : <p className="road-site"><span>{T.vehiclesLabel}</span>{T.toCome}</p>}
            <div className="tiles">
              {active.map((v) => !v.news ? (
                <div className={"tile" + (vOpen ? " dim" : "")} key={v.id} data-vehicle={v.id}>
                  <b className="tile-name">{v.name}</b>
                  {tileLine(v.tile) && <span className="tile-place">{tileLine(v.tile)}</span>}
                  {v.nextLine && <span className="next-line">{v.nextLine}</span>}
                </div>
              ) : (
                <button type="button" className={"tile" + (vOpen === v.id ? " on" : vOpen ? " dim" : "")} key={v.id} aria-expanded={vOpen === v.id} onClick={() => setTile({ flight: fm.flight, id: tapTile(vOpen, v.id) })}>
                  <b className="tile-name">{v.name}</b>
                  {tileLine(v.tile) && <span className="tile-place">{tileLine(v.tile)}</span>}
                  {v.nextLine && <span className="next-line">{v.nextLine}</span>}
                  <span className="tile-foot"><span>{v.count}</span>{TILE_CHEV(vOpen === v.id)}</span>
                </button>
              ))}
            </div>
            <MorphPanel openId={vOpen} col={Math.max(0, active.findIndex((v) => v.id === vOpen)) % 2} render={panel} />
            {fm.lastPost && <p className="last-upd">{fill(T.lastUpdate, { ago: agoText(fm.lastPost, now) })}</p>}
            <div className="general-gap" />
            {fm.vehicles.filter((v) => v.removed).map((v) => (
              <Section key={fm.flight + v.id} id={v.id} title={v.name} pill={v.tile.phrase} count={v.count} open={isOpen(v.id)} onToggle={() => toggle(v.id)}>{feed(v)}</Section>
            ))}
            <Section id="general" title={T.general} open={isOpen("general")} onToggle={() => toggle("general")}>
              {fm.general.map((g, i) => <RoadPost key={i} c={generalCard(g)} />)}
            </Section>
            <button type="button" className="all-upd" onClick={() => onRoute({ page: "updates" })}>{T.allUpdates}</button>
          </React.Fragment>}
        </div>
      </div>
    </aside>
  );
}
