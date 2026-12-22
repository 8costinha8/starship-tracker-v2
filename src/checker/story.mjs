// Flight log photo story step (config/cards.json > flightStory). Runs after the main run, in its own try/catch:
// a failure here is only noted, so it can never stop the launch-night windows, the alerts or the commit.
// Switch off: set flightStory.enabled to false (stored stories stay; the app hides the strip).
import { buildStories } from "../core/story.mjs";

export function updateStories(d, cfg, now, notes) {
  try {
    const conf = cfg.cards && cfg.cards.flightStory;
    if (!conf || !conf.enabled) return false;
    const archived = Object.values(d.archive || {}).flatMap((a) => (a && a.events) || []);
    const stories = buildStories(d.events, archived, d.flightsAuto.stories, cfg, now, (d.seen && d.seen.posts) || []);
    if (!Object.keys(stories).length) return false;
    d.flightsAuto.stories = stories;
    return true;
  } catch (e) {
    notes.push("photo story: " + String((e && e.message) || e).slice(0, 200));
    return false;
  }
}
