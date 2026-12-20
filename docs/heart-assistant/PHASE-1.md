# Heart Assistant, Phase 1: the global companion

A small heart mascot on every page. It knows which page the visitor is on, suggests one next step at a time from local rules, and opens a short guide. It has no chat, makes no network request beyond loading its own files, and cannot see answers or estimates.

Base commit: `1dfa83c` on `main`, which already contains the Knowledge Centre. The brief asked for a new worktree and a `feature/heart-assistant` branch; the work was done in the one project folder on local `main` instead, following the owner's later rule. Nothing is pushed or deployed.

## Pictures

Desktop, 1440 × 900: home with greeting, home panel, Assessment; input help, Assessment panel, quiet mode; hidden mode, results, Knowledge hub; topic, Explorer, Explorer tip; Explorer panel, quiet, hidden.

![Desktop](pictures/desktop.webp)

Phone, 390 × 844: the same states in the same order, then the end of the guided form.

![Phone](pictures/phone.webp)

## What the code looks like (Step 0)

1. **Shell.** `src/app/layout.tsx` wraps every page, so the assistant is mounted there. Most pages use `AppShell` (`src/components/shell/AppNav.tsx`); Home and `/platform-status` do not. There is no bottom navigation on phones: the sidebar becomes a drawer. Layers: header 20, **assistant 24**, drawer scrim 25, reading progress 40, sidebar 50, Home header 1000. The panel is a native modal dialog, above all of them.
2. **Styling.** Plain CSS with `--cv-*` tokens in `globals.css` and `app-shell.css`. `app-shell.css` is not loaded on Home, so the assistant carries fallback values. framer-motion is installed but not used here.
3. **Routes.** `/`, `/about`, `/assessment`, `/explorer`, `/knowledge`, `/knowledge/[slug]` (`exercise-stress-test`, `thallium-stress-test`, `reading-your-result`), `/platform-status`, `/research`, `/research-studio`, `/research/evaluations`, `/research/workspace`, `/support`. **There is no results route**: the result appears inside `/assessment`. The assistant recognises it by whether the results section exists, without reading it.
4. **Explorer selection.** `select(id)` in `UnifiedExplorer.tsx`, which now also tells the assistant the structure id. `/explorer?s=<id>` selects a structure, but only when the page loads.
5. **Assessment inputs.** `age`, `sex`, `trestbps`, `chol`, `fbs`, `restecg`, `thalach`, `exang`, `oldpeak`, `slope`, `cp`, `ca`, `thal`. Number boxes and choices both carry the id as their `name`, which is all the assistant reads.
6. **The small purple icon** bottom right is not in this codebase. It is the floating button of a browser extension, so there was nothing to remove.
7. **Performance script.** `docs/explorer-performance/measure.mjs`: `PLAYWRIGHT_FROM=<folder> node measure.mjs <url> <out.json>`, and `table.py` for the comparison.

## Events

| Event | Carries | Sent when |
| --- | --- | --- |
| `route` | path, page kind | The address changes, or a result appears or goes |
| `interaction` | whether it was in a form field | Press, key, wheel, touch, scroll or input; at most one a second, never pointer movement |
| `explorer-select` | structure id, or none | The Explorer's selection changes, or a link opened one |
| `assessment-field-focus` | input id, or none | An Assessment input gains or loses focus |
| `knowledge-topic-view` | topic slug | A topic opens |

`typing` and `none` were added to the brief's payloads, so that help does not appear while someone answers or after they leave the input. An `input` listener was added for the same reason. Neither reads the key or the value.

## Rules and copy

| Page | When | Bubble | Button |
| --- | --- | --- | --- |
| First page of a session | 2 s | Hi, I'm your Heart Assistant. Want a quick look around? | Show me (panel) / Not now |
| Home | Pause | Not sure where to start? The Assessment is a good first step. | Open the Assessment |
| Assessment | Same input for 8 s, no typing; at most 2 a visit | Not sure what this input means? I can explain it. | Explain it: that input's Knowledge Centre entry |
| Assessment | Pause | Take your time. Tap me if an input is unclear. | Show help (panel) |
| Results | 3 s after it appears | Want to know how to read this estimate? It isn't a diagnosis. | Read how: "Reading your result" |
| Topic | 45 s and 70% scrolled | Nice. Ready for the next topic? | The next topic's title; silent on the last topic |
| Knowledge hub | Pause | A good place to start: The exercise stress test. | Open the topic |
| Explorer | 20 s after a selection, nothing since | From the right ventricle, blood goes next to the pulmonary trunk. | Got it |
| Explorer | Pause, nothing selected | Tap any part of the heart to learn what it does. | None |

A pause is 75 s without interaction and 30 s without typing. Time in a hidden tab does not count. Other limits: 90 s between bubbles, 10 minutes before a rule repeats, three bubbles a session besides the greeting, and quiet mode after two dismissals in a row. Every destination exists, so no rule was left out.

## Decisions to check

