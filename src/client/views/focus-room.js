import { state, currentDayKey } from '../core/store.js'
import { escapeHtml, formFeedback, qs, qsa } from '../core/dom.js'
import { formatClock, formatDuration } from '../lib/dates.js'
import { elapsedSeconds, remainingSeconds, progressRatio, sessionTotals } from '../lib/focus.js'
import { goalChain } from '../lib/relationships.js'
import { startFocus, pauseFocus, resumeFocus, completeFocus, stopFocus, closeFocusOverlay } from '../ui/focus.js'
import { commit } from '../core/store.js'
import { icon, pageHeading, empty, taskOptions, goalOptions } from '../ui/common.js'
import { on } from '../core/bus.js'
let duration=null,mode='focus',taskId='',goalId='',initialized=false,fullscreen=false
export function openFocusRoom(){closeFocusOverlay();window.CC.switchView('focus')}
export function renderFocusRoom(){
  const section=document.getElementById('view-focus');if(!section)return
  duration=duration||state.settings.focus.defaultMinutes||25
  const active=state.focus.active,today=currentDayKey(),totals=sessionTotals(state.focus.sessions,today),target=state.settings.focus.targetMinutes
  const linked=active?.taskId||taskId,task=state.tasks.find((t)=>t.id===linked),chain=task?goalChain(state,task):null
  const selectedGoal=active?.goalId||goalId||chain?.goal?.id||''
  const sessions=state.focus.sessions.filter((s)=>s.mode!=='break').slice(-6).reverse()
  section.classList.toggle('focus-room-fullscreen',fullscreen)
  section.innerHTML=`${pageHeading('ONE THING. YOUR FULL ATTENTION.','The Focus Room.','Less noise. More of the work that matters.',`<button class="btn-ghost" data-room-fullscreen>${icon('expand')}Full screen</button>`)}<div class="focus-room"><article class="card focus-room-main"><button class="icon-btn" data-room-exit-fullscreen aria-label="Exit full screen" style="position:absolute;right:25px;top:25px;${fullscreen?'':'display:none'}">${icon('close')}</button><p class="eyebrow">${active?'YOUR SESSION IS '+(active.running?'IN MOTION':'PAUSED'):'MAKE A LITTLE SPACE'}</p><div class="segmented" style="margin-top:20px">${[['focus','Pomodoro'],['stopwatch','Stopwatch'],['break','Recharge']].map(([m,l])=>`<button data-room-mode="${m}" class="${(active?.mode||mode)===m?'seg-active':''}" ${active?'disabled':''}>${l}</button>`).join('')}</div><label class="sr-only" for="room-task">Link a mission</label><select id="room-task" class="input-field">${taskOptions(linked)}</select><label class="sr-only" for="room-goal">Link a goal</label><select id="room-goal" class="input-field" style="margin-top:8px">${goalOptions(selectedGoal)}</select><div class="focus-room-ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="ring-track" cx="50" cy="50" r="47"/><circle id="room-ring-value" class="ring-value" cx="50" cy="50" r="47" stroke-dasharray="295.31" stroke-dashoffset="295.31"/></svg><div class="focus-room-clock"><strong id="room-clock">${formatClock(active?(active.mode==='stopwatch'?elapsedSeconds(active,Date.now()):remainingSeconds(active,Date.now())):duration*60)}</strong><span id="room-clock-caption">${active?.mode==='stopwatch'?'time, well spent':active?'remaining in this session':'minutes, just for this'}</span></div></div><p class="meta" style="min-height:18px">${escapeHtml(task?.title||(active?.mode==='break'?'Step away. Come back refreshed.':'Deep work, without a specific mission'))}</p><div class="focus-room-presets">${[25,50,90].map((m)=>`<button class="preset-btn ${duration===m?'preset-active':''}" data-room-duration="${m}" ${active?'disabled':''}>${m} min</button>`).join('')}<label class="sr-only" for="room-custom">Custom duration</label><input id="room-custom" class="input-field" type="number" min="1" max="600" value="${duration}" style="width:66px;min-height:31px;padding:5px 8px;font-size:11px" ${active?'disabled':''} aria-label="Custom duration in minutes"></div><div class="focus-room-controls">${active?`<button class="btn-primary" data-room-pause>${icon(active.running?'pause':'play')}${active.running?'Pause':'Resume'}</button><button class="btn-ghost" data-room-complete>${icon('check')}Complete</button><button class="btn-ghost" data-room-end>${icon('stop')}End</button>`:`<button class="btn-primary" data-room-start>${icon('play')}${mode==='stopwatch'?'Start stopwatch':mode==='break'?'Begin a break':'Begin focus session'}</button>`}<button class="icon-btn" data-room-expand aria-label="Full-screen focus">${icon('expand')}</button></div><p class="form-hint" style="margin-top:22px">Your timer stays accurate across tabs and refreshes.<br>Pause whenever you need. Progress isn’t a race.</p></article><aside class="focus-room-side"><article class="card"><div class="card-header"><h3>Today’s intention</h3>${icon('target')}</div><p class="focus-target-number">${totals.focusedMinutes}<small> / ${target} min</small></p><div class="progress-track"><div class="progress-fill" style="width:${Math.min(100,totals.focusedMinutes/target*100)}%"></div></div><p class="form-hint" style="margin-top:12px">${totals.completedSessions} completed session${totals.completedSessions===1?'':'s'} · ${formatDuration(totals.breakMinutes)} of rest</p><button class="text-button" style="margin-top:10px" data-common="settings">Adjust your daily intention ${icon('arrow')}</button></article><article class="card"><div class="card-header"><h3>Real work, remembered</h3><span class="count-badge">${state.focus.sessions.filter((s)=>s.mode!=='break').length}</span></div>${sessions.length?sessions.map((s)=>`<div class="session-row">${icon('focus')}<div style="min-width:0"><strong>${escapeHtml(s.taskTitle||state.tasks.find((t)=>t.id===s.taskId)?.title||(s.mode==='stopwatch'?'Open stopwatch':'Deep work'))}</strong><p>${s.date} · ${s.status==='completed'?'Completed':'Ended early'}</p></div><span>${formatDuration(Math.round(s.focusedSeconds/60))}</span></div>`).join(''):empty('focus','Your story starts here.','Completed and partial sessions of at least one minute appear here.')}</article><article class="card"><h3 class="section-title">A rhythm that lasts.</h3><p class="form-hint" style="margin-top:10px">After ${state.settings.focus.longBreakEvery} focus sessions, give yourself a ${state.settings.focus.longBreakMinutes}-minute long break. Otherwise, ${state.settings.focus.breakMinutes} minutes is a good reset.</p><button class="text-button" style="margin-top:12px" data-room-break>${icon('leaf')}Take a recommended break</button></article></aside></div>`
  qsa(section, '[data-room-mode]').forEach((b)=>b.addEventListener('click',()=>{mode=b.dataset.roomMode;renderFocusRoom()}))
  qsa(section, '[data-room-duration]').forEach((b)=>b.addEventListener('click',()=>{duration=Number(b.dataset.roomDuration);renderFocusRoom()}))
  const custom=qs(section, '#room-custom')
  const updateCustom=()=>{
    custom.removeAttribute('aria-invalid')
    const value=Number(custom.value)
    if(!Number.isFinite(value)||value<1||value>600)return
    duration=Math.round(value)
    qsa(section, '[data-room-duration]').forEach((b)=>b.classList.toggle('preset-active',Number(b.dataset.roomDuration)===duration))
    paintFocusRoom()
  }
  // Keep the controls in place during blur: replacing the start button while
  // a pointer click is in progress can swallow the click entirely.
  custom.addEventListener('input',updateCustom)
  custom.addEventListener('change',updateCustom)
  qs(section, '#room-task').addEventListener('change',(e)=>{taskId=e.target.value;const t=state.tasks.find((t)=>t.id===taskId);goalId=t?.goalId||'';if(active)commit((s)=>{s.focus.active.taskId=taskId||null;s.focus.active.goalId=goalId||null},{immediate:true});renderFocusRoom()})
  qs(section, '#room-goal').addEventListener('change',(e)=>{goalId=e.target.value;if(active)commit((s)=>s.focus.active.goalId=goalId||null,{immediate:true})})
  qs(section, '[data-room-start]')?.addEventListener('click',()=>{
    const value=Number(custom.value)
    if(!Number.isFinite(value)||value<1||value>600){
      custom.setAttribute('aria-invalid','true')
      custom.focus()
      formFeedback(qs(section, '.focus-room-presets'),'Pick a length between 1 and 600 minutes.',custom)
      return
    }
    duration=Math.round(value)
    startFocus(taskId||null,duration,mode,goalId||null)
  })
  qs(section, '[data-room-pause]')?.addEventListener('click',()=>{state.focus.active.running?pauseFocus():resumeFocus();renderFocusRoom()})
  qs(section, '[data-room-complete]')?.addEventListener('click',()=>{completeFocus();renderFocusRoom()})
  qs(section, '[data-room-end]')?.addEventListener('click',()=>{stopFocus();renderFocusRoom()})
  qs(section, '[data-room-break]')?.addEventListener('click',()=>{if(active){stopFocus({quiet:true})}const count=sessionTotals(state.focus.sessions,today).completedSessions;startFocus(null,count>0&&count%state.settings.focus.longBreakEvery===0?state.settings.focus.longBreakMinutes:state.settings.focus.breakMinutes,'break')})
  qsa(section, '[data-room-fullscreen],[data-room-expand]').forEach((b)=>b.addEventListener('click',()=>{fullscreen=true;renderFocusRoom();document.documentElement.requestFullscreen?.().catch(()=>{})}))
  qs(section, '[data-room-exit-fullscreen]').addEventListener('click',exitFocusFullscreen)
  qs(section, '[data-common="settings"]').addEventListener('click',()=>window.CC.switchView('settings'))
  paintFocusRoom()
  if(!initialized){on('focus:tick',paintFocusRoom);initialized=true}
}
export function exitFocusFullscreen(){fullscreen=false;document.getElementById('view-focus')?.classList.remove('focus-room-fullscreen');if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});renderFocusRoom()}
export function isFocusFullscreen(){return fullscreen}
export function paintFocusRoom(){
  const clock=document.getElementById('room-clock');if(!clock)return
  const active=state.focus.active,now=Date.now(),stopwatch=active?.mode==='stopwatch'
  const seconds=active?(stopwatch?elapsedSeconds(active,now):remainingSeconds(active,now)):duration*60
  clock.textContent=formatClock(seconds)
  const ratio=active&&!stopwatch?progressRatio(active,now):0
  const circle=document.getElementById('room-ring-value');if(circle)circle.style.strokeDashoffset=String(295.31*(1-ratio))
  const caption=document.getElementById('room-clock-caption');if(caption)caption.textContent=stopwatch?'time, well spent':active?(active.running?'remaining in this session':'paused · take your time'):'minutes, just for this'
}
