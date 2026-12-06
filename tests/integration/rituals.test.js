#!/usr/bin/env node
/**
 * RITUALS — the page, end to end.
 *
 * The page has one loop and this suite proves it against the real bundle:
 *
 *   write a line  →  check it off  →  the streak counts the day
 *
 * It also proves the two promises that keep the page calm: an empty submit is
 * explained beside the input (never a dead end), and there is exactly one
 * composer and one id per control, so nothing can collide.
 *
 * Requires `npm run build` first (npm test does that automatically).
 */
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { JSDOM, VirtualConsole } from 'jsdom'

const root = process.cwd()
const worker = (await import(path.join(root, 'dist', 'index.js'))).default
const bundle = await readFile(path.join(root, 'public', 'static', 'js', 'app.js'), 'utf8')
const shell = await (await worker.request('https://paper.test/rituals')).text()

const settle = (ms = 200) => new Promise((resolve) => setTimeout(resolve, ms))

const iso = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

let window
let errors = []

/** A lived-in ritual workspace: four daily rules, with real history behind them. */
async function seedWorkspace() {
  const { emptyState } = await import(path.join(root, 'src/client/lib/state.js'))
  const { DEFAULT_SETTINGS } = await import(path.join(root, 'src/client/lib/defaults.js'))
  const today = new Date()
  const key = iso(today)
  const dayBefore = (n) => iso(new Date(today.getTime() - n * 86400000))
  const seed = emptyState()
  seed.settings = { ...DEFAULT_SETTINGS, ...seed.settings, userName: 'Asha', salutation: 'Sir' }
  seed.onboarding = { seen: true }
  const daily = [0, 1, 2, 3, 4, 5, 6]
  seed.rituals = {
    rituals: [
      { id: 'r1', title: 'Talk less', note: 'Count to three before replying', tone: 'speech', days: daily, createdAt: Date.now() - 12 * 86400000, dayKey: dayBefore(12), archived: false },
      { id: 'r2', title: 'Brush my teeth twice', tone: 'body', days: daily, createdAt: Date.now() - 9 * 86400000, dayKey: dayBefore(9), archived: false },
      { id: 'r3', title: 'No phone for the first hour', tone: 'mind', days: daily, createdAt: Date.now() - 6 * 86400000, dayKey: dayBefore(6), archived: false },
      { id: 'r4', title: 'One deep-work hour', tone: 'work', days: daily, createdAt: Date.now() - 5 * 86400000, dayKey: dayBefore(5), archived: false },
    ],
    log: {},
  }
  for (let i = 1; i <= 8; i++) {
    const row = {}
    if (i <= 5) row.r1 = true
    if (i <= 3) row.r2 = true
    if (Object.keys(row).length) seed.rituals.log[dayBefore(i)] = row
  }
  return { seed, key }
}

before(async () => {
  const vc = new VirtualConsole()
  vc.on('jsdomError', (e) => errors.push(e.message))
  vc.on('error', (m) => errors.push(String(m)))
  const dom = new JSDOM(shell, { url: 'https://paper.test/rituals', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc })
  window = dom.window
  window.fetch = async () => new Response('{"text":"ok"}', { status: 200 })
  window.matchMedia = window.matchMedia || ((q) => ({ matches: false, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }))
  window.scrollTo = () => {}
  window.HTMLCanvasElement.prototype.getContext = () => null
  const { seed } = await seedWorkspace()
  window.localStorage.setItem('kcc_state_v1', JSON.stringify(seed))
  window.eval(bundle)
  await settle(700)
})

after(() => window?.close())

const $ = (sel) => window.document.querySelector(sel)
const $$ = (sel) => [...window.document.querySelectorAll(sel)]
const view = () => $('#view-rituals')
const state = () => window.CC.getState()
const submit = (sel) => $(sel).dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
const type = (sel, value) => {
  const node = $(sel)
  assert.ok(node, `element not found: ${sel}`)
  node.value = value
  node.dispatchEvent(new window.Event('input', { bubbles: true }))
  return node
}

test('the page is a real chapter: routed, painted and named', () => {
  assert.equal(window.location.pathname, '/rituals', 'a deep link keeps its address')
  assert.equal(window.document.documentElement.dataset.scene, 'garden', 'the garden room is painted')
  assert.equal(view().classList.contains('hidden'), false, 'the rituals chapter is open')
  assert.equal($('#breadcrumb-current').textContent, 'Rituals')
  assert.equal($('.sidebar .nav-item.active-nav')?.dataset.view, 'rituals', 'the sidebar marks the chapter')
  const hero = view().querySelector('.scene-hero')
  assert.ok(hero, 'it opens with the shared scene hero')
  assert.match(hero.querySelector('h1').textContent, /Write it\. Check it\./i)
  assert.ok(hero.querySelector('.scene-lede')?.textContent.trim(), 'it gives the chapter a useful introduction')
  assert.ok(hero.querySelector('.scene-facts'), 'the opening reports the user’s actual ritual figures')
})