- **Links from the Assessment and results open a new tab.** Leaving that page clears what the visitor entered.
- **The Explorer tip states the fact** instead of asking a question, because it cannot select the next part without reloading the whole heart. It uses the facts already cited in the information panel, and stays silent where those name no single next structure. It covers 11 structures.
- **The mascot does not breathe on the Explorer.** See Performance.
- **On phones, bubbles appear under the header**, not above the mascot, where they covered the home page's buttons and the very input they were about. On the Explorer they stay above the mascot.
- **Position.** Bottom right everywhere, except bottom left of the heart's card on the Explorer. There it avoids the camera buttons and the information panel.

## Performance on the Explorer

Before → with the assistant. One run each, headless Brave, RTX 3050 Laptop, 144 Hz.

| Interaction | FPS while moving | Worst frame ms | Tasks >50 ms | Longest ms | Click to paint ms | React commits | Draw calls | Triangles | Shaders built | Requests |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1. Load until the heart shows | 4.5 → 2.8 | 708.3 → 555.5 | 5 → 4 | 547 → 528 | n/a → n/a | 9 → 14 | 145 → 145 | 1.66 M → 1.66 M | 45 → 45 | 50 → 53 |
| 2. Idle 5 s | n/a → n/a | 9.9 → 7.3 | 0 → 0 | 0 → 0 | n/a → n/a | 0 → 0 | 0 → 0 | 0.00 M → 0.00 M | 0 → 0 | 0 → 0 |
| 3. Orbit by drag | 143.7 → 144 | 12.5 → 10.1 | 0 → 0 | 0 → 0 | 16 → 16 | 1 → 1 | 145 → 145 | 1.66 M → 1.66 M | 0 → 0 | 0 → 0 |
| 4. Hover | 140.5 → 140.5 | 13.8 → 13.9 | 0 → 0 | 0 → 0 | n/a → n/a | 2 → 3 | 145 → 145 | 1.66 M → 1.66 M | 0 → 0 | 0 → 0 |
| 5. Five sidebar items | 135.7 → 135.3 | 48.5 → 55.6 | 0 → 0 | 0 → 0 | 24-56 → 24-104 | 20 → 20 | 76 → 76 | 0.84 M → 0.84 M | 0 → 0 | 5 → 5 |
| 6. Select, Isolate, back | 138.4 → 137.8 | 69.5 → 48.6 | 1 → 0 | 69 → 0 | 56, 24, 16 → 56, 24 | 16 → 16 | 202 → 202 | 1.85 M → 1.85 M | 0 → 0 | 2 → 2 |
| 7. Outside, Inside, Cut, Outside (first use) | 130.6 → 133 | 118.1 → 90.2 | 2 → 1 | 120 → 88 | 64, 16, 16 → 136, 16, 16 | 13 → 12 | 272 → 272 | 2.71 M → 3.08 M | 0 → 0 | 1 → 1 |
| 7b. The same again | 139.6 → 141.5 | 27.5 → 20.9 | 0 → 0 | 0 → 0 | 16, 32, 16 → 16, 16, 16 | 13 → 13 | 270 → 270 | 2.60 M → 2.60 M | 0 → 0 | 0 → 0 |
| 20 quick clicks | 141.7 → 142.5 | 27.9 → 27.7 | 0 → 0 | 0 → 0 | 16-48 → 16-40 | 23 → 23 | 76 → 76 | 0.84 M → 0.84 M | 0 → 0 | 20 → 20 |

The first version made clicks slower: 32 ms to paint, against 24 ms without the assistant, in all three interleaved comparisons. The cause was the endless breathing animation, so it is off on this page, and quick clicks are back at 16 to 40 ms.

The first click after loading varies a lot between runs (56 to 144 ms). In those comparisons it was slowest with the assistant blocked, so the higher first clicks in rows 5 and 7 are not attributed to it.

## Checks

| Check | Result |
| --- | --- |
| TypeScript, and ESLint on the new files | Clean |
| `npx jest __tests__/heartAssistantEngine.test.ts` | 10 of 10 pass |
| `node scripts/check-assistant-content.ts` | 9 rules, 19 bubbles, 18 destinations: all fine |
| `node scripts/check-assistant-privacy.ts` | 11 files: no Assessment, results or prediction imports, no values read, no requests |
| In the browser | Enter and Space open the panel, Tab stays inside, Esc and a press outside close it, focus returns; quiet and hidden modes survive a reload; absent in fullscreen and print; still with reduced motion; no console errors |

Both scripts were also given a deliberate violation and failed as they should. The whole Jest suite was not run, as the brief asked.

## Not done

- Chat, or any answer to a typed question.
- Expressions other than idle, greeting and attentive, all made from the one hero pose.
- Help with form errors, and celebrating a finished assessment or topic.
- Selecting the next structure from an Explorer tip.
- Tests on a real phone, in Safari or Firefox, or with a screen reader. Where a browser lacks CSS anchor positioning, the mascot uses a simpler fixed position on the Explorer, which has not been looked at.
- On windows between 768 and 1400 px wide, the Explorer tip covers part of the heart until it closes after 12 s.
- The sidebar still lists "AI Heart Assistant" as "Coming Soon". That entry was left alone.
- The artwork's origin and licence: see [ASSETS.md](ASSETS.md).
