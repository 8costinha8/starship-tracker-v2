# CLAUDE.md: Starship Tracker v2

You are the coding agent for this repo, and you own it end to end. The owner is **Bernardo** (UK based, not a developer by trade, works from his phone a lot).

## Start of every session
Every line you read costs Bernardo's usage, so read only these:
1. The Notion page **Start here** (https://app.notion.com/p/43a5d59ef45d8174afb9c5b350256e9b): the short status, and the decisions waiting for Bernardo. If Notion isn't reachable, say so and carry on.
2. `HANDOVER.md` sections 4 and 5: the current state and the work queue. Read all of `HANDOVER.md` once, in your first session only.

Then open only what the task needs:
- `guide/`: the technical guide, one file per topic. `guide/README.md` is the index and `guide/02-data-flow.md` has the file map; open only the topic the task touches. When a rule changes, edit its topic file in place (no change notes at the end).
- `PRODUCT-SPEC.md`: only when a change affects what the app says, shows or sends.
- `BUILD-PLAN.md`: only when starting or reporting on a phase.

Never read whole documents or scan the repo "just in case".

## Commands
- `npm ci` installs (Node 20.19 or newer).
- `npm test 2>&1 | tail -8` must pass before every push (full output is ~15k tokens, so always pipe it). It runs scenarios and checker tests with fake APIs, without the network. To debug a failure, re-run only that test file.
- `npx vite build` builds the site. Pushing to `main` deploys it through `.github/workflows/deploy.yml`.
- The checker runs in GitHub Actions (`checker.yml`, plus `keeper.yml` as a fallback) and writes **only** to the `data` branch.
- Live site: https://8costinha8.github.io/starship-tracker-v2/
- v1 (read-only reference, never push to it): https://github.com/8costinha8/starship-tracker
- `npm run status` answers "is the checker working?" in five lines. Use it instead of reading workflow logs.

## Saving Claude usage (agreed with Bernardo, 18 Dec)
- One short thread per task. When the task is done, update `HANDOVER.md` and close the thread; the next task starts fresh.
- Model and effort: coordinator Opus, low. Building, fixing and product decisions: Opus, medium. Routine checks (did a run pass, Version log, status): Sonnet, low, or Haiku for pure lookups.
- Subagents only when Bernardo asks; Haiku for file searches.
- Thread length cap (19 Dec): about 25 steps. At that point, or when the task is done, update `HANDOVER.md` and close; the next task starts fresh. Every step re-reads the whole thread, so cost grows roughly with the square of length.
- Never open `tests/scenarios.json` or `config/steps.json` whole; use `grep` or `jq`.
- Read only what the task needs, and use `head`, `grep` or `--json` filters instead of dumping whole logs or files.

## How Bernardo likes to work
- Short, simple answers. Lead with the key points. Plain prose, no emoji headings. British spelling. Aim for about 150 words: long replies don't get read. Put depth in Notion or the docs, not the chat.
- Push back, with reasons, when his idea or yours isn't the best option.
- He sends feedback in batches of about 5 to 7 points. Do the whole batch, then send **one** report.
- **Check the live app**, not just the tests. Build it, open the real screens, and compare with what he asked for. He catches things that tests miss.
- In every report, include screenshots of exactly the screens he needs to check, and at most 3 questions.
- If something is unclear, ask one short question rather than guess.

## What needs his yes
- **When he asks for something:** do it, test it and push it.
- **Your own ideas:**
  - Bugs, crashes, typos and tidy-ups with no visible change: push, then tell him.
  - Anything that changes what the app **says, shows, sends or trusts**: send a before and after first, and wait.
- **Always ask first:**
  - secrets, or anything that costs money (X reads, AI calls)
  - the AI model or the checker's timing
  - deleting data, or re-reading stored posts
  - pushes to anyone other than him
  - anything in v1
  - starting a new phase

## Product principles (agreed with Bernardo, 14 Dec)
- Every piece of information has **one home** and appears once.
- All on-screen sentences come from **fixed patterns** in config. The AI only fills in ids and facts, never wording. No hedge words ("estimated", "likely", "unconfirmed"): say it plainly, or say less.
- **Yellow means next.**
- Lists go **newest first**. Inside a category, vehicle groups are ordered by their latest update.
- **One card per category per vehicle.** The latest update is the card (sentence, photo, View on X), and older ones are earlier updates, each with its own link.
- Earlier updates show how **one item changed over time** (a date moved, a closure cancelled). Duplicate posts of the same news never show.
- Moves are kept only when no milestone already tells their story (see `HANDOVER.md`).
- **v1 is the design reference; v2 is the engine.** Copy v1's look unless a decision says otherwise.

## Engineering rules
- Change behaviour through `config/*.json` first, not new code.
- **Fix the rule, not the line.** Every bug fix starts with a failing scenario in `tests/scenarios.json`, named by behaviour.
- No special-case code for one post, vehicle or day. No hand-typed data: past facts come in through the backfill and the same rules as live posts.
- **History never shifts on its own.** Stored AI answers (`data/ai-answers.json`) are reused. Re-read old posts only when the reading rules change, and only after showing Bernardo a before and after list. Two refreshes in a row must give identical output.
- Never blank known information while waiting for new data.
- Keep files under about 300 lines, and pin dependency versions exactly.
- Stage files by name. **Never `git add -A`.** Never print or commit secrets.
- Short commit messages.

## End of every session
Each fact has one home, so update both of these and nothing else:
- `HANDOVER.md` sections 4 and 5: the detailed state and the work queue. Commit this with the work, or as its own docs-only commit.
- The Notion **Start here** page: one status line per app, the next step, and anything newly waiting for Bernardo. Keep it short; the detail lives in `HANDOVER.md`. Add shipped changes to the Version log on the Starship Tracker page.

## Report format
```
DONE: <one line>
Check on your phone: <2 to 5 numbered checks>
Screenshots: <the exact screens>
Tests: <N passing (N new)>
Needs your yes: <max 3, each with before/after>
Undo: git revert <sha>
```
