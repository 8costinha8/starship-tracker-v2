# START HERE: message for the coding bot

Bernardo: paste the block below to the coding bot (Scripto or a new one) together with this folder (or the zip).

The bot needs: push access to Bernardo's GitHub (create a repo, run Actions, enable Pages), the ability to run Node 20 and npm, and read access to the public v1 repo `8costinha8/starship-tracker`.

---

```
Hi. We are building Starship Tracker v2 as a NEW, separate repo. v1 stays frozen and running; do not touch it.

The attached folder is a handover pack. It is the plan, the rules and a tested core. Treat it as the source of truth.

Please do this:
1. Read V2-GUIDE.md fully. It replaces exploring code; read it at the start of every session.
2. Read BUILD-PLAN.md. We build ONE phase at a time.
3. Do Phase 0 now:
   - Create the public repo 8costinha8/starship-tracker-v2 (default branch main).
   - Copy the whole pack into the repo root as-is.
   - Add Vite + React, a dark "coming soon" page, GitHub Pages deploy via Actions (npm test must pass first).
   - Create the orphan "data" branch with the empty data files listed in Phase 0.
   - Check the CORS fetch described in Phase 0 step 7.
4. Run npm test. 45 tests must pass before and after your changes.
5. STOP at the end of Phase 0 and send me the phase report (format at the bottom of BUILD-PLAN.md). Wait for my "go" before Phase 1.

Rules that matter most to me:
- Change behaviour through config/*.json first, not new code.
- Every bug fix starts with a new scenario in tests/scenarios.json.
- No special-case code for one post or one day. No reviewer-agent loops.
- The checker bot only ever writes to the data branch.
- Short commit messages. Exact dependency versions.
- No hedge words anywhere ("estimated", "unconfirmed"...). Say it plainly, or say less.
- If anything is unclear, ask me one short question instead of guessing.

Thanks!
```

---

## What is in the pack

| File | What it is |
|---|---|
| `V2-GUIDE.md` | The guide: what the app does, every rule we agreed, data model, sources, pushes, screens, checker, lessons from v1 |
| `BUILD-PLAN.md` | Phases 0-8, each with checks Bernardo can do on his phone, and the report format |
| `config/steps.json` | The step list: steps, event types, importance, push levels, wording, next-move and date rules |
| `config/places.json` | Places, sites, aliases and tracker phrases |
| `config/sources.json` | Trusted accounts with roles and photo ranks, credit rules, photo rules, APIs |
| `config/words.json` | The free filter words (seeded from v1's phrase list) |
| `config/theme.json` | v1's current look as design tokens |
| `src/core/*.mjs` | The rules as small pure functions (tracker, steps, next line, merge, photos, credit, filter, dates, guards, pushes, recap, AI schema, screen helpers) |
| `tests/scenarios.json` | 41 saved scenarios from real Flight 16 situations |
| `test/scenarios.test.mjs` | Runs the scenarios + 4 config checks (45 tests) |
| `package.json` | Node 20+, `npm test` |
