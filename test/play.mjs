// Optional local browser test. Uses a real WebSocket, game UI and renderer on all maps.
// The camera and kick counters are attached only inside this test document.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { createServer } from '../server.js'
import assert from 'node:assert/strict'
import { maps } from '../public/rules.js'
import { resolve } from 'node:path'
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
  const page = await browser.newPage({ viewport: { width: 800, height: 540 } })
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text())
      console.error(m.text().slice(0, 290))
    }
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push([r.status(), r.url()])
  })
  await page.addInitScript(() =>
    localStorage.setItem(
      'signal.profile',
      JSON.stringify({ name: 'Sparrow', quality: 'Performance', adaptive: false }),
    ),
  )
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.waitForSelector('#status.on', { state: 'attached' })
  const click = (action) =>
    page
      .locator('[data-action="' + action + '"]')
      .first()
      .click()
  const capture = async (name) => {
    if (process.env.CAPTURE_DIR)
      await page.screenshot({ path: resolve(process.env.CAPTURE_DIR, name + '.jpg'), quality: 88 })
  }
  await click('settings')
  await page.locator('#fov').fill('81')
  assert.equal(await page.locator('#read-fov').textContent(), '81°')
  await capture('settings')
  await click('close')
  await page.evaluate(async () => {
    const v = await import('/view.js')
    const { draw, kickGun } = v.View.prototype
    window.kicks = 0
    v.View.prototype.draw = function (...args) {
      window.world = this
      draw.apply(this, args)
      if (!this.cam.matrixWorld.elements.every(Number.isFinite)) throw Error('Invalid camera')
    }
    v.View.prototype.kickGun = function (...args) {
      window.kicks++
      kickGun.apply(this, args)
    }
    await v.loadAssets()
  })
  await click('create')
  await page.waitForSelector('#roster')
  const room = [...rooms.values()][0],
    host = room.humans[0]
  assert.equal(host.compact, true)
  room.bot = () => {}
  for (let map = 0; map < 3; map++) {
    console.log('Starting', maps[map])
    room.configure({ map, soloRole: 1 })
    room.settings.prep = 180
    await page.evaluate(() => document.querySelector('[data-action=start]').click())
    await page.waitForFunction(
      (i) =>
        window.world?.scene &&
        world.s.settings.map === i &&
        world.s.phase === 'prep' &&
        world.current === 'pistol',
      map,
    )
    if (map === 0) {
      await page.mouse.click(400, 270)
      await page.waitForFunction(() => !!document.pointerLockElement)
      await page.keyboard.press('F3')
      await page.waitForFunction(() => document.querySelector('#stats').textContent.includes('FPS'))
      const look = await page.evaluate(() => {
        const before = [world.yaw, world.pitch]
        document.dispatchEvent(
          new MouseEvent('mousemove', { clientX: 400, clientY: 270, movementX: -400, movementY: -270 }),
        )
        const afterWarp = [world.yaw, world.pitch]
        document.dispatchEvent(new MouseEvent('mousemove', { movementX: 9, movementY: -5 }))
        const turn = [world.yaw, world.pitch]
        document.dispatchEvent(new MouseEvent('mousemove', { movementX: -9, movementY: 5 }))
        return { before, afterWarp, turn }
      })
      assert.deepEqual(look.before, look.afterWarp)
      assert.notDeepEqual(look.turn, look.before)
      await page.keyboard.down('w')
      await page.waitForFunction(() => world.me.speed > 1)
      await page.keyboard.up('w')
      await page.waitForFunction(() => world.me.speed === 0)
      await page.keyboard.down('Control')
      await page.waitForFunction(() => world.me.c)
      await page.keyboard.up('Control')
      await page.waitForFunction(() => !world.me.c)
      room.reveal()
      await page.waitForFunction(() => world.s.phase === 'live')
      await page.mouse.down({ button: 'right' })
      await page.waitForFunction(() => world.aim > 0.9 && world.cam.fov < 66)
      await capture('aim')
      await page.mouse.down()
      await page.mouse.up()
      await page.waitForFunction(() => world.s.me.ammo === 11 && world.effects.head > 0)
      assert.equal(await page.evaluate(() => window.kicks), 1)
      assert.equal(host.shots, 1)
      await page.mouse.up({ button: 'right' })
      await page.keyboard.press('r')
      await page.waitForFunction(() => world.s.me.ammo === 12)
      room.give(host, 'sniper')
      room.equip(host, host.inv.indexOf('sniper'))
      await page.waitForFunction(() => world.current === 'sniper')
      await page.mouse.down({ button: 'right' })
      await page.waitForFunction(() => !document.querySelector('#scope').hidden && world.cam.fov < 29)
      await capture('scope')
      await page.mouse.up({ button: 'right' })
      await page.keyboard.press('2')
      await page.waitForFunction(() => world.current === 'pistol' && world.handCache.size >= 2)
      room.give(host, 'smg')
      room.equip(host, host.inv.indexOf('smg'))
      await page.waitForFunction(() => world.current === 'smg')
      await page.mouse.down()
      await page.waitForFunction(() => world.s.me.ammo < 27)
      await page.mouse.up()
      assert.ok(host.shots >= 3)
      await page.keyboard.down('d')
      await page.evaluate(() => window.dispatchEvent(new Event('blur')))
      await page.waitForFunction(() => world.me.speed === 0)
      await page.keyboard.up('d')
      assert.equal(host.input.s || 0, 0)
      room.die(host, null, 'Test')
      await page.waitForFunction(() => !world.s.me.alive)
      await page.keyboard.press('2')
      await page.waitForFunction(() => world.viewMode === 1 && world.follow !== world.me.id)
      await page.keyboard.press('1')
      await page.waitForFunction(() => world.viewMode === 0)
      console.log(
        'Movement, shot prediction, aiming, scope, reload, input release and spectator controls passed.',
      )
    } else {
      const quality = map === 1 ? 'Balanced' : 'Ultra'
      await page.evaluate((q) => {
        world.quality = q
        world.resize()
      }, quality)
      await page.waitForLoadState('networkidle')
      const tick = await page.evaluate(() => world.tick)
      await page.waitForFunction((t) => world.tick >= t + 3, tick)
      assert.equal(await page.evaluate(() => world.quality), quality)
      await capture('map-' + map)
      await page.evaluate(() => {
        world.quality = 'Performance'
        world.resize()
      })
      assert.equal(await page.evaluate(() => world.composer), null)
      console.log('Graphics switch passed for', quality)
    }
    room.lobby()
    await page.waitForSelector('#roster')
    assert.equal(await page.evaluate(() => !!world.scene), false)
  }
  assert.deepEqual(errors, [])
  console.log('All three maps passed.')
} finally {
  await browser?.close()
  for (const ws of wss.clients) ws.terminate()
  await new Promise((r) => server.close(r))
}
