import React from "react";
import UpcomingCard from "./UpcomingCard.jsx";
import FlightCard from "./FlightCard.jsx";
import Connector from "./Connector.jsx";
import { flights } from "./flights.js";
import { daysBetween, daysLabel } from "./format.js";

export default function FlightLogPage({ upcoming, onRoad }) {
  const since = flights.length ? daysBetween(flights[0].date, new Date().toISOString()) : null;
  return (
    <div className="col">
      <UpcomingCard u={upcoming} onRoad={onRoad} />
      {since !== null && <Connector label={`${daysLabel(since)} since the last flight`} dashed />}
      {flights.map((f, i) => (
        <React.Fragment key={f.n}>
          <FlightCard f={f} eager={i < 3} />
          {i < flights.length - 1 && <Connector label={daysLabel(daysBetween(flights[i + 1].date, f.date))} />}
        </React.Fragment>
      ))}
    </div>
  );
}
