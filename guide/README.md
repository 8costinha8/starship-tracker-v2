# Guide for the coding agent: index

The technical guide to Starship Tracker v2, split by topic on 18 Dec 2026 (it was one 53 KB file, `V2-GUIDE.md`).
Open only the file the task needs. Each fact lives in one file; if two files seem to disagree, the one named below as the home wins.

Read first, every session: `CLAUDE.md` (how to work) and `HANDOVER.md` sections 4 and 5 (current state, work queue).
Decisions agreed with Bernardo: `HANDOVER.md` section 7 is their home. These files say how the code carries them out.

| File | Home of | Open it when |
|---|---|---|
| [01-rules.md](01-rules.md) | What the app is, the ten golden rules, words used | Starting out, or a change touches a principle |
| [02-data-flow.md](02-data-flow.md) | How data flows, the file map, branches, data files | Finding a file (start here) |
| [03-events-steps.md](03-events-steps.md) | The event record, steps, step states, the next line, dots, moves | Changing what counts as a milestone or "next" |
| [04-places-wording.md](04-places-wording.md) | Places, the tracker tiles, wording patterns, launch date line | Changing a sentence, a place or a tile |
| [05-reading.md](05-reading.md) | Accounts, X fetch, filter, AI read, stored answers, guards, merge, photos | Changing how posts are read or merged |
| [06-pushes.md](06-pushes.md) | Push levels, format, recap, live flight alerts, Firebase | Changing what reaches the phone |
| [07-screens.md](07-screens.md) | Header, upcoming card, Road pill, Road page, General card, Updates, menu | Changing what a screen shows |
| [08-checker-tests.md](08-checker-tests.md) | The checker in Actions, cadence, rebuilds, `npm run status`, tests | Changing the checker or adding tests |
| [09-v1-lessons.md](09-v1-lessons.md) | v1 mistakes and the v2 rule for each | Before copying anything from v1 |

**Where a new fact goes.** Put it in the topic file above, in the section it belongs to, and date it only if the date matters. Don't add change notes at the end of a file: that is how the old guide drifted. The change itself is recorded in the commit and the Notion Version log.

The old change notes (One home per fact, b38 to b42, 14 Dec) were folded into these files on 18 Dec. Their original text is in git history (`git show 01f81f0:V2-GUIDE.md`).
