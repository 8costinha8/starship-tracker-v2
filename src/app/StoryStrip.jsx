import React from "react";
import PhotoCarousel from "./PhotoCarousel.jsx";

/**
 * The flight's photo story (config/cards.json > flightStory): its 8 slots in order, inside the flight log's own
 * photo carousel and animation. A slot with no photo is an empty box with its name. Data: flights-auto.json > stories.
 */
export default function StoryStrip({ slots, title, onPhotoTap }) {
  return (
    <PhotoCarousel>
      {slots.map((s, i) => s.photo ? (
        <div key={s.id} className="photo photo-wide has-img tappable" onClick={() => onPhotoTap(s.photo.url, title + " — " + s.label)}>
          <img src={s.photo.url} alt={title + " — " + s.label} loading={i < 2 ? "eager" : "lazy"} decoding="async" />
        </div>
      ) : (
        <div key={s.id} className="photo photo-wide story-empty" aria-label={s.label + ": no photo yet"}>
          <span className="photo-cap">{s.label}</span>
        </div>
      ))}
    </PhotoCarousel>
  );
}
