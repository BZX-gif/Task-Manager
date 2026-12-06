import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const style = await readFile(new URL('../../public/static/style.css', import.meta.url), 'utf8')
const paper = await readFile(new URL('../../public/static/paper.css', import.meta.url), 'utf8')
const worlds = await readFile(new URL('../../public/static/worlds.css', import.meta.url), 'utf8')

test('chart data is visible and the 12-week heatmap has real grid cells', () => {
  assert.match(style, /\.chart-data\s*\{[^}]*display:\s*block/)
  assert.doesNotMatch(style, /\.chart-data\s*\{[^}]*display:\s*none/)
  assert.match(style, /\.analytics-heatmap\s*\{[^}]*display:\s*grid/)
  assert.match(style, /\.analytics-heatmap\s*\{[^}]*grid-template-rows:\s*repeat\(7,\s*12px\)/)
})

test('schedule actions appear on keyboard focus as well as hover', () => {
  assert.match(style, /\.calendar-event:focus-within\s+\.event-actions\s*\{[^}]*opacity:\s*1/)
  assert.match(style, /\.event-actions\s*\{[^}]*pointer-events:\s*none/)
  assert.match(style, /\.calendar-event:focus-within\s+\.event-actions\s*\{[^}]*pointer-events:\s*auto/)
})

test('schedule lines share the event scale and narrow timelines can scroll', () => {
  assert.match(style, /\.timeline-hour\s*\{[^}]*height:\s*var\(--hour-height,\s*64px\)/)
  assert.match(style, /#view-schedule\s+\.calendar-scroll\s*\{[^}]*overflow:\s*auto/)
  assert.match(style, /#view-schedule\s+\.week-grid\s*\{[^}]*min-width:\s*700px/)
  assert.match(style, /#view-schedule\s+\.week-event\s*\{[^}]*position:\s*relative/, 'screen-reader-only text stays inside the scroll lane')
})

test('the mobile scroll area reserves room for the fixed dock', () => {
  assert.match(worlds, /@media \(max-width:\s*767px\)\s*\{[^}]*html\s*\{[^}]*scroll-padding-bottom:\s*calc\(100px\s*\+\s*env\(safe-area-inset-bottom\)\)/)
})

test('the dark photo dashboard keeps dark ink on its light primary actions', () => {
  assert.match(worlds, /#view-dashboard\s+\.btn-primary,#view-dashboard\s+\.btn-primary:hover\s*\{[^}]*color:\s*#24190f/)
  assert.match(worlds, /:root\[data-theme\]\s+\.sidebar\s+\.nav-label\s*\{[^}]*color:\s*#e5d7c4/)
})

test('dialog instructions and validation feedback have readable surfaces', () => {
  assert.match(worlds, /#modal-root\s+\.modal-box\s+\.form-hint\s*\{[^}]*color:\s*var\(--ink-muted\)/)
  assert.match(worlds, /:root\[data-theme=light\]\s+#modal-root\s+:is\(\.form-section,\.capture-preview\)\s*\{[^}]*background:\s*var\(--bg\)/)
  assert.match(worlds, /\.ritual-empty p\s*\{[^}]*color:\s*var\(--ink-muted\)/, 'the rituals empty state is readable')
  assert.match(style, /\.form-feedback\s*\{[^}]*background:\s*var\(--surface-sunken\);color:\s*var\(--text\)/)
  assert.match(style, /\.hyb-lockup-copy\s+small\s*\{[^}]*color:\s*var\(--muted\)/)
  assert.match(style, /\.hyb-quick-field\s*\{[^}]*grid-template-columns:\s*minmax\(0,1fr\) auto/)
  assert.match(style, /\.hyb-quick-field\s+\.hyb-quick-icon\s*\{[^}]*pointer-events:\s*none/)
})

test('populated HYB cards and overdue actions can fit and wrap', () => {
  assert.match(style, /\.hyb-card-top\s*\{[^}]*grid-template-columns:\s*auto minmax\(0,1fr\)/)
  assert.match(style, /\.hyb-card-side\s*\{[^}]*grid-column:\s*1\s*\/\s*-1[^}]*flex-wrap:\s*wrap/)
  assert.match(style, /\.hyb-card-actions\s+\.icon-btn\s*\{[^}]*flex:\s*none/)
  assert.match(style, /\.hyb-card-title\s+button\s*\{[^}]*max-width:\s*100%[^}]*overflow-wrap:\s*anywhere/)
  assert.match(style, /\.hyb-card-notes\s*\{[^}]*overflow-wrap:\s*anywhere/)
  assert.match(style, /\.hyb-step-chip\s+span\s*\{[^}]*min-width:\s*0[^}]*overflow-wrap:\s*anywhere/)
  assert.match(style, /\.hyb-card-links\s+\.chip\s*\{[^}]*max-width:\s*100%[^}]*overflow-wrap:\s*anywhere/)
  assert.match(style, /\.hyb-attention\s*\{[^}]*flex-direction:\s*column/)
  assert.match(style, /\.hyb-attention-actions\s*\{[^}]*flex-wrap:\s*wrap/)
  assert.match(style, /\.signature-window-track\s*\{[^}]*display:\s*block[^}]*height:\s*4px/)
  assert.match(style, /\.signature-window-track\s+i\s*\{[^}]*display:\s*block[^}]*height:\s*100%[^}]*background:\s*var\(--accent\)/)
})

test('small primary actions keep their primary surface', () => {
  assert.match(paper, /\.btn-small:not\(\.btn-primary\)\s*\{[^}]*background:\s*none/)
  assert.doesNotMatch(paper, /\.btn-ghost,\.btn-secondary,\.btn-small\s*\{[^}]*background:\s*none/)
})
