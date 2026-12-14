import React from "react";
import { milestoneVars, milestoneLabel } from "./theme.js";

// fill (data) -> v1 dot state class
const STATE = { full: "done", half: "progress", empty: "none" };

/** Road dots: one per milestone (or per step on a vehicle card); colours and extra vars come from config/steps.json. */
export default function Dots({ dots }) {
  return (
    <span className="road-dots">
      {dots.map((d, i) => <i key={i} className={"dot dot-" + (STATE[d.fill] || d.fill)} data-cat={d.milestone} style={milestoneVars(d.milestone)} role="img" aria-label={milestoneLabel(d.milestone)} />)}
    </span>
  );
}
