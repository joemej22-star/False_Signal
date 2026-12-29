import assert from 'node:assert/strict'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from '../server.js'
import { training } from '../public/rules.js'
import { expandedGear, roleNames } from '../public/expansion.js'
process.env.ICE_SERVERS = '[]'
const { server, wss, rooms } = createServer()
server.listen(0, '127.0.0.1')
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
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
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })
  await page.addInitScript(() =>
    localStorage.setItem(
      'signal.profile',
      JSON.stringify({ name: 'Expansion Tester', quality: 'Performance', adaptive: false }),
    ),
  )
  const click = (a) =>
    page
      .locator('[data-action="' + a + '"]')
      .first()
      .click()
  const capture = async (name) => {
    if (process.env.CAPTURE_DIR)
      await page.screenshot({ path: resolve(process.env.CAPTURE_DIR, name + '.jpg'), quality: 85 })
  }
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.waitForSelector('#status.on', { state: 'attached' })
  await page.evaluate(async () => {
    const v = await import('/view.js')
    let draw = v.View.prototype.draw
    v.View.prototype.draw = function (...args) {
      window.world = this
      return draw.apply(this, args)
    }
    await v.loadAssets()
  })
  await click('create')
  await page.waitForSelector('#roster')
  await click('expansion')
  assert.equal(await page.locator('[data-role-weight]').count(), roleNames.length)
  assert.equal(await page.locator('[data-gear-toggle]').count(), Object.keys(expandedGear).length)
  await page.locator('#exp-roles').check()
  await page.locator('#exp-gear').check()
  await page.locator('[data-role-weight="Doctor"]').fill('82')
  await capture('expansion-config')
  await click('applyExpansion')
  await page.waitForFunction(
    () =>
      document.querySelector('#set-expanded')?.checked &&
      document.querySelector('#set-expandedGear')?.checked,
  )
  await page.locator('#set-soloRole').selectOption(String(training.indexOf('Quartermaster')))
  const room = [...rooms.values()][0],
    host = room.humans[0]
  await page.waitForTimeout(200)
  assert.equal(room.settings.roleWeights.Doctor, 82)
  assert.equal(room.settings.soloRole, training.indexOf('Quartermaster'))
  room.bot = () => {}
  room.settings.prep = 180
  await click('start')
  await page.waitForFunction(() => window.world?.s?.phase === 'prep', {}, { timeout: 60000 })
  await page.mouse.click(400, 270)
  await page.waitForFunction(() => !!document.pointerLockElement)
  room.reveal()
  room.end = room.now + 3600000
  await page.waitForFunction(() => window.world?.s?.me?.role === 'Quartermaster')
  await page.waitForFunction(() =>
    document.querySelector('#abilityHud').textContent.includes('Supply cache'),
  )
  await page.waitForTimeout(500)
  await page.keyboard.press('h')
  await page.waitForFunction(() => world.s.devices.some((d) => d.type === 'supply'))
  await page.waitForFunction(() =>
    world.s.devices.filter((d) => d.type === 'supply').every((d) => world.items.has('d' + d.id)),
  )
  await capture('expansion-supply')
  console.log('Quartermaster ability created a visible supply device via H')
  await page.keyboard.press('c')
  await page.waitForSelector('[data-action="buy:portal"]')
  await capture('expansion-shop')
  await click('buy:portal')
  await page.waitForFunction(() => world.s.me.inv.includes('portal') && world.current === 'portal')
  // Purchasing a phase gate must create a new original first-person device mesh.
  await page.waitForFunction(() => !!world.hand)
  await page.mouse.click(400, 270)
  await page.waitForFunction(() => !!document.pointerLockElement)
  await page.mouse.click(400, 270)
  if (!room.objects.some((o) => o.type === 'portal')) await page.mouse.click(400, 270)
  await page.waitForFunction(() => world.s.devices.some((d) => d.type === 'portal'))
  await capture('expansion-portal')
  console.log('Role shop purchased and placed a phase gate via mouse input')
  assert.deepEqual(errors, [])
  console.log('Host configuration, role HUD, ability, shop, and original 3D device passed.')
} finally {
  await browser?.close()
  for (const ws of wss.clients) ws.terminate()
  await new Promise((r) => server.close(r))
}
