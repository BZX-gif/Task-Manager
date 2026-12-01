import { MOTIVATIONAL_QUOTES } from '../lib/defaults.js'
import { addresseeOf, greetingLine, salutationOf } from '../lib/briefing.js'
import { atmosphereInfo, resolveAtmosphere, splitGreeting } from '../lib/atmosphere.js'
import { escapeHtml, el, closeModal, openModal, qsa, scrollToNode, toast } from '../core/dom.js'
import { commit, currentDayKey, state } from '../core/store.js'
import { elapsedSeconds, remainingSeconds, sessionTotals } from '../lib/focus.js'
import { formatClock, formatDuration, formatKeyLabel } from '../lib/dates.js'
import { applyTheme } from '../core/actions.js'
import { icon } from './icons.js'
import { on } from '../core/bus.js'
import { VIEWS } from './router.js'

const VIEW_LABELS = {dashboard:'Command Center',day:'My Day',calendar:'Calendar & Schedule',schedule:'Schedule',hyb:'HYB · lightweight plans',tasks:'Missions',goals:'Goals',projects:'Projects',routines:'Routines',rituals:'Rituals',focus:'Focus',progress:'Analytics',review:'Weekly Review',journal:'Journal',forecast:'Forecast',paper:'PAPER',settings:'Settings & Data'}
let clockTimer=null, quoteTimer=null, mobileOpen=false, notificationsBound=false, activationBound=false
const recentReminders=[]
export function userName(){return state.settings.userName?.trim()||''}
export function salutation(){return salutationOf(state)}
/** Time-aware, respectful greeting: "Good evening, Sir." */
export function greeting(now=new Date()){return greetingLine(state,now)}
/**
 * Keep the photographic hero's greeting true to the selected atmosphere and
 * the saved salutation. Only the two leaf spans are written; the heading's
 * structure is never replaced.
 */
