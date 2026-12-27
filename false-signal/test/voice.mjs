// Optional two-browser WebRTC test. The input is a generated tone, never a physical mic.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { createServer } from '../server.js'
import assert from 'node:assert/strict'
process.env.ICE_SERVERS = '[]'
const { server, wss, rooms } = createServer()
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
let browser
try {
  browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    headless: true,
    ignoreDefaultArgs: ['--mute-audio'],
    args: [
      '--allow-loopback-in-peer-connection',
      '--use-fake-device-for-media-stream',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
    ],
  })
  const context = await browser.newContext({
    viewport: { width: 980, height: 740 },
    permissions: ['microphone'],
  })
  // Capture samples at the recipient's actual Web Audio source.
  await context.addInitScript(() => {
    const base = AudioContext.prototype.createMediaStreamSource
    window.samples = []
    AudioContext.prototype.createMediaStreamSource = function (stream) {
      const node = base.call(this, stream),
        meter = this.createAnalyser(),
        data = new Float32Array(2048)
      node.connect(meter)
      window.samples.push(() => {
        meter.getFloatTimeDomainData(data)
        return Math.max(...data)
      })
      return node
    }
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext(),
        dest = context.createMediaStreamDestination(),
        osc = context.createOscillator()
      osc.frequency.value = 410
      osc.connect(dest)
      osc.start()
      await context.resume()
      return dest.stream
    }
  })
  const [sender, receiver] = await Promise.all([context.newPage(), context.newPage()])
  const errors = []
  for (const p of [sender, receiver]) p.on('pageerror', (e) => errors.push(e.message))
  const button = (p, id) => p.locator('[data-action="' + id + '"]').first()
  await sender.goto(url)
  await sender.waitForSelector('#status.on', { state: 'attached' })
  await button(sender, 'create').click()
  await sender.waitForSelector('#roster')
  const code = [...rooms.keys()][0]
  await receiver.goto(url + '/?room=' + code)
  await receiver.waitForSelector('#status.on', { state: 'attached' })
  assert.equal(await receiver.inputValue('#code'), code)
  await button(receiver, 'submitJoin').click()
  await receiver.waitForSelector('#roster')
  await button(sender, 'enableMic').click()
  await sender.waitForFunction(() => document.querySelector('#meter')?.value > 0.1)
  await receiver.waitForFunction(() => window.samples.length > 0)
  await sender.keyboard.down('t')
  await receiver.waitForFunction(() => window.samples.some((read) => read() > 0.12))
  await receiver.waitForSelector('#roster .speaking')
  console.log('Connected. The guest received the host’s test tone.')
  await sender.keyboard.up('t')
  await receiver.waitForSelector('#roster .speaking', { state: 'detached' })
  await receiver.waitForFunction(() => window.samples.every((read) => read() < 0.01))
  console.log('Push-to-talk released. Guest audio is silent.')
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  for (const ws of wss.clients) ws.terminate()
  await new Promise((r) => server.close(r))
}
