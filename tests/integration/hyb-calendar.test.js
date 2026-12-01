/**
 * Integration tests for the 4.4 additions: the HYB button, the HYB deck,
 * HYB Studio and the month calendar.
 *
 *   • the HYB button opens the deck, and a typed sentence is understood
 *     (lane, day, time, length, energy, priority) before anything is saved
 *   • a plan can be finished, put on the real schedule and reopened
 *   • the calendar grid reads the same data as the Schedule: missions, time
 *     blocks, HYB plans, routines, deadlines and journal days
 *   • layers switch off, modes switch over, and a tapped day shows its rail
 *   • HYB Studio groups, filters and searches the same plans
 *   • H / C / Esc drive the deck and the calendar from the keyboard
 *   • plans survive a reload, and a v7 workspace migrates additively to v8
 *
 * Requires `npm run build` first (npm test does that automatically).
 */
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { JSDOM, VirtualConsole } from 'jsdom'

const root = process.cwd()
const worker = (await import(path.join(root, 'dist', 'index.js'))).default
const { STATE_VERSION } = await import(path.join(root, 'src', 'client', 'lib', 'defaults.js'))
const { addDays, dateKey, weekdayOf } = await import(path.join(root, 'src', 'client', 'lib', 'dates.js'))

let shell
let bundle

const settle = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms))
const today = dateKey()
const tomorrow = addDays(today, 1)

function createWindow({ seed = null } = {}) {
  const virtualConsole = new VirtualConsole()
  const errors = []
  virtualConsole.on('jsdomError', (error) => errors.push(error.message))
  virtualConsole.on('error', (message) => errors.push(String(message)))

  const dom = new JSDOM(shell, { url: 'https://command-center.test/', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole })
  const window = dom.window
  window.HTMLCanvasElement.prototype.getContext = () => null
  window.scrollTo = () => {}
  window.fetch = async () => new Response(JSON.stringify({ text: 'ok' }), { status: 200, headers: { 'content-type': 'application/json' } })
  if (seed !== null) window.localStorage.setItem('kcc_state_v1', typeof seed === 'string' ? seed : JSON.stringify(seed))
  return { dom, window, errors }
}

async function boot(options = {}) {
  const { dom, window, errors } = createWindow(options)
  const toasts = []
  window.eval(bundle)

  const container = window.document.getElementById('toast-container')
  new window.MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) if (node.textContent) toasts.push(node.textContent.trim())
    }
  }).observe(container, { childList: true })

  await settle(90)
  const $ = (selector) => window.document.querySelector(selector)
  const $$ = (selector) => Array.from(window.document.querySelectorAll(selector))
  const click = (target) => {
    const node = typeof target === 'string' ? $(target) : target
    assert.ok(node, `element not found: ${target}`)
    node.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }))
    return node
  }
  const type = (target, value) => {
    const node = typeof target === 'string' ? $(target) : target
    assert.ok(node, `element not found: ${target}`)
    node.value = value
    node.dispatchEvent(new window.Event('input', { bubbles: true }))
    return node
  }
  const submit = (target) => {
    const node = typeof target === 'string' ? $(target) : target
    node.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
  }
  const key = (k, options = {}) =>
    window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...options }))
  return { dom, window, errors, toasts, $, $$, click, type, submit, key, state: () => window.CC.getState() }
}

before(async () => {
  shell = await (await worker.request('/')).text()
  bundle = await readFile(path.join(root, 'public', 'static', 'js', 'app.js'), 'utf8')
})

/* ---------------------------------------------------------------- the deck */

test('the shell ships a HYB button, a calendar view and a HYB studio view', async () => {
  const { window, $, $$, errors } = await boot()
  try {
    assert.equal(errors.length, 0, `boot errors: ${errors.join(' | ')}`)
    assert.ok($('#hyb-btn'), 'the topbar HYB button exists')
    assert.ok($('#hyb-fab'), 'the floating HYB button exists for touch screens')
    assert.ok($('.nav-item[data-view="calendar"]'), 'the calendar is in the navigation')
    window.CC.switchView('day')
    assert.ok($('.domain-tab[data-view="hyb"]'), 'HYB lives inside the My Day domain')
    window.CC.switchView('dashboard')
    assert.ok($('#view-calendar'), 'the calendar view section exists')
    assert.ok($('#view-hyb'), 'the HYB studio view section exists')
    assert.equal($$('[data-hyb-trigger]').length >= 3, true, 'topbar, drawer and FAB all trigger the deck')
    assert.equal(typeof window.CC.openHybDeck, 'function')
    assert.equal(typeof window.CC.openHybPlanModal, 'function')
    assert.equal(typeof window.CC.hybInfo, 'function')
    assert.equal(typeof window.CC.openCalendar, 'function')
  } finally {
    window.close()
  }
})

test('the HYB button opens the deck and reads a sentence before saving it', async () => {
  const { window, $, $$, click, type, submit, state, errors } = await boot()
  try {
    click('#hyb-btn')
    await settle(50)
    assert.ok($('.hyb-deck'), 'the deck is open')
    assert.equal($('.hyb-deck').getAttribute('role'), 'dialog')
    assert.equal($('.hyb-mark').textContent, '', 'the decorative dot contains no overflowing label')
    assert.equal($('.hyb-mark').getAttribute('aria-hidden'), 'true')
    assert.match($('.hyb-lockup-copy small').textContent, /Nothing planned yet/)
    assert.ok($('#hyb-quick-input'), 'the one-line quick add is ready')
    assert.equal(state().hyb.plans.length, 0, 'nothing has been written yet')

    type('#hyb-quick-input', `Revision of polity tomorrow 6pm 90m @study ~deep !high`)
    await settle(20)
    const chips = $('#hyb-quick-chips').textContent
    assert.match(chips, /Tomorrow/, 'the parsed day is shown back')
    assert.match(chips, /6:00 pm|18:00/, 'the parsed time is shown back')
    assert.match(chips, /1h 30m/, 'the parsed length is shown back')
    assert.match(chips, /Study/, 'the parsed lane is shown back')
    assert.match(chips, /Deep energy/, 'the parsed energy is shown back')
    assert.match(chips, /high priority/i, 'the parsed priority is shown back')

    submit('#hyb-quick-form')
    await settle(60)
    const plans = state().hyb.plans
    assert.equal(plans.length, 1, 'exactly one plan was written')
    assert.equal(plans[0].title, 'Revision of polity')
    assert.equal(plans[0].date, tomorrow)
    assert.equal(plans[0].startTime, '18:00')
    assert.equal(plans[0].minutes, 90)
    assert.equal(plans[0].kind, 'study')
    assert.equal(plans[0].energy, 'deep')
    assert.equal(plans[0].priority, 'high')
    assert.equal(plans[0].status, 'planned')
    assert.ok($$('.hyb-row').length >= 1, 'the deck lists the new plan')
    assert.match($('#hyb-btn').getAttribute('aria-label'), /HYB/, 'the trigger keeps its label')
  } finally {
    window.close()
  }
})

