import { FREQUENCIES, FREQUENCY_LABELS, recurrenceLabel } from '../lib/recurrence.js'
import { isTop3, top3Candidates } from '../lib/top3.js'
import { overdueTasks } from '../lib/score.js'
import { addDays, formatDuration, formatKeyLabel } from '../lib/dates.js'
import { closeModal, confirmDialog, escapeHtml, formFeedback, openModal, qs, qsa, scrollBehavior, toast } from '../core/dom.js'
import { commit, currentDayKey, ensureRecurringOccurrences, rollSeriesForward, state } from '../core/store.js'
import { toggleMission } from '../core/actions.js'
import { saveDay } from '../core/actions.js'
import { scheduleFor, scheduleConflicts } from '../lib/planner.js'
import { goalChain, taskProgress } from '../lib/relationships.js'
import { minutesByTask } from '../lib/focus.js'
import { uid, MISSION_STATUSES } from '../lib/state.js'
import { icon, empty, bindCommon, goalOptions, projectOptions, timeLabel } from '../ui/common.js'
import { paperHeader, sectionTitle, paperCard, progress, priorityMarker, absent, figure } from '../ui/paper.js'
import { categoryColor, categoryName, categoryOptions, priorityRank } from './shared.js'

export const FILTERS=['today','upcoming','inbox','recurring','all','done']
const FILTER_LABELS={today:'Today',upcoming:'Upcoming',inbox:'Inbox',recurring:'Repeating',all:'All missions',done:'Completed'}
const STATUS_LABELS={not_started:'Not started',ready:'Ready',in_progress:'In progress',completed:'Completed',paused:'Paused',rescheduled:'Rescheduled',cancelled:'Skipped'}
let filter='today',searchTerm='',statusFilter='all',categoryFilter='all',horizonFilter='all',showFilters=false
/* the mission currently open as a full page, if any */
let readingMissionId=null
export function setMissionFilter(value){if(FILTERS.includes(value))filter=value}
export function renderTasks(){
  const section=document.getElementById('view-tasks');if(!section)return
  const today=currentDayKey(),list=filteredTasks(today),inboxCount=state.tasks.filter((t)=>t.inbox&&!t.done).length
  if (readingMissionId && !state.tasks.some((t)=>t.id===readingMissionId)) readingMissionId=null
  const reading = readingMissionId ? state.tasks.find((t)=>t.id===readingMissionId) : null
  if (reading) {
    section.innerHTML = missionReading(reading, today)
    bindCommon(section)
    bindMissionReading(section, reading)
    return
  }
  section.innerHTML=`${paperHeader({eyebrow:'The chapters',title:'Your missions.',lede:'Everything you need to move forward. Nothing you don’t.',actions:`<button class="btn-ghost" data-action="quick-capture">${icon('bolt')}Quick capture</button><button class="btn-primary" data-action="new-task">${icon('plus')}New mission</button>`})}<div class="mission-toolbar"><div class="segmented" id="task-filter-seg" aria-label="Filter missions">${FILTERS.map((f)=>`<button data-f="${f}" class="${filter===f?'seg-active':''}" aria-pressed="${filter===f}">${FILTER_LABELS[f]}${f==='inbox'&&inboxCount?` <span class="count-badge">${inboxCount}</span>`:''}</button>`).join('')}</div><button class="icon-btn ${showFilters?'is-selected':''}" data-show-filters aria-label="More filters" aria-expanded="${showFilters}">${icon('filter')}</button></div><div class="filter-row"><div class="toolbar-search">${icon('search')}<input class="input-field" placeholder="Search your missions…" value="${escapeHtml(searchTerm)}" data-task-search aria-label="Search missions"></div><span class="meta">${state.tasks.filter((t)=>!t.done&&t.status!=='cancelled').length} open missions</span></div>${showFilters?`<div class="advanced-filters"><label class="field-label">Status<select class="input-field" data-status-filter><option value="all">Any status</option>${MISSION_STATUSES.map((s)=>`<option value="${s}" ${statusFilter===s?'selected':''}>${STATUS_LABELS[s]}</option>`).join('')}</select></label><label class="field-label">Area<select class="input-field" data-category-filter><option value="all">All categories</option>${categoryOptions(categoryFilter)}</select></label><label class="field-label">Horizon<select class="input-field" data-horizon-filter>${[['all','Any horizon'],['daily','Daily'],['weekly','This week'],['long_term','Long term'],['quick','Quick win']].map(([v,l])=>`<option value="${v}" ${horizonFilter===v?'selected':''}>${l}</option>`).join('')}</select></label><button class="text-button" data-clear-filters>Clear filters</button></div>`:''}<div class="task-list-surface"><div class="list-heading"><div><p>YOUR NEXT STEPS</p><h3>${FILTER_LABELS[filter]}</h3></div><span data-task-count>${list.length} mission${list.length===1?'':'s'}</span></div><div data-task-list>${list.length?list.map((t)=>taskRowHtml(t,today)).join(''):emptyStateForFilter()}</div></div><div class="mission-footer">${icon('shield')}Your missions and focus history stay on this device.</div>`
  bindCommon(section)
  qsa(section,'#task-filter-seg button').forEach((b)=>b.addEventListener('click',()=>{filter=b.dataset.f;renderTasks()}))
  const search=qs(section,'[data-task-search]');search.addEventListener('input',()=>{searchTerm=search.value;const rows=filteredTasks(currentDayKey());qs(section, '[data-task-list]').innerHTML=rows.length?rows.map((t)=>taskRowHtml(t,currentDayKey())).join(''):emptyStateForFilter();qs(section, '[data-task-count]').textContent=`${rows.length} mission${rows.length===1?'':'s'}`;bindRows(section)})
  qs(section, '[data-show-filters]').addEventListener('click',()=>{showFilters=!showFilters;renderTasks()})
  for(const [selector,setter] of /** @type {any[]} */([['[data-status-filter]',(v)=>statusFilter=v],['[data-category-filter]',(v)=>categoryFilter=v],['[data-horizon-filter]',(v)=>horizonFilter=v]]))qs(section, selector)?.addEventListener('change',(e)=>{setter(e.target.value);renderTasks()})
  qs(section, '[data-clear-filters]')?.addEventListener('click',()=>{statusFilter=categoryFilter=horizonFilter='all';renderTasks()})
  qsa(section, '[data-action]').forEach((b)=>b.addEventListener('click',()=>{if(b.dataset.action==='new-task')openTaskModal();else window.CC.openQuickCapture({inbox:b.dataset.action==='quick-capture-inbox'})}))
  bindRows(section)
}
/* ------------------------------------------------------- the mission workspace

   A mission opens as a spread, not a dialog: the brief in the main column, the
   particulars in the margin, and the record of what happened along the foot.
   Everything here is read from the mission itself — objective, deadline,
   progress, milestones, connected project and goal, its own history. */

