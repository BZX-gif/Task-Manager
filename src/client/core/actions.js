import { commit, currentDayKey, rollSeriesForward, state } from './store.js'
import { toast } from './dom.js'
import { scheduleFor } from '../lib/planner.js'
import { addDays, isValidKey } from '../lib/dates.js'
import { uid } from '../lib/state.js'

/** The mission fields that saving a dated schedule can change. */
function scheduledTaskFields(task) {
  return {
    date: task.date, time: task.time, estimateMinutes: task.estimateMinutes,
    title: task.title, cat: task.cat, priority: task.priority,
    protected: task.protected, flexible: task.flexible,
    goalId: task.goalId, projectId: task.projectId, milestoneId: task.milestoneId,
  }
}

/** Every calendar edit is dated and undoable; recurring templates are never rewritten. */
export function saveDay(date, blocks, label = 'Schedule updated', { undoable = true, before = scheduleFor(state,date), taskSnapshots = null, createdTaskIds = [] } = {}) {
  const previousOverride = Array.isArray(state.schedule.days[date]) ? JSON.parse(JSON.stringify(state.schedule.days[date])) : null
  const dayTaskIds = state.tasks.filter((t) => t.date === date).map((t) => t.id)
  const touchedIds = new Set([...dayTaskIds, ...blocks.map((b) => b.taskId).filter(Boolean), ...(taskSnapshots || []).map((t) => t.id), ...createdTaskIds])
  const beforeTasks = new Map(state.tasks.filter((t) => touchedIds.has(t.id)).map((t) => [t.id, scheduledTaskFields(t)]))
  commit((s) => {
    s.schedule.days[date] = blocks
    for (const b of blocks) {
      const task = s.tasks.find((t) => t.id === b.taskId)
      if (task) {
        task.time = b.time; task.estimateMinutes = b.duration; task.date = date
        if (b.title) task.title = b.title
        if (b.cat !== undefined) task.cat = b.cat
        if (b.priority) task.priority = b.priority
        if (b.protected !== undefined) task.protected = !!b.protected
        if (b.flexible !== undefined) task.flexible = !!b.flexible
        if (b.goalId !== undefined) task.goalId = b.goalId
        if (b.projectId !== undefined) task.projectId = b.projectId
        if (b.milestoneId !== undefined) task.milestoneId = b.milestoneId
      }
    }
    // A task block removed from a dated plan becomes unscheduled, never a
    // hidden timed task that reappears on the next render.
    const kept = new Set(blocks.map((b) => b.taskId).filter(Boolean))
    for (const id of dayTaskIds) {
      if (!kept.has(id)) { const task = s.tasks.find((t) => t.id === id); if (task && task.date === date) task.time = null }
    }
    s.schedule.history.push({ id: uid(), at: Date.now(), date, label, before })
    s.schedule.history = s.schedule.history.slice(-30)
  })
  if (label && undoable) {
    const afterDay = JSON.stringify(state.schedule.days[date] ?? null)
    const afterTasks = new Map([...touchedIds].map((id) => [id, JSON.stringify(state.tasks.find((t) => t.id === id) ?? null)]))
    toast(label, 'success', { timeout: 8000, action: { label: 'Undo', onClick: () => {
      // An older Undo must never overwrite newer schedule or mission edits.
      const changed = JSON.stringify(state.schedule.days[date] ?? null) !== afterDay ||
        [...afterTasks].some(([id, snapshot]) => JSON.stringify(state.tasks.find((t) => t.id === id) ?? null) !== snapshot)
      if (changed) {
        toast('The schedule changed after this edit, so Undo was not applied.', 'info')
        return
      }
      commit((s) => {
        if (previousOverride === null) delete s.schedule.days[date]
        else s.schedule.days[date] = previousOverride
        for (const [id, snapshot] of beforeTasks) { const task = s.tasks.find((t) => t.id === id); if (task) Object.assign(task, snapshot) }
        for (const snapshot of taskSnapshots || []) { const task = s.tasks.find((t) => t.id === snapshot.id); if (task) Object.assign(task, snapshot) }
        for (const id of createdTaskIds) { const task = s.tasks.find((t) => t.id === id); if (task) { task.time = null; task.date = date; task.inbox = false } }
      })
      toast('Previous schedule restored', 'info')
    } } })
  } else if (label) toast(label, 'success')
}