test('HYB Studio exposes all card actions and can move an overdue plan', async () => {
  const yesterday = addDays(today, -1)
  const plan = (id, title, date) => ({ id, title, date, startTime: '09:00', minutes: 30, kind: 'study', priority: 'medium', energy: 'steady', status: 'planned', repeat: 'none', steps: [], tags: [], log: {} })
  const seed = { version: 9, onboarding: { seen: true }, settings: { reminders: { enabled: false } }, hyb: { plans: [plan('today-plan', 'Today reading', today), plan('old-plan', 'Overdue reading', yesterday)] } }
  const { window, $, $$, click, state, errors } = await boot({ seed })
  try {
    window.CC.switchView('hyb')
    assert.equal($$('[data-hyb-card="today-plan"] .hyb-card-actions button').length, 5)
    assert.ok($('.hyb-attention [data-hyb-tomorrow]'))
    click('[data-hyb-card="today-plan"] [data-hyb-duplicate]')
    await settle()
    assert.equal(state().hyb.plans.length, 3)
    click('.hyb-attention [data-hyb-tomorrow]')
    await settle()
    assert.equal(state().hyb.plans.find((item) => item.id === 'old-plan').date, tomorrow)
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('signature HYB windows reflect plan completion and reopening', async () => {
  const seed = {
    version: 9,
    onboarding: { seen: true },
    settings: { premiumUnlocked: true, premiumEdition: 'monograph-2000', reminders: { enabled: false } },
    hyb: { plans: [{ id: 'window-plan', title: 'Reading window', date: today, startTime: '12:00', minutes: 120, kind: 'study', priority: 'medium', energy: 'steady', status: 'planned', repeat: 'none', steps: [], tags: [], log: {} }] },
  }
  const { window, $, click, state, errors } = await boot({ seed })
  try {
    window.CC.switchView('hyb')
    assert.ok($('[data-signature-window="window-plan"]'))
    click('[data-hyb-card="window-plan"] [data-hyb-toggle]')
    await settle()
    assert.equal(state().hyb.plans[0].status, 'done')
    assert.equal($('.signature-window-status').textContent, 'Completed')
    assert.equal($('.signature-window-track i').style.width, '100%')
    click('[data-hyb-card="window-plan"] [data-hyb-toggle]')
    await settle()
    assert.equal(state().hyb.plans[0].status, 'planned')
    assert.notEqual($('.signature-window-status').textContent, 'Completed')
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('a plan can be finished, put on the schedule and reopened', async () => {
  const { window, click, submit, type, $, $$, state, toasts, errors } = await boot()
  try {
    click('#hyb-btn')
    await settle(40)
    type('#hyb-quick-input', 'Gym and a walk @body 45m')
    submit('#hyb-quick-form')
    await settle(60)
    const plan = state().hyb.plans[0]
    assert.equal(plan.kind, 'body')
    assert.equal(plan.minutes, 45)
    assert.equal(plan.date, today, 'an undated sentence lands on the chosen day')
    assert.match($('#hyb-btn').getAttribute('aria-label'), /^HYB 1 open HYB plan/, 'the accessible name includes the visible HYB count')

    // finish it
    click('.hyb-row [data-hyb-toggle]')
    await settle(60)
    assert.equal(state().hyb.plans[0].status, 'done')
    assert.ok($('.hyb-row.is-done'), 'the row shows the finished state')
    assert.ok(toasts.some((text) => /Done/.test(text)), 'finishing says so')

    // reopen it, then put it on the real schedule
    click('.hyb-row [data-hyb-toggle]')
    await settle(60)
    assert.equal(state().hyb.plans[0].status, 'planned')
    click('.hyb-row [data-hyb-schedule]')
    await settle(80)
    const blocks = state().schedule.days[today] || []
    assert.ok(blocks.some((block) => block.id === `hyb:${plan.id}`), 'the plan became a real time block')
    assert.equal(blocks.find((block) => block.id === `hyb:${plan.id}`).duration, 45)

    // and the Schedule view can see it
    window.CC.switchView('schedule')
    await settle(60)
    assert.match($('#view-schedule').textContent, /Gym and a walk/, 'the block is on the day timeline')
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
    assert.ok($$('#view-schedule [data-event]').length >= 1)
  } finally {
    window.close()
  }
})

test('the full plan editor writes lanes, steps, repeats and links', async () => {
  const { window, $, $$, click, type, submit, state, errors } = await boot()
  try {
    window.CC.openHybPlanModal(null, { date: tomorrow })
    await settle(60)
    assert.ok($('#hyb-plan-form'), 'the editor is open')
    assert.equal($('#hyb-date').value, tomorrow, 'the editor starts on the day you asked for')

    type('#hyb-title', 'Full mock test, timed')
    click('[data-hyb-form-lane="study"]')
    click('[data-hyb-energy="deep"]')
    click('[data-hyb-priority="high"]')
    type('#hyb-minutes', '180')
    $('#hyb-start').value = '09:00'
    $('#hyb-start').dispatchEvent(new window.Event('change', { bubbles: true }))
    $('#hyb-repeat').value = 'weekly'
    $('#hyb-repeat').dispatchEvent(new window.Event('change', { bubbles: true }))
    type('#hyb-tags', 'mock, gs-paper')
    click('[data-hyb-add-step]')
    type('[data-hyb-step-title]', 'Sit the paper without a phone')
    type('#hyb-notes', 'Previous year, exact timing.')
    submit('#hyb-plan-form')
    await settle(80)

    const plans = state().hyb.plans
    assert.equal(plans.length, 1)
    const plan = plans[0]
    assert.equal(plan.title, 'Full mock test, timed')
    assert.equal(plan.kind, 'study')
    assert.equal(plan.energy, 'deep')
    assert.equal(plan.priority, 'high')
    assert.equal(plan.minutes, 180)
    assert.equal(plan.startTime, '09:00')
    assert.equal(plan.repeat, 'weekly')
    assert.equal(plan.tags.join(','), 'mock,gs-paper', 'tags are normalised into a list')
    assert.equal(plan.steps.length, 1)
    assert.equal(plan.steps[0].title, 'Sit the paper without a phone')
    assert.equal(plan.notes, 'Previous year, exact timing.')

    // the studio opens on Today; a plan dated tomorrow shows under "Next 14"
    window.CC.switchView('hyb')
    await settle(70)
    click('[data-hyb-scope="upcoming"]')
    await settle(70)
    assert.match($('#view-hyb').textContent, /Full mock test, timed/, 'HYB Studio lists the plan')
    assert.ok($$('.hyb-card').length >= 1)
    assert.match($('.hyb-card').textContent, /Same weekday/, 'a repeating plan says so')
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

/* ------------------------------------------------------------- calendar */

test('the calendar grid reads missions, blocks, HYB plans, routines and the journal', async () => {
  const seed = {
    version: 7,
    tasks: [
      { id: 'm1', title: 'Write the answer sheet', date: today, time: null, priority: 'high', estimateMinutes: 60, done: false, status: 'ready', inbox: false },
      { id: 'm2', title: 'Timed mock at nine', date: today, time: '09:00', priority: 'medium', estimateMinutes: 90, done: false, status: 'ready', inbox: false },
      { id: 'm3', title: 'Deadline mission', date: null, deadline: addDays(today, 3), priority: 'low', estimateMinutes: 30, done: false, status: 'ready', inbox: false },
    ],
    goals: [{ id: 'g1', title: 'Clear the exam', deadline: addDays(today, 3), category: 'Academic' }],
    routines: [{ id: 'r1', title: 'Morning start', time: '06:00', days: [0, 1, 2, 3, 4, 5, 6], activities: [{ id: 'a1', title: 'Water', duration: 5 }] }],
    journal: { [today]: { note: 'A steady day.', mood: 'good', energy: 'medium' } },
    hyb: { plans: [{ id: 'h1', title: 'Evening revision', date: today, startTime: '18:30', minutes: 60, kind: 'study', priority: 'medium', energy: 'deep', repeat: 'none', status: 'planned', steps: [], tags: [], log: {} }] },
  }
  const { window, $, $$, click, state, errors } = await boot({ seed })
  try {
    click('.nav-item[data-view="calendar"]')
    await settle(80)
    assert.equal($('#view-calendar').classList.contains('hidden'), false, 'the calendar is the visible view')
    assert.match($('#breadcrumb-current').textContent, /Calendar/)

    const cells = $$('.cal-cell')
    assert.ok(cells.length === 35 || cells.length === 42, `a month grid has 35 or 42 cells, saw ${cells.length}`)
    assert.equal($$('.cal-cell.is-today').length, 1, 'exactly one today')
    assert.ok($$('.cal-cell.is-outside').length >= 0)

    const todayCell = $(`.cal-cell[data-cal-day="${today}"]`)
    assert.ok(todayCell, 'today has a cell')
    const text = todayCell.textContent
    assert.equal(todayCell.hasAttribute('aria-label'), false, 'the cell takes its name from the visible day and event chips')
    const summary = window.document.getElementById(todayCell.getAttribute('aria-describedby'))
    assert.match(summary?.textContent || '', /today/i, 'a separate description provides the full date and summary')
    assert.match(text, /Evening revision/, 'the HYB plan is on the grid')
    assert.match(text, /Write the answer sheet/, 'the untimed mission is on the grid')
    assert.ok(todayCell.querySelector('.cal-chip--hyb'), 'HYB chips carry their own lane class')
    assert.ok(todayCell.querySelector('.cal-chip--mission'), 'missions carry their own class')
    assert.ok(todayCell.querySelector('.cal-dot--routine'), 'routines show as quiet dots')
    assert.ok(todayCell.querySelector('.cal-dot--journal'), 'a written journal day is marked')

    // the day rail shows the same day in full, with actions
    const rail = $('.cal-day-card')
    assert.ok(rail, 'the day rail rendered')
    assert.match(rail.textContent, /Evening revision/)
    assert.match(rail.textContent, /Timed mock at nine/)
    assert.ok(rail.querySelector('[data-cal-hyb-toggle]'), 'the rail can finish a HYB plan in place')
    click(rail.querySelector('[data-cal-hyb-toggle]'))
    await settle(70)
    assert.equal(state().hyb.plans[0].status, 'done', 'the calendar writes through the same action')

    // a deadline three days out is visible on its own day
    const deadlineCell = $(`.cal-cell[data-cal-day="${addDays(today, 3)}"]`)
    assert.ok(deadlineCell.querySelector('.cal-dot--deadline'), 'the goal deadline is marked')

    // layers switch off, and the choice is remembered in settings
    click('[data-cal-layer="hyb"]')
    await settle(70)
    assert.equal($(`.cal-cell[data-cal-day="${today}"] .cal-chip--hyb`), null, 'the HYB layer is off')
    assert.equal(state().settings.calendar.layers.hyb, false, 'the layer choice is stored')
    click('[data-cal-layer="hyb"]')
    await settle(70)
    assert.ok($(`.cal-cell[data-cal-day="${today}"] .cal-chip--hyb`), 'and back on again')

    // month navigation
    const monthLabel = $('.cal-nav-label strong').textContent
    click('[data-cal-step="1"]')
    await settle(70)
    assert.notEqual($('.cal-nav-label strong').textContent, monthLabel, 'the month moved')
    click('[data-cal-today]')
    await settle(70)
    assert.equal($('.cal-nav-label strong').textContent, monthLabel, 'Today brings it back')

    // week and agenda modes
    click('[data-cal-mode="week"]')
    await settle(70)
    assert.equal($$('.cal-week-col').length, 7, 'week mode shows seven columns')
    assert.equal(state().settings.calendar.mode, 'week')
    click('[data-cal-mode="agenda"]')
    await settle(70)
    assert.ok($$('.cal-agenda-day').length >= 1, 'agenda mode lists the days that have something on them')
    click('[data-cal-mode="month"]')
    await settle(70)
    assert.ok($$('.cal-cell').length >= 35)
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('on a narrow screen, tapping a calendar day brings its details into view', async () => {
  const { window, $, click } = await boot()
  try {
    window.matchMedia = (query) => ({ matches: query.includes('max-width') || query.includes('reduced-motion') })
    let destination = null
    window.HTMLElement.prototype.scrollIntoView = function (options) {
      if (this.classList.contains('cal-day-card')) destination = { node: this, options }
    }
    window.CC.openCalendar(tomorrow)
    await settle(80)
    click(`.cal-cell[data-cal-day="${tomorrow}"]`)
    assert.equal(destination?.node, $('.cal-day-card'), 'the selected day rail is the scroll target')
    assert.equal(destination?.options.behavior, 'auto', 'reduced motion is respected')
  } finally {
    window.close()
  }
})

test('calendar overflow and settings shortcuts respect reduced motion', async () => {
  const plans = Array.from({ length: 4 }, (_, index) => ({
    id: `more-${index}`, title: `Plan ${index + 1}`, date: tomorrow, minutes: 30,
    kind: 'work', priority: 'medium', energy: 'steady', repeat: 'none', status: 'planned', steps: [], tags: [], log: {},
  }))
  const { window, $, click, errors } = await boot({ seed: { version: 8, hyb: { plans } } })
  try {
    window.matchMedia = (query) => ({ matches: query.includes('reduced-motion') })
    let destination = null
    window.HTMLElement.prototype.scrollIntoView = function (options) { destination = { node: this, options } }
    window.CC.openCalendar(tomorrow)
    await settle(80)
    click(`[data-cal-open-day="${tomorrow}"]`)
    assert.equal(destination?.node, $('.cal-day-card'))
    assert.equal(destination?.options.behavior, 'auto', 'the “more” action does not animate')
    assert.equal(destination?.options.block, 'nearest')

    window.CC.switchView('settings')
    click('[data-settings-section="focus"]')
    assert.equal(destination?.node, $('#settings-focus'))
    assert.equal(destination?.options.behavior, 'auto', 'settings navigation does not animate')
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('the calendar adds a plan for the day you tapped, and opens real editors', async () => {
  const { window, $, $$, click, type, submit, state, errors } = await boot()
  try {
    window.CC.openCalendar(tomorrow)
    await settle(80)
    assert.equal($('#view-calendar').classList.contains('hidden'), false)
    assert.ok($(`.cal-cell.is-selected[data-cal-day="${tomorrow}"]`), 'the requested day is selected')

    // the per-cell plus opens the HYB editor on that day
    click(`.cal-cell[data-cal-day="${tomorrow}"] [data-cal-add]`)
    await settle(70)
    assert.ok($('#hyb-plan-form'), 'the plan editor opened')
    assert.equal($('#hyb-date').value, tomorrow)
    type('#hyb-title', 'Read one chapter')
    submit('#hyb-plan-form')
    await settle(80)
    assert.equal(state().hyb.plans.length, 1)
    assert.equal(state().hyb.plans[0].date, tomorrow)
    assert.match($(`.cal-cell[data-cal-day="${tomorrow}"]`).textContent, /Read one chapter/, 'the grid shows the new plan')

    // the day rail can add a mission too, on the same day
    click('.cal-day-card [data-cal-new-mission]')
    await settle(70)
    assert.ok($('[data-modal-backdrop]'), 'the mission editor opened')
    assert.equal($('#task-date')?.value || $('#task-date')?.getAttribute('value'), tomorrow, 'the mission starts on the selected day')
    window.CC.closeModal()
    await settle(30)

    // putting the plan on the schedule writes a real time block for that day
    click('.cal-day-card [data-cal-hyb-schedule]')
    await settle(90)
    const blocks = state().schedule.days[tomorrow] || []
    assert.ok(blocks.some((block) => block.id === `hyb:${state().hyb.plans[0].id}`), 'the plan is now a time block on that day')
    const railRows = $$('.cal-day-card .cal-day-row--hyb')
    assert.equal(railRows.length, 1, 'a scheduled plan is drawn once, not twice')
    assert.match($('.cal-day-card').textContent, /On the schedule/, 'the rail says it has been placed')

    // opening the schedule from the rail keeps the same date
    click('.cal-day-card [data-cal-open-schedule]')
    await settle(80)
    assert.equal($('#view-schedule').classList.contains('hidden'), false)
    assert.ok($(`#view-schedule [data-common="new-task"][data-date="${tomorrow}"]`), 'the schedule opened on the selected day, not today')
    assert.ok($$('#view-schedule [data-calendar-mode]').length >= 4, 'the schedule now offers a Month mode too')
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

/* --------------------------------------------------------------- studio */

test('HYB Studio groups plans, filters by lane and searches them', async () => {
  const seed = {
    version: 8,
    hyb: {
      plans: [
        { id: 'p1', title: 'Quant drill', date: today, startTime: '07:00', minutes: 60, kind: 'study', priority: 'high', energy: 'deep', repeat: 'none', status: 'planned', steps: [{ id: 's1', title: 'Twenty questions', done: false }], tags: ['mock'], log: {} },
        { id: 'p2', title: 'Long run', date: today, startTime: '06:00', minutes: 45, kind: 'body', priority: 'medium', energy: 'steady', repeat: 'daily', status: 'planned', steps: [], tags: [], log: {} },
        { id: 'p3', title: 'Call the bank', date: null, minutes: 20, kind: 'personal', priority: 'low', energy: 'light', repeat: 'none', status: 'planned', steps: [], tags: [], log: {} },
        { id: 'p4', title: 'Finished thing', date: addDays(today, -1), minutes: 30, kind: 'work', priority: 'medium', energy: 'steady', repeat: 'none', status: 'done', steps: [], tags: [], log: {}, completedAt: Date.now() },
      ],
    },
  }
  const { window, $, $$, click, type, state, errors } = await boot({ seed })
  try {
    window.CC.switchView('hyb')
    await settle(80)
    assert.equal($('#view-hyb').classList.contains('hidden'), false)
    assert.match($('#breadcrumb-current').textContent, /Lightweight plans|HYB/)
    assert.equal($$('.hyb-card').length, 2, 'today shows the two plans that are on today')
    assert.match($('.hyb-metrics').textContent, /Today/, 'the metric strip is there')

    // lane filter
    click('[data-hyb-lane-filter="body"]')
    await settle(70)
    assert.equal($$('.hyb-card').length, 1)
    assert.match($('.hyb-card').textContent, /Long run/)
    click('[data-hyb-lane-filter="body"]')
    await settle(70)
    assert.equal($$('.hyb-card').length, 2, 'the filter toggles back off')

    // scope: everything, then someday, then finished
    click('[data-hyb-scope="all"]')
    await settle(70)
    assert.ok($$('.hyb-card').length >= 3, 'the "everything" scope widens the list')
    click('[data-hyb-scope="someday"]')
    await settle(70)
    assert.match($('#view-hyb').textContent, /Call the bank/, 'the someday shelf shows undated plans')
    click('[data-hyb-scope="done"]')
    await settle(70)
    assert.match($('#view-hyb').textContent, /Finished thing/, 'finished plans collect in their own scope')

    // search
    click('[data-hyb-scope="all"]')
    await settle(70)
    type('#hyb-studio-search', 'quant')
    await settle(70)
    assert.equal($$('.hyb-card').length, 1)
    assert.match($('.hyb-card').textContent, /Quant drill/)
    type('#hyb-studio-search', '')
    await settle(70)
    assert.ok($$('.hyb-card').length >= 3)

    // finishing a plan from the studio is the same action as everywhere else
    click('[data-hyb-scope="today"]')
    await settle(70)
    click('.hyb-card [data-hyb-toggle]')
    await settle(70)
    const finished = state().hyb.plans.filter((plan) => plan.status === 'done' || Object.values(plan.log || {}).includes('done'))
    assert.equal(finished.length, 2, 'the daily plan logged today, the one-day plan changed status')
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

/* ------------------------------------------------------------ keyboard */

test('H opens the deck, C opens the calendar, Esc closes the deck', async () => {
  const { window, $, key, errors } = await boot()
  try {
    key('h')
    await settle(50)
    assert.ok($('.hyb-deck'), 'H opened the deck')
    key('Escape')
    await settle(50)
    assert.equal($('.hyb-deck'), null, 'Esc closed it')

    key('c')
    await settle(60)
    assert.equal($('#view-calendar').classList.contains('hidden'), false, 'C opened the calendar')

    // shortcuts stay quiet while a modal is open
    window.CC.openHybPlanModal()
    await settle(50)
    key('c')
    await settle(50)
    assert.ok($('[data-modal-backdrop]'), 'the editor is still open — C did not fire behind it')
    window.CC.closeModal()
    await settle(30)

    // the shortcut sheet documents the new keys
    window.CC.openShortcuts()
    await settle(50)
    const sheet = $('[data-modal-backdrop]').textContent
    assert.match(sheet, /HYB deck/, 'the deck shortcut is documented')
    assert.match(sheet, /Calendar/, 'the calendar shortcut is documented')
    assert.match(sheet, /Add a HYB plan to that day/, 'the grid keys are documented')
    window.CC.closeModal()

    // and the command palette can reach both
    window.CC.openCommandPalette()
    await settle(50)
    const palette = $('#palette-results').textContent
    assert.match(palette, /HYB/, 'the palette offers the HYB deck')
    window.CC.closeModal()
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

/* --------------------------------------------------------- persistence */

test('HYB plans survive a reload, and a v7 workspace migrates additively', async () => {
  const legacy = {
    version: 7,
    tasks: [{ id: 'keep-1', title: 'An existing mission', date: today, priority: 'high', estimateMinutes: 30, done: false, status: 'ready', inbox: false }],
    journal: { [today]: { note: 'Written before HYB existed.', mood: 'steady' } },
    goals: [{ id: 'g1', title: 'An existing goal' }],
    settings: { accent: 'iris', theme: 'dark' },
  }
  const first = await boot({ seed: legacy })
  try {
    const state = first.state()
    assert.equal(state.version, STATE_VERSION, 'the legacy payload migrated to the current schema')
    assert.equal(state.hyb.plans.length, 0, 'no plans were invented')
    assert.equal(state.tasks.length, 1, 'the mission is intact')
    assert.equal(state.tasks[0].title, 'An existing mission')
    assert.equal(state.journal[today].note, 'Written before HYB existed.', 'the journal is intact')
    assert.equal(state.goals.length, 1)
    assert.equal(state.settings.accent, 'iris', 'stored preferences are untouched')
    // the window realm hands back its own Array/Object prototypes, so compare
    // these by value rather than by structure
    assert.equal(JSON.stringify(state.settings.hyb), JSON.stringify({ defaultMinutes: 60, defaultKind: 'study', showOnCalendar: true, deckOnLoad: false }), 'HYB defaults arrive on migration')
    assert.equal(JSON.stringify(state.settings.calendar.layers), JSON.stringify({ blocks: true, missions: true, hyb: true, routines: true, deadlines: true, journal: true }), 'every calendar layer starts on')
    assert.equal(first.errors.length, 0, `errors: ${first.errors.join(' | ')}`)

    // add a plan, then reload from the persisted payload
    first.window.CC.openHybDeck()
    await settle(40)
    first.type('#hyb-quick-input', 'Night revision @study 40m')
    first.submit('#hyb-quick-form')
    await settle(450) // the store debounces its write by 350ms
    const persisted = JSON.parse(first.window.localStorage.getItem('kcc_state_v1'))
    assert.equal(persisted.hyb.plans.length, 1, 'the plan was written to storage')
    assert.equal(persisted.hyb.plans[0].title, 'Night revision')

    const second = await boot({ seed: persisted })
    try {
      const reloaded = second.state()
      assert.equal(reloaded.hyb.plans.length, 1, 'the plan came back')
      assert.equal(reloaded.hyb.plans[0].kind, 'study')
      assert.equal(reloaded.hyb.plans[0].minutes, 40)
      assert.equal(reloaded.tasks.length, 1, 'and the old mission is still there')
      second.window.CC.switchView('hyb')
      await settle(70)
      assert.match(second.$('#view-hyb').textContent, /Night revision/, 'the studio shows the reloaded plan')
      assert.equal(second.errors.length, 0, `errors: ${second.errors.join(' | ')}`)
    } finally {
      second.window.close()
    }
  } finally {
    first.window.close()
  }
})

test('My Day carries today\u2019s HYB plans and can finish one in place', async () => {
  const seed = {
    version: STATE_VERSION,
    hyb: {
      plans: [
        { id: 'd1', title: 'Evening revision', date: today, startTime: '18:00', minutes: 60, kind: 'study', priority: 'high', energy: 'deep', repeat: 'none', status: 'planned', steps: [], tags: [], log: {} },
        { id: 'd2', title: 'Walk after lunch', date: today, startTime: '13:30', minutes: 25, kind: 'body', priority: 'low', energy: 'light', repeat: 'none', status: 'planned', steps: [], tags: [], log: {} },
      ],
    },
  }
  const { window, $, $$, click, state, errors } = await boot({ seed })
  try {
    window.CC.switchView('day')
    await settle(70)
    const card = $('.hyb-day-card')
    assert.ok(card, 'My Day has a HYB card')
    assert.match(card.textContent, /2\/2|0\/2/, 'it reports progress out of the day\u2019s plans')
    assert.equal($$('.hyb-day-row').length, 2, 'both plans are listed')
    // the card reads the day in clock order, not in the order plans were typed
    assert.match($('.hyb-day-row').textContent, /Walk after lunch/)
    assert.match($('.hyb-day-row.lane-study').textContent, /Evening revision/)
    assert.match($('.hyb-day-row.lane-study').textContent, /Study/, 'the row names its lane')
    assert.match($('.hyb-day-row.lane-study').textContent, /Deep energy/, 'and its energy')

    click('.hyb-day-row.lane-study [data-hyb-day-toggle]')
    await settle(70)
    assert.equal(state().hyb.plans[0].status, 'done', 'ticking it writes through the same action')
    assert.ok($('.hyb-day-row.is-done'), 'the row shows the finished state')
    assert.match($('.hyb-day-card').textContent, /1\/2 done/, 'the header counts it')

    click('.hyb-day-row.lane-study [data-hyb-day-edit]')
    await settle(60)
    assert.ok($('#hyb-plan-form'), 'the plan editor opens from My Day')
    assert.equal($('#hyb-title').value, 'Evening revision')
    window.CC.closeModal()
    await settle(30)

    click('[data-hyb-open-deck]')
    await settle(60)
    assert.ok($('.hyb-deck'), 'and so does the deck')
    window.CC.closeHybDeck()
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('My Day offers the HYB layer when nothing is planned yet', async () => {
  const { window, $, click, errors } = await boot()
  try {
    window.CC.switchView('day')
    await settle(70)
    const card = $('.hyb-day-card')
    assert.ok(card, 'the card is there even with no plans')
    assert.equal($('.hyb-day-row'), null)
    assert.match(card.textContent, /A plan is lighter than a mission/)
    click('.hyb-day-card [data-hyb-open-deck]')
    await settle(60)
    assert.ok($('.hyb-deck'), 'the empty state opens the deck')
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('the one-time deck nudge respects its setting and never repeats', async () => {
  const seed = { version: STATE_VERSION, settings: { hyb: { deckOnLoad: true } } }
  const first = await boot({ seed })
  try {
    await settle(700)
    const briefing = first.$('#briefing-overlay')
    if (briefing) first.window.CC.closeBriefing?.()
    await settle(200)
    assert.equal(first.state().tasks.length, 0, 'the fixture really is a brand-new workspace')
    assert.ok(first.$('.hyb-deck'), 'an empty workspace with the setting on opens the deck once')
    assert.ok(first.state().meta.hybDeckNudged, 'and records that it did')

    const persisted = JSON.parse(first.window.localStorage.getItem('kcc_state_v1'))
    assert.ok(persisted.meta.hybDeckNudged, 'the nudge flag is written to storage')

    const second = await boot({ seed: persisted })
    try {
      await settle(700)
      assert.equal(second.$('.hyb-deck'), null, 'the nudge is a one-time thing')
    } finally {
      second.window.close()
    }
  } finally {
    first.window.close()
  }

  // with the setting off (the default) a fresh workspace is left in peace
  const quiet = await boot()
  try {
    await settle(700)
    assert.equal(quiet.state().settings.hyb.deckOnLoad, false)
    assert.equal(quiet.$('.hyb-deck'), null, 'the deck stays closed unless you ask for it')
    assert.equal(quiet.state().meta.hybDeckNudged, undefined)
  } finally {
    quiet.window.close()
  }
})

test('a repeating plan is finished day by day and never all at once', async () => {
  const seed = {
    version: 8,
    hyb: { plans: [{ id: 'daily-1', title: 'Twenty minutes of revision', date: addDays(today, -3), startTime: '20:00', minutes: 20, kind: 'study', priority: 'medium', energy: 'steady', repeat: 'daily', status: 'planned', steps: [], tags: [], log: {} }] },
  }
  const { window, click, $, state, errors } = await boot({ seed })
  try {
    window.CC.openHybDeck()
    await settle(50)
    assert.ok($('.hyb-row'), 'a daily plan is on today')
    click('.hyb-row [data-hyb-toggle]')
    await settle(70)
    const plan = state().hyb.plans[0]
    assert.equal(plan.status, 'planned', 'the series itself is still open')
    assert.equal(plan.log[today], 'done', 'today is recorded as done')
    assert.equal(Object.keys(plan.log).length, 1, 'no other day was touched')
    assert.equal(window.CC.hybInfo().streak.current >= 1, true, 'the streak sees it')

    // tomorrow is untouched and still waiting
    click('[data-hyb-tab="week"]')
    await settle(60)
    assert.match($('#hyb-root').textContent, /Tomorrow|Twenty minutes/, 'the series continues into the week')
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('the HYB deck keeps keyboard focus inside it while it is open', async () => {
  const { window, $, errors } = await boot()
  try {
    window.CC.openHybDeck()
    await settle(80)
    const root = window.document.getElementById('hyb-root')
    const focusable = [...root.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter((node) => !node.closest('.hidden, [hidden]'))
    assert.ok(focusable.length > 2, 'the deck has real controls')
    const first = focusable[0]
    const last = focusable.at(-1)

    last.focus()
    last.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    assert.equal(window.document.activeElement, first, 'Tab from the last control wraps to the first')

    first.focus()
    first.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }))
    assert.equal(window.document.activeElement, last, 'Shift+Tab from the first wraps to the last')

    window.CC.closeHybDeck()
    await settle(50)
    assert.ok($('#hyb-root').classList.contains('hidden'))
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('schedule events keep separate controls and keyboard actions', async () => {
  const seed = {
    version: 8,
    settings: { onboarding: { seen: true }, protectedTime: [{ id: 'evening', label: 'Evening rest', start: '21:00', end: '22:00', days: [] }] },
    schedule: { days: { [today]: [{ id: 'accessible-block', title: 'Independent work', time: '12:00', duration: 60, status: 'planned' }] }, history: [] },
  }
  const { window, $, click, state, errors } = await boot({ seed })
  try {
    window.CC.switchView('schedule')
    await settle()
    let event = $('[data-event="accessible-block"]')
    assert.equal(event.tagName, 'BUTTON')
    assert.equal(event.querySelector('button'), null, 'editing and completion buttons are not nested')
    assert.match(window.document.getElementById(event.getAttribute('aria-describedby')).textContent, /Space to toggle completion.*arrow to move/)
    assert.ok(event.parentElement.querySelector('[data-block-toggle]'), 'the completion control remains available')
    assert.ok(event.parentElement.querySelector('[data-event-delete]'), 'an independent block can still be removed')
    const rest = [...window.document.querySelectorAll('.calendar-event-text')].find((node) => node.textContent.includes('Evening rest'))
    assert.ok(rest, 'protected settings windows are visible without a misleading button')
    assert.match(rest.textContent, /managed in Settings/)
    assert.equal(rest.querySelector('button'), null)
    assert.ok(parseInt($('.day-timeline').style.height, 10) >= 14 * 64, 'late protected time extends the timeline')

    event.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }))
    await settle()
    assert.equal(state().schedule.days[today].find((block) => block.id === 'accessible-block').time, '12:15', 'Alt+Down moves the block 15 minutes')

    event = $('[data-event="accessible-block"]')
    event.dispatchEvent(new window.KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }))
    await settle()
    assert.ok(state().completionLog[today].ttDone.includes('accessible-block'), 'Space marks the block complete')
    assert.match($('[data-block-toggle="accessible-block"]').getAttribute('aria-label'), /^Reopen /)
    click('[data-block-toggle="accessible-block"]')
    await settle()
    assert.ok(!state().completionLog[today].ttDone.includes('accessible-block'), 'the separate button reopens it')

    $('[data-event="accessible-block"]').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    await settle()
    assert.ok($('#schedule-block-form'), 'Enter still opens the editor')
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('protected settings windows appear in day, list and week schedules', async () => {
  const seed = { version: 8, settings: { onboarding: { seen: true }, protectedTime: [{ id: 'rest', label: 'Rest', start: '19:00', end: '20:00', days: [] }] } }
  const { window, $, $$, click, errors } = await boot({ seed })
  try {
    window.CC.switchView('schedule')
    await settle()
    assert.match($('.calendar-event-text').textContent, /Rest/)
    assert.equal($('.calendar-empty-overlay'), null)
    assert.equal($('.day-timeline').style.getPropertyValue('--hour-height'), '64px', 'the grid uses the same scale as event positioning')
    assert.equal($('.calendar-scroll').getAttribute('aria-label'), 'Day schedule')

    click('[data-calendar-mode="list"]')
    const row = $('[data-list-protected="protected:rest"]')
    assert.match(row.textContent, /Rest.*Protected time.*Managed in Settings/)
    assert.equal(row.querySelector('button'), null, 'settings windows do not offer a fake editor or completion action')

    click('[data-calendar-mode="week"]')
    assert.equal($$('[data-week-protected="protected:rest"]').length, 7, 'a daily window is shown on each day')
    assert.equal($('.calendar-scroll').getAttribute('aria-label'), 'Week schedule')
    assert.equal($('[data-week-protected]').querySelector('button'), null)
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('an overnight protected window is counted once and shows both day segments', async () => {
  const seed = { version: 8, settings: { protectedTime: [{ id: 'sleep', label: 'Sleep', start: '23:00', end: '06:00', days: [] }] } }
  const { window, $, $$, click } = await boot({ seed })
  try {
    window.CC.switchView('schedule')
    await settle()
    assert.equal($$('.calendar-event-text').length, 2)
    assert.equal([...$$('.schedule-summary > div')].find((row) => row.textContent.includes('Protected windows')).querySelector('strong').textContent, '1')
    click('[data-calendar-mode="list"]')
    assert.equal($$('[data-list-protected="protected:sleep"]').length, 2)
  } finally {
    window.close()
  }
})

test('moving a time block to another day preserves it and Undo restores both days', async () => {
  const seed = {
    version: 8,
    onboarding: { seen: true },
    settings: { protectedTime: [], reminders: { enabled: false } },
    schedule: { days: {
      [today]: [{ id: 'move-block', title: 'Original block', time: '10:00', duration: 60, status: 'planned' }],
      [tomorrow]: [{ id: 'keep-block', title: 'Already there', time: '15:00', duration: 30, status: 'planned' }],
    }, history: [] },
  }
  const { window, $, click, type, submit, state, errors } = await boot({ seed })
  try {
    const before = JSON.stringify({ from: state().schedule.days[today], to: state().schedule.days[tomorrow] })
    window.CC.switchView('schedule')
    click('[data-event="move-block"]')
    type('#block-date', tomorrow)
    type('#block-name', 'Moved block')
    type('#block-start', '11:00')
    submit('#schedule-block-form')
    await settle()
    assert.equal($('#schedule-block-form'), null, 'the editor closes only after the move succeeds')
    assert.equal(state().schedule.days[today].some((block) => block.id === 'move-block'), false)
    const moved = state().schedule.days[tomorrow].find((block) => block.id === 'move-block')
    assert.ok(moved, 'the block exists on the destination day')
    assert.equal(moved.title, 'Moved block')
    assert.equal(moved.time, '11:00')
    assert.ok(state().schedule.days[tomorrow].some((block) => block.id === 'keep-block'), 'other commitments remain')
    await settle(450)
    assert.ok(JSON.parse(window.localStorage.getItem('kcc_state_v1')).schedule.days[tomorrow].some((block) => block.id === 'move-block'), 'the move is persisted')
    click('#toast-container .toast-action')
    await settle(450)
    assert.equal(JSON.stringify({ from: state().schedule.days[today], to: state().schedule.days[tomorrow] }), before, 'Undo restores both original days')
    const persisted = JSON.parse(window.localStorage.getItem('kcc_state_v1'))
    assert.equal(JSON.stringify({ from: persisted.schedule.days[today], to: persisted.schedule.days[tomorrow] }), before, 'Undo is persisted too')
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('a cross-day conflict can be dismissed with Escape without losing the draft', async () => {
  const seed = {
    version: 8,
    onboarding: { seen: true },
    settings: { protectedTime: [{ id: 'rest', label: 'Quiet time', start: '13:00', end: '14:00', days: [] }], reminders: { enabled: false } },
    schedule: { days: { [today]: [{ id: 'draft-block', title: 'Draft block', time: '10:00', duration: 60, status: 'planned' }], [tomorrow]: [] }, history: [] },
  }
  const { window, $, click, type, submit, key, state } = await boot({ seed })
  try {
    window.CC.switchView('schedule')
    click('[data-event="draft-block"]')
    type('#block-date', tomorrow)
    type('#block-name', 'Careful move')
    type('#block-start', '13:00')
    $('#block-start').focus()
    submit('#schedule-block-form')
    await settle()
    assert.match($('[data-modal-box]').textContent, /Protected: Quiet time/)
    key('Escape')
    await settle()
    assert.ok($('#schedule-block-form'), 'Escape closes only the confirmation, not the editor')
    assert.equal($('#block-name').value, 'Careful move')
    assert.equal($('#block-date').value, tomorrow)
    assert.equal(window.document.activeElement.id, 'block-start', 'focus returns to the original editor control')
    assert.ok(state().schedule.days[today].some((block) => block.id === 'draft-block'), 'cancellation preserves the source')
    assert.equal(state().schedule.days[tomorrow].length, 0, 'cancellation does not alter the destination')
    submit('#schedule-block-form')
    await settle()
    click('[data-modal-box] [data-modal-close]')
    await settle()
    assert.equal($('#block-name').value, 'Careful move', 'the close button also restores the draft')
    submit('#schedule-block-form')
    await settle()
    const backdrop = $('[data-modal-backdrop]')
    backdrop.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    await settle()
    assert.equal($('#block-name').value, 'Careful move', 'backdrop dismissal also restores the draft')
    submit('#schedule-block-form')
    await settle()
    click('[data-confirm]')
    await settle()
    assert.equal(state().schedule.days[today].some((block) => block.id === 'draft-block'), false)
    assert.ok(state().schedule.days[tomorrow].some((block) => block.id === 'draft-block'))
    assert.equal(state().settings.protectedTime[0].label, 'Quiet time', 'the protected window is not removed')
  } finally {
    window.close()
  }
})

test('editing a linked mission across days keeps its schedule and metadata in sync', async () => {
  const seed = {
    version: 9,
    onboarding: { seen: true },
    settings: { protectedTime: [], reminders: { enabled: false } },
    tasks: [{ id: 'edit-task', title: 'Original mission', date: today, time: '10:00', estimateMinutes: 30, cat: 'work', status: 'ready', done: false, protected: false, flexible: true }],
    schedule: { days: {
      [today]: [{ id: 'task:edit-task', taskId: 'edit-task', sourceId: 'edit-task', title: 'Original mission', time: '10:00', duration: 30, cat: 'work', status: 'planned', protected: false, flexible: true }],
      [tomorrow]: [],
    }, history: [] },
  }
  const { window, $, click, type, submit, state, errors } = await boot({ seed })
  try {
    window.CC.switchView('schedule')
    click('[data-event="task:edit-task"]')
    type('#task-date', tomorrow)
    type('#task-title', 'Renamed mission')
    type('#task-time', '11:30')
    type('#task-estimate', '45')
    $('#task-cat').value = 'learning'
    $('#task-cat').dispatchEvent(new window.Event('change', { bubbles: true }))
    $('#task-protected').checked = true
    $('#task-flexible').checked = false
    submit('#task-form')
    await settle()
    const task = state().tasks.find((item) => item.id === 'edit-task')
    assert.equal(task.date, tomorrow)
    assert.equal(task.time, '11:30')
    assert.equal(task.estimateMinutes, 45)
    assert.equal(task.title, 'Renamed mission')
    assert.equal(task.cat, 'learning')
    assert.equal(task.protected, true)
    assert.equal(task.flexible, false)
    assert.ok(state().schedule.days[tomorrow].some((block) => block.title === task.title))
    assert.equal(state().schedule.days[today].some((block) => block.taskId === task.id), false)
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('a destination with the same block does not overwrite either day', async () => {
  const seed = {
    version: 8,
    onboarding: { seen: true },
    settings: { protectedTime: [], reminders: { enabled: false } },
    schedule: { days: {
      [today]: [{ id: 'shared-id', title: 'Today version', time: '10:00', duration: 60, status: 'planned' }],
      [tomorrow]: [{ id: 'shared-id', title: 'Tomorrow version', time: '15:00', duration: 60, status: 'planned' }],
    }, history: [] },
  }
  const { window, $, click, type, submit, state } = await boot({ seed })
  try {
    const before = JSON.stringify({ from: state().schedule.days[today], to: state().schedule.days[tomorrow] })
    window.CC.switchView('schedule')
    click('[data-event="shared-id"]')
    type('#block-date', tomorrow)
    submit('#schedule-block-form')
    await settle()
    assert.equal(JSON.stringify({ from: state().schedule.days[today], to: state().schedule.days[tomorrow] }), before)
    assert.ok($('#schedule-block-form'), 'the user can choose another date')
    assert.match($('#schedule-block-form [role="alert"]').textContent, /already on that day/i, 'the warning is visible inside the editor')
  } finally {
    window.close()
  }
})

test('week-dragging a mission checks protected time and can be undone on both days', async () => {
  const target = addDays(today, weekdayOf(today) === 0 ? -1 : 1)
  const staleDay = addDays(today, 8)
  const seed = {
    version: 8,
    onboarding: { seen: true },
    settings: { protectedTime: [{ id: 'rest', label: 'Quiet time', start: '09:30', end: '10:30', days: [weekdayOf(target)] }], reminders: { enabled: false } },
    tasks: [{ id: 'drag-task', title: 'A mission to move', date: today, time: '10:00', estimateMinutes: 30, status: 'ready', done: false }],
    schedule: { days: {
      [today]: [{ id: 'task:drag-task', taskId: 'drag-task', sourceId: 'drag-task', title: 'A mission to move', time: '10:00', duration: 30, status: 'planned' }],
      [target]: [{ id: 'keep-block', title: 'Keep this', time: '15:00', duration: 30, status: 'planned' }],
      [staleDay]: [{ id: 'stale-copy', taskId: 'drag-task', title: 'A stale occurrence', time: '10:00', duration: 30, status: 'planned' }],
    }, history: [] },
  }
  const { window, $, click, state, errors } = await boot({ seed })
  try {
    const before = JSON.stringify({ from: state().schedule.days[today], to: state().schedule.days[target], stale: state().schedule.days[staleDay] })
    const beforeTask = JSON.stringify(state().tasks.find((task) => task.id === 'drag-task'))
    window.CC.switchView('schedule')
    click('[data-calendar-mode="week"]')
    const drop = () => {
      const event = new window.Event('drop', { bubbles: true, cancelable: true })
      event.dataTransfer = { getData: () => JSON.stringify({ id: 'task:drag-task', date: today }) }
      $(`[data-drop-date="${target}"]`).dispatchEvent(event)
    }
    drop()
    await settle()
    assert.match($('[data-modal-box]').textContent, /Protected: Quiet time/, 'a dragged mission must not bypass protection')
    click('[data-cancel]')
    await settle()
    assert.equal(JSON.stringify({ from: state().schedule.days[today], to: state().schedule.days[target], stale: state().schedule.days[staleDay] }), before)
    assert.equal(state().tasks.find((task) => task.id === 'drag-task').date, today)
    drop()
    await settle()
    click('[data-confirm]')
    await settle()
    assert.equal(state().tasks.find((task) => task.id === 'drag-task').date, target)
    assert.equal(state().schedule.days[today].some((block) => block.taskId === 'drag-task'), false)
    assert.ok(state().schedule.days[target].some((block) => block.taskId === 'drag-task'))
    assert.equal(state().schedule.days[staleDay].some((block) => block.taskId === 'drag-task'), false, 'stale dated copies do not reappear')
    assert.equal(state().settings.protectedTime[0].label, 'Quiet time')
    click('#toast-container .toast-action')
    await settle()
    assert.equal(JSON.stringify({ from: state().schedule.days[today], to: state().schedule.days[target], stale: state().schedule.days[staleDay] }), before)
    assert.equal(JSON.stringify(state().tasks.find((task) => task.id === 'drag-task')), beforeTask, 'Undo restores the mission and its history')
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('Undo restores recurring days without creating frozen overrides', async () => {
  const seed = {
    version: 8,
    onboarding: { seen: true },
    settings: { protectedTime: [], reminders: { enabled: false } },
    timetables: { ssc_cgl_2027: [{ id: 'recurring-block', title: 'Study block', time: '10:00', duration: 30, days: [weekdayOf(today)] }] },
    schedule: { days: {}, history: [] },
  }
  const { window, $, click, type, submit, state } = await boot({ seed })
  try {
    window.CC.switchView('schedule')
    assert.ok($('[data-event="recurring-block"]'))
    assert.equal(Object.hasOwn(state().schedule.days, today), false)
    assert.equal(Object.hasOwn(state().schedule.days, tomorrow), false)
    click('[data-event="recurring-block"]')
    type('#block-date', tomorrow)
    submit('#schedule-block-form')
    await settle()
    assert.ok(state().schedule.days[tomorrow].some((block) => block.id === 'recurring-block'))
    click('#toast-container .toast-action')
    await settle()
    assert.equal(Object.hasOwn(state().schedule.days, today), false, 'the original template-based day is unfrozen')
    assert.equal(Object.hasOwn(state().schedule.days, tomorrow), false, 'the destination is unfrozen too')
    assert.equal(state().timetables.ssc_cgl_2027[0].id, 'recurring-block', 'the recurring template was never changed')
  } finally {
    window.close()
  }
})

test('Undo does not erase schedule edits made after a cross-day move', async () => {
  const seed = {
    version: 8,
    onboarding: { seen: true },
    settings: { protectedTime: [], reminders: { enabled: false } },
    schedule: { days: { [today]: [{ id: 'move-first', title: 'Move first', time: '10:00', duration: 30, status: 'planned' }], [tomorrow]: [] }, history: [] },
  }
  const { window, $, click, type, submit, state } = await boot({ seed })
  try {
    window.CC.switchView('schedule')
    click('[data-event="move-first"]')
    type('#block-date', tomorrow)
    submit('#schedule-block-form')
    await settle()
    const oldUndo = $('#toast-container .toast-action')
    click('[data-add-block]')
    type('#block-name', 'Added after the move')
    type('#block-start', '16:00')
    submit('#schedule-block-form')
    await settle()
    assert.ok(state().schedule.days[tomorrow].some((block) => block.title === 'Added after the move'))
    click(oldUndo)
    await settle()
    assert.ok(state().schedule.days[tomorrow].some((block) => block.id === 'move-first'))
    assert.ok(state().schedule.days[tomorrow].some((block) => block.title === 'Added after the move'), 'a later commitment was not erased')
    assert.match($('#toast-container').textContent, /schedule changed after this move/i)
  } finally {
    window.close()
  }
})

test('same-day Undo restores a template-based day without freezing it', async () => {
  const seed = {
    version: 9,
    onboarding: { seen: true },
    settings: { protectedTime: [], reminders: { enabled: false } },
    timetables: { ssc_cgl_2027: [{ id: 'template-today', title: 'Study time', time: '10:00', duration: 30, days: [weekdayOf(today)] }] },
    schedule: { days: {}, history: [] },
  }
  const { window, $, click, state, errors } = await boot({ seed })
  try {
    window.CC.switchView('schedule')
    const event = $('[data-event="template-today"]')
    event.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }))
    await settle()
    assert.ok(Object.hasOwn(state().schedule.days, today))
    click('#toast-container .toast-action')
    await settle()
    assert.equal(Object.hasOwn(state().schedule.days, today), false, 'Undo returns to the recurring template')
    assert.equal(state().timetables.ssc_cgl_2027[0].time, '10:00')
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('an older same-day Undo cannot erase a more recent schedule edit', async () => {
  const seed = { version: 9, onboarding: { seen: true }, settings: { protectedTime: [], reminders: { enabled: false } }, schedule: { days: { [today]: [] }, history: [] } }
  const { window, $, click, type, submit, state, errors } = await boot({ seed })
  try {
    window.CC.switchView('schedule')
    click('[data-add-block]')
    type('#block-name', 'First commitment')
    type('#block-start', '10:00')
    submit('#schedule-block-form')
    await settle()
    const olderUndo = $('#toast-container .toast-action')
    click('[data-add-block]')
    type('#block-name', 'Later commitment')
    type('#block-start', '12:00')
    submit('#schedule-block-form')
    await settle()
    click(olderUndo)
    await settle()
    assert.ok(state().schedule.days[today].some((block) => block.title === 'First commitment'))
    assert.ok(state().schedule.days[today].some((block) => block.title === 'Later commitment'))
    assert.match($('#toast-container').textContent, /schedule changed after this edit/i)
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('planner Undo restores existing missions and keeps new missions unscheduled', async () => {
  const seed = {
    version: 9,
    onboarding: { seen: true },
    settings: { protectedTime: [], reminders: { enabled: false } },
    tasks: [{ id: 'plan-existing', title: 'Existing mission', date: tomorrow, time: null, estimateMinutes: 30, status: 'ready', done: false, inbox: false }],
    timetables: { ssc_cgl_2027: [] },
    schedule: { days: {}, history: [] },
  }
  const { window, $, click, type, submit, state, errors } = await boot({ seed })
  try {
    const beforeTask = JSON.stringify(state().tasks.find((task) => task.id === 'plan-existing'))
    window.CC.openDayPlanner({ date: tomorrow })
    type('#plan-start', '09:00')
    type('#plan-end', '18:00')
    type('#plan-tasks', 'New planned mission | 30')
    submit('#day-plan-form')
    assert.ok($('[data-apply]'))
    click('[data-apply]')
    await settle()
    assert.ok(state().schedule.days[tomorrow].some((block) => block.taskId === 'plan-existing'))
    const created = state().tasks.find((task) => task.title === 'New planned mission')
    assert.ok(created?.time)
    click('#toast-container .toast-action')
    await settle()
    assert.equal(Object.hasOwn(state().schedule.days, tomorrow), false, 'the template-based day stays unfrozen')
    assert.equal(JSON.stringify(state().tasks.find((task) => task.id === 'plan-existing')), beforeTask)
    assert.equal(state().tasks.find((task) => task.id === created.id).time, null, 'the new mission is kept without a scheduled time')
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('protected-time and mission validation feedback stays visible inside the editor', async () => {
  const seed = { version: 9, onboarding: { seen: true }, settings: { protectedTime: [], reminders: { enabled: false } } }
  const { window, $, click, type, submit, state, errors } = await boot({ seed })
  try {
    window.CC.openProtectedModal()
    type('#protected-label', 'Rest')
    type('#protected-start', '09:00')
    type('#protected-end', '09:00')
    submit('#protected-form')
    assert.match($('#protected-form [role="alert"]').textContent, /different start and end times/)
    assert.equal(state().settings.protectedTime.length, 0)
    type('#protected-end', '10:00')
    assert.equal($('#protected-form [role="alert"]'), null, 'correcting a field clears the message')
    submit('#protected-form')
    await settle()
    assert.equal(state().settings.protectedTime[0].label, 'Rest')

    window.CC.openTaskModal()
    type('#task-title', 'Timed mission')
    type('#task-date', '')
    type('#task-time', '11:00')
    submit('#task-form')
    await settle()
    assert.match($('#task-form [role="alert"]').textContent, /date for a timed mission/)
    type('#task-date', tomorrow)
    assert.equal($('#task-form [role="alert"]'), null)
    submit('#task-form')
    await settle()
    assert.ok(state().tasks.some((task) => task.title === 'Timed mission'))
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('whitespace-only names in settings, goals and projects receive inline feedback', async () => {
  const { window, $, type, submit, state, errors } = await boot({ seed: { version: 9, onboarding: { seen: true } } })
  try {
    const cases = [
      { open: 'openProtectedModal', form: '#protected-form', field: '#protected-label', name: 'Quiet morning', entries: (s) => s.settings.protectedTime, key: 'label' },
      { open: 'openCategoryModal', form: '#category-form', field: '#category-name', name: 'Creative work', entries: (s) => s.categories, key: 'name' },
      { open: 'openGoalModal', form: '#goal-form', field: '#goal-title', name: 'A clear goal', entries: (s) => s.goals, key: 'title' },
      { open: 'openProjectModal', form: '#project-form', field: '#project-title', name: 'A clear project', entries: (s) => s.projects, key: 'title' },
    ]
    for (const entry of cases) {
      const before = entry.entries(state()).length
      window.CC[entry.open]()
      type(entry.field, '   ')
      submit(entry.form)
      assert.match($(`${entry.form} [role="alert"]`).textContent, /name|title/)
      assert.equal(window.document.activeElement, $(entry.field), 'focus returns to the field')
      assert.equal(entry.entries(state()).length, before)
      type(entry.field, entry.name)
      assert.equal($(`${entry.form} [role="alert"]`), null, 'typing clears the error')
      submit(entry.form)
      await settle()
      assert.ok(entry.entries(state()).some((item) => item[entry.key] === entry.name))
    }
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('HYB Studio gives inline validation feedback and accepts the corrected plan', async () => {
  const { window, $, type, submit, state, errors } = await boot({ seed: { version: 9, onboarding: { seen: true } } })
  try {
    window.CC.switchView('hyb')
    submit('#hyb-studio-quick')
    assert.match($('#hyb-studio-quick [role="alert"]').textContent, /plan a name/)
    type('#hyb-studio-input', 'A study plan')
    assert.equal($('#hyb-studio-quick [role="alert"]'), null)
    submit('#hyb-studio-quick')
    await settle()
    assert.ok(state().hyb.plans.some((plan) => plan.title === 'A study plan'))
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('planner and routine editors explain invalid input without hiding it behind the modal', async () => {
  const seed = { version: 9, onboarding: { seen: true }, settings: { protectedTime: [], reminders: { enabled: false } } }
  const { window, $, click, type, submit, state } = await boot({ seed })
  try {
    window.CC.openDayPlanner({ date: tomorrow })
    type('#plan-start', '15:00')
    type('#plan-end', '12:00')
    submit('#day-plan-form')
    assert.match($('#day-plan-form [role="alert"]').textContent, /end after it starts/)
    type('#plan-end', '16:00')
    submit('#day-plan-form')
    assert.match($('#day-plan-form [role="alert"]').textContent, /at least one mission/)
    type('#plan-tasks', 'Read one chapter | 30')
    submit('#day-plan-form')
    await settle()
    assert.ok($('[data-apply]'), 'valid input reaches the proposal')
    window.CC.closeModal()

    window.CC.openRoutineModal()
    type('#routine-title', 'Evening reset')
    submit('#routine-form')
    assert.match($('#routine-form [role="alert"]').textContent, /at least one activity/)
    click('[data-activity-add]')
    type('[data-activity-title]', 'Take a walk')
    submit('#routine-form')
    await settle()
    assert.ok(state().routines.some((routine) => routine.title === 'Evening reset'))
  } finally {
    window.close()
  }
})

test('quick capture, HYB and ritual validation messages remain with their forms', async () => {
  const seed = { version: 9, onboarding: { seen: true }, settings: { protectedTime: [], reminders: { enabled: false } } }
  const { window, $, type, submit, state } = await boot({ seed })
  try {
    window.CC.openQuickCapture()
    submit('#capture-form')
    assert.match($('#capture-form [role="alert"]').textContent, /Type what needs doing/)
    type('#capture-title', 'Capture the idea')
    assert.equal($('#capture-form [role="alert"]'), null)
    submit('#capture-form')
    await settle()
    assert.ok(state().tasks.some((task) => task.title === 'Capture the idea'))

    window.CC.openHybDeck()
    await settle()
    submit('#hyb-quick-form')
    assert.match($('#hyb-quick-form [role="alert"]').textContent, /plan a name/)
    type('#hyb-quick-input', 'Read later')
    assert.equal($('#hyb-quick-form [role="alert"]'), null)
    submit('#hyb-quick-form')
    await settle()
    assert.ok(state().hyb.plans.some((plan) => plan.title === 'Read later'))
    window.CC.closeHybDeck()

    window.CC.openHybPlanModal()
    submit('#hyb-plan-form')
    assert.match($('#hyb-plan-form [role="alert"]').textContent, /plan needs a name/)
    type('#hyb-title', 'Study plan')
    submit('#hyb-plan-form')
    await settle()
    assert.ok(state().hyb.plans.some((plan) => plan.title === 'Study plan'))

    window.CC.openRitualEditor()
    submit('#ritual-form')
    assert.match($('#ritual-form [role="alert"]').textContent, /rule a name/)
    type('#ritual-title', 'A mindful start')
    submit('#ritual-form')
    await settle()
    assert.ok(state().rituals.rituals.some((ritual) => ritual.title === 'A mindful start'))
  } finally {
    window.close()
  }
})

test('an invalid custom focus duration is visible and cannot launch the old duration', async () => {
  const { window, $, click, type, state } = await boot({ seed: { version: 9, onboarding: { seen: true } } })
  try {
    window.CC.openFocusMode()
    click('[data-custom]')
    type('#focus-custom-minutes', '0')
    click('#focus-start')
    assert.ok($('#focus-start'), 'an invalid value cannot launch a session')
    assert.match($('#focus-presets [role="alert"]').textContent, /between 1 and 600/)
    assert.equal(state().focus.active, null)
    type('#focus-custom-minutes', '45')
    assert.equal($('#focus-presets [role="alert"]'), null)
    $('#focus-custom-minutes').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    click('#focus-start')
    await settle()
    assert.match($('.focus-overlay').textContent, /45 MINUTES/)
  } finally {
    window.close()
  }
})

test('Focus Room validates a custom duration before starting', async () => {
  const { window, $, click, type, state, errors } = await boot({ seed: { version: 9, onboarding: { seen: true } } })
  try {
    window.CC.switchView('focus')
    type('#room-custom', '0')
    click('[data-room-start]')
    assert.equal(state().focus.active, null, 'invalid input cannot start the previous duration')
    assert.match($('#view-focus [role="alert"]').textContent, /between 1 and 600/)
    assert.equal(window.document.activeElement, $('#room-custom'))
    type('#room-custom', '37')
    assert.equal($('#view-focus [role="alert"]'), null)
    click('[data-room-start]')
    assert.equal(state().focus.active.plannedMinutes, 37)
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('both focus pickers accept the boundary durations and reject values above them', async () => {
  for (const surface of ['room', 'overlay']) {
    for (const minutes of [1, 600]) {
      const { window, $, click, type, state, errors } = await boot({ seed: { version: 9, onboarding: { seen: true } } })
      try {
        if (surface === 'room') window.CC.switchView('focus')
        else { window.CC.openFocusMode(); click('[data-custom]') }
        const input = surface === 'room' ? '#room-custom' : '#focus-custom-minutes'
        const start = surface === 'room' ? '[data-room-start]' : '#focus-start'
        const alert = surface === 'room' ? '#view-focus [role="alert"]' : '#focus-presets [role="alert"]'
        type(input, '601')
        click(start)
        assert.match($(alert).textContent, /between 1 and 600/)
        assert.equal(state().focus.active, null)
        type(input, String(minutes))
        assert.equal($(alert), null)
        click(start)
        if (surface === 'room') assert.equal(state().focus.active.plannedMinutes, minutes)
        else assert.match($('.focus-overlay').textContent, new RegExp(`${minutes} MINUTE`))
        assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
      } finally {
        window.close()
      }
    }
  }
})

test('Focus Room keeps its controls stable when custom minutes lose focus', async () => {
  const { window, $, click, type, state, errors } = await boot({ seed: { version: 9, onboarding: { seen: true } } })
  try {
    window.CC.switchView('focus')
    const input = type('#room-custom', '42')
    input.dispatchEvent(new window.Event('change', { bubbles: true }))
    assert.equal($('#room-custom'), input, 'a change does not replace the input and start button')
    click('[data-room-start]')
    assert.equal(state().focus.active.plannedMinutes, 42)
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('selecting a focus preset replaces an invalid custom duration', async () => {
  const { window, $, click, type, errors } = await boot({ seed: { version: 9, onboarding: { seen: true } } })
  try {
    window.CC.openFocusMode()
    click('[data-custom]')
    type('#focus-custom-minutes', '0')
    $('#focus-custom-minutes').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    assert.ok($('#focus-presets [role="alert"]'))
    click('#focus-presets [data-minutes="50"]')
    assert.equal($('#focus-custom-minutes'), null)
    assert.equal($('#focus-presets [role="alert"]'), null)
    click('#focus-start')
    assert.match($('.focus-overlay').textContent, /50 MINUTES/)
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('leaving a valid custom duration keeps the next control usable', async () => {
  const { window, $, click, type, errors } = await boot({ seed: { version: 9, onboarding: { seen: true } } })
  try {
    window.CC.openFocusMode()
    click('[data-custom]')
    type('#focus-custom-minutes', '42')
    $('#focus-task').focus()
    assert.equal(window.document.activeElement, $('#focus-task'))
    assert.ok($('#focus-custom-minutes'), 'blur does not move controls underneath an incoming click')
    click('#focus-start')
    assert.match($('.focus-overlay').textContent, /42 MINUTES/)
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('removing a focused custom-duration field does not reenter its blur handler', async () => {
  const { window, $, click, type, errors } = await boot({ seed: { version: 9, onboarding: { seen: true } } })
  try {
    window.CC.openFocusMode()
    const withSynchronousBlur = () => {
      const input = $('#focus-custom-minutes')
      const remove = input.remove.bind(input)
      let calls = 0
      input.remove = () => {
        calls++
        if (calls === 1) input.dispatchEvent(new window.FocusEvent('blur'))
        remove()
      }
      return () => calls
    }
    click('[data-custom]')
    type('#focus-custom-minutes', '45')
    let removalCount = withSynchronousBlur()
    $('#focus-custom-minutes').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    assert.equal(removalCount(), 1, 'Enter removes the input once')
    assert.match($('[data-custom]').textContent, /45/)

    click('[data-custom]')
    type('#focus-custom-minutes', '90')
    removalCount = withSynchronousBlur()
    $('#focus-custom-minutes').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    assert.equal(removalCount(), 1, 'Escape removes the input once')
    assert.match($('[data-custom]').textContent, /45/, 'Escape does not commit the draft')

    click('[data-custom]')
    type('#focus-custom-minutes', '30')
    removalCount = withSynchronousBlur()
    click('#focus-start')
    assert.equal(removalCount(), 1, 'starting directly removes the input once')
    assert.match($('.focus-overlay').textContent, /30 MINUTES/)
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('forecast labels match visible days and chart data is available for every horizon', async () => {
  const { window, $, $$, click, errors } = await boot()
  try {
    window.CC.switchView('forecast')
    await settle()
    for (const [days, heading] of [[7, /next week/i], [14, /next two weeks/i], [30, /next 30 days/i]]) {
      click(`[data-forecast-horizon="${days}"]`)
      await settle()
      assert.match($('#view-forecast h1').textContent, heading)
      const dayButtons = $$('#view-forecast .forecast-days button')
      assert.equal(dayButtons.length, days)
      const day = dayButtons[0]
      assert.equal(day.getAttribute('aria-label'), null, 'the name comes from the visible day text')
      assert.match(day.textContent, /Today/)
      assert.match(window.document.getElementById(day.getAttribute('aria-describedby')).textContent, /committed/)
      assert.equal($$('#view-forecast .chart-data tbody tr').length, days)
    }
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})

test('progress offers a twelve-week data table without 84 tab stops', async () => {
  const { window, $, $$, errors } = await boot()
  try {
    window.CC.switchView('progress')
    await settle()
    assert.equal($$('#analytics-heatmap .heat-cell').length, 84)
    assert.equal($('#analytics-heatmap .analytics-heatmap').getAttribute('aria-hidden'), 'true')
    assert.equal($$('#analytics-heatmap .heat-cell[tabindex]').length, 0)
    const details = $('#analytics-heatmap details')
    assert.match(details.querySelector('summary').textContent, /12-week activity data/)
    assert.equal(details.querySelectorAll('tbody tr').length, 84)
    assert.match(details.querySelector('tbody tr:last-child').textContent, new RegExp(today))
    assert.equal($$('#view-progress .chart-data').length, 3, 'charts and heatmap all expose their underlying data')
    assert.equal(errors.length, 0, `errors: ${errors.join(' | ')}`)
  } finally {
    window.close()
  }
})