function syncHeroGreeting(now=new Date()){
  const part=document.querySelector('.atmo-greeting .greeting-part'),name=document.querySelector('.atmo-greeting .greeting-name')
  if(!part||!name)return
  // The villa's greeting follows its atmosphere, so a pinned room and the
  // live clock can never disagree about which photograph is on screen.
  const room = resolveAtmosphere(state?.settings?.atmosphere, now)
  const address=addresseeOf(state), greetingText=atmosphereInfo(room).greeting
  const {part:partText,name:nameText}=splitGreeting(address?`${greetingText}, ${address}`:`${greetingText}.`)
  const cleanName=nameText.replace(/\.$/,'')
  if(part.textContent!==partText)part.textContent=partText
  if(name.textContent!==cleanName)name.textContent=cleanName
  const punctuation=document.querySelector('.atmo-greeting .greeting-punctuation')
  if(punctuation)punctuation.textContent=cleanName?'.':''
}
export function updateClockAndGreeting(){
  const now=new Date(),format=state.settings.timeFormat||'12h'
  const text=(selector,value)=>{const node=el(selector);if(node&&node.textContent!==value)node.textContent=value}
  // `#overview-greeting` is a container the villa hero owns. Writing to it
  // here would delete its two leaf spans on the first tick; syncHeroGreeting()
  // below updates those leaves in place and follows the selected atmosphere.
  const address=salutation()
  text('greeting-text',greeting(now));text('command-strip-salute',address?`At your command, ${address}.`:'At your command.')
  const clock=now.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',hour12:format==='12h'})
  text('live-clock',clock);text('overview-clock',clock)
  // The photographic hero keeps the greeting split across two leaf spans (the
  // address, then the italicised name). The tick must keep them coherent with
  // the chosen atmosphere and the saved salutation — without ever rewriting
  // the heading wholesale (see tests/unit/chrome-timers.test.js).
  syncHeroGreeting(now)
  const atmoDate=el('atmo-date')
  if(atmoDate){const label=now.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'});if(atmoDate.textContent!==label)atmoDate.textContent=label}
  const avatar=document.querySelector('.brand-avatar'),initial=Array.from(userName())[0]?.toLocaleUpperCase()||'P'
  if(avatar){
    if(avatar.textContent!==initial)avatar.textContent=initial
    avatar.setAttribute('title',userName()||'Personal workspace')
    avatar.setAttribute('aria-label',`${initial} · Profile and settings`)
  }
  const workspace=document.querySelector('.workspace-avatar');if(workspace)workspace.textContent=initial
  // The date block carries two spans (full + compact) and the layout decides
  // which one shows. Writing textContent here replaced both — and this runs
  // once a second — so the markup was destroyed on the first tick and the
  // compact form could never render. Each span is updated in place instead.
  const dateFull=document.querySelector('.date-day .date-full'),dateShort=document.querySelector('.date-day .date-short'),dateBare=document.querySelector('.date-day')
  const fullLabel=now.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})
  if(dateFull)dateFull.textContent=fullLabel
  if(dateShort)dateShort.textContent=now.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'})
  if(dateBare&&!dateFull&&!dateShort)dateBare.textContent=fullLabel
  // Both the classic bar and the photographic day rail ('day-progress-fill')
  // share one calculation. On the dashboard the rail is the element that
  // exists; the outer `.atmo-dayrail` carries the accessible label.
  const dayBar=document.getElementById('day-progress'),dayFill=document.getElementById('day-progress-fill')
  if(dayFill){const toMin=(t)=>{const p=String(t||'').split(':').map(Number);return (p[0]||0)*60+(p[1]||0)};const ws=state.settings.workingHours||{};const start=toMin(ws.start||'08:00');let end=toMin(ws.end||'20:00');if(end<=start)end=start+60;const pct=Math.max(0,Math.min(100,Math.round((now.getHours()*60+now.getMinutes()-start)/(end-start)*100)));dayFill.style.width=pct+'%';const rail=dayFill.closest('.atmo-dayrail')||dayBar;if(rail){rail.setAttribute('role','img');rail.setAttribute('aria-label',pct+'% of your available hours used')}}
}
export function rotateQuote(force=false){const node=el('quote-text');if(!node)return;const i=Math.floor(Math.random()*MOTIVATIONAL_QUOTES.length);if(!force&&node.dataset.index===String(i))return;node.dataset.index=String(i);node.textContent=MOTIVATIONAL_QUOTES[i]}
export function startChromeTimers(){updateClockAndGreeting();if(clockTimer)clearInterval(clockTimer);clockTimer=setInterval(updateClockAndGreeting,1000);rotateQuote(true);if(quoteTimer)clearInterval(quoteTimer);quoteTimer=setInterval(()=>rotateQuote(),120000)}
export function refreshStreakWidget(){const node=el('focus-mini-time');if(node)node.textContent=formatDuration(sessionTotals(state.focus.sessions,currentDayKey()).focusedMinutes);const workspace=document.querySelector('.workspace-label strong');if(workspace)workspace.textContent=userName()?`${userName()}’s workspace`:'Personal workspace'}
export function refreshFocusChip(){const chip=el('active-timer-chip'),text=el('active-timer-chip-text');if(!chip||!text)return;const session=state.focus?.active;chip.classList.toggle('hidden',!session);chip.classList.toggle('is-paused',!!session&&!session.running);if(!session)return;const now=Date.now();text.textContent=session.running?formatClock(session.mode==='stopwatch'?elapsedSeconds(session,now):remainingSeconds(session,now)):'Paused';chip.title=session.mode==='break'?'Recharge session':session.mode==='stopwatch'?'Stopwatch session':'Focus session';chip.setAttribute('aria-label',`${session.running?'Open':'Resume'} ${session.mode} session, ${text.textContent}`)}
export function renderQuoteInline(){rotateQuote(true)}
export function setMobileNav(open){mobileOpen=!!open;const nav=el('mobile-nav');if(!nav)return;nav.classList.toggle('hidden',!open);el('mobile-menu-btn')?.setAttribute('aria-expanded',String(!!open));document.body.classList.toggle('mobile-nav-open',!!open);if(open)nav.querySelector('.nav-item')?.focus();else el('mobile-menu-btn')?.focus({preventScroll:true})}
export function toggleMobileNav(){setMobileNav(!mobileOpen)}
export function footerVersion(version){const node=document.getElementById('app-version');if(node)node.textContent=`v${version}`}
export function updateBreadcrumb(view){const label=el('breadcrumb-current');if(label)label.textContent=VIEW_LABELS[view]||'Overview';const signature=['monograph-2000','obsidian-2000'].includes(document.documentElement.dataset.edition);document.title=`${VIEW_LABELS[view]||'Overview'} · ${signature?'HYB':'PAPER'}`}
export function bindChrome(){
  el('sidebar-collapse')?.addEventListener('click',()=>{commit((s)=>s.settings.sidebarCollapsed=!s.settings.sidebarCollapsed,{silent:true,immediate:true});applyTheme();el('sidebar-collapse')?.setAttribute('aria-expanded',String(!state.settings.sidebarCollapsed));el('sidebar-collapse')?.setAttribute('aria-label',state.settings.sidebarCollapsed?'Expand sidebar':'Collapse sidebar')})
  el('theme-toggle')?.addEventListener('click',()=>{commit((s)=>s.settings.theme=document.documentElement.dataset.theme==='light'?'dark':'light',{silent:true,immediate:true});applyTheme();el('theme-toggle').innerHTML=icon(document.documentElement.dataset.theme==='light'?'moon':'sun')})
  el('command-search')?.addEventListener('click',openCommandPalette)
  qsa(document,'[data-briefing-open]').forEach((button)=>button.addEventListener('click',()=>{setMobileNav(false);window.CC.openBriefing()}))
  el('mobile-menu-btn')?.addEventListener('click',()=>toggleMobileNav());el('mobile-more')?.addEventListener('click',()=>toggleMobileNav());el('mobile-nav-close')?.addEventListener('click',()=>setMobileNav(false))
  el('mobile-nav')?.addEventListener('click',(e)=>{if(e.target===el('mobile-nav'))setMobileNav(false)})
  el('notifications-btn')?.addEventListener('click',openNotifications)
  if(!notificationsBound){on('reminder',(r)=>{recentReminders.unshift({...r,at:Date.now()});recentReminders.splice(20);el('notification-dot')?.classList.remove('hidden')});notificationsBound=true}
  const online=()=>{const node=el('connection-label');if(node)node.textContent=navigator.onLine?'On this device':'Offline · saved locally'};window.addEventListener('online',online);window.addEventListener('offline',online);online()
  window.matchMedia?.('(prefers-color-scheme: light)')?.addEventListener?.('change',()=>{if(state.settings.theme==='system')applyTheme()})
  document.addEventListener('keydown',(e)=>{if(e.key==='Escape'&&mobileOpen)setMobileNav(false);if(e.key==='Tab'&&mobileOpen){const nodes=[...el('mobile-nav').querySelectorAll('button:not([disabled])')],first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}})
  // Some environments (and some assistive tech) dispatch key events on
  // `<button>` without synthesising the native click. Make Enter/Space behave
  // like a real press for every plain button in the app, once, delegated.
  if (!activationBound) {
    const activate = (event) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key !== 'Enter' && event.key !== ' ') return
      const button = event.target instanceof Element ? event.target.closest('button') : null
      if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') return
      if (event.repeat) return
      event.preventDefault()
      if (event.key === ' ' && typeof button.click !== 'function') return
      button.click()
    }
    document.addEventListener('keydown', activate)
    activationBound = true
  }
  // A soft light follows the pointer across the hero and entity cards. It is
  // pure presentation (two custom properties), fine-pointer only, rAF-cheap.
  if (typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover)').matches) {
    let spotFrame = 0
    let spotEvent = null
    let spotLast = 0
    document.addEventListener('mousemove', (event) => {
      spotEvent = event
      if (spotFrame) return
      spotFrame = requestAnimationFrame(() => {
        spotFrame = 0
        // ~20fps is indistinguishable for a glow and half the repaint cost.
        const now = performance.now()
        if (now - spotLast < 50) return
        spotLast = now
        const target = spotEvent?.target instanceof Element ? spotEvent.target.closest('.command-card,.entity-card,.command-strip-task') : null
        if (!target) return
        const rect = target.getBoundingClientRect()
        if (!rect.width || !rect.height) return
        target.style.setProperty('--mx', `${(((spotEvent.clientX - rect.left) / rect.width) * 100).toFixed(1)}%`)
        target.style.setProperty('--my', `${(((spotEvent.clientY - rect.top) / rect.height) * 100).toFixed(1)}%`)
      })
    }, { passive: true })
  }
  applyTheme()
}
export function openShortcuts(){
  /** @type {Array<[string, Array<[string, string]>]>} */
  const groups=[
    ['Getting around',[['⌘K / Ctrl K','Quick capture'],['⇧⌘K','Command palette'],['1 – 9','Jump to a view'],['H','HYB deck · add a plan'],['C','Calendar'],['B','Today’s briefing'],['J','Journal'],['R','Rituals'],['O','Forecast'],['F','Focus Room'],['N','Quick capture'],['Esc','Close whatever is open']]],
    ['While writing',[['⌘Enter / Ctrl Enter','Save the open form'],['Tab','Move between fields'],['Esc','Cancel without saving']]],
    ['On the calendar',[['← →','Previous / next month'],['↑ ↓','Move one week'],['Enter','Open the day in Schedule'],['+ or Space','Add a HYB plan to that day'],['PageUp / PageDown','Jump a month']]],
  ]
  openModal({title:'Keyboard shortcuts',body:`<div class="shortcut-sheet">${groups.map(([label,rows])=>`<div class="shortcut-group"><p class="field-label">${escapeHtml(label)}</p>${rows.map(([keys,what])=>`<div class="shortcut-row"><span>${escapeHtml(what)}</span><span>${keys.split(' / ').flatMap((part)=>part.split(' ')).filter(Boolean).map((part)=>/^[⌘⇧⌥]$/.test(part)?`<kbd class="kbd">${part}</kbd>`:`<kbd class="kbd">${escapeHtml(part)}</kbd>`).join('')}</span></div>`).join('')}</div>`).join('')}</div><p class="form-hint" style="margin-top:16px">Shortcuts pause while you are typing, so nothing fires mid-sentence.</p><div class="form-footer"><button class="btn-primary" data-modal-close>Got it</button></div>`})
}

