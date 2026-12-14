import React from "react";

export default function Connector({ label, dashed }) {
  return (
    <div className="gap" aria-hidden="true">
      <span className={"gap-line" + (dashed ? " dashed" : "")} />
      <span className="gap-label">{label}</span>
    </div>
  );
}
