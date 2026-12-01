/* Shared image loading for room and villa backgrounds.
 * A preview and a full frame are different URLs: warming one must never mark
 * the other as loaded. Failed requests are not cached so a later visit retries.
 */
export function createImagePreloader(makeImage = () => new Image()) {
  const ready = new Set()
  const pending = new Map()
  return (src) => {
    if (ready.has(src)) return Promise.resolve(true)
    if (pending.has(src)) return pending.get(src)
    let image
    try { image = makeImage() } catch { return Promise.resolve(false) }
    const result = new Promise((resolve) => {
      let settled = false
      const finish = (success) => {
        if (settled) return
        settled = true
        resolve(success)
      }
      try {
        image.decoding = 'async'
        image.onerror = () => finish(false)
        if (typeof image.decode !== 'function') image.onload = () => finish(true)
        image.src = src
        // Prefer decode over load: the visible layer must not change before the
        // browser has a decoded frame ready to paint.
        if (typeof image.decode === 'function') Promise.resolve(image.decode()).then(() => finish(true), () => finish(false))
      } catch {
        // A browser or image implementation can also fail synchronously.
        finish(false)
      }
    })
    pending.set(src, result)
    result.then((success) => {
      pending.delete(src)
      if (success) ready.add(src)
    })
    return result
  }
}

/** Use the smaller frame on ordinary phones and when data saver is enabled.
 * High-density phones and wider screens get the full frame after first paint.
 */
export function shouldUpgradePhoto() {
  if (typeof window === 'undefined') return false
  const connection = typeof navigator === 'undefined' ? null : /** @type {any} */ (navigator).connection
  if (connection?.saveData) return false
  return window.innerWidth >= 768 || (window.devicePixelRatio || 1) >= 2
}

/** Speculative previews are low priority and should not consume a data-saving
 * connection. Current-room loads remain separate and can still be retried. */
export function warmImagesWhenIdle(fn) {
  const connection = typeof navigator === 'undefined' ? null : /** @type {any} */ (navigator).connection
  if (connection?.saveData || (typeof navigator !== 'undefined' && navigator.onLine === false)) return
  if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(fn, { timeout: 2000 })
  } else setTimeout(fn, 900)
}

export const preloadImage = createImagePreloader()
