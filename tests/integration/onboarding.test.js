import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { JSDOM, VirtualConsole } from 'jsdom'

const root = process.cwd()
const worker = (await import(path.join(root, 'dist/index.js'))).default
const shell = await (await worker.request('/')).text()
const bundle = await readFile(path.join(root, 'public/static/js/app.js'), 'utf8')
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function boot(saved = null) {
  const errors = []
  const console = new VirtualConsole()
  console.on('jsdomError', (error) => errors.push(error.message))
  const dom = new JSDOM(shell, { url: 'https://workspace.test/', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: console })
  const { window } = dom
  window.fetch = async () => new Response('{}', { status: 200 })
  window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
  window.scrollTo = () => {}
  window.HTMLCanvasElement.prototype.getContext = () => null
  if (saved) window.localStorage.setItem('kcc_state_v1', saved)
  window.eval(bundle)
  await wait(700)
  return { window, errors, close: () => window.close() }
}

for (const exit of ['skip', 'begin', 'escape', 'backdrop']) {
  test(`onboarding ${exit} closes the tour and stays dismissed on reload`, async () => {
    const first = await boot()
    const { window } = first
    const $ = (selector) => window.document.querySelector(selector)
    try {
      assert.ok($('[data-onboarding-overlay]'), 'a fresh workspace offers the tour')
      if (exit === 'begin') {
        $('[data-onboarding-next]').click()
        assert.equal($('[data-onboarding-salutation]').value, '', 'the optional form does not invent a salutation')
        $('[data-onboarding-name]').value = 'Asha'
        $('[data-onboarding-salutation]').value = 'Mx. Rivera'
        for (let i = 0; i < 4; i++) $('[data-onboarding-next]').click()
        $('[data-onboarding-close]').click()
      } else if (exit === 'skip') {
        $('[data-onboarding-skip]').click()
      } else if (exit === 'escape') {
        $('[data-onboarding-overlay]').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      } else {
        $('[data-onboarding-overlay]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
      }
      const saved = window.localStorage.getItem('kcc_state_v1')
      const state = JSON.parse(saved)
      assert.equal(state.onboarding.seen, true, 'completion is persisted immediately')
      if (exit === 'begin') {
        assert.equal(state.settings.userName, 'Asha')
        assert.equal(state.settings.salutation, 'Mx. Rivera')
      }
      await wait(250)
      assert.equal($('[data-onboarding-overlay]'), null, 'the overlay no longer blocks the workspace')
      assert.deepEqual(first.errors, [])
      first.close()
      const reloaded = await boot(saved)
      try {
        assert.equal(reloaded.window.document.querySelector('[data-onboarding-overlay]'), null)
        assert.deepEqual(reloaded.errors, [])
      } finally { reloaded.close() }
    } finally { first.close() }
  })
}
