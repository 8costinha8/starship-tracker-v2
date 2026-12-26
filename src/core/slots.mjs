/** A hand-written card's photo story (content/flights/N.json > photo.slots): the moments that flight reached, in order; one with no photo is an empty named box. Null = the plain gallery. */
export function writtenSlots(f, asset = (p) => p) {
  const slots = f.photo && f.photo.slots;
  return slots ? slots.map((s) => ({ id: s.id, label: s.label, photo: s.src ? { url: asset(s.src) } : null })) : null;
}
