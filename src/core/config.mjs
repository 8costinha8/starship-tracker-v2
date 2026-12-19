// Turns the four config files into quick lookups. The browser imports the JSON through Vite;
// Node scripts use loadConfig() from ./load-config.node.mjs. Core functions always receive `cfg`.

export function makeCfg({ steps, places, sources, words, checker = null, cards = null }) {
  const stepById = Object.fromEntries(steps.steps.map((s) => [s.id, s]));
  const placeById = Object.fromEntries(places.places.map((p) => [p.id, p]));
  const accountByHandle = Object.fromEntries(sources.accounts.map((a) => [a.handle.toLowerCase(), a]));
  return {
    raw: { steps, places, sources, words },
    steps: steps.steps,
    stepById,
    eventTypes: steps.eventTypes,
    statuses: steps.statuses,
    milestones: steps.milestones,
    vehicleTypes: steps.vehicleTypes,
    nextMove: steps.nextMove,
    dates: steps.dates,
    merge: steps.merge || { matchHours: { default: 12 } },
    places: placeById,
    accounts: accountByHandle,
    credit: sources.credit,
    photos: sources.photos,
    words,
    checker,
    cards, // config/cards.json: Road card display rules (photos, hidden categories)
  };
}

export const isStep = (cfg, type) => Boolean(cfg.stepById[type]);
export const statusRank = (cfg, status) => (cfg.statuses[status] ? cfg.statuses[status].rank : 0);
export const account = (cfg, handle) => (handle ? cfg.accounts[String(handle).replace(/^@/, "").toLowerCase()] || null : null);

/** Push level from config for (type, status). Unknown -> null (never pushed). */
export function configuredPushLevel(cfg, type, status) {
  const def = cfg.stepById[type] || cfg.eventTypes[type];
  if (!def || !def.push) return null;
  return def.push[status] || null;
}

/** Wording block for a type (step or event type). */
export const wordingOf = (cfg, type) => (cfg.stepById[type] || cfg.eventTypes[type] || {}).wording || {};
export const milestoneOf = (cfg, type) => cfg.milestones[(cfg.stepById[type] || cfg.eventTypes[type] || {}).milestone || "other"];

/** A step's order for a vehicle kind (order can differ: boosters roll to the pad before their static fire). */
export const orderOf = (step, kind) => (typeof step.order === "object" ? step.order[kind] : step.order);

/** 'rollout', 'static fire'... for road closures and airspace notices ('Road closure tomorrow for a rollout'). */
export const purposeOf = (cfg, forStep) => (cfg.stepById[forStep] ? cfg.stepById[forStep].purpose : "");
