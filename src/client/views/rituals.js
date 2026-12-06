/* -------------------------------------------------------------------------
   RITUALS — write what you want to follow, check it, keep the streak
   -------------------------------------------------------------------------
   One page, one loop, nothing hidden behind a dialog:

     write a line  →  check it off when you keep it  →  the streak grows

   The composer is always on the page, every rule owns exactly one checker,
   and the streak is counted from the same tick log the rest of the app reads.
   There is no second editor, no duplicate form id, and no modal to get
   stranded in — an empty submit explains itself beside the input and the page
   never leaves its own surface.
   ------------------------------------------------------------------------- */

import { state, commit, currentDayKey } from '../core/store.js'
import { escapeHtml, formFeedback, qs, qsa, scrollToNode, toast } from '../core/dom.js'
import { uid } from '../lib/state.js'
import {
  RITUAL_SUGGESTIONS,
  activeRituals,
  checkInStreak,
  isTicked,
  makeRitual,
  ritualHistory,
  ritualStreak,
  toggleTick,
} from '../lib/rituals.js'
import { icon, pageHeading, bindCommon } from '../ui/common.js'

/** Every rule on this page is a daily check-in. */
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6]
const STREAK_WINDOW = 400
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** The composer's text survives a re-render (the store paints between ticks). */
let composerDraft = ''

const ritualCtx = () => ({ now: Date.now(), uid })
/** Streaks on this page are daily, whatever weekday list an old rule carried. */
const asDaily = (ritual) => ({ ...ritual, days: ALL_DAYS })

function findRitual(id) {
  return state.rituals?.rituals?.find((ritual) => ritual.id === id) || null
}

function streakFor(ritual, today) {
  return ritualStreak(state.rituals, asDaily(ritual), today, { days: STREAK_WINDOW, recentDays: 7 })
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`
}

/* --------------------------------------------------------------- the state */

function overview(today) {
  const rituals = activeRituals(state.rituals)
  const items = rituals.map((ritual) => ({
    ritual,
    streak: streakFor(ritual, today),
    done: isTicked(state.rituals, ritual.id, today),
  }))
  const doneCount = items.filter((item) => item.done).length
  return {
    rituals,
    items,
    doneCount,
    dueCount: items.length,
    checkIn: checkInStreak(state.rituals, today, { days: STREAK_WINDOW }),
  }
}

function summaryLine(ov) {
  if (!ov.dueCount) return 'Nothing is written down yet. Add the first thing you want to follow below.'
  if (ov.doneCount === ov.dueCount) return 'Every rule is checked today. That is the whole practice.'
  if (ov.doneCount === 0) return `${plural(ov.dueCount, 'rule')} waiting for a check. Start with the smallest one.`
  const left = ov.dueCount - ov.doneCount
  return `${ov.doneCount} of ${ov.dueCount} checked today. ${left} to go — no rush.`
}

/* ------------------------------------------------------------- the pieces */

/** The headline ring: how much of today is checked. */
function todayRing(ov) {
  const pct = ov.dueCount ? (ov.doneCount / ov.dueCount) * 100 : 0
  const dashed = 270.18
  const complete = ov.dueCount > 0 && ov.doneCount === ov.dueCount
  return `<div class="ritual-ring ${complete ? 'is-complete' : ''}" role="img"
    aria-label="${ov.dueCount ? `${ov.doneCount} of ${ov.dueCount} rules checked today` : 'Nothing to check today'}">
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <circle class="ring-track" cx="50" cy="50" r="43"/>
      <circle class="ring-value" cx="50" cy="50" r="43" stroke-dasharray="${dashed}" stroke-dashoffset="${dashed * (1 - pct / 100)}"/>
    </svg>
    <div class="ritual-ring-label"><strong>${ov.doneCount}${ov.dueCount ? `<span class="ritual-ring-of">/${ov.dueCount}</span>` : ''}</strong><small>checked</small></div>
  </div>`
}

function overviewHtml(ov, today) {
  const dateLine = new Date(`${today}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
  const headline = !ov.dueCount
    ? 'Write the first thing you want to follow.'
    : ov.doneCount === ov.dueCount
      ? 'You showed up today.'
      : 'Check it off when you keep it.'
  return `<section class="ritual-overview" aria-label="Your streak">
    ${todayRing(ov)}
    <div class="ritual-overview-main">
      <p class="eyebrow ritual-overview-eyebrow">${icon('sun')}Today · ${escapeHtml(dateLine)}</p>
      <h2>${headline}</h2>
      <p class="ritual-overview-line">${escapeHtml(summaryLine(ov))}</p>
      <div class="ritual-figures">
        <div class="ritual-figure"><span>Check-in streak</span><strong>${ov.checkIn.current}d</strong></div>
        <div class="ritual-figure"><span>Best streak</span><strong>${ov.checkIn.best}d</strong></div>
        <div class="ritual-figure"><span>You follow</span><strong>${ov.dueCount}</strong></div>
        <div class="ritual-figure"><span>Checked today</span><strong>${ov.doneCount}/${ov.dueCount}</strong></div>
      </div>
    </div>
  </section>`
}

