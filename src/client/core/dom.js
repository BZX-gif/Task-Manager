/* -------------------------------------------------------------------------
   DOM PLUMBING — escaping, toasts, accessible modals, confirm dialogs
   ------------------------------------------------------------------------- */

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m])
}

/** Attribute-safe escaping (used for values injected into inline handlers). */
export function escapeAttr(value) {
  return escapeHtml(value).replace(/`/g, '&#96;')
}

/** @returns {any} */
export function el(id) {
  return document.getElementById(id)
}

/**
 * `querySelector` that keeps element typing usable from plain JS.
 * (Callers pass HTML elements; the DOM lib types the result as `Element`.)
 * @param {ParentNode|null|undefined} root
 * @param {string} selector
 * @returns {any}
 */
export function qs(root, selector) {
  return root ? root.querySelector(selector) : null
}

/**
 * `querySelectorAll` returning an array so callers can use `forEach`/`map`.
 * @param {ParentNode|null|undefined} root
 * @param {string} selector
 * @returns {any[]}
 */
export function qsa(root, selector) {
  if (!root) return []
  return Array.from(root.querySelectorAll(selector))
}

/** Value of an input/select/textarea element (empty string when missing). */
export function valueOf(root, selector) {
  const node = qs(root, selector)
  return node && typeof node.value === 'string' ? node.value : ''
}

/** Value of a checkbox (false when missing). */
export function checkedOf(root, selector) {
  const node = qs(root, selector)
  return !!(node && node.checked)
}

export function debounce(fn, wait = 250) {
  let timer = null
  return (...args) => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => fn(...args), wait)
  }
}

/**
 * Put a validation message beside the controls that need attention. Global
 * toasts sit behind dialogs so they cannot obscure the form; an inline alert
 * stays visible and announced while the user corrects their input.
 * @param {any} root
 * @param {string} message
 * @param {any} [near] an optional field to place the alert immediately after
 */
export function formFeedback(root, message, near = null) {
  if (!root) return null
  const target = root.matches?.('form') ? root : root.querySelector('form') || root
  let feedback = target.querySelector('[data-form-feedback]')
  if (!feedback) {
    feedback = document.createElement('p')
    feedback.className = 'form-feedback'
    feedback.setAttribute('data-form-feedback', '')
    feedback.setAttribute('role', 'alert')
    const footer = target.querySelector('.form-footer, .hyb-form-footer') || target.lastElementChild
    if (near && target.contains(near)) near.after(feedback)
    else if (footer) footer.before(feedback)
    else target.appendChild(feedback)
    const clear = () => {
      feedback.remove()
      target.removeEventListener('input', clear)
      target.removeEventListener('change', clear)
    }
    target.addEventListener('input', clear)
    target.addEventListener('change', clear)
  }
  if (near && target.contains(near)) near.after(feedback)
  feedback.textContent = message
  scrollToNode(feedback, { behavior: 'auto', block: 'nearest' })
  return feedback
}

let lastFocus = null

/* ------------------------------------------------------------------ toasts */

const TOAST_ICONS = {
  info: 'info', success: 'check', error: 'info', timer: 'focus',
}

/**
 * @param {string} message
 * @param {'info'|'success'|'error'|'timer'} [type]
 * @param {{timeout?:number, action?:{label:string, onClick:Function}, id?:string}} [options]
 */
export function toast(message, type = 'info', options = {}) {
  const container = el('toast-container')
  if (!container) return null
  const { timeout = type === 'error' ? 6000 : 3600, action } = options
  const node = document.createElement('div')
  node.className = 'toast'
  node.dataset.type = type
  node.setAttribute('role', type === 'error' ? 'alert' : 'status')
  node.innerHTML = `<span class="toast-symbol toast-${type}">${type === 'success' ? '✓' : type === 'error' ? '!' : '·'}</span><span>${escapeHtml(message)}</span>`
  if (action) {
    const button = document.createElement('button')
    button.className = 'toast-action'
    button.textContent = action.label
    button.addEventListener('click', () => {
      action.onClick()
      dismiss()
    })
    node.appendChild(button)
  }
  const close = document.createElement('button')
  close.type = 'button'
  close.className = 'toast-dismiss'
  close.setAttribute('aria-label', 'Dismiss notification')
  close.textContent = '×'
  node.appendChild(close)
  container.appendChild(node)
  let dismissed = false
  const dismiss = () => {
    if (dismissed) return
    dismissed = true
    node.classList.add('is-exiting')
    setTimeout(() => node.remove(), EXIT_MS)
  }
  close.addEventListener('click', dismiss)
  attachSwipeToDismiss(node, dismiss)
  // Dialogs sit above notifications so a toast cannot block their controls.
  // Pause expiry while one is open, especially for actionable Undo messages.
  if (timeout) {
    let remaining = timeout
    let last = Date.now()
    const tick = () => {
      if (dismissed) return
      const now = Date.now()
      const dialogOpen = document.documentElement.classList.contains('onboarding-open') ||
        document.body.classList.contains('mobile-nav-open') ||
        !!document.querySelector('#modal-root [role="dialog"], #briefing-root [role="dialog"], #focus-root [role="dialog"], #hyb-root:not(.hidden) [role="dialog"]')
      if (!dialogOpen) remaining -= now - last
      last = now
      if (remaining <= 0) dismiss()
      else setTimeout(tick, Math.min(500, remaining))
    }
    setTimeout(tick, Math.min(500, remaining))
  }
  return { dismiss }
}

/** Duration of the CSS exit animations (keep in sync with --motion-normal). */
const EXIT_MS = 200

/**
 * Pointer-driven swipe-to-dismiss for touch toasts. The finger moves the node
 * directly (no animation loop, no dependency); releasing past the threshold
 * hands off to the CSS exit animation.
 */
function attachSwipeToDismiss(node, dismiss) {
  if (typeof window === 'undefined' || !window.PointerEvent) return
  let startX = 0
  let dx = 0
  let dragging = false
  node.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse') return
    dragging = true
    startX = event.clientX
    dx = 0
    node.classList.add('is-dragging')
    try {
      node.setPointerCapture(event.pointerId)
    } catch {
      /* capture is best-effort */
    }
  })
  node.addEventListener('pointermove', (event) => {
    if (!dragging) return
    dx = event.clientX - startX
    if (dx < 0) dx = 0
    node.style.transform = `translate3d(${dx}px, 0, 0)`
    node.style.opacity = String(Math.max(0, 1 - dx / 220))
  })
  const end = () => {
    if (!dragging) return
    dragging = false
    node.classList.remove('is-dragging')
    node.style.transform = ''
    node.style.opacity = ''
    if (dx > 80) {
      node.classList.add('is-swiped')
      dismiss()
    }
  }
  node.addEventListener('pointerup', end)
  node.addEventListener('pointercancel', end)
}

/* ------------------------------------------------------------------ modals */

/**
 * Render a modal into #modal-root.
 * @param {Object} options
 * @param {string} options.title
 * @param {string} options.body      raw HTML (caller escapes user data)
 * @param {string} [options.footer]  raw HTML
 * @param {string} [options.size]    '' | 'modal-wide' | 'modal-tall'
 * @param {Function} [options.onMount] called after insertion with the modal element
 * @param {Function} [options.onClose] called when the modal closes (any reason)
 * @param {boolean} [options.onCloseDismiss] whether Escape/backdrop closes
 * @param {string} [options.id]
 */
export function openModal({ title, body, footer = '', size = '', onMount, onClose = null, onCloseDismiss = true, id = 'app-modal' }) {
  const root = el('modal-root')
  if (!root) return null
  lastFocus = document.activeElement
  activeModalOnClose = onClose
  root.innerHTML = `
    <div class="modal-overlay" data-modal-backdrop>
      <div class="modal-box ${size}" role="dialog" aria-modal="true" aria-labelledby="${id}-title" data-modal-box>
        <div class="flex items-start justify-between gap-3 mb-4">
          <h3 class="font-display font-bold text-lg text-white" id="${id}-title">${title}</h3>
          <button class="icon-btn" data-modal-close aria-label="Close dialog"><span aria-hidden="true">×</span></button>
        </div>
        <div data-modal-body>${body}</div>
        ${footer ? `<div class="mt-5 flex flex-wrap gap-3 justify-end" data-modal-footer>${footer}</div>` : ''}
      </div>
    </div>`
  const overlay = root.querySelector('[data-modal-backdrop]')
  const box = root.querySelector('[data-modal-box]')
  overlay.addEventListener('mousedown', (event) => {
    if (event.target === overlay && onCloseDismiss) closeModal()
  })
  root.querySelectorAll('[data-modal-close]').forEach((btn) => btn.addEventListener('click', () => closeModal()))
  box.addEventListener('keydown', (event) => {
    const keyEvent = /** @type {KeyboardEvent} */ (event)
    if (keyEvent.key !== 'Tab') return
    const focusable = Array.from(box.querySelectorAll('a[href], button:not(:disabled), input:not(:disabled):not([type=hidden]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'))
      .filter((node) => !node.closest('.hidden, [hidden]'))
    if (!focusable.length) { event.preventDefault(); return }
    const first = /** @type {HTMLElement} */ (focusable[0])
    const last = /** @type {HTMLElement} */ (focusable[focusable.length - 1])
    if (keyEvent.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
    else if (!keyEvent.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
  })
  if (onMount) onMount(box)
  const focusable = /** @type {any} */ (box.querySelector('input, textarea, select, button:not([data-modal-close])'))
  if (!box.contains(document.activeElement)) {
    if (focusable && typeof focusable.focus === 'function') focusable.focus()
    if (focusable && focusable.tagName === 'INPUT' && typeof focusable.select === 'function') focusable.select()
  }
  return box
}

let activeModalOnClose = null

/**
 * Clone the open overlay into a non-queryable ghost layer and let CSS play the
 * `.is-exiting` animation there. No data-* hooks survive the clone, so nothing
 * can match `[data-modal-box]` after `closeModal()` returns.
 */
function playModalExit(root) {
  const overlay = root.querySelector('[data-modal-backdrop]')
  if (!overlay || typeof overlay.cloneNode !== 'function') return
  const ghost = /** @type {any} */ (overlay.cloneNode(true))
  ghost.removeAttribute('data-modal-backdrop')
  ghost.querySelectorAll('[data-modal-box], [data-modal-body], [data-modal-footer], [data-modal-close]').forEach((node) => {
    node.removeAttribute('data-modal-box')
    node.removeAttribute('data-modal-body')
    node.removeAttribute('data-modal-footer')
    node.removeAttribute('data-modal-close')
  })
  // Strip identity so the ghost is invisible to queries, a11y and duplicate ids.
  ghost.removeAttribute('id')
  ghost.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'))
  ghost.querySelectorAll('[role]').forEach((node) => node.removeAttribute('role'))
  ghost.setAttribute('aria-hidden', 'true')
  ghost.setAttribute('inert', '')
  ghost.querySelectorAll('a, button, input, select, textarea, [tabindex]').forEach((node) => node.setAttribute('tabindex', '-1'))
  ghost.style.pointerEvents = 'none'
  ghost.classList.add('is-exiting')
  const layer = document.body
  if (!layer) return
  layer.appendChild(ghost)
  setTimeout(() => ghost.remove(), EXIT_MS)
}

export function closeModal() {
  const root = el('modal-root')
  if (root) {
    // The modal leaves the queryable tree immediately (tests and callers may
    // assert on it synchronously); the exit animation plays on a detached
    // clone parked in a sibling layer, so behaviour never becomes async.
    playModalExit(root)
    root.innerHTML = ''
  }
  const previous = /** @type {any} */ (lastFocus)
  if (previous && typeof previous.focus === 'function' && document.contains(previous)) previous.focus()
  lastFocus = null
  const callback = activeModalOnClose
  activeModalOnClose = null
  if (typeof callback === 'function') {
    try {
      callback()
    } catch (error) {
      console.error('[dom] modal onClose failed', error)
    }
  }
}

export function isModalOpen() {
  return !!document.querySelector('[data-modal-backdrop]')
}

/**
 * Promise-based confirmation dialog (replaces window.confirm so it is styled,
 * keyboard accessible and testable).
 * @returns {Promise<boolean>}
 */
export function confirmDialog({ title = 'Are you sure?', message = '', confirmText = 'Confirm', cancelText = 'Cancel', danger = false, details = '' } = {}) {
  return new Promise((resolve) => {
    const root = el('modal-root')
    const previous = root?.querySelector('[data-modal-backdrop]') || null
    const previousOnClose = activeModalOnClose
    const previousFocus = lastFocus
    const previousControl = document.activeElement
    // Detach instead of destroying: cancelling a confirmation returns to the
    // exact editor/proposal, with its values and event listeners intact.
    if (previous) previous.remove()
    let settled = false
    const restorePrevious = () => {
      if (!previous || !root || root.querySelector('[data-modal-backdrop]')) return
      root.appendChild(previous)
      activeModalOnClose = previousOnClose
      lastFocus = previousFocus
      const focusTarget = /** @type {any} */ (previous.contains(previousControl) ? previousControl : previous.querySelector('input:not([disabled]), button:not([disabled]), select:not([disabled])'))
      focusTarget?.focus()
    }
    const finish = (value) => {
      if (settled) return
      settled = true
      closeModal()
      restorePrevious()
      resolve(value)
    }
    openModal({
      title: escapeHtml(title),
      body: `<p class="text-[13.5px] text-slate-300 leading-relaxed">${escapeHtml(message)}</p>${details ? `<div class="mt-3 text-[12.5px] text-slate-500 whitespace-pre-line">${escapeHtml(details)}</div>` : ''}`,
      footer: `<button class="btn-ghost" data-cancel>${escapeHtml(cancelText)}</button><button class="${danger ? 'btn-danger' : 'btn-primary'}" data-confirm>${escapeHtml(confirmText)}</button>`,
      onClose: () => {
        if (!settled) { settled = true; restorePrevious(); resolve(false) }
      },
      onMount: (box) => {
        box.querySelector('[data-cancel]').addEventListener('click', () => finish(false))
        box.querySelector('[data-confirm]').addEventListener('click', () => finish(true))
        box.querySelector('[data-confirm]').focus()
      },
    })
  })
}

/* --------------------------------------------------------------- clipboard */

export async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', 'true')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  } catch {
    return false
  }
}

/** Bootstrap-ish tooltip: title attribute already covers most cases. */
export function hint(text, label = '') {
  return `<span class="help-dot" title="${escapeAttr(text)}" aria-label="${escapeAttr(text)}">${label || '?'}</span>`
}

/** @returns {'auto'|'smooth'} */
export function scrollBehavior() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
}

/**
 * Scroll an element into view when the platform supports it. Some embedded
 * webviews and headless environments do not implement `scrollIntoView`, and an
 * exception here would abort whatever handler asked for the scroll — so the
 * call is optional and never throws. Explicit smooth scrolling also needs to
 * respect reduced motion; the CSS scroll-behavior rule alone cannot do that.
 */
export function scrollToNode(node, options) {
  if (!node || typeof node.scrollIntoView !== 'function') return false
  try {
    const settings = options || { behavior: 'smooth', block: 'start' }
    node.scrollIntoView(settings.behavior === 'smooth' ? { ...settings, behavior: scrollBehavior() } : settings)
    return true
  } catch {
    return false
  }
}