test('the whole page is one loop: write here, check here, streak here', () => {
  assert.equal($$('#view-rituals [data-ritual-row]').length, 4, 'all four rules are listed')
  assert.equal($$('#view-rituals [data-ritual-tick]').length, 4, 'each rule has exactly one checker')
  assert.ok($('#view-rituals #ritual-compose'), 'the composer lives on the page')
  assert.ok($('#view-rituals #ritual-title'), 'the composer has a title field')
  assert.ok($('#view-rituals #ritual-form'), 'the composer is the only ritual form')
  assert.ok($('#view-rituals #ritual-checkin'), 'today’s check-in lives on the same page')
  assert.ok($('#view-rituals .ritual-ring'), 'the page carries a progress ring')
  assert.match($('#view-rituals .ritual-overview-line').textContent, /4 rules waiting|checked today/, 'and an honest summary line')

  // no duplicate ids anywhere on the page — the old modal + inline editor could collide
  assert.equal(window.document.querySelectorAll('#ritual-title').length, 1)
  assert.equal(window.document.querySelectorAll('#ritual-form').length, 1)
  assert.equal($('#app-modal'), null, 'nothing is hidden behind a modal')
})

test('the streak system reports the real history for each rule', () => {
  const streakOf = (id) => $(`#view-rituals [data-ritual-row="${id}"] .ritual-streak strong`).textContent
  assert.equal(streakOf('r1'), '5', 'five days kept in a row, with today still open')
  assert.equal(streakOf('r2'), '3')
  assert.equal(streakOf('r3'), '0', 'a rule with no checks has no streak yet')

  const figures = $$('#view-rituals .ritual-figure').map((node) => node.textContent)
  assert.equal(figures.length, 4)
  assert.match(figures[0], /Check-in streak5d/, 'the headline streak counts days you showed up')
  assert.match(figures[1], /Best streak5d/)
  assert.match(figures[3], /Checked today0\/4/)
})

test('checking a rule records it, and the streak grows on the same page', async () => {
  const key = window.CC.todayKey()
  $('#view-rituals [data-ritual-row="r1"] [data-ritual-tick]').click()
  await settle(280)
  assert.equal(state().rituals.log[key]?.r1, true, 'the check is written to the store')
  assert.equal($('#view-rituals [data-ritual-row="r1"] [data-ritual-tick]').getAttribute('aria-pressed'), 'true')
  assert.ok($('#view-rituals [data-ritual-row="r1"]').classList.contains('is-done'), 'the row shows it is kept')
  assert.equal($('#view-rituals [data-ritual-row="r1"] .ritual-streak strong').textContent, '6', 'today adds to the run')
  assert.match($('#toast-container').textContent, /6 days in a row/)

  // and it is reversible from the same checker
  $('#view-rituals [data-ritual-row="r1"] [data-ritual-tick]').click()
  await settle(280)
  assert.equal(state().rituals.log[key]?.r1, undefined, 'unchecking removes the tick')
  assert.equal($('#view-rituals [data-ritual-row="r1"] .ritual-streak strong').textContent, '5')
})

test('writing a line saves it and it appears at once', async () => {
  const before = state().rituals.rituals.length
  type('#ritual-title', 'Put the phone down by ten')
  submit('#ritual-form')
  await settle(320)
  assert.equal(state().rituals.rituals.length, before + 1, 'the rule was saved')
  const added = state().rituals.rituals.at(-1)
  assert.equal(added.title, 'Put the phone down by ten')
  assert.equal(added.dayKey, window.CC.todayKey(), 'it is stamped with the day it was written')
  assert.equal(added.days.length, 7, 'it is a daily check-in')
  assert.ok($(`#view-rituals [data-ritual-row="${added.id}"]`), 'it is on the page immediately')
  assert.equal($('#ritual-title').value, '', 'the composer is ready for the next line')
  assert.equal($('#ritual-form [role="alert"]'), null, 'no stale validation message')
})