function composerHtml() {
  return `<section class="ritual-compose" id="ritual-compose" aria-label="Write something you want to follow">
    <div class="ritual-compose-head">
      <div>
        <h3>Write something you want to follow</h3>
        <p class="meta">One line, in your own words. You can check it off right here on this page.</p>
      </div>
      ${icon('leaf')}
    </div>
    <form id="ritual-form" class="ritual-compose-form" novalidate>
      <label class="sr-only" for="ritual-title">Something you want to follow</label>
      <input class="input-field" type="text" id="ritual-title" maxlength="80" autocomplete="off"
        placeholder="e.g. No phone for the first hour" value="${escapeHtml(composerDraft)}">
      <button class="btn-primary" type="submit">${icon('plus')}Follow this</button>
    </form>
    <div class="ritual-suggestions" aria-label="Ideas to start from">
      <span class="ritual-suggestions-label">Need a start?</span>
      ${RITUAL_SUGGESTIONS.slice(0, 6)
        .map((suggestion) => `<button type="button" class="ritual-preset" data-ritual-suggestion="${escapeHtml(suggestion.title)}">${escapeHtml(suggestion.title)}</button>`)
        .join('')}
    </div>
  </section>`
}

function rowHtml(item, today) {
  const { ritual, streak, done } = item
  const week = ritualHistory(state.rituals, asDaily(ritual), today, 7)
  const weekLabel = week
    .map((row) => `${WEEKDAY_SHORT[new Date(`${row.dateKey}T12:00:00`).getDay()]} ${row.done ? 'kept' : 'open'}`)
    .join(', ')
  return `<article class="ritual-row ${done ? 'is-done' : ''}" data-ritual-row="${escapeHtml(ritual.id)}">
    <button type="button" class="ritual-tick ${done ? 'is-done' : ''}" data-ritual-tick="${escapeHtml(ritual.id)}"
      aria-pressed="${done}" aria-label="${done ? 'Uncheck' : 'Check'} “${escapeHtml(ritual.title)}” for today">${icon('check')}</button>
    <div class="ritual-body">
      <p class="ritual-title">${escapeHtml(ritual.title)}</p>
      <p class="ritual-sub">
        <span class="ritual-state">${done ? 'Checked today' : 'Not checked yet'}</span>
        <span class="ritual-sep" aria-hidden="true">·</span>
        <span>${streak.current ? `${streak.current}-day streak` : 'No streak yet'}</span>
        ${streak.best > streak.current ? `<span class="ritual-sep" aria-hidden="true">·</span><span>best ${streak.best}d</span>` : ''}
        ${ritual.note ? `<span class="ritual-sep" aria-hidden="true">·</span><span class="ritual-note">${escapeHtml(ritual.note)}</span>` : ''}
      </p>
      <div class="ritual-week" role="img" aria-label="Last seven days — ${escapeHtml(weekLabel)}">
        ${week.map((row) => `<i class="${row.done ? 'is-kept' : ''} ${row.dateKey === today ? 'is-today' : ''}"></i>`).join('')}
      </div>
    </div>
    <div class="ritual-row-end">
      <span class="ritual-streak ${streak.current >= 3 ? 'is-hot' : ''}" title="Current streak">
        ${icon('bolt')}<strong>${streak.current}</strong><span>day${streak.current === 1 ? '' : 's'}</span>
      </span>
      <button type="button" class="icon-btn ritual-remove" data-ritual-remove="${escapeHtml(ritual.id)}"
        aria-label="Stop following “${escapeHtml(ritual.title)}”" title="Stop following this">${icon('close')}</button>
    </div>
  </article>`
}

