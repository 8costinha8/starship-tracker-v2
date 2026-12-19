// Writes config/theme.json and the milestone colours from config/steps.json into CSS custom properties.
// Change the look in the config files, not in components.
import theme from "../../config/theme.json";
import steps from "../../config/steps.json";

const kebab = (s) => s.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());

export const motion = theme.motion;

export function applyTheme(root = document.documentElement) {
  const set = (k, v) => root.style.setProperty(k, v);
  for (const [k, v] of Object.entries(theme.colours)) set("--" + kebab(k), v);
  for (const [k, v] of Object.entries(theme.gradients)) set("--grad-" + kebab(k), v);
  for (const [k, v] of Object.entries(theme.radius)) set("--r-" + kebab(k), v);
  set("--font-body", theme.fonts.body);
  set("--font-display", theme.fonts.display);
  set("--col-max", theme.layout.mobileColumnMax);
  set("--tap", theme.layout.tapTarget);
  set("--slide", theme.motion.slide);
  set("--hdr-ease", theme.motion.hdrEase);
  set("--spring", theme.motion.spring);
  set("--press", theme.motion.press);
  // collapsed Road pill: one look for the upcoming card, one for past cards (config/theme.json > pills)
  for (const [where, key] of [["up", "upcomingCard"], ["past", "pastCard"]]) {
    for (const [k, v] of Object.entries(theme.pills.styles[theme.pills[key]])) set("--pill-" + where + "-" + kebab(k), v);
  }
  for (const [k, m] of Object.entries(steps.milestones)) {
    if (k.startsWith("_") || !m.colour) continue;
    set("--m-" + kebab(k), m.colour);
    set("--m-" + kebab(k) + "-accent", m.accentColour || m.colour);
  }
}

/** Inline CSS variables for one milestone's dots and boxes: --c plus any dotVars (steps.json). */
export function milestoneVars(id, card = false) {
  const m = steps.milestones[id] || {};
  const out = { "--c": card && m.accentColour ? m.accentColour : m.colour }; // a card glows in accentColour (Raptor's black cannot glow)
  for (const [k, v] of Object.entries(m.dotVars || {})) out["--" + k] = v;
  return out;
}
export const milestoneGlows = (id) => !!(steps.milestones[id] || {}).cardGlow;
export const milestoneLabel = (id) => (steps.milestones[id] || {}).label || id;
export const milestoneShort = (id) => (steps.milestones[id] || {}).shortLabel || milestoneLabel(id);
export const reduceMotion = () => (typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches) || document.documentElement.classList.contains("v-rm");

/** Row on the upcoming card's overview: name, icon (emoji or image) from config/steps.json. */
export function milestoneRow(id) {
  const m = steps.milestones[id] || {};
  return { name: m.rowName || m.label || id, icon: m.icon, iconImage: m.iconImage, pill: m.overviewPill || null };
}
/** Pill text on an overview row: done uses the milestone's own word (Installed, Confirmed ...). */
export const roadStatusLabel = (id, state) => (state === "done" ? (steps.milestones[id] || {}).doneLabel : null) || theme.roadStatus[state];
