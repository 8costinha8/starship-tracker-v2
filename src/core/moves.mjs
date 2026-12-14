// Where a vehicle is, and the move rules that use it (live layer: moves feed the tiles, never the Updates list).

/** Latest known place id of a vehicle (done/happening events with a place; a move counts once done). */
export function currentPlace(events, vehicle, asOf = null) {
  const e = events.filter((x) => x.vehicle === vehicle && x.place && x.type !== "assignment" && (!asOf || Date.parse(x.at) <= Date.parse(asOf)) && (x.type === "move" ? x.status === "done" : x.status === "done" || x.status === "happening")).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  return e ? e.place : null;
}

/**
 * A move to where the vehicle already is repeats its arrival (a late post, or a later 'on its way' after it got there).
 * Returns the index of that arrival (the latest finished move or roll-out to that place), or -1.
 */
export function repeatArrivalIdx(events, d) {
  if (d.type !== "move" || !d.vehicle || !d.place || d.recap) return -1;
  if (currentPlace(events, d.vehicle, d.at) !== d.place) return -1;
  let idx = -1;
  events.forEach((e, i) => {
    if (e.vehicle !== d.vehicle || e.place !== d.place || e.status !== "done" || !["move", "to_pad"].includes(e.type)) return;
    if (Date.parse(e.at) > Date.parse(d.at)) return; // only an arrival before this post
    if (idx === -1 || Date.parse(e.at) > Date.parse(events[idx].at)) idx = i;
  });
  return idx;
}

/** After any merge: a move never starts where it ends (the start was misread; keep the destination). */
export function tidyMove(ev) {
  if (ev.type === "move" && ev.detail && ev.detail.from && ev.detail.from === ev.place) delete ev.detail.from;
  return ev;
}
