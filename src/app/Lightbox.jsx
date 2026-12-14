import React, { useEffect, useState } from "react";

export default function Lightbox({ src, alt, onClose }) {
  const [shown, setShown] = useState(null); // keeps the image visible while the overlay fades out
  useEffect(() => { if (src) setShown({ src, alt }); }, [src, alt]);
  useEffect(() => {
    if (!src) return;
    const onEsc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [src, onClose]);
  return (
    <div className={"lightbox" + (src ? " show" : "")} onClick={onClose} role={src ? "dialog" : undefined} aria-modal={src ? "true" : undefined} aria-label={shown ? shown.alt : undefined}>
      {shown && <img src={shown.src} alt={shown.alt || ""} decoding="async" />}
    </div>
  );
}
