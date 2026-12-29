import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { createServer } from '../server.js'
import assert from 'node:assert/strict'
const { server, wss } = createServer()
server.listen(0, '127.0.0.1')
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage'],
  })
  const page = await browser.newPage({ viewport: { width: 480, height: 360 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('http://127.0.0.1:' + server.address().port)
  const result = await page.evaluate(async () => {
    const { Comms } = await import('/audio.js')
    const comms = new Comms(
      () => {},
      () => {},
    )
    comms.init()
    await comms.ctx.resume()
    const { ctx } = comms
    // Listen at the graph output before compression, without a real microphone.
    const leftRight = ctx.createChannelSplitter(2)
    const left = ctx.createAnalyser(),
      right = ctx.createAnalyser()
    comms.effectsBus.connect(leftRight)
    leftRight.connect(left, 0)
    leftRight.connect(right, 1)
    left.fftSize = right.fftSize = 512
    const cam = {
      position: { x: 0, y: 0, z: 0 },
      matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
    }
    comms.listener(cam)
    const wait = (ms) => new Promise((r) => setTimeout(r, ms))
    const sample = (node) => {
      const data = new Float32Array(512)
      node.getFloatTimeDomainData(data)
      return Math.max(...data.map(Math.abs))
    }
    comms.tone(500, 0.6, 0.3, 500, 0, 'sine', { x: 20, y: 0, z: -2, distance: 20 })
    await wait(120)
    const direction = [sample(left), sample(right)]
    for (let i = 0; i < 80; i++) comms.noise(0.13, 0.1, 2200, null, 0)
    const cap = comms.sounds.size
    await wait(900)
    const cleaned = comms.sounds.size
    comms.setMix({ effects: 0, voice: 0.6, ambience: 0.2 })
    const input = ctx.createConstantSource()
    input.offset.value = 0.01
    input.connect(comms.effectsBus)
    input.connect(comms.voiceBus)
    input.connect(comms.ambienceBus)
    input.start()
    await wait(420)
    const mix = [comms.effectsBus.gain.value, comms.voiceBus.gain.value, comms.ambienceBus.gain.value]
    comms.samples.set('generic_reload', ctx.createBuffer(1, 4800, 48000))
    comms.reload('unknown', 1)
    const scheduled = comms.reloadNodes.size
    comms.cancelReload()
    const cancelled = comms.reloadNodes.size
    input.stop()
    input.disconnect()
    comms.reset()
    clearInterval(comms.timer)
    await ctx.close()
    return { direction, cap, cleaned, mix, scheduled, cancelled }
  })
  assert.ok(result.direction[1] > result.direction[0] * 2, JSON.stringify(result))
  assert.ok(result.cap <= 44 && result.cleaned === 0, JSON.stringify(result))
  assert.ok(
    result.mix[0] < 0.03 && Math.abs(result.mix[1] - 0.6) < 0.03 && Math.abs(result.mix[2] - 0.2) < 0.03,
    JSON.stringify(result),
  )
  assert.equal(result.scheduled, 1)
  assert.equal(result.cancelled, 0)
  assert.deepEqual(errors, [])
  console.log(
    'Audio mixer, directional panning, bounded source cleanup and reload cancellation passed.',
    result,
  )
} finally {
  await browser?.close()
  for (const ws of wss.clients) ws.terminate()
  await new Promise((r) => server.close(r))
}