function emptyHtml() {
  return `<div class="ritual-empty">
    <span class="ritual-empty-mark">${icon('leaf')}</span>
    <h3>Nothing to follow yet.</h3>
    <p>Write the first thing in the box above — “Talk less”, “Walk after dinner”, “No phone before nine”. Then check it off when you keep it, and the streak begins.</p>
    <button type="button" class="btn-ghost" data-ritual-new>${icon('plus')}Write your first rule</button>
  </div>`
}

function checkInHtml(ov, today) {
  const pct = ov.dueCount ? Math.round((ov.doneCount / ov.dueCount) * 100) : 0
  return `<section class="ritual-checkin" id="ritual-checkin" aria-label="Today's check-in">
    <div class="ritual-checkin-head">
      <div>
        <h3>Today's check-in</h3>
        <p class="meta">${ov.dueCount ? `${ov.doneCount} of ${plural(ov.dueCount, 'rule')} checked · today stays open until the day ends` : 'Your rules will wait here until you write the first one.'}</p>
      </div>
      ${ov.dueCount ? `<span class="chip chip-accent">${pct}%</span>` : ''}
    </div>
    ${ov.dueCount ? `<div class="ritual-list">${ov.items.map((item) => rowHtml(item, today)).join('')}</div>` : emptyHtml()}
  </section>`
}

/* --------------------------------------------------------------- actions */

function commitTick(ritual, dayKey) {
  let result = false
  commit((draft) => {
    result = toggleTick(draft, ritual.id, dayKey)
  })
  return result
}

function focusComposer() {
  const section = document.getElementById('view-rituals')
  if (!section) return
  scrollToNode(qs(section, '#ritual-compose'), { behavior: 'smooth', block: 'start' })
  const input = /** @type {HTMLInputElement|null} */ (qs(section, '#ritual-title'))
  input?.focus({ preventScroll: true })
}

function archiveRitual(id) {
  const ritual = findRitual(id)
  if (!ritual) return
  commit((draft) => {
    const target = draft.rituals?.rituals?.find((item) => item.id === id)
    if (target) target.archived = true
  })
  toast(`“${ritual.title}” is no longer followed. Its check-ins are still saved.`, 'info', {
    action: {
      label: 'Undo',
      onClick: () => {
        commit((draft) => {
          const target = draft.rituals?.rituals?.find((item) => item.id === id)
          if (target) target.archived = false
        })
        toast(`“${ritual.title}” is back.`, 'success')
      },
    },
  })
}

/* ------------------------------------------------------------------ bind */

