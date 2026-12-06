# PAPER · Personal Command Platform

A local-first personal command platform: **what matters today, where your time goes, and how the week is really going**. Every chapter opens into its own original photographic environment, with one persistent glass navigation system.

Command is an original interface with a warm, editorial identity — warm near-black dark mode by default, a warm paper light theme, serif display type with monospace numerals, local SVG icons, restrained motion, and a dedicated mobile dock/drawer. It is a working product, not a landing page: missions, goals, projects, routines, scheduling, focus, analytics, review, reminders, backup/restore and the built-in PAPER intelligence engine are all wired to real browser-local data.

**PAPER** is the chief of staff inside Command. It reasons over your actual workspace — missions, schedule, goals, focus, history — with deterministic, inspectable rules; every statement it makes is labelled as fact, calculation, inference, recommendation or missing information. It prepares changes and never applies them without your confirmation. No account, no server and no external model are required.

## Quick start

```bash
npm install
npm run dev          # builds the client, then starts the Hono/Vite dev server
npm run verify       # lint + both typechecks + production build + full test suite
npm run build        # clean production build → dist/
npm run preview      # Wrangler local preview of the Worker
npm run deploy       # build + deploy to Cloudflare Workers
```

No account, database, paid client dependency or API key is required for the core app. A fresh workspace starts empty; legacy study-plan data is migrated and preserved.

## What works

- **HYB** — the hybrid plan layer and the button that opens it: study, work, body, people, events and ideas in six lanes. A plan is lighter than a mission and heavier than a note — lane, day, optional time, length, energy, steps, tags and links. Type `Mock paper tomorrow 6pm for 3h @study ~deep !high #gs` and every field is mirrored back as a chip before anything is saved. Repeating plans are finished day by day, never all at once, and any plan can be put on the real schedule or turned into a real mission. HYB Studio is the full working surface: scopes, lane/energy filters, search, day groups, week strip, lane balance and streak.
- **Calendar** — one month/week/agenda view over everything the app already stores: time blocks, missions, HYB plans, routines, deadlines and journal days, each a layer you can switch off. Cells carry chips, quiet markers and a load bar; the day rail shows one day in reading order with actions. A HYB plan that has been scheduled is drawn once, in its lane colour, at the time it was actually placed. Arrow keys move, `Enter` opens the day in Schedule, `+` adds a plan to it.
- **Forecast** — the only forward-looking view: committed load for the next 7/14/30 days from the same schedule the planner uses, capacity line, load status per day, clashes, category balance and carried-over work. Rest blocks are never counted as commitments.
- **Journal** — one honest entry a day: what happened, one win, the next step, mood and energy. Thirty-day mood/streak metrics, a gentle summary line and a timeline of recent entries. Local only.
- **Natural-language capture** — quick capture reads “Pay the bill tomorrow at 6pm for 15m !high #work” and shows each detected field as a chip before saving; repetition becomes a real series.
- **Briefing** — opening the app greets you as **“Sir”** (editable), names the one mission that needs you now, and shows the honest shape of the day: score, Top 3, focus minutes, overdue work, the next blocks, tomorrow’s first move and one written intention. An always-visible command strip keeps that next move in sight on every screen; `B` opens the full briefing at any time.
- **Overview / My Day** — time-aware greeting, live clock, today’s command, transparent daily score, Top 3 priorities, upcoming timeline, real weekly chart and quick actions. Secondary surfaces (HYB, Routines, Forecast, Weekly Review) live as domain tabs under the primary page of their domain.
- **Schedule** — day/week/list calendars, dated time blocks, protected windows, conflict warnings, pointer drag, keyboard rescheduling (`Alt + ↑/↓`), task extension that moves only flexible blocks, and legacy study-plan templates.
- **Plan My Day / Recover My Day** — deterministic proposals from real available time. Existing commitments and protected windows stay put; excess work is explicitly deferred. Every row is editable and nothing applies until you accept.
- **Missions** — daily/weekly/long-term/quick horizons, seven statuses, subtasks, deadlines, recurrence, search/filter, quick capture, inbox, reschedule/skip history and goal/project/milestone links.
- **Goals → milestones → projects → missions → time blocks** — connected progress, editable checkpoints, goal detail chains and project list/board/timeline views.
- **Focus Room** — Pomodoro, custom durations, stopwatch, short/long breaks, mission/goal attribution, fullscreen/minimal overlay, daily target and real history. Timer math is timestamp-based and survives pause, tab switches, refresh and reopen.
- **Routines** — ordered activities, weekday schedules, check-ins, consistency history and non-punitive momentum. Missed days are not debts.
- **Rituals** — one page with one loop: write the things you want to follow (*talk less*, *brush twice*, *no phone for the first hour*), check one off when you keep it today, and watch the streak count the days you did. The page carries today's ring, a check-in streak, a best streak, and a seven-day strip per rule; today stays open until the day ends and a missed day is never a debt. The Command Center carries one quiet line of the same data. Local only, schema `v9`.
- **Analytics / Weekly Review** — completion, focus time, planned vs completed, categories, productive days, adherence and consistency from recorded data only; private reflections and next-week planning.
- **PAPER · your chief of staff** — a real intelligence engine, fully local: an executive daily briefing, priorities ranked against your goals and deadlines, honest alerts, time-aware recommendations with their reasons, and prepared actions that execute only after you confirm. The workspace answers questions from your data and says plainly when there is not enough data to judge. An optional external model (server-side key) can be consulted explicitly; the app works completely without it.
- **Command Center** — the opening page: today's command, the day's real shape and a PAPER strip with live alerts, recommendations and goal health, so you can see what the engine sees without asking.
- **Settings** — profile, theme/accent, week start, time format, working hours, focus/break preferences, reminders, categories, protected time, export/import/reset and safety copies.
- **PWA** — installable shell, offline navigation/assets, local data, responsible notification permissions and in-app reminder fallback.

