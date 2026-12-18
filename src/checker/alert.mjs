// Admin alert hook. Records the reason in state.health.alert; deliver.mjs sends it to Bernardo's phone (Phase 5).
export function adminAlert(state, reason, now) {
  state.health = state.health || {};
  const old = state.health.alert;
  // the same problem is told once per 6 hours, not every run
  if (old && old.sent && old.reason === reason && Date.parse(now) - Date.parse(old.at) < 6 * 36e5) return;
  state.health.alert = { at: now, reason, sent: false };
  console.log("admin alert: " + reason);
}
