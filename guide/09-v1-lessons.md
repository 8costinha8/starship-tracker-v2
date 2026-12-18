# 9. Lessons from v1 (do NOT repeat)

| v1 problem | v2 rule |
|---|---|
| Bot edited `app.js` → in-browser Babel, 6-11 s blank screen on phones, merge conflicts | Bot writes only to the `data` branch. App is built once with Vite. |
| ~29,000 lines of special rules for wording variants ("rolled" vs "preparing to roll") | AI fills fixed ids; sentences come from patterns; fixes go into config |
| Same fact stored in feed items, card histories, mission updates, pushes, registry → drift + "missing row" self-check flags | One `events.json`; everything else is computed |
| Day-based push dedupe swallowed the six-engine static fire because a single-engine one happened earlier that day | Dedupe per event + status; different engine counts are different events |
| "Booster 23 caught after Flight 16" written before Flight 16 flew | Guard: no outcomes before launch |
| Road screen opened on October cards; newest news buried | Newest first everywhere; next step on top |
| "unofficial", "(unconfirmed)", brackets in pushes | No hedge words, test-enforced; say less instead |
| Many reviewer agents re-reading the whole repo | This guide + scenarios + `npm test` |
| Hundreds of automatic commits a day mixed with code | Data commits only on change, on their own branch |
| One-off cron for 14 Nov repeats every year | No dated cron; decide in code |
| Service worker showed every push twice | Never call `showNotification()` with FCM notification messages |
| Flight cards 1-12 older style | One template; content files per flight |
| First run remembered only the newest post id and lost history | Seed history through the backfill ([08-checker-tests.md](08-checker-tests.md)) |
| One guide file that grew change notes at the end and drifted | One topic file per subject; edit the section in place ([README.md](README.md)) |
