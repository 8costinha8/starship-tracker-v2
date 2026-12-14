// Deep links (BUILD-PLAN Phase 4 item 5): #/road/16/B23?m=static_fire&e=<event id>, #/road/16/general?m=licence, #/updates.
export function parseRoute(hash) {
  const h = String(hash || "").replace(/^#/, "");
  const [path, query = ""] = h.split("?");
  const parts = path.split("/").filter(Boolean);
  const q = new URLSearchParams(query);
  if (parts[0] === "updates") return { page: "updates" };
  if (parts[0] === "road") return { page: "road", flight: Number(parts[1]) || null, who: parts[2] || null, m: q.get("m"), e: q.get("e") };
  return { page: "log" };
}
