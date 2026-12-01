import test from 'node:test'
import assert from 'node:assert/strict'
import { createImagePreloader } from '../../src/client/ui/image-preload.js'

test('warming a preview never marks the full-resolution URL as loaded', async () => {
  const images = []
  const preload = createImagePreloader(() => {
    const image = { decoding: '', src: '', onload: null, onerror: null }
    images.push(image)
    return image
  })
  const small = preload('/room-sm.webp')
  images[0].onload()
  assert.equal(await small, true)
  const full = preload('/room.webp')
  assert.equal(images.length, 2, 'the full frame has its own request')
  images[1].onload()
  assert.equal(await full, true)
  await preload('/room.webp')
  assert.equal(images.length, 2, 'a successfully decoded frame is reused')
})

test('a frame is not ready until the browser has decoded it', async () => {
  let decode
  const image = { decoding: '', src: '', onerror: null, decode: () => new Promise((resolve) => { decode = resolve }) }
  const preload = createImagePreloader(() => image)
  let ready = false
  const result = preload('/room.webp').then((value) => { ready = value })
  await Promise.resolve()
  assert.equal(ready, false)
  decode()
  await result
  assert.equal(ready, true)
})

test('a rejected decode leaves the preview in place and permits a later retry', async () => {
  const images = []
  const preload = createImagePreloader(() => {
    const image = { decoding: '', src: '', onerror: null, decode: () => images.length === 1 ? Promise.reject(new Error('decode failed')) : Promise.resolve() }
    images.push(image)
    return image
  })
  assert.equal(await preload('/room.webp'), false)
  assert.equal(await preload('/room.webp'), true)
  assert.equal(images.length, 2, 'a decode rejection is not cached as a successful full frame')
})

test('a synchronous decode error also permits retry', async () => {
  let attempts = 0
  const preload = createImagePreloader(() => {
    attempts++
    return { decoding: '', src: '', onerror: null, decode: () => {
      if (attempts === 1) throw new Error('decode unavailable')
      return Promise.resolve()
    } }
  })
  assert.equal(await preload('/room.webp'), false)
  assert.equal(await preload('/room.webp'), true)
  assert.equal(attempts, 2)
})

test('failed image loads may be retried, and concurrent requests are shared', async () => {
  const images = []
  const preload = createImagePreloader(() => {
    const image = { decoding: '', src: '', onload: null, onerror: null }
    images.push(image)
    return image
  })
  const first = preload('/room.webp')
  const concurrent = preload('/room.webp')
  assert.equal(first, concurrent)
  images[0].onerror()
  assert.equal(await first, false)
  const retry = preload('/room.webp')
  assert.equal(images.length, 2, 'a failed full frame is not permanently marked ready')
  images[1].onload()
  assert.equal(await retry, true)
})
