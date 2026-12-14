// Admin alert hook. Phase 3: a no-op that only records the reason in state.health.alert (Phase 5 sends it to Bernardo).
export function adminAlert(state, reason, now) {
  state.health = state.health || {};
  state.health.alert = { at: now, reason, sent: false };
  console.log("admin alert (not sent until Phase 5): " + reason);
}