/** Only the mission fields changed by moving its scheduled occurrence. */
function movedTaskFields(task) {
  return {
    date: task.date, time: task.time, estimateMinutes: task.estimateMinutes,
    status: task.status, inbox: task.inbox, occurrenceDate: task.occurrenceDate,
    history: (task.history || []).map((entry) => ({ ...entry })),
  }
}

/**
 * Move one occurrence across dates in a single commit. Capture the original
 * overrides (including whether they existed) so Undo restores both days and
 * any linked mission, without turning a recurring template into a frozen day.
 */
export function moveScheduleDay(from, to, block, label = 'Schedule updated') {
  if (!isValidKey(from) || !isValidKey(to) || from === to) return false
  const source = scheduleFor(state, from), destination = scheduleFor(state, to)
  if (!source.some((item) => item.id === block.id)) {
    toast('This block is no longer on the original day.', 'info')
    return false
  }
  if (destination.some((item) => item.id === block.id || (block.taskId && item.taskId === block.taskId))) {
    toast('This block is already on that day.', 'info')
    return false
  }
  const task = block.taskId ? state.tasks.find((item) => item.id === block.taskId) : null
  const taskBefore = task ? movedTaskFields(task) : null
  const affectedDays = new Set([from, to])
  // Remove any stale dated occurrences of a moved mission, as rescheduling the
  // mission elsewhere does. They must also be restorable if the move is undone.
  if (block.taskId) {
    for (const [day, blocks] of Object.entries(state.schedule.days)) {
      if (day !== to && blocks.some((item) => item.taskId === block.taskId)) affectedDays.add(day)
    }
  }
  const beforeDays = new Map([...affectedDays].map((day) => [day, Array.isArray(state.schedule.days[day]) ? JSON.parse(JSON.stringify(state.schedule.days[day])) : null]))
  commit((draft) => {
    draft.schedule.days[from] = source.filter((item) => item.id !== block.id && (!block.taskId || item.taskId !== block.taskId))
    draft.schedule.days[to] = [...destination, block]
    if (block.taskId) {
      for (const day of affectedDays) {
        if (day !== to) draft.schedule.days[day] = draft.schedule.days[day].filter((item) => item.taskId !== block.taskId)
      }
      const live = draft.tasks.find((item) => item.id === block.taskId)
      if (live) {
        live.history = [...(live.history || []), { at: Date.now(), action: 'rescheduled', from: live.date, to, time: block.time }].slice(-100)
        live.date = to
        live.time = block.time
        live.estimateMinutes = block.duration
        live.inbox = false
        if (!live.done) live.status = 'rescheduled'
        if (live.seriesId) live.occurrenceDate = to
      }
    }
    draft.schedule.history.push({ id: uid(), at: Date.now(), date: to, fromDate: from, label, before: destination, beforeFrom: source })
    draft.schedule.history = draft.schedule.history.slice(-30)
  })
  // Undo must not silently overwrite edits made after the move. Compare only
  // the touched day overrides and mission fields, leaving other data alone.
  const afterDays = new Map([...affectedDays].map((day) => [day, JSON.stringify(state.schedule.days[day] ?? null)]))
  const afterTask = task ? JSON.stringify(movedTaskFields(task)) : null
  if (label) toast(label, 'success', { timeout: 8000, action: { label: 'Undo', onClick: () => {
    const liveTask = block.taskId ? state.tasks.find((item) => item.id === block.taskId) : null
    const changed = [...afterDays].some(([day, snapshot]) => JSON.stringify(state.schedule.days[day] ?? null) !== snapshot) ||
      (afterTask !== null && (!liveTask || JSON.stringify(movedTaskFields(liveTask)) !== afterTask))
    if (changed) {
      toast('The schedule changed after this move, so Undo was not applied.', 'info')
      return
    }
    commit((draft) => {
      for (const [day, snapshot] of beforeDays) {
        if (snapshot === null) delete draft.schedule.days[day]
        else draft.schedule.days[day] = snapshot
      }
      if (taskBefore && liveTask) Object.assign(liveTask, taskBefore)
    })
    toast('Previous schedule restored', 'info')
  } } })
  return true
}

