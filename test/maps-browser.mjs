// Exercise each supplied map through the real lobby, network and WebGL renderer.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from '../server.js'
import { maps } from '../public/rules.js'
import { importedMaps } from '../public/map-catalog.js'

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
  const page = await browser.newPage({ viewport: { width: 720, height: 480 } })
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text())
      console.error(m.text().slice(0, 300))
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
  await page.evaluate(async () => {
    const v = await import('/view.js')
    const draw = v.View.prototype.draw
    v.View.prototype.draw = function (...args) {
      window.world = this
      draw.apply(this, args)
      if (!this.cam.matrixWorld.elements.every(Number.isFinite)) throw Error('Invalid camera')
    }
    await v.loadAssets()
  })
  await page.locator('[data-action=create]').first().click()
  await page.waitForSelector('#roster')
  const room = [...rooms.values()][0]
  room.bot = () => {}
  for (let i = 3; i < maps.length; i++) {
    const { id, asset } = importedMaps[i - 3]
    room.configure({ map: i, soloRole: 1 })
    room.settings.prep = 180
    console.log('Starting', id)
    await page.evaluate(() => document.querySelector('[data-action=start]').click())
    await page.waitForFunction(
      (i) =>
        window.world?.scene &&
        world.s.settings.map === i &&
        world.s.phase === 'prep' &&
        world.current === 'pistol' &&
        world.map?.imported,
      i,
    )
    await page.waitForLoadState('networkidle')
    const report = await page.evaluate(() => {
      const w = world
      return {
        asset: w.map.asset,
        id: w.map.id,
        render: w.map.render.length,
        draws: w.r.info.render.calls,
        triangles: w.r.info.render.triangles,
        position: w.cam.position.toArray(),
        ready: typeof w.terrain.cast === 'function',
      }
    })
    assert.equal(report.asset, asset)
    assert.equal(report.id, id)
    assert.ok(report.render > 0 && report.draws > 0 && report.triangles > 0 && report.ready)
    assert.ok(report.position.every(Number.isFinite))
    console.log(id, JSON.stringify(report))
    if (
      process.env.CAPTURE_DIR &&
      ['cs_forest', 'cs_office', 'de_dust2', 'de_inferno', 'de_nuke'].includes(id)
    )
      await page.screenshot({ path: resolve(process.env.CAPTURE_DIR, id + '.jpg'), quality: 88 })
    room.lobby()
    await page.waitForSelector('#roster')
    assert.equal(await page.evaluate(() => !!world.scene), false)
  }
  assert.deepEqual(errors, [])
  console.log('All 17 imported map selections passed.')
} finally {
  await browser?.close()
  for (const ws of wss.clients) ws.terminate()
  await new Promise((r) => server.close(r))
}
