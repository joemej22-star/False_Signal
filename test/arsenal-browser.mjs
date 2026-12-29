// Run through every actual model and firearm in a WebGL game with a real room connection.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from '../server.js'
import { firearms, firearmIds } from '../public/arsenal.js'
process.env.ICE_SERVERS = '[]'
const { server, wss, rooms } = createServer()
server.listen(0, '127.0.0.1')
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--disable-dev-shm-usage',
    ],
  })
  const page = await browser.newPage({ viewport: { width: 640, height: 420 } })
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text())
      console.error(m.text())
    }
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push([r.status(), r.url()])
  })
  await page.addInitScript(() =>
    localStorage.setItem(
      'signal.profile',
      JSON.stringify({ name: 'Armory', quality: 'Performance', adaptive: false }),
    ),
  )
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.waitForSelector('#status.on', { state: 'attached' })
  await page.evaluate(async () => {
    const v = await import('/view.js')
    const draw = v.View.prototype.draw
    v.View.prototype.draw = function (...args) {
      window.world = this
      draw.apply(this, args)
    }
    await v.loadAssets()
  })
  await page.locator('[data-action=create]').first().click()
  await page.waitForSelector('#roster')
  const room = [...rooms.values()][0],
    host = room.humans[0]
  room.bot = () => {}
  room.configure({ map: 0, soloRole: 1 })
  room.settings.prep = 180
  await page.locator('[data-action=start]').click()
  await page.waitForFunction(() => window.world?.s?.phase === 'prep' && world.current === 'pistol')
  await page.waitForFunction(() =>
    world.s.loot.every((l) => world.items.get('l' + l.id)?.userData.classic === 'world'),
  )
  console.log('All 23 active weapon pickup meshes loaded')
  await page.mouse.click(320, 210)
  await page.waitForFunction(() => !!document.pointerLockElement)
  room.reveal()
  room.end = room.now + 3600000 // Slow software-rendering test rigs must not time out the match.
  await page.waitForFunction(() => world.s.phase === 'live')
  const tested = process.env.ARSENAL_IDS?.split(',') || firearmIds
  for (const id of tested) {
    const w = firearms[id]
    if (id !== 'pistol') {
      const pickup = room.loot.find((l) => l.item === id)
      assert.ok(pickup, id)
      room.take(host, pickup)
    }
    await page.waitForFunction(
      (id) =>
        window.world.current === id &&
        world.hand?.userData.classicView &&
        world.actors.get(world.me.id)?.wep?.userData.classic === 'held',
      id,
    )
    const data = await page.evaluate(() => ({
      clips: ['idle', 'draw', 'fire', 'reload'].every((n) => world.hand.animator?.has(n)),
      held: world.s.me.inv[world.s.me.slot],
      ammo: world.s.me.ammo,
    }))
    assert.ok(data.clips, id)
    assert.equal(data.held, id)
    assert.equal(data.ammo, w.capacity)
    console.log(id, 'loaded view and held mesh, capacity', data.ammo)
    if (
      process.env.CAPTURE_DIR &&
      ['usp', 'elite', 'ak47', 'm4a1', 'p90', 'xm1014', 'scout', 'm249'].includes(id)
    )
      await page.screenshot({ path: resolve(process.env.CAPTURE_DIR, id + '.jpg'), quality: 88 })
    // Test one semi-auto, one automatic, one shotgun, and one new scoped weapon through actual mouse input.
    if (['deagle', 'p90', 'xm1014', 'scout'].includes(id)) {
      await page.waitForTimeout(1300)
      if (w.scoped) {
        await page.mouse.down({ button: 'right' })
        await page.waitForFunction(() => !document.querySelector('#scope').hidden)
      }
      await page.mouse.down()
      if (w.automatic) await page.waitForTimeout(480)
      await page.mouse.up()
      await page.waitForFunction((cap) => world.s.me.ammo < cap, w.capacity)
      if (w.scoped) await page.mouse.up({ button: 'right' })
      const used = w.capacity - host.ammo[id]
      if (w.automatic) assert.ok(used >= 2)
      await page.keyboard.press('r')
      await page.waitForFunction((cap) => world.s.me.ammo === cap, w.capacity)
      console.log(id, 'fired', used, 'and reloaded')
    }
  }
  assert.deepEqual(errors, [])
  console.log(tested.length + ' firearms passed the browser arsenal test.')
} finally {
  await browser?.close()
  for (const ws of wss.clients) ws.terminate()
  await new Promise((r) => server.close(r))
}
