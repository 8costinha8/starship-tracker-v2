import React, { useState, useEffect } from "react";
import Dots from "./Dots.jsx";
import { asset } from "./format.js";
import { cfg } from "./cfg.js";
import { milestoneVars, milestoneRow, roadStatusLabel } from "./theme.js";
import { T, countdownChip, isElapsedChip, watchBadge } from "./live.js";
import { useStreams } from "./streams.js";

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
        const groups = row.groups || (row.milestone === "date" ? [] : row.lines.length ? [{ vehicle: "", items: row.lines.map((l) => ({ label: "", text: l.text, link: l.link })) }] : []);
        const m = milestoneRow(row.milestone), canOpen = groups.length > 0, isOpen = canOpen && open === row.milestone;
        const Head = canOpen ? "button" : "div";
        const head = canOpen ? { className: "callout-head", tabIndex: main ? 0 : -1, "aria-expanded": isOpen, onClick: () => setOpen(isOpen ? null : row.milestone) } : { className: "callout-head callout-static" };
        return (
          <div key={row.milestone} className={"callout" + (isOpen ? " open" : "") + (canOpen ? "" : " callout-fixed")} style={milestoneVars(row.milestone)} data-id={row.milestone}>
            <Head {...head}>
              <span className="callout-icon">{m.iconImage ? <img className="cat-img" src={asset(m.iconImage)} alt="" aria-hidden="true" decoding="async" /> : m.icon}</span>
              <span className="callout-body"><span className="callout-name">{m.name}</span><span className="callout-latest">{row.text}</span></span>
              <span className={"badge badge-" + row.state + (row.milestone === "date" && row.pill !== "Confirmed" ? " badge-outline" : "")}><span className="badge-txt">{row.pill || roadStatusLabel(row.milestone, row.state)}</span></span>
            </Head>
            {canOpen && <div className="callout-hist"><div className="callout-hist-inner">
              <div className="rev-pills">{groups.map((g) => (
                <div className="rev-veh" key={g.vehicle || "all"}>
                  {g.vehicle && <div className="rev-veh-name">{g.vehicle}</div>}
                  {g.items.map((p) => (
                    <button type="button" key={p.link + p.text} className="rev-pill" tabIndex={isOpen ? 0 : -1} data-link={p.link} onClick={() => onOpenLink(p.link)}>
                      {p.label && <span className="rev-pill-label">{p.label}</span>}<span className="rev-pill-text">{p.text}</span>
                    </button>
                  ))}
                </div>
              ))}</div>
            </div></div>}
          </div>
        );
      })}
    </div></div>
  );
}

/** The live clock chip (v1's look: 'T–' or 'NET' tag counting down, 'T+' counting up from liftoff), ticking every second. */
function Countdown({ ll2, liftoff }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const c = countdownChip(ll2, now, liftoff);
  if (!c) return null;
  return <div className={"cd" + (isElapsedChip(c) ? " cd-elapsed" : "")}><span className="cd-tag">{c.tag}</span><span className="cd-val">{c.value}</span></div>;
}

/** v1's Watch live badge, top right: gray until 2 hours before T-0, then a red link to this flight's stream: NASASpaceflight's until SpaceX's own is live (config/steps.json > dates.watch). */
function WatchLive({ ll2, liftoff, home }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(id); }, []);
  const on = Boolean(watchBadge(ll2, now, liftoff, home)?.active);
  const st = useStreams(ll2 && ll2.id, on);
  const w = watchBadge(ll2, now, liftoff, home, st && st.vids, st && st.webcastLive);
  if (!w) return null;
  const Tag = w.active ? "a" : "span", link = w.active ? { href: w.url, target: "_blank", rel: "noopener noreferrer" } : {};
  return <Tag className={"watch-badge" + (w.live ? " watch-badge-live" : "")} {...link}><span className="watch-dot" />{T.watchLive}</Tag>;
}

/**
 * The upcoming flight (v1 hero look): Date, Site, Vehicle, the mission goal as a short story (core/mission.mjs), then the 'Road to Flight N' pill and its overview.
 * Site comes from Launch Library (flightSite), never hand-written. A short yellow next line sits under it (Bernardo, 14 Dec).
 */
export default function UpcomingCard({ info, live, onOpenLink }) {
  const [open, setOpen] = useState(false);
  const n = info.flight, title = "Road to Flight " + n;
  const date = live ? live.dateLine.text : T.loading;
  const names = live ? live.vehicles.filter((v) => !v.removed).map((v) => v.name).join(", ") : "";
  const story = cfg.cards.mission.enabled ? live && live.mission : info.note;
  return (
    <section className="next" aria-label={"Next flight: Flight " + n}>
      <div className="next-top">{live && live.countdown ? <Countdown ll2={live.ll2} liftoff={live.liftoff} /> : <div className="cd"><span className={"cd-val cd-tbc" + (live && live.dateConfirmed ? " cd-confirmed" : "")}>{live ? date : "NET"}</span>{live && live.tryMark && !live.dateRow && <span className="try-mark">{live.tryMark}</span>}</div>}{live && <WatchLive ll2={live.ll2} liftoff={live.liftoff} home={live.home} />}</div>
      <div className="next-title"><span className="t-word">Starship Flight</span><span className="t-num">{n}</span></div>
      <dl className="facts">
        {(!live || live.dateRow) && <><dt>Date</dt><dd>{date}{live && live.tryMark && <span className="try-mark">{live.tryMark}</span>}</dd></>}
        {live && <><dt>{T.siteLabel}</dt><dd>{live.site}</dd></>}
        {names && <><dt>{info.vehicleLabel || "Vehicles"}</dt><dd>{names}</dd></>}
      </dl>
      {story && <p className="next-note">{story}</p>}
      {live && live.nextLines.map((l) => <p className="next-line" key={l}>{l}</p>)}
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
