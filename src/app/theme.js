// Writes config/theme.json and the milestone colours from config/steps.json into CSS custom properties.
// Change the look in the config files, not in components.
import theme from "../../config/theme.json";
import steps from "../../config/steps.json";

const kebab = (s) => s.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());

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
  set("--press", theme.motion.press);
  for (const [k, m] of Object.entries(steps.milestones)) {
    if (k.startsWith("_") || !m.colour) continue;
    set("--m-" + kebab(k), m.colour);
    set("--m-" + kebab(k) + "-accent", m.accentColour || m.colour);
  }
}
