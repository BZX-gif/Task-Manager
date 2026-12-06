# RITUALS — write what you want to follow, then check it

> One line for each thing you want to follow, one checker for each line, and a
> streak that counts the days you actually kept it. All of it on one page.

Rituals is the tenth chapter of PAPER. It used to be a ledger with a heatmap, a
month grid and a separate editor dialog. It is now deliberately one surface with
one loop:

```
write a line  →  check it off when you keep it today  →  the streak grows
```

It opens in its own room — the **garden room** at first light — and keeps the
rest of the product's language: the scene hero, the glass sheet, the PAPER type
ramp, the same navigation.

---

## 1 · The page

| Surface | What it does |
|---|---|
| Streak banner | Today's ring (`checked / written`), one honest sentence, and four real figures: the check-in streak, the best streak, how many rules you follow, and how many are checked today. |
| Write it | A composer that is always on the page. Type one line and press **Follow this**; the rule is saved and appears below at once. Six optional starters fill the field — they never save behind your back. An empty submit explains itself beside the input. |
| Today's check-in | One row per rule: a checker, the rule's line, whether today is kept, its current run, its best run when it is longer, and its last seven days as a small strip. |
| Remove | A quiet × on each row stops the rule and shows an **Undo** toast. Its recorded check-ins stay in the log, so undoing restores the full history. |

There is exactly **one** composer and **one** `#ritual-title` on the page. The
command palette and the `R` shortcut call `CC.openRitualEditor()`, which brings
the ritual page forward and focuses that composer. There is no second editor and
no modal to get stranded in.

The Command Center still carries one quiet line of the same data — today's ring,
the next un-checked rule and a check button — and renders nothing at all until
the first rule exists.

## 2 · The counting contract

| Concept | Definition |
|---|---|
| Check | `state.rituals.log["YYYY-MM-DD"][ritualId] = true`. One check per rule per day, reversible from the same checker. |
| Current run | Consecutive days kept, counting back from today. Today is skipped while it is still open, so an unfinished morning never breaks a run. |
| Best run | The longest consecutive run of kept days on record. |
| Check-in streak | Consecutive days on which **at least one** rule was checked. This is the headline number: showing up is the achievement. Today stays open in exactly the same way. |
| Birthday | A rule is only judged from the day it was written (`dayKey`). Earlier days are neither kept nor missed, so a new rule can never show a poor rate on its first morning. |
| Missed day | The run restarts at one on the next kept day. Nothing is deleted, nothing is a debt. |

The page treats every rule as a **daily** check-in. A rule saved by an older
build with a weekday list keeps its data; the page simply shows and counts it as
a daily line. The library still exposes the weekday helpers (`daysForPreset`,
`ritualDue`) that the dashboard strip and the data model use.

## 3 · Data

Schema **v9**, additive over v8. No record is touched by this page change.

```js
state.rituals = {
  rituals: [
    {
      id, title, note,
      tone: 'speech' | 'body' | 'mind' | 'work' | 'people' | 'order' | 'custom',
      days: [0..6],          // 0 = Sunday, matching weekdayOf()
      everyDay: boolean,     // convenience mirror of days.length === 7
      important, pinned,
      archived,              // archived rules keep their history and stop appearing
      createdAt, editedAt,
      dayKey                 // the day it was written — the start of its record
    }
  ],
  log: { "YYYY-MM-DD": { [ritualId]: true } }
}
```

Loading is defensive in the same way as the rest of the store: an unknown tone
becomes `custom`, an empty weekday list becomes every day, a tick for an unknown
rule or an invalid day is dropped, and a rule with no title is not invented.
Backups report `rituals` and `ritualTicks` in their counts. The three pure
streak helpers are `ritualStreak` (one rule), `checkInStreak` (the page
headline) and `ritualOverview` (the scene facts).

## 4 · The room

| Piece | Value |
|---|---|
| Route | `/rituals` — served by the Worker, readable as a deep link, written by the router like every other chapter |
| Scene | `garden` (`public/assets/atmospheres/rituals/discipline-garden.webp` + `-sm.webp`) |
| First paint | the inline bootstrap sets `data-scene=garden` and preloads the small frame before CSS paints |
| Offline | the small frame is in the service-worker shell cache (`v6-1-0`) |
| Sheet | the styles live at the end of `public/static/worlds.css`, so it stays the final cascade layer |
| Facts | `Kept today`, `Best run`, `Rules` — read from the same store the page renders |

The photograph was generated from an architectural prompt (warm modernist garden
room, olive trees in terracotta, still pool, notebook on an oak table; no text,
people or interface), then shipped as a 2560 × 1429 WebP and a 1280 × 714
first-paint WebP. The PNG master is not committed.

## 5 · Access

- `R` opens Rituals (`P` is still PAPER, `O` Forecast, `J` Journal).
- ⌘K → *Open Rituals*, or *Write a new rule* to land in the composer.
- The sidebar lists it under **KNOWLEDGE**, between Journal and Analytics.
- `?seed=rituals` seeds a five-rule demonstration workspace **once**, and only
  when it is asked for explicitly and no rituals exist yet. The default
  workspace is untouched.

## 6 · Verification

`tests/unit/rituals.test.js` holds the maths: normalisation, presets, the log,
due-ness, the per-rule streak (open today, missed days, rest days, birthdays),
the check-in streak, the day ledger, the v9 migration and the page's design
tokens. `tests/integration/rituals.test.js` drives the real bundle against the
real shell: the deep link, the painted room, one composer and one checker per
rule, the streak figures, checking and un-checking, writing a line, the inline
validation, the starters, removal with undo, the dashboard strip, and an empty
workspace that stays error-free.

`npm run verify` — lint, both typechecks, clean build and the full suite — is
green.
