/** Road page panels (guide 07, Road page items 3, 4, 6). The tiles are the toggles for the active vehicles' cards; one is open at a time, all closed by default. */

/** The tile panel a deep link opens: an active vehicle's id, else null (General and removed vehicles keep their own card). */
export const linkedPanel = (who, vehicles) => (who && vehicles.some((v) => v.id === who && !v.removed) ? who : null);

/** Tapping a tile opens it, closing any other; tapping the open tile closes it. */
export const tapTile = (open, id) => (open === id ? null : id);

/** General and removed vehicles' cards start closed; a tap or a deep link opens them. */
export const sectionOpen = (openMap, flight, id) => openMap[flight + "|" + id] ?? false;