## The forward view

The workspace answers three questions in order: **what needs me now** (the briefing), **what does the next fortnight look like** (Forecast), and **what actually happened** (Journal). The **Calendar** is the same data read as a month, and **HYB** is the layer for everything that is a plan rather than a task. Forecast counts only real commitments from your schedule — sleep and protected windows are excluded — and reports clashes and carried-over work without blame. The Journal stores one entry per day (note, win, next step, mood, energy) inside state schema **v7**; HYB plans and the calendar preferences arrived in **v8**, and your own daily rules arrived in **v9** — each an additive migration with no change to existing records. Quick capture understands dates, times, durations, priorities, categories and repetition, and mirrors every parsed field into the visible controls before anything is saved. See `docs/workspace-4.4.md` for HYB and the calendar, `docs/rituals-7.md` for the rules page and its counting contract, and `docs/workspace-4.3.md` for the earlier behaviour tables and recorded verification.

## The briefing

The briefing is the first thing you see and the fastest way back into the day. It is deterministic: the same records always produce the same next move.

| Surface | What it does |
|---|---|
| Startup briefing | Greets you by your salutation, then names the current mission. Opens once a day by default; configurable to every load or only on request. |
| Command strip | A one-line “At your command, Sir.” under the top bar that always names the next mission, its reason and its time. Updates on every change. |
| Next-move order | Running time block → unfinished Top 3 → most overdue → highest-priority mission today → next scheduled block → newest inbox capture → an honest clear day. |
| Intention | One short sentence per day, saved locally, shown in the greeting, the briefing and PAPER’s context. |
| Spoken briefing | Optional browser-voice reading of the same summary. No audio leaves the device; unsupported browsers simply show the text. |
| Recovery | When earlier work is still open, the briefing offers *Recover my day* without blame. |

Nothing in the briefing is invented and nothing is written except your intention and the “last shown” day. Settings → **Briefing** controls the salutation, when it opens and whether it speaks. The pure model lives in `src/client/lib/briefing.js` and is covered by unit and jsdom integration tests.