test('an empty line is explained beside the input, and nothing is invented', async () => {
  const before = state().rituals.rituals.length
  submit('#ritual-form')
  const alert = $('#ritual-form [role="alert"]')
  assert.ok(alert, 'the form explains itself in place')
  assert.match(alert.textContent, /rule a name/)
  assert.equal(state().rituals.rituals.length, before, 'nothing was saved')
  type('#ritual-title', 'Walk after dinner')
  assert.equal($('#ritual-form [role="alert"]'), null, 'typing clears the message')
})

test('an idea fills the composer, and only a submit saves it', async () => {
  const before = state().rituals.rituals.length
  const idea = $$('#view-rituals [data-ritual-suggestion]').find((button) => button.dataset.ritualSuggestion === 'Talk less')
  assert.ok(idea, 'the starters are on the page')
  idea.click()
  assert.equal($('#ritual-title').value, 'Talk less')
  assert.equal(state().rituals.rituals.length, before, 'clicking an idea never saves behind your back')
  type('#ritual-title', '')
})

test('a rule can be stopped, and the undo brings it back', async () => {
  $('#view-rituals [data-ritual-row="r2"] [data-ritual-remove]').click()
  await settle(260)
  assert.equal(state().rituals.rituals.find((ritual) => ritual.id === 'r2').archived, true)
  assert.equal($('#view-rituals [data-ritual-row="r2"]'), null, 'the row leaves the page')
  const undo = $$('#toast-container .toast-action').find((button) => button.textContent === 'Undo')
  assert.ok(undo, 'the removal is reversible')
  undo.click()
  await settle(280)
  assert.equal(state().rituals.rituals.find((ritual) => ritual.id === 'r2').archived, false)
  assert.ok($('#view-rituals [data-ritual-row="r2"]'), 'the rule returns with its history')
})

test('the Command Center carries one quiet line of the same rules', async () => {
  window.CC.switchView('dashboard')
  await settle(300)
  const strip = $('#view-dashboard .ritual-strip')
  assert.ok(strip, 'the strip is on the dashboard')
  assert.match(strip.textContent, /Your rules/)
  const tick = strip.querySelector('[data-ritual-quick-tick]')
  assert.ok(tick, 'the next un-checked rule can be kept from here')
  const id = tick.dataset.ritualQuickTick
  tick.click()
  await settle(280)
  assert.equal(state().rituals.log[window.CC.todayKey()]?.[id], true, 'and the check is the same record')
})

test('an empty workspace still offers the composer and stays error-free', async () => {
  const seed = window.CC.getState()
  seed.rituals = { rituals: [], log: {} }
  window.localStorage.setItem('kcc_state_v1', JSON.stringify(seed))
  const vc = new VirtualConsole()
  const freshErrors = []
  vc.on('jsdomError', (e) => freshErrors.push(e.message))
  vc.on('error', (m) => freshErrors.push(String(m)))
  const dom = new JSDOM(shell, { url: 'https://paper.test/', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc })
  const fresh = dom.window
  fresh.fetch = async () => new Response('{"text":"ok"}', { status: 200 })
  fresh.matchMedia = fresh.matchMedia || ((q) => ({ matches: false, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }))
  fresh.scrollTo = () => {}
  fresh.HTMLCanvasElement.prototype.getContext = () => null
  fresh.localStorage.setItem('kcc_state_v1', JSON.stringify(seed))
  fresh.eval(bundle)
  await settle(650)
  assert.equal(fresh.document.querySelector('#view-dashboard .ritual-strip'), null, 'a new workspace sees no ritual strip')
  fresh.CC.switchView('rituals')
  await settle(300)
  const section = fresh.document.getElementById('view-rituals')
  assert.ok(section.querySelector('.ritual-empty'), 'the check-in column offers a first rule')
  assert.ok(section.querySelector('#ritual-title'), 'the composer is still on the page')
  assert.equal(section.querySelectorAll('[data-ritual-tick]').length, 0)

  // writing from the empty state works on the same page
  const title = section.querySelector('#ritual-title')
  title.value = 'Make the bed'
  title.dispatchEvent(new fresh.Event('input', { bubbles: true }))
  section.querySelector('#ritual-form').dispatchEvent(new fresh.Event('submit', { bubbles: true, cancelable: true }))
  await settle(320)
  assert.equal(fresh.CC.getState().rituals.rituals.length, 1)
  assert.ok(section.querySelector('[data-ritual-row]'), 'the first rule appears without leaving the page')
  assert.deepEqual(freshErrors, [], freshErrors.join(' | '))
  dom.window.close()
})

test('the sweep ran without a runtime error', () => {
  assert.deepEqual(errors, [], `console was not silent:\n  ${errors.slice(0, 5).join('\n  ')}`)
})
