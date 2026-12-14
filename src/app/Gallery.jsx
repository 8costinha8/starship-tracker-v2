import React, { useState } from "react";
import { asset } from "./format.js";

/** Swipeable 16:9 photos, cover-cropped (never padded with flat bars). */
export default function Gallery({ photos, alt }) {
  const [i, setI] = useState(0);
  if (!photos || !photos.length) return null;
  const onScroll = (e) => { const el = e.currentTarget; if (el.clientWidth) setI(Math.round(el.scrollLeft / el.clientWidth)); };
  return (
    <div className="gal">
      <div className="gal-track" onScroll={onScroll}>
        {photos.map((p, n) => <img key={p} className="gal-img" src={asset(p)} alt={`${alt}, photo ${n + 1}`} loading={n === 0 ? "eager" : "lazy"} decoding="async" />)}
      </div>
      {photos.length > 1 && <div className="gal-dots" aria-hidden="true">{photos.map((p, n) => <i key={p} className={n === i ? "on" : ""} />)}</div>}
    </div>
  );
}