## Architecture

| Layer | Choice |
|---|---|
| Edge | Cloudflare Worker + Hono (`src/index.tsx`, `src/worker.ts`, `src/ai.ts`) |
| Client | Vanilla JS ES modules, no UI framework |
| Build | esbuild client bundle, compiled Tailwind, Vite Worker build |
| Charts | locally bundled Chart.js |
| Storage | browser `localStorage`, key `kcc_state_v1`, schema **v9** |
| Typography/icons | warm editorial system: serif display, system UI text, monospace numerals + inline local SVG |

```text
src/client/lib/      pure planning, briefing, score, focus, recurrence, relationships, routines, backup…
src/client/lib/paper/  the PAPER engine: context, priorities, scheduling, reasoning,
                       history, recommendations, intent, prepared actions, memory (pure, offline)
src/client/core/     store, actions, DOM/dialogs, charts, event bus
src/client/ui/       shell chrome, router, focus overlay, capture, reminders, PWA
src/client/views/    Command Center, My Day, Calendar, HYB Studio, Schedule, Missions,
                     Goals, Projects, Routines, Rituals, Focus Room, Analytics,
                     Weekly Review, Journal, Forecast, PAPER workspace, Settings
public/sw.js         versioned offline shell
tests/unit/          pure-domain tests
tests/integration/   real Worker routes + real client bundle in jsdom + AI contract
```

## PAPER and the optional external model

PAPER itself needs no configuration: it is deterministic, runs on this device and answers from your workspace with labelled evidence. Only if you choose "consult the external model" in the PAPER workspace does the browser call `/api/ai`; the Worker adds the credential server-side and returns a sanitized response. The client never receives or stores an API key.

```bash
npx wrangler secret put GEMINI_API_KEY     # production
# local-only alternative: .dev.vars (git-ignored)
```

Without a key or network, PAPER reports the failure honestly and every local capability — briefings, priorities, alerts, recommendations, planner, recovery — keeps working.

## Data safety

- Additive migrations preserve existing IDs, tasks, timetables, completion logs, focus history, journal entries and preferences; exports report HYB plan counts so a backup says what is inside it.
- Pre-upgrade, pre-import, pre-reset and unreadable-data rescue copies are kept when storage permits.
- Import validates the whole file before replacing anything; a safety copy is written first.
- Storage denial/quota failure is reported visibly; the current tab keeps working and export remains available.
- Clearing browser data still erases local data — export backups regularly.

## Keyboard

`B` briefing · `?` keyboard shortcut sheet · `Ctrl/⌘ + K` quick capture · `Ctrl/⌘ + Shift + K` command palette · `H` HYB deck · `C` calendar · `F` Focus Room · `N` capture · `P` PAPER · `J` Journal · `R` Rituals · `O` Forecast · `1–9` main views · `Esc` close/minimise · schedule `Alt + ↑/↓` reschedule · calendar grid arrows / `PageUp` `PageDown` month / `Enter` open day / `Space` or `+` add plan · assistant `Enter` send / `Shift + Enter` newline. The old `assistant` route remains as an alias of the PAPER workspace.

## Verification

The visual system lives in `public/static/system.css` (loaded last, so its tokens win). See `docs/command-5-visual-system.md` for the scale, the depth planes and the defects the redesign fixed.

`npm run verify` runs the project lint, Worker/client typechecks, clean production build and the full Node test suite. 4.5 added contrast floors (`tests/unit/theme-contrast.test.js`) and keyboard/focus contracts to that suite; see `docs/smoothing-4.5.md` for the defect list. The transformation also received headless Chromium interaction/viewport/offline QA; see `docs/command-center-final-report.md` for the recorded results and remaining operational limits. `docs/command-2.0-audit.md` records the architecture audit, the PAPER finding contract and the phase roadmap that drove the COMMAND 2.0 rebuild.