export function openCommandPalette(){
  /** @type {any[]} */ const commands=Object.entries(VIEW_LABELS).filter(([key])=>VIEWS.includes(key)).map(([key,title])=>({key,title,subtitle:'Go to '+title,icon:key==='dashboard'?'overview':key==='tasks'?'missions':key==='progress'?'analytics':key==='review'?'review':key==='settings'?'settings':key==='hyb'?'bolt':key==='calendar'?'calendar':key,view:key}))
  commands.push({key:'rituals',title:'Open Rituals',subtitle:'Your own rules, one tick a day',icon:'rituals',action:()=>window.CC.switchView('rituals')},{key:'ritual-new',title:'Write a new rule',subtitle:'Talk less, brush daily, put the phone down',icon:'plus',action:()=>{window.CC.switchView('rituals');setTimeout(()=>window.CC.openRitualEditor(null),60)}},{key:'shortcuts',title:'Keyboard shortcuts',subtitle:'Every shortcut, in one place',icon:'info',action:()=>openShortcuts()},{key:'briefing',title:'Open the briefing',subtitle:salutation()?`At your command, ${salutation()}`:'At your command',icon:'bell',action:()=>window.CC.openBriefing()},{key:'new',title:'Create a mission',subtitle:'A clear next step',icon:'plus',action:()=>window.CC.openTaskModal()},{key:'capture',title:'Quick capture',subtitle:'Get it out of your head',icon:'inbox',action:()=>window.CC.openQuickCapture()},{key:'plan',title:'Plan my day',subtitle:'Review a realistic proposal',icon:'sun',action:()=>window.CC.openDayPlanner()},{key:'recover',title:'Recover my day',subtitle:'Start again without losing your work',icon:'recover',action:()=>window.CC.openRecoveryModal()},{key:'hyb-deck',title:'Open the HYB deck',subtitle:'Add a hybrid plan in one line',icon:'bolt',action:()=>window.CC.openHybDeck()},{key:'hyb-plan',title:'Add a HYB plan',subtitle:'Lane, day, length and energy',icon:'plus',action:()=>window.CC.openHybPlanModal()},{key:'calendar-month',title:'Open the calendar',subtitle:'The whole month in one grid',icon:'calendar',action:()=>window.CC.switchView('calendar')})
  const results=[...commands,...state.tasks.map((t)=>({key:t.id,title:t.title,subtitle:`Mission · ${t.done?'Completed':t.date?formatKeyLabel(t.date):'Inbox'}`,icon:'missions',action:()=>window.CC.openTaskModal(t.id)})),...state.goals.map((g)=>({key:g.id,title:g.title,subtitle:'Goal · '+g.category,icon:'target',action:()=>window.CC.openGoalDetail(g.id)})),...state.projects.map((p)=>({key:p.id,title:p.title,subtitle:'Project',icon:'projects',action:()=>window.CC.openProjectDetail(p.id)})),...state.routines.filter((r)=>!r.archived).map((r)=>({key:r.id,title:r.title,subtitle:'Routine',icon:'routines',action:()=>window.CC.openRoutineModal(r.id)})),...(state.hyb?.plans||[]).filter((p)=>p.status!=='dropped').map((p)=>({key:p.id,title:p.title,subtitle:`HYB plan · ${p.date||'someday'}`,icon:'bolt',action:()=>window.CC.openHybPlanModal(p.id)}))]
  openModal({title:'Find your next move',body:`<div class="command-palette"><div class="toolbar-search">${icon('search')}<input class="input-field" id="palette-query" placeholder="Search missions, goals, or commands…" autocomplete="off" aria-label="Search your workspace" role="combobox" aria-expanded="true" aria-controls="palette-results"></div><div id="palette-results" role="listbox"></div><p class="form-hint" style="margin-top:14px">↑ ↓ to move · Enter to open · Esc to close</p></div>`,onMount:(box)=>{
    const input=box.querySelector('#palette-query'),list=box.querySelector('#palette-results');let active=0,matches=[]
    const render=()=>{const query=input.value.trim().toLowerCase();matches=results.filter((r)=>`${r.title} ${r.subtitle}`.toLowerCase().includes(query)).slice(0,query?16:10);active=Math.min(active,Math.max(0,matches.length-1));list.innerHTML=matches.length?matches.map((r,i)=>`<button class="palette-result ${i===active?'is-active':''}" data-result="${i}" role="option" aria-selected="${i===active}">${icon(r.icon)}<span><strong>${escapeHtml(r.title)}</strong><small>${escapeHtml(r.subtitle)}</small></span>${icon('arrow')}</button>`).join(''):`<div class="empty-state">${icon('search')}<p>No matches, yet.</p><p>Try another word, or press Enter to capture this as a mission.</p></div>`;list.querySelectorAll('[data-result]').forEach((b)=>b.addEventListener('click',()=>select(Number(b.dataset.result))))}
    const select=(i)=>{const match=matches[i];closeModal();if(match?.view)window.CC.switchView(match.view);else match?.action?.()};render();input.focus()
    input.addEventListener('input',()=>{active=0;render()});input.addEventListener('keydown',(e)=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();active=Math.max(0,Math.min(matches.length-1,active+(e.key==='ArrowDown'?1:-1)));render()}if(e.key==='Enter'){e.preventDefault();if(matches.length)select(active);else{const text=input.value.trim();closeModal();window.CC.openQuickCapture({prefill:text})}}})
  }})
}
export function openNotifications(){
  el('notification-dot')?.classList.add('hidden')
  openModal({title:'A gentle nudge',body:`<p class="section-sub" style="margin-bottom:20px">Only the reminders you asked for. Nothing to catch up on, nothing to feel behind about.</p>${recentReminders.length?recentReminders.map((r)=>`<article class="notification-item">${icon(r.kind==='routine'?'routines':r.kind==='overdue'?'recover':'bell')}<div><strong>${escapeHtml(r.title)}</strong><p>${escapeHtml(r.body)}</p><small>${new Date(r.at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</small></div></article>`).join(''):`<div class="empty-state">${icon('bell')}<p>A quiet moment.</p><p>New reminders will appear here while your workspace is open.</p></div>`}<div class="form-footer"><button class="btn-ghost" data-reminder-settings>${icon('settings')}Reminder preferences</button><button class="btn-primary" data-modal-close>All clear</button></div>`,onMount:(box)=>box.querySelector('[data-reminder-settings]').addEventListener('click',()=>{closeModal();window.CC.switchView('settings');setTimeout(()=>scrollToNode(document.getElementById('settings-reminders'),{behavior:'smooth'}),80)})})
}
