# Archive

Older documents, kept as a record. **They describe the project as it was, not as it is.** Some claims in them were corrected
later. For today's state, read the [README](../../README.md) and the pages in [docs](../).

| Folder | What it is |
|---|---|
| [coursework](coursework/) | Requirements and design documents (PRD, HLD, LLD) and the evidence for a finished course, October to December 2026 |
| [audits](audits/) | Audits and the project dossier, September to November 2026 |
| [plans](plans/) | The plan of December 2026, and the plan for the pulse, the heartbeat count and the linked facts |
| [ai-explanation](ai-explanation/) | The removed explanation written by an outside AI service. It was never switched on |

The code of removed features (payments, the outside AI explanation, the first heart explorer, the coursework checks) is in Git at
the tag `coursework-final`.

Known mistakes in these pages:

- `plans/MASTER-PLAN.md` says the 61 set-aside patients were "checked once". Several experiments scored them.
- `plans/PLAN-pulse-and-facts.md` says code from other projects replaced ours for the ECG and for Maya. That was undone on 31 December 2026:
  our own versions had passed the tests that the replacements failed. Only the pulse still uses the other project's code.
