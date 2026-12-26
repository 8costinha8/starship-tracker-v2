// Posts that look back at a flight that has already flown, and posts that count a booster's or ship's own flights
// ("B18 flight 2" is not Starship Flight 2). Rules: config/steps.json > flownFlights; guide 05 and 06.
import { activeVehicles, fleet } from "./fleet.mjs";
import { normaliseVehicle, vehicleKind } from "./util.mjs";

const base = (id) => String(id || "").replace(/-\d$/, ""); // B14-2 is Booster 14 on its second flight

/**
 * Every flight that has flown: { [flight]: { vehicles, landed: ['booster', 'ship'], card } }. card = its log card is written by hand
 * (content/flights), so its story is closed. An archived flight lists only the stages whose result is on record.
 */
export function flownFlights(handWritten, archived) {
  const out = {};
  for (const f of archived || []) out[f.flight] = { vehicles: f.vehicles || [], landed: ((f.log && f.log.results) || []).filter((r) => r.result).map((r) => r.kind), card: false };
  for (const f of handWritten || []) out[f.n] = { vehicles: [f.booster, f.ship].filter(Boolean), landed: ["booster", "ship"], card: true };
  return out;
}

const flew = (F, vehicle) => Boolean(F && vehicle) && F.vehicles.some((v) => base(v) === base(vehicle));

/**
 * The flight a draft is really about. ctx = { events, nextFlights, lastFlownFlight, flown, cfg, text }.
 * - A flown flight's number beside a vehicle that was not on it counts that vehicle's own flights, so the vehicle's record gives the flight.
 * - A landing with no flight number is on its vehicle's flight, so the "has it launched?" guards can judge it.
 */
export function ownFlight(m, ctx) {
  const { events, nextFlights, lastFlownFlight, flown, cfg, text } = ctx, fl = fleet(events);
  if (m.flight == null) return m.type === "landing" && m.vehicle && fl[m.vehicle] ? { ...m, flight: fl[m.vehicle].flight } : m;
  if (!flown || !cfg.raw.steps.flownFlights.enabled || m.flight > lastFlownFlight) return m;
  const said = m.vehicle || countedVehicle(text, m.flight, cfg);
  if (!said || !flown[m.flight] || flew(flown[m.flight], said)) return m;
  const active = activeVehicles(events, nextFlights), id = [said, `${base(said)}-${m.flight}`].find((v) => active.includes(v));
  if (!id && !m.vehicle) return m;
  const flight = id ? fl[id].flight : null, detail = { ...(m.detail || {}) };
  if ("flight" in detail) { if (flight == null) delete detail.flight; else detail.flight = flight; }
  return { ...m, vehicle: m.vehicle && id ? id : m.vehicle, flight, detail };
}

/** The vehicle whose own flights the text counts: 'B18 flight 2', "Booster 18's Flight 2". */
function countedVehicle(text, flight, cfg) {
  const m = new RegExp(cfg.words.readers.flownFlights.ownFlight.replace("{flight}", flight), "i").exec(String(text || ""));
  return m ? normaliseVehicle(m[1]) : null;
}

/** The flown flight a draft looks back at, or null when it is news. Work on a flown vehicle after its flight is news, and so is a
 * landing result nobody has told yet. */
export function lookBack(m, { events, lastFlownFlight, flown, cfg, text }) {
  const R = cfg.raw.steps.flownFlights;
  if (!R || !R.enabled || !flown) return null;
  let flight = m.flight;
  if (flight == null && R.outcomeTypes.includes(m.type) && m.vehicle && !fleet(events)[m.vehicle]) {
    flight = Math.max(0, ...Object.keys(flown).map(Number).filter((n) => flew(flown[n], m.vehicle))) || null; // 'Booster 12 caught by the tower': it flew once
  }
  const F = flight != null && flight <= lastFlownFlight ? flown[flight] : null;
  if (!F) return null;
  if (m.type === "landing") return F.landed.includes(m.vehicleKind || vehicleKind(m.vehicle)) ? flight : null;
  if (R.outcomeTypes.includes(m.type) || R.flightTypes.includes(m.type)) return flight;
  if (R.launchClosureTypes.includes(m.type)) return m.detail && m.detail.forStep === "launch" ? flight : null;
  if (!cfg.stepById[m.type]) return null; // moves home, refits, scrapping, an investigation: news whenever they come
  return new RegExp(cfg.words.readers.flownFlights.afterFlight.replace("{flight}", flight), "i").test(String(text || "")) ? null : flight;
}