export function toggleMission(id) {
  let completed = false
  let title = ''
  commit((s) => {
    const task = s.tasks.find((t) => t.id === id)
    if (!task || task.status === 'cancelled') return
    task.done = !task.done
    title = task.title
    completed = task.done
    task.status = task.done ? 'completed' : 'ready'
    task.completedAt = task.done ? Date.now() : null
    task.history = [...(task.history || []), { at: Date.now(), action: task.done ? 'completed' : 'reopened', date: task.date }].slice(-100)
    if (task.done) rollSeriesForward(task)
    const day = task.date || currentDayKey()
    const log = s.completionLog[day] || (s.completionLog[day] = { ttDone: [], taskDone: [] })
    log.taskDone = log.taskDone.filter((x) => x !== id)
    if (task.done) log.taskDone.push(id)
  })
  if (title) toast(completed ? 'Mission complete. One step forward.' : 'Mission reopened', completed ? 'success' : 'info')
  return completed
}

export function postponeMission(id, date = addDays(currentDayKey(),1)) {
  commit((s) => {
    const task = s.tasks.find((t) => t.id === id)
    if (!task) return
    task.history = [...(task.history || []), { at: Date.now(), action: 'rescheduled', from: task.date, to: date, time: task.time }].slice(-100)
    task.date = date; task.inbox = false; task.status = 'rescheduled'
    if (task.seriesId) task.occurrenceDate = date
    for (const key of Object.keys(s.schedule.days)) {
      if (key !== date) s.schedule.days[key] = s.schedule.days[key].filter((b) => b.taskId !== id)
    }
  })
  toast('Mission moved. Your original commitment is kept in its history.', 'info')
}

export function skipMission(id) {
  commit((s) => {
    const task = s.tasks.find((t) => t.id === id)
    if (!task) return
    task.history = [...(task.history || []), { at: Date.now(), action: 'skipped', date: task.date }].slice(-100)
    task.status = 'cancelled'; task.done = false
  })
  toast('Mission skipped — your focus history is preserved.', 'info')
}

export function applyTheme() {
  const settings = state.settings
  const previousEdition = document.documentElement.dataset.edition || ''
  const theme = settings.theme === 'system' ? (typeof matchMedia==='function'&&matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : settings.theme
  document.documentElement.dataset.theme = theme
  document.documentElement.dataset.accent = settings.accent
  if (settings.premiumUnlocked && ['atelier-300', 'atelier-400', 'monograph-2000', 'obsidian-2000'].includes(settings.premiumEdition)) document.documentElement.dataset.edition = settings.premiumEdition
  else delete document.documentElement.dataset.edition
  const signature = settings.premiumUnlocked && ['monograph-2000', 'obsidian-2000'].includes(settings.premiumEdition)
  const brandLabel = document.querySelector('.brand-name-label')
  const brandDot = document.querySelector('.brand-name-dot')
  const brandHome = document.querySelector('.brand-home')
  if (brandLabel) brandLabel.textContent = signature ? 'HYB' : 'paper'
  if (brandDot) { if (signature) brandDot.setAttribute('hidden', ''); else brandDot.removeAttribute('hidden') }
  brandHome?.setAttribute('aria-label', signature ? 'HYB Crown Studio overview' : 'PAPER home')
  const viewLabel = document.getElementById('breadcrumb-current')?.textContent || 'Command Center'
  document.title = `${viewLabel} · ${signature ? 'HYB' : 'PAPER'}`
  const favicon = document.querySelector('link[rel="icon"]')
  if (favicon) favicon.setAttribute('href', signature ? '/static/favicon-crown.svg' : '/static/favicon.svg')
  if (previousEdition !== (document.documentElement.dataset.edition || '')) {
    document.documentElement.classList.remove('signature-enter')
    requestAnimationFrame(() => document.documentElement.classList.add('signature-enter'))
    setTimeout(() => document.documentElement.classList.remove('signature-enter'), 1100)
  }
  document.documentElement.dataset.signatureFont = ['edition', 'editorial', 'instrument'].includes(settings.signatureFont) ? settings.signatureFont : 'edition'
  document.documentElement.classList.toggle('sidebar-collapsed', !!settings.sidebarCollapsed)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', signature ? (settings.premiumEdition === 'monograph-2000' ? '#e9e1d2' : '#090a0b') : theme === 'light' ? '#f6f4f1' : '#080808')
  const toggle = document.getElementById('theme-toggle')
  toggle?.setAttribute('aria-label', `Switch to ${theme === 'light' ? 'dark' : 'light'} theme`)
}