function bindRitualPage(section, today) {
  bindCommon(section)

  /* the checker — one per rule, on this page */
  qsa(section, '[data-ritual-tick]').forEach((button) =>
    button.addEventListener('click', (event) => {
      event.preventDefault()
      const ritual = findRitual(button.dataset.ritualTick)
      if (!ritual) return
      const nowDone = commitTick(ritual, today)
      button.classList.toggle('is-done', nowDone)
      button.setAttribute('aria-pressed', String(nowDone))
      button.classList.remove('just-ticked')
      void button.offsetWidth
      if (nowDone) button.classList.add('just-ticked')
      const row = button.closest('.ritual-row')
      row?.classList.toggle('is-done', nowDone)
      const streak = streakFor(ritual, today)
      const count = row?.querySelector('.ritual-streak strong')
      if (count) count.textContent = String(streak.current)
      const stateLabel = row?.querySelector('.ritual-state')
      if (stateLabel) stateLabel.textContent = nowDone ? 'Checked today' : 'Not checked yet'
      if (nowDone) {
        toast(streak.current <= 1 ? `Kept. “${ritual.title}” — day one.` : `Kept. “${ritual.title}” — ${streak.current} days in a row.`, 'success')
      }
    }),
  )

  /* remove a rule (reversible, so it never needs a blocking dialog) */
  qsa(section, '[data-ritual-remove]').forEach((button) =>
    button.addEventListener('click', () => archiveRitual(button.dataset.ritualRemove)),
  )

  /* write something */
  const form = /** @type {HTMLFormElement|null} */ (qs(section, '#ritual-form'))
  const input = /** @type {HTMLInputElement|null} */ (qs(section, '#ritual-title'))
  input?.addEventListener('input', () => {
    composerDraft = input.value
  })
  input?.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && input.value) {
      input.value = ''
      composerDraft = ''
    }
  })

  form?.addEventListener('submit', (event) => {
    event.preventDefault()
    const title = (input?.value || '').trim()
    if (!title) {
      input?.focus()
      formFeedback(form, 'Give the rule a name first — even three words is enough.', input)
      return
    }
    commit((draft) => {
      if (!draft.rituals || typeof draft.rituals !== 'object') draft.rituals = { rituals: [], log: {} }
      if (!Array.isArray(draft.rituals.rituals)) draft.rituals.rituals = []
      if (!draft.rituals.log || typeof draft.rituals.log !== 'object') draft.rituals.log = {}
      const created = makeRitual({ title }, ritualCtx())
      if (created) draft.rituals.rituals.push(created)
    })
    composerDraft = ''
    if (input) input.value = ''
    toast(`“${title}” is now something you follow. Check it off when you keep it.`, 'success')
  })

  /* a suggested line fills the composer (it never saves behind your back) */
  qsa(section, '[data-ritual-suggestion]').forEach((button) =>
    button.addEventListener('click', () => {
      const value = button.dataset.ritualSuggestion || ''
      composerDraft = value
      if (input) input.value = value
      form?.querySelector('[data-form-feedback]')?.remove()
      input?.focus({ preventScroll: true })
    }),
  )

  /* the opening actions stay on the page */
  qsa(section, '[data-ritual-new]').forEach((button) => button.addEventListener('click', () => focusComposer()))
  qs(section, '[data-ritual-scroll]')?.addEventListener('click', () => {
    const checkin = qs(section, '#ritual-checkin')
    scrollToNode(checkin, { behavior: 'smooth', block: 'start' })
    const first = checkin?.querySelector('[data-ritual-tick]')
    first?.focus({ preventScroll: true })
  })
}

/* --------------------------------------------------------------- render */

export function renderRituals() {
  /** @type {any} */
  const section = document.getElementById('view-rituals')
  if (!section) return
  const today = currentDayKey()
  const ov = overview(today)
  const heroActions = `<button class="btn-primary" type="button" data-ritual-new>${icon('plus')}Write something</button><button class="btn-ghost" type="button" data-ritual-scroll>${icon('check')}Today's check-in</button>`

  section.innerHTML = `
    ${pageHeading(
      'YOUR OWN RULES',
      'Write it. Check it. Keep the streak.',
      'Name the things you want to follow — one line each. Check one off when you keep it today, and the streak counts the days you did. Everything happens on this page.',
      heroActions,
    )}
    <div class="rituals-page">
      ${overviewHtml(ov, today)}
      ${composerHtml()}
      ${checkInHtml(ov, today)}
    </div>`

  bindRitualPage(section, today)
  return section
}

/**
 * The command palette and the keyboard shortcuts call this. There is no
 * separate editor any more: it brings the ritual page forward and puts the
 * cursor in the composer. `id` (when given) also scrolls that rule into view.
 */
export function openRitualEditor(id = null) {
  /** @type {any} */ const section = document.getElementById('view-rituals')
  if (!section || section.classList.contains('hidden')) {
    if (window.CC && typeof window.CC.switchView === 'function') window.CC.switchView('rituals')
  }
  // The view may have painted synchronously above; find it again.
  const live = /** @type {any} */ (document.getElementById('view-rituals'))
  if (!live) return
  if (id) {
    const row = qsa(live, '[data-ritual-row]').find((node) => node.dataset.ritualRow === id)
    if (row) {
      scrollToNode(row, { behavior: 'smooth', block: 'center' })
      const tick = row.querySelector('[data-ritual-tick]')
      tick?.focus({ preventScroll: true })
      return
    }
  }
  focusComposer()
}
