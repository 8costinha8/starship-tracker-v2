import { londonParts, shortDate } from "../core/util.mjs";

export const asset = (path) => import.meta.env.BASE_URL + path;
export const longDate = (iso) => `${shortDate(iso)} ${londonParts(iso).y}`;
const dayNumber = (iso) => { const p = londonParts(iso); return Date.UTC(p.y, p.mo - 1, p.d) / 864e5; };
export const daysBetween = (a, b) => Math.round(dayNumber(b) - dayNumber(a));
export const daysLabel = (n) => (n === 1 ? "1 day" : `${n} days`);
