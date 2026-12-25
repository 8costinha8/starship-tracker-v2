// Push titles say who, then the news (Bernardo, 21 Dec, option 1A): 'Ship 43 · Flight 16' over 'Caught by the tower'.
// The full sentence stays on the push log as 'said': the 08:45 recap lists it, and repeats are matched on it.
import { vehicleName, fill } from "./util.mjs";

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const plain = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * @param said  the whole sentence, e.g. 'Ship 43 is on the move to Pad 2'
 * @param who   { type, vehicle, flight }
 * @returns { title, body, said }: the title's names leave the start of the body, and no flight is named twice
 */
export function headline(said, { type = null, vehicle = null, flight = null }, cfg) {
  const H = cfg.raw.steps.pushWho.headline;
  const name = vehicle && !H.flightTypes.includes(type) ? vehicleName(vehicle) : "";
  const flightName = flight != null ? fill(H.flight, { flight }) : "";
  let body = String(said || "");
  for (const who of [name, flightName].filter(Boolean)) {
    const rest = body.replace(new RegExp("^" + plain(who) + "(?::\\s*|\\s+)(?:(?:" + H.dropAfterName.map(plain).join("|") + ")\\s+)?"), "");
    if (rest !== body) { body = rest; break; }
  }
  if (flightName && !name) body = body.replace(new RegExp(" (?:" + H.dropBeforeFlight.map(plain).join("|") + ") " + plain(flightName) + "$"), "");
  const names = new RegExp(plain(flightName || "\u0000") + "\\b").test(body); // the body still needs the flight: the title leaves it out
  const title = [name, name && names ? "" : flightName].filter(Boolean).join(H.join) || H.nobody;
  return { title, body: cap(body), said };
}