function missionReading(task, today) {
  const chain = goalChain(state, task)
  const project = task.projectId ? state.projects.find((p) => p.id === task.projectId) : null
  const goal = chain?.goal || (task.goalId ? state.goals.find((g) => g.id === task.goalId) : null)
  const milestone = goal?.milestones?.find((m) => m.id === task.milestoneId) || null
  const subtasks = task.subtasks || []
  const subDone = subtasks.filter((x) => x.done).length
  const pct = taskProgress(task)
  const focused = minutesByTask(state.focus.sessions, task.id)
  const overdue = !task.done && task.status !== 'cancelled' && task.date && task.date < today
  const history = (task.history || []).slice(-12).reverse()
  const siblings = state.tasks.filter((t) => t.id !== task.id && project && t.projectId === project.id)

  const header = paperHeader({
    eyebrow: overdue ? 'Overdue' : task.done ? 'Completed' : 'A mission',
    title: task.title,
    lede: task.description || 'No description written yet. Open the mission to add the detail that matters.',
    actions: `<button class="btn-ghost" data-mission-back>${icon('left')}All missions</button>
      <button class="btn-ghost" data-mission-edit="${escapeHtml(task.id)}">${icon('edit')}Edit</button>
      ${task.done
        ? `<button class="btn-ghost" data-task-toggle="${escapeHtml(task.id)}">${icon('check')}Reopen</button>`
        : `<button class="btn-primary" data-mission-focus="${escapeHtml(task.id)}">${icon('focus')}Focus on this</button>`}`,
  })

  const margin = `<aside class="paper-stack paper-reading-margin">
    ${paperCard({
      title: 'Where it stands',
      body: `<div class="paper-reading-figures">
        ${figure(`${pct}<small>%</small>`, 'Complete')}
        ${figure(task.date ? formatKeyLabel(task.date, { weekday: false }) : '—', 'Planned')}
        ${figure(task.deadline ? formatKeyLabel(task.deadline, { weekday: false }) : '—', 'Due')}
        ${figure(formatDuration(focused), 'Focused')}
      </div>
      ${progress(pct, { label: subtasks.length ? `${subDone} of ${subtasks.length} steps` : 'No steps written' })}`,
    })}
    ${paperCard({
      title: 'The particulars',
      body: `<dl class="paper-facts">
        <div><dt>Status</dt><dd>${escapeHtml(STATUS_LABELS[task.status] || 'Ready')}</dd></div>
        <div><dt>Priority</dt><dd>${priorityMarker(task.priority)}</dd></div>
        <div><dt>Estimate</dt><dd>${formatDuration(task.estimateMinutes || 0)}</dd></div>
        <div><dt>Area</dt><dd>${escapeHtml(categoryName(task.cat, 'Unfiled'))}</dd></div>
        <div><dt>Horizon</dt><dd>${escapeHtml(String(task.horizon || 'daily').replace('_', ' '))}</dd></div>
        ${task.time ? `<div><dt>Starts</dt><dd>${escapeHtml(timeLabel(task.time))}</dd></div>` : ''}
        ${task.recurrence ? `<div><dt>Repeats</dt><dd>${escapeHtml(recurrenceLabel(task.recurrence))}</dd></div>` : ''}
      </dl>`,
    })}
    ${chain?.goal || project ? paperCard({
      title: 'Connected work',
      body: `<div class="linked-work-row"><span>Goal</span><button class="text-button" data-mission-goal="${escapeHtml(goal?.id || '')}">${escapeHtml(goal?.title || 'None')}</button></div>
        <div class="linked-work-row"><span>Milestone</span><strong>${escapeHtml(milestone?.title || 'None')}</strong></div>
        <div class="linked-work-row"><span>Project</span><button class="text-button" data-mission-project="${escapeHtml(project?.id || '')}">${escapeHtml(project?.title || 'None')}</button></div>`,
    }) : ''}
  </aside>`

  const steps = subtasks.length
    ? subtasks.map((sub, i) => `<div class="paper-entry${sub.done ? ' paper-entry--done' : ''}">
        <span class="paper-entry-index">${escapeHtml(String(i + 1).padStart(2, '0'))}</span>
        <div class="paper-entry-body">
          <div class="paper-entry-title">
            <button class="task-check ${sub.done ? 'checked' : ''}" data-subtask-toggle="${escapeHtml(sub.id)}" aria-pressed="${sub.done}" aria-label="${sub.done ? 'Reopen' : 'Complete'} ${escapeHtml(sub.title)}">${icon('check')}</button>
            <span>${escapeHtml(sub.title)}</span>
          </div>
        </div>
      </div>`).join('')
    : absent({ icon: 'list', title: 'Break it into steps.', body: 'A mission with steps is a mission you can start today.', action: `<button class="btn-ghost" data-mission-edit="${escapeHtml(task.id)}">${icon('plus')}Add steps</button>` })

  const timeline = history.length
    ? `<div class="mission-history">${history.map((h) => `<div class="mission-history-row">
        <span class="mission-history-mark" aria-hidden="true"></span>
        <div><strong>${escapeHtml(h.action || 'edited')}</strong><p>${h.from || h.to ? `${escapeHtml(h.from || '—')} → ${escapeHtml(h.to || '—')}` : 'Updated'}</p></div>
        <time>${new Date(h.at || Date.now()).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</time>
      </div>`).join('')}</div>`
    : absent({ icon: 'clock', title: 'A quiet record.', body: 'Edits, reschedules and completion will be noted here as they happen.' })

  const around = siblings.length
    ? siblings.slice(0, 6).map((t) => `<div class="linked-work-row">
        <span>${t.done ? 'Completed' : t.date ? formatKeyLabel(t.date, { weekday: false }) : 'Inbox'}</span>
        <button class="text-button" data-mission-open="${escapeHtml(t.id)}">${escapeHtml(t.title)}</button>
      </div>`).join('')
    : ''

  return `${header}
    <div class="paper-reading">
      <div class="paper-reading-main">
        <section class="detail-section">
          ${sectionTitle('The objective', { as: 'h2', note: task.description ? 'As written' : '' })}
          <p class="mission-objective">${escapeHtml(task.description || 'No objective written yet — say what “done” actually means.')}</p>
          ${task.notes ? `<p class="paper-note">${escapeHtml(task.notes)}</p>` : ''}
        </section>
        <section class="detail-section">
          ${sectionTitle('Steps', { as: 'h2', note: subtasks.length ? `${subDone} of ${subtasks.length} complete` : '' })}
          ${steps}
        </section>
        ${around ? `<section class="detail-section">
          ${sectionTitle('Elsewhere in this project', { as: 'h2' })}
          ${around}
        </section>` : ''}
        <section class="detail-section">
          ${sectionTitle('The record', { as: 'h2', note: history.length ? 'Most recent first' : '' })}
          ${timeline}
        </section>
      </div>
      ${margin}
    </div>`
}

function bindMissionReading(section, task) {
  qsa(section, '[data-mission-back]').forEach((b) => b.addEventListener('click', () => { readingMissionId = null; renderTasks() }))
  qsa(section, '[data-mission-edit]').forEach((b) => b.addEventListener('click', () => openTaskModal(b.dataset.missionEdit)))
  qsa(section, '[data-mission-focus]').forEach((b) => b.addEventListener('click', () => window.CC.openFocusMode(b.dataset.missionFocus)))
  qsa(section, '[data-mission-open]').forEach((b) => b.addEventListener('click', () => { readingMissionId = b.dataset.missionOpen; renderTasks(); try { window.scrollTo({ top: 0, behavior: scrollBehavior() }) } catch {} }))
  qsa(section, '[data-task-toggle]').forEach((b) => b.addEventListener('click', () => { toggleMission(b.dataset.taskToggle); renderTasks() }))
  qsa(section, '[data-subtask-toggle]').forEach((b) => b.addEventListener('click', () => {
    commit((draft) => {
      const live = draft.tasks.find((t) => t.id === task.id)
      const sub = live?.subtasks?.find((x) => x.id === b.dataset.subtaskToggle)
      if (sub) sub.done = !sub.done
    })
    renderTasks()
  }))
  qsa(section, '[data-mission-goal]').forEach((b) => b.addEventListener('click', () => { if (b.dataset.missionGoal) window.CC.openGoalDetail(b.dataset.missionGoal) }))
  qsa(section, '[data-mission-project]').forEach((b) => b.addEventListener('click', () => { if (b.dataset.missionProject) window.CC.openProjectDetail(b.dataset.missionProject) }))
}

/** Open a mission as a full page (used by the ledger and by deep links). */
export function openMissionReading(id) {
  readingMissionId = id
  renderTasks()
  try { window.scrollTo({ top: 0, behavior: scrollBehavior() }) } catch {}
}

function filteredTasks(today){const term=searchTerm.trim().toLowerCase();let list=[...state.tasks];if(filter==='today')list=list.filter((t)=>t.date===today&&!t.inbox);else if(filter==='upcoming')list=list.filter((t)=>t.date&&t.date>today&&!t.done);else if(filter==='inbox')list=list.filter((t)=>t.inbox);else if(filter==='recurring')list=list.filter((t)=>t.recurrence);else if(filter==='done')list=list.filter((t)=>t.done);else list=list.filter((t)=>!t.inbox);if(statusFilter!=='all')list=list.filter((t)=>t.status===statusFilter);if(categoryFilter!=='all')list=list.filter((t)=>t.cat===categoryFilter);if(horizonFilter!=='all')list=list.filter((t)=>t.horizon===horizonFilter);if(term)list=list.filter((t)=>`${t.title} ${t.description||''} ${t.notes||''} ${categoryName(t.cat,'')} ${state.goals.find((g)=>g.id===t.goalId)?.title||''}`.toLowerCase().includes(term));return list.sort((a,b)=>Number(a.done)-Number(b.done)||(a.date||'9999').localeCompare(b.date||'9999')||priorityRank(a.priority)-priorityRank(b.priority)||b.createdAt-a.createdAt)}
function emptyStateForFilter(){return searchTerm?empty('search','No matching missions.','Try another search or clear your filters.'):filter==='inbox'?empty('inbox','A clear head starts here.','Capture an idea now. Decide what to do with it later.','<button class="btn-ghost" data-action="quick-capture-inbox">Capture something</button>'):empty('missions',filter==='done'?'Your progress will live here.':'A little room for what matters.',filter==='done'?'Completed missions stay in your history.':'Add a clear next step, or choose a different filter.','<button class="btn-ghost" data-action="new-task">'+icon('plus')+'Add a mission</button>')}
export function taskRowHtml(task,today){const overdue=!task.done&&task.status!=='cancelled'&&task.date&&task.date<today,chain=goalChain(state,task),focused=minutesByTask(state.focus.sessions,task.id),progress=taskProgress(task),subDone=task.subtasks?.filter((s)=>s.done).length||0;return `<article class="task-row ${task.done?'done':''} ${overdue?'is-overdue':''} ${task.status==='cancelled'?'is-skipped':''}" data-task-row="${escapeHtml(task.id)}"><button class="task-check ${task.done?'checked':''}" data-task-toggle="${escapeHtml(task.id)}" aria-label="${task.done?'Reopen':'Complete'} ${escapeHtml(task.title)}" aria-pressed="${task.done}" ${task.status==='cancelled'?'disabled':''}>${icon('check')}</button><span class="priority-dot priority-${task.priority}" title="${task.priority} priority"></span><button class="task-content block-details text-left" data-task-open="${escapeHtml(task.id)}"><span class="task-title">${escapeHtml(task.title)}</span><span class="task-meta">${task.cat?`<span><i class="legend-dot" style="background:${categoryColor(task.cat)}"></i>${escapeHtml(categoryName(task.cat))}</span>`:''}<span class="${overdue?'warning':''}">${icon(task.inbox?'inbox':'calendar')}${task.inbox?'Inbox':task.date?`${overdue?'Overdue · ':''}${formatKeyLabel(task.date)}${task.time?' · '+timeLabel(task.time):''}`:'No date'}</span><span>${formatDuration(task.estimateMinutes)}</span>${task.recurrence?`<span>${icon('routines')}${escapeHtml(recurrenceLabel(task.recurrence))}</span>`:''}${chain.goal?`<span>${icon('target')}${escapeHtml(chain.goal.title)}</span>`:''}${focused?`<span>${formatDuration(focused)} focused</span>`:''}${isTop3(state,today,task.id)?'<span class="chip chip-accent">Priority</span>':''}${task.status!=='ready'&&task.status!=='completed'?`<span class="chip">${STATUS_LABELS[task.status]||task.status}</span>`:''}</span>${task.subtasks?.length?`<span class="task-sub-progress"><span class="progress-track"><span class="progress-fill" style="width:${progress}%"></span></span>${subDone}/${task.subtasks.length} steps</span>`:''}</button><div class="row-actions">${!task.done&&task.status!=='cancelled'?`<button class="icon-btn" data-task-focus="${escapeHtml(task.id)}" aria-label="Focus on ${escapeHtml(task.title)}">${icon('play')}</button>`:''}<button class="icon-btn" data-task-edit="${escapeHtml(task.id)}" aria-label="Edit ${escapeHtml(task.title)}">${icon('edit')}</button><button class="icon-btn danger-hover" data-task-delete="${escapeHtml(task.id)}" aria-label="Delete ${escapeHtml(task.title)}">${icon('trash')}</button></div></article>`}
function bindRows(section){
  qsa(section, '[data-task-toggle]').forEach((b)=>b.addEventListener('click',()=>toggleMission(b.dataset.taskToggle)))
  qsa(section, '[data-task-open]').forEach((b)=>b.addEventListener('click',()=>openMissionReading(b.dataset.taskOpen)))
  qsa(section, '[data-task-edit]').forEach((b)=>b.addEventListener('click',()=>openTaskModal(b.dataset.taskEdit)))
  qsa(section, '[data-task-focus]').forEach((b)=>b.addEventListener('click',()=>window.CC.openFocusMode(b.dataset.taskFocus)))
  qsa(section, '[data-task-delete]').forEach((b)=>b.addEventListener('click',()=>deleteMission(b.dataset.taskDelete)))
}
async function deleteMission(id){const task=state.tasks.find((t)=>t.id===id);if(!task)return;if(!await confirmDialog({title:'Delete this mission?',message:'Its scheduled block will be removed. Focus sessions and their recorded time remain in your history.',confirmText:'Delete mission',danger:true}))return;commit((s)=>{s.tasks=s.tasks.filter((t)=>t.id!==id);if(task.seriesId===id)s.tasks.filter((t)=>t.seriesId===id).forEach((t)=>{t.recurrence=null;t.seriesId=null;t.occurrenceDate=null});for(const date of Object.keys(s.top3))s.top3[date]=s.top3[date].filter((x)=>x!==id);for(const date of Object.keys(s.schedule.days))s.schedule.days[date]=s.schedule.days[date].filter((b)=>b.taskId!==id);for(const log of Object.values(s.completionLog))log.taskDone=log.taskDone.filter((x)=>x!==id);if(s.focus.active?.taskId===id){s.focus.active.taskId=null;s.focus.active.taskTitle=task.title}for(const plan of (s.hyb?.plans||[])){if(plan.missionId===id)plan.missionId=null}});toast('Mission removed. Recorded focus time is preserved.','info')}

export function openTaskModal(id=null,options={}){
  const task=state.tasks.find((t)=>t.id===id),today=currentDayKey(),date=options.date||task?.date||today
  const projectId=options.projectId||task?.projectId||'',initialProject=state.projects.find((p)=>p.id===projectId),goalId=options.goalId||task?.goalId||initialProject?.goalId||''
  const milestoneId=options.milestoneId||task?.milestoneId||initialProject?.milestoneId||'',recurrence=task?.recurrence
  openModal({title:task?'A little more clarity.':'Your next meaningful step.',size:'modal-wide',body:`<form id="task-form" class="form-stack"><div><label class="field-label" for="task-title">Mission title</label><input class="input-field" id="task-title" name="title" required maxlength="200" value="${escapeHtml(task?.title||options.prefill||'')}" placeholder="What would move things forward?"></div><div><label class="field-label" for="task-description">Description · optional</label><textarea class="input-field" id="task-description" rows="2" placeholder="What does done look like?">${escapeHtml(task?.description||'')}</textarea></div><div class="form-grid"><div><label class="field-label" for="task-date">Date</label><input class="input-field" id="task-date" type="date" value="${options.inbox?'':date}"></div><div><label class="field-label" for="task-time">Start time · optional</label><input class="input-field" id="task-time" type="time" value="${task?.time||''}"></div></div><div class="form-grid"><div><label class="field-label" for="task-priority">Priority</label><select class="input-field" id="task-priority">${['high','medium','low'].map((p)=>`<option value="${p}" ${(task?.priority||'medium')===p?'selected':''}>${p[0].toUpperCase()+p.slice(1)}</option>`).join('')}</select></div><div><label class="field-label" for="task-estimate">Estimate · minutes</label><input class="input-field" id="task-estimate" type="number" min="5" max="600" step="5" required value="${task?.estimateMinutes||state.settings.defaultTaskMinutes}"></div></div><div class="form-grid"><div><label class="field-label" for="task-cat">Category</label><select class="input-field" id="task-cat">${categoryOptions(task?.cat)}</select></div><div><label class="field-label" for="task-horizon">Time horizon</label><select class="input-field" id="task-horizon">${[['daily','Daily'],['weekly','This week'],['long_term','Long term'],['quick','Quick win']].map(([v,l])=>`<option value="${v}" ${(task?.horizon||'daily')===v?'selected':''}>${l}</option>`).join('')}</select></div></div><div class="form-section"><p class="field-label">Connect the bigger picture</p><div class="form-grid"><div><label class="field-label" for="task-goal">Goal</label><select class="input-field" id="task-goal">${goalOptions(goalId)}</select></div><div><label class="field-label" for="task-project">Project</label><select class="input-field" id="task-project">${projectOptions(projectId)}</select></div></div><label class="field-label" for="task-milestone">Milestone</label><select class="input-field" id="task-milestone">${milestoneOptions(goalId,milestoneId)}</select></div><div class="form-section"><div class="section-heading"><p class="field-label">Small steps</p><span class="meta">Subtasks</span></div><div data-subtask-editor>${(task?.subtasks||[]).map(subtaskRow).join('')}</div><button type="button" class="text-button" data-add-subtask>${icon('plus')}Add a step</button></div><div class="form-grid">${task?`<div><label class="field-label" for="task-status">Status</label><select class="input-field" id="task-status">${MISSION_STATUSES.map((s)=>`<option value="${s}" ${task.status===s?'selected':''}>${STATUS_LABELS[s]}</option>`).join('')}</select></div><div><label class="field-label" for="task-progress">Manual progress · %</label><input class="input-field" id="task-progress" type="number" min="0" max="100" value="${task.progress??taskProgress(task)}" ${task.subtasks?.length?'disabled':''}></div>`:''}<div><label class="field-label" for="task-deadline">Deadline · optional</label><input class="input-field" id="task-deadline" type="date" value="${task?.deadline||''}"></div></div><div><label class="field-label" for="task-repeat">Repeat</label><select class="input-field" id="task-repeat"><option value="">Does not repeat</option>${FREQUENCIES.map((f)=>`<option value="${f}" ${recurrence?.freq===f?'selected':''}>${FREQUENCY_LABELS[f]}</option>`).join('')}</select></div><div class="${['weekdays','weekly'].includes(recurrence?.freq)?'':'hidden'}" data-weekday-picker><p class="field-label">Repeat on</p><div class="weekday-picker">${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((label,i)=>`<button type="button" class="day-toggle ${(recurrence?.weekdays||[1,2,3,4,5]).includes(i)?'day-active':''}" data-day="${i}" aria-pressed="${(recurrence?.weekdays||[1,2,3,4,5]).includes(i)}">${label}</button>`).join('')}</div></div><div class="${recurrence?'':'hidden'}" data-repeat-end><label class="field-label" for="task-repeat-end">Repeat until · optional</label><input class="input-field" id="task-repeat-end" type="date" value="${recurrence?.endDate||''}"></div><div><label class="field-label" for="task-notes">Private notes</label><textarea class="input-field" id="task-notes" rows="2">${escapeHtml(task?.notes||'')}</textarea></div><div class="check-stack"><label class="check-label"><input type="checkbox" id="task-top3" aria-label="Make this one of today’s three priorities" ${id&&isTop3(state,today,id)?'checked':''}>Make this one of today’s three priorities</label><label class="check-label"><input type="checkbox" id="task-protected" aria-label="Protect this scheduled time" ${task?.protected?'checked':''}>Protect this scheduled time</label><label class="check-label"><input type="checkbox" id="task-flexible" aria-label="Allow rescheduling when plans change" ${task?.flexible!==false?'checked':''}>Allow rescheduling when plans change</label></div>${task?.history?.length?`<details class="history-details"><summary>Mission history · ${task.history.length} changes</summary>${task.history.slice(-8).reverse().map((h)=>`<p>${escapeHtml(h.action.replaceAll('_',' '))}${h.from?' · '+escapeHtml(h.from):''}${h.to?' → '+escapeHtml(h.to):''}<span>${new Date(h.at).toLocaleDateString()}</span></p>`).join('')}</details>`:''}<div class="form-footer">${task?`<button type="button" class="btn-ghost" data-task-reschedule>${icon('calendar')}Reschedule</button>`:''}<button type="button" class="btn-ghost" data-modal-close>Cancel</button><button type="submit" class="btn-primary">${task?'Save changes':'Add mission'}</button></div></form>`,onMount:(box)=>{
    const repeat=box.querySelector('#task-repeat'),picker=box.querySelector('[data-weekday-picker]'),syncRepeat=()=>{picker.classList.toggle('hidden',!['weekdays','weekly'].includes(repeat.value));box.querySelector('[data-repeat-end]').classList.toggle('hidden',!repeat.value)};repeat.addEventListener('change',syncRepeat)
    box.querySelectorAll('[data-day]').forEach((b)=>b.addEventListener('click',()=>{b.classList.toggle('day-active');b.setAttribute('aria-pressed',b.classList.contains('day-active'))}))
    const bindRemove=()=>box.querySelectorAll('[data-subtask-remove]').forEach((b)=>b.onclick=()=>{b.closest('[data-subtask-row]').remove();const progress=box.querySelector('#task-progress');if(progress)progress.disabled=!!box.querySelector('[data-subtask-row]')})
    bindRemove();box.querySelector('[data-add-subtask]').addEventListener('click',()=>{box.querySelector('[data-subtask-editor]').insertAdjacentHTML('beforeend',subtaskRow({id:uid(),title:'',done:false}));bindRemove();const progress=box.querySelector('#task-progress');if(progress)progress.disabled=true;box.querySelector('[data-subtask-editor]').lastElementChild.querySelector('input').focus()})
    box.querySelector('#task-goal').addEventListener('change',(e)=>{box.querySelector('#task-milestone').innerHTML=milestoneOptions(e.target.value);const current=box.querySelector('#task-project').value;const compatible=state.projects.find((p)=>p.id===current&&(!e.target.value||p.goalId===e.target.value));box.querySelector('#task-project').innerHTML=projectOptions(compatible?.id||'',e.target.value)})
    box.querySelector('#task-project').addEventListener('change',(e)=>{const p=state.projects.find((p)=>p.id===e.target.value);if(p){box.querySelector('#task-goal').value=p.goalId||'';box.querySelector('#task-milestone').innerHTML=milestoneOptions(p.goalId,p.milestoneId)}})
    box.querySelector('[data-task-reschedule]')?.addEventListener('click',()=>window.CC.openRescheduleModal(id))
    box.querySelector('form').addEventListener('submit',(e)=>{e.preventDefault();void submitTask(box,task)})
    if(!task)box.querySelector('#task-title').focus()
  }})
}
function subtaskRow(s){return `<div class="subtask-editor-row" data-subtask-row="${escapeHtml(s.id)}"><input type="checkbox" data-subtask-done ${s.done?'checked':''} aria-label="Step completed"><input class="input-field" data-subtask-title value="${escapeHtml(s.title)}" placeholder="A small, concrete step" aria-label="Step title" maxlength="200"><button type="button" class="icon-btn" data-subtask-remove aria-label="Remove step">${icon('close')}</button></div>`}
function milestoneOptions(goalId,selected=''){return `<option value="">No specific milestone</option>${(state.goals.find((g)=>g.id===goalId)?.milestones||[]).map((m)=>`<option value="${escapeHtml(m.id)}" ${selected===m.id?'selected':''}>${escapeHtml(m.title)}</option>`).join('')}`}
async function submitTask(box,existing){
  const title=box.querySelector('#task-title').value.trim();if(!title){formFeedback(box,'Give your mission a title.');return}
  const date=box.querySelector('#task-date').value||null,time=box.querySelector('#task-time').value||null,repeat=box.querySelector('#task-repeat').value,weekdays=[...box.querySelectorAll('[data-day].day-active')].map((b)=>Number(b.dataset.day)),endDate=box.querySelector('#task-repeat-end').value||null
  if(time&&!date){formFeedback(box,'Choose a date for a timed mission.');return}
  if(repeat&&['weekly','weekdays'].includes(repeat)&&!weekdays.length){formFeedback(box,'Choose at least one repeat day.');return}
  if(endDate&&(!repeat||endDate<(date||currentDayKey()))){formFeedback(box,'The repeat end date must be on or after the first occurrence.');return}
  const projectId=box.querySelector('#task-project').value||null,project=state.projects.find((p)=>p.id===projectId),goalId=box.querySelector('#task-goal').value||project?.goalId||null
  const status=box.querySelector('#task-status')?.value||(date?'ready':'not_started'),subtasks=[...box.querySelectorAll('[data-subtask-row]')].map((row)=>({id:row.dataset.subtaskRow,title:row.querySelector('[data-subtask-title]').value.trim(),done:row.querySelector('[data-subtask-done]').checked})).filter((s)=>s.title)
  const payload={title,date,time,priority:box.querySelector('#task-priority').value,cat:box.querySelector('#task-cat').value||null,estimateMinutes:Number(box.querySelector('#task-estimate').value),description:box.querySelector('#task-description').value,notes:box.querySelector('#task-notes').value,deadline:box.querySelector('#task-deadline').value||null,goalId,projectId,milestoneId:box.querySelector('#task-milestone').value||null,horizon:box.querySelector('#task-horizon').value,status,done:status==='completed',subtasks,progress:subtasks.length?null:Number(box.querySelector('#task-progress')?.value||0),protected:box.querySelector('#task-protected').checked,flexible:box.querySelector('#task-flexible').checked,inbox:!date&&!box.querySelector('#task-cat').value,recurrence:repeat?{freq:repeat,weekdays:repeat==='daily'?[]:weekdays,dayOfMonth:repeat==='monthly'?Number((date||currentDayKey()).slice(8)):null,startDate:date||currentDayKey(),endDate}:null}
  if(payload.deadline&&date&&payload.deadline<date){formFeedback(box,'The deadline cannot be before the planned date.');return}
  let conflicts=[]
  if(date&&time&&status!=='cancelled'&&status!=='completed'){const blocks=scheduleFor(state,date).filter((b)=>b.taskId!==existing?.id);conflicts=scheduleConflicts([...blocks,{id:'new',title,time,duration:payload.estimateMinutes,protected:payload.protected}],state.settings.protectedTime,date)}
  if(conflicts.length&&!await confirmDialog({title:'This time overlaps a commitment.',message:`${conflicts[0].label}. You can choose another time, or explicitly keep both. Protected time will not be removed.`,confirmText:'Keep this time'}))return
  let newId=null;const today=currentDayKey(),wantTop3=box.querySelector('#task-top3').checked
  commit((s)=>{let task;if(existing){task=s.tasks.find((t)=>t.id===existing.id);task.history=[...(task.history||[]),{at:Date.now(),action:'edited',from:existing.date,to:date,time}].slice(-100);if(existing.done!==payload.done){task.completedAt=payload.done?Date.now():null;if(payload.done)rollSeriesForward(task)}Object.assign(task,payload);if(payload.recurrence&&!task.seriesId){task.seriesId=task.id;task.occurrenceDate=date||today}}else{newId=uid();task={id:newId,...payload,createdAt:Date.now(),completedAt:payload.done?Date.now():null,seriesId:payload.recurrence?newId:null,occurrenceDate:payload.recurrence?date||today:null,history:[]};s.tasks.push(task)}if(payload.done&&!existing?.done){task.completedAt=Date.now();const log=s.completionLog[date||today]||(s.completionLog[date||today]={ttDone:[],taskDone:[]});if(!log.taskDone.includes(task.id))log.taskDone.push(task.id)}if(!payload.done){for(const log of Object.values(s.completionLog))log.taskDone=log.taskDone.filter((id)=>id!==task.id)}for(const key of Object.keys(s.schedule.days))if(key!==date)s.schedule.days[key]=s.schedule.days[key].filter((b)=>b.taskId!==task.id)})
  if(date&&time&&status!=='cancelled'){const block={id:`task:${existing?.id||newId}`,taskId:existing?.id||newId,sourceId:existing?.id||newId,title,time,duration:payload.estimateMinutes,cat:payload.cat,priority:payload.priority,goalId,projectId,milestoneId:payload.milestoneId,kind:'mission',status:payload.done?'completed':'planned',protected:payload.protected,flexible:payload.flexible};saveDay(date,[...scheduleFor(state,date).filter((b)=>b.taskId!==(existing?.id||newId)),block],'',{undoable:false})}
  if(payload.recurrence){ensureRecurringOccurrences(today);commit(()=>{},{immediate:true})}
  if(wantTop3){const result=window.CC.addTaskToTop3(existing?.id||newId);if(!result.ok&&!isTop3(state,today,existing?.id||newId))toast(result.reason,'info')}else if(existing&&isTop3(state,today,existing.id))window.CC.removeFromTop3(existing.id)
  closeModal();toast(existing?'Mission updated.':'A clear next step, ready when you are.','success')
}
export function openOrganiseModal(taskId){openTaskModal(taskId)}
export function top3CandidateList(today){return top3Candidates(state,today,{limit:200,overdueIds:overdueTasks(state,today).map((t)=>t.id)})}
