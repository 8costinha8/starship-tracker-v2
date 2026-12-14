// The flight log: content/flights/N.json (curated by people; the checker never writes content/).
const files = import.meta.glob("../../content/flights/*.json", { eager: true, import: "default" });
export const flights = Object.values(files).sort((a, b) => b.n - a.n);
