import React from "react";

/** Milestone dots: fill = full | half | empty; colours come from config/steps.json milestones. */
export default function Dots({ dots }) {
  return (
    <span className="dots">
      {dots.map((d, i) => <i key={i} className={"dot dot-" + d.fill} style={{ "--c": `var(--m-${d.milestone})` }} data-m={d.milestone} />)}
    </span>
  );
}
