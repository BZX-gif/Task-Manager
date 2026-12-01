import test from 'node:test'
import assert from 'node:assert/strict'
import { scrollBehavior, scrollToNode } from '../../src/client/core/dom.js'

test('scroll helpers respect reduced motion without changing the caller’s options', () => {
  const previous = globalThis.window
  try {
    globalThis.window = { matchMedia: () => ({ matches: true }) }
    const requested = { behavior: 'smooth', block: 'nearest' }
    let received
    const node = { scrollIntoView: (options) => { received = options } }
    assert.equal(scrollBehavior(), 'auto')
    assert.equal(scrollToNode(node, requested), true)
    assert.deepEqual(received, { behavior: 'auto', block: 'nearest' })
    assert.equal(requested.behavior, 'smooth')

    globalThis.window = { matchMedia: () => ({ matches: false }) }
    assert.equal(scrollBehavior(), 'smooth')
    assert.equal(scrollToNode(node, requested), true)
    assert.deepEqual(received, requested)

    globalThis.window = {}
    assert.equal(scrollBehavior(), 'smooth', 'older browsers can still scroll')
    assert.equal(scrollToNode(null), false)
    assert.equal(scrollToNode({ scrollIntoView: () => { throw new Error('unsupported') } }), false)
  } finally {
    if (previous === undefined) delete globalThis.window
    else globalThis.window = previous
  }
})
