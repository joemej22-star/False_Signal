import assert from 'node:assert/strict'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { createServer } from '../server.js'
import { eye } from '../src/world.js'
import { tacticalIds } from '../public/grenades.js'
process.env.ICE_SERVERS = '[]'
const { server, wss, rooms } = createServer()
server.listen(0, '127.0.0.1')
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined, headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--disable-dev-shm-usage'],
  })
  const page = await browser.newPage({ viewport: { width: 960, height: 640 } })
  const errors = []
  page.on('pageerror', (e) => { errors.push(e.message); console.error(e) })
  page.on('console', (m) => { if (m.type() === 'error') console.error(m.text()) })
  await page.addInitScript(() => localStorage.setItem('signal.profile', JSON.stringify({ name: 'Grenade Tester', quality: 'Performance', adaptive: false })))
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.waitForSelector('#status.on', { state: 'attached' })
  await page.evaluate(async () => {
    const { View, loadAssets } = await import('/view.js')
    const { Comms, classicShots } = await import('/audio.js')
    const draw = View.prototype.draw, cue = Comms.prototype.cue
    window.cues = []
    View.prototype.draw = function (...args) {
      window.world = this
      return draw.apply(this, args)
    }
    Comms.prototype.cue = function (kind, distance, spatial) {
      if (classicShots[kind] && spatial) window.cues.push({ kind, distance, spatial })
      return cue.call(this, kind, distance, spatial)
    }
    await loadAssets()
  })
  const click = (action) => page.locator('[data-action="' + action + '"]').first().click()
  await click('create')
  await page.waitForSelector('#roster')
  const room = [...rooms.values()][0], host = room.humans[0]
  room.bot = () => {}
  room.settings.prep = 180
  await page.locator('[data-action="start"]').first().dispatchEvent('click')
  for (let i = 0; i < 100 && room.phase !== 'prep'; i++) await page.waitForTimeout(80)
  assert.equal(room.phase, 'prep')
  const supportsGraphics = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  room.reveal()
  room.end = room.now + 3600000
  assert.ok(tacticalIds.every((id) => host.inv.includes(id)))
  if (supportsGraphics) {
    await page.waitForFunction(() => window.world?.s?.phase === 'live', {}, {timeout:60000})
    await page.mouse.click(480, 320)
    await page.waitForFunction(() => !!document.pointerLockElement)
    await page.keyboard.press('u')
    await page.waitForFunction(() => window.world?.s?.me?.inv[window.world.s.me.slot] === 'smoke')
    await page.keyboard.press('u')
    await page.waitForFunction(() => window.world?.s?.me?.inv[window.world.s.me.slot] === 'he_grenade')
    await page.mouse.click(480, 320)
    await page.waitForFunction(() => !window.world.s.me.inv.includes('he_grenade'))
    console.log('Universal loadout, grenade selection and actual throw over WebSocket passed.')
  } else console.log('WebGL2 is unavailable; testing authoritative loadout and DOM flash overlay only.')
  const at = eye(host)
  const spawn = (item, id, x = at.x, z = at.z) => {
    const o = { id, x, y: at.y - 0.2, z, type: 'projectile', item, owner: host.id, pacifist: false }
    room.objects.push(o)
    room.exp.detonateTactical(o, host)
    return o
  }
  host.blind = null
  spawn('flashbang', 87001)
  // Direct server-generated flash from the open source position.
  await page.waitForFunction(() => {
    const el = document.querySelector('#grenadeFlash')
    const css = getComputedStyle(el)
    return !el.hidden && css.opacity === '1' && css.backgroundColor === 'rgb(255, 255, 255)'
  }, {}, { timeout: 10000 })
  const rectangle = await page.locator('#grenadeFlash').boundingBox()
  assert.deepEqual(rectangle, { x: 0, y: 0, width: 960, height: 640 })
  if (process.env.CAPTURE_DIR) await page.screenshot({ path: process.env.CAPTURE_DIR + '/flash.png' })
  host.blind = { full: room.now - 50, end: room.now + 1800 }
  await page.waitForFunction(() => {
    const n = Number(getComputedStyle(document.querySelector('#grenadeFlash')).opacity)
    return n > 0 && n < 0.99
  })
  await page.waitForSelector('#grenadeFlash', { state: 'hidden' })
  console.log('Full-screen white flash and smooth recovery passed.')
  const smoke = spawn('smoke', 87002, at.x + 7, at.z)
  const fire = spawn('molotov', 87003, at.x + 10, at.z + 3)
  fire.pacifist = true
  const fake = spawn('decoy_grenade', 87004)
  if (supportsGraphics) {
  await page.waitForFunction(([s, f, d]) => [s, f, d].every((id) => window.world?.items.has('d' + id)), [smoke.id, fire.id, fake.id])
  await page.waitForFunction((kind) => window.cues.some((c) => c.kind === kind && typeof c.spatial.blocked === 'boolean'), fake.fakeWeapon)
  assert.deepEqual(errors, [])
  console.log('Smoke and Molotov 3D instances and decoy spatial gunshot cues passed.')
  } else assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  for (const ws of wss.clients) ws.terminate()
  await new Promise((r) => server.close(r))
}
