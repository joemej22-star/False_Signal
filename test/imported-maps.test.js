import test from 'node:test'
import assert from 'node:assert/strict'
import { Room } from '../src/round.js'
import { point, eye, aiming } from '../src/world.js'
import { maps, distance } from '../public/rules.js'
import { importedMaps } from '../public/map-catalog.js'
import { existsSync } from 'node:fs'

test('Every entry in the supplied archive is selectable, duplicates share converted data', () => {
  assert.equal(maps.length, 23)
  assert.equal(importedMaps.length, 17)
  assert.equal(new Set(importedMaps.map((x) => x.asset)).size, 16)
  assert.equal(new Set(importedMaps.map((x) => x.source.sha256)).size, 16)
  for (const entry of importedMaps)
    assert.ok(
      existsSync(new URL('../public/assets/maps/' + entry.asset + '/world.json', import.meta.url)),
    )
})
function place(a, p, x, y, z, target) {
  a.removePlayer(p)
  a.spawn(p, point(x, y, z))
  p.input = {}
  Object.assign(p, aiming(eye(p), target))
  a.w.step()
}
for (let i = 3; i < 3 + importedMaps.length; i++) {
  const item = importedMaps[i - 3]
  test(item.id + ' has 16 usable player starts, collision, loot and TTT controls', (t) => {
    const r = new Room('MAP92', () => {})
    t.after(() => r.close())
    r.configure({ sandbox: true, map: i, max: 16, bots: false })
    const players = Array.from({ length: 16 }, (_, j) => r.add({ name: 'Player ' + j }))
    r.start()
    const a = r.arena,
      m = a.map
    assert.equal(m.id, item.id)
    assert.ok(m.collision.i.length >= 300 && m.spawns.length >= 16 && m.patrol.length >= 10)
    assert.ok(m.props.length > 0 && m.loot.length >= 10 && m.nav.length > 0)
    const start = players.map((p) => point(p.x, p.y, p.z))
    const grounded = new Set()
    for (let j = 0; j < 40; j++) {
      r.step(r.now + 50)
      for (const p of players) if (p.ground) grounded.add(p.id)
    }
    for (const [j, p] of players.entries()) {
      assert.ok(
        grounded.has(p.id),
        item.id + ' spawn ' + j + ' ungounded ' + JSON.stringify([p.x, p.y, p.z]),
      )
      assert.ok(
        distance(start[j], p) < 0.9,
        item.id + ' spawn shifted ' + j + ' ' + distance(start[j], p),
      )
      assert.ok([p.x, p.y, p.z].every(Number.isFinite))
    }
    const jumper = players[0],
      y = jumper.y
    r.control(jumper, { type: 'input', yaw: jumper.yaw, pitch: 0, jump: true })
    for (let j = 0; j < 4; j++) r.step(r.now + 50)
    assert.ok(jumper.y > y + 0.2, item.id + ' jump blocked at spawn')
    // Each level has an independently gated safehouse. Use its exterior panel.
    r.reveal()
    const p = players[0],
      secret = m.switches.find((s) => s.type === 'secret')
    assert.ok(secret)
    place(a, p, secret.x, secret.y - 1.25, secret.z + 1.15, secret)
    p.role = 'Innocent'
    r.interact(p)
    assert.ok(!a.open.hidden)
    p.role = 'Traitor'
    r.interact(p)
    assert.equal(a.open.hidden, true)
    const tester = m.switches.find((s) => s.type === 'test')
    place(a, p, tester.x, tester.y - 0.91, tester.z + 0.47, tester)
    r.interact(p)
    assert.equal(r.tested?.red, true)
    r.invert = true
    r.interact(p)
    assert.equal(r.tested.red, false)
    const trap = m.switches.find((s) => s.type === 'trap')
    place(a, p, trap.x, trap.y - 1.15, trap.z + 0.45, trap)
    r.interact(p)
    assert.ok(r.trapEnd > r.now)
    for (const panel of m.panels.slice(0, 2)) {
      a.toggle(panel.k, true)
      assert.equal(a.panels.get(panel.k).isEnabled(), false)
      a.toggle(panel.k, false)
      assert.equal(a.panels.get(panel.k).isEnabled(), true)
    }
    // Verify footsteps, capsule movement and snapshots remain finite under a full roster.
    for (let j = 0; j < 20; j++) {
      for (const [k, p] of players.entries())
        r.control(p, { type: 'input', yaw: k * 0.3, f: 1, s: Math.sin(k), jump: j === 8 })
      r.step(r.now + 50)
    }
    for (const p of players) assert.ok([p.x, p.y, p.z].every(Number.isFinite))
  })
}

test('Imported ladder brushes can be climbed using normal controls', (t) => {
  const r = new Room('CLIMB', () => {})
  t.after(() => r.close())
  r.configure({ map: importedMaps.findIndex((m) => m.id === 'de_nuke') + 3, bots: false })
  const p = r.add({ name: 'Ladder' })
  r.add({ name: 'Partner' })
  r.start()
  const a = r.arena
  assert.ok(a.map.ladders.length > 0)
  const [lo, hi] = a.map.ladders[0]
  // Approach the authored ladder from either side of its thin axis.
  let climbed = false
  for (const offset of [-0.35, 0.35]) {
    const narrow = hi[0] - lo[0] < hi[2] - lo[2],
      x = (lo[0] + hi[0]) / 2 + (narrow ? offset : 0),
      z = (lo[2] + hi[2]) / 2 + (narrow ? 0 : offset)
    a.removePlayer(p)
    a.spawn(p, point(x, lo[1] + 0.2, z))
    a.w.step()
    const y = p.y
    for (let j = 0; j < 10; j++) {
      p.input = { f: 1 }
      p.pitch = 0.65
      p.yaw = narrow ? (offset < 0 ? -Math.PI / 2 : Math.PI / 2) : offset < 0 ? Math.PI : 0
      a.walk(p)
      a.w.step()
    }
    if (p.y > y + 0.5) {
      climbed = true
      break
    }
  }
  assert.ok(climbed)
})
test('Bots can run every imported map with bounded navigation and finite positions', (t) => {
  const r = new Room('BOTS7', () => {})
  t.after(() => r.close())
  r.add({ name: 'Observer' })
  r.configure({ bots: true, fillTo: 6, max: 8 })
  for (let i = 3; i < 3 + importedMaps.length; i++) {
    r.configure({ map: i })
    r.start()
    const before = r.all.filter((p) => p.bot).map((p) => point(p.x, p.y, p.z))
    for (let j = 0; j < 30; j++) r.step(r.now + 50)
    const bots = r.all.filter((p) => p.bot)
    assert.ok(bots.every((p) => [p.x, p.y, p.z].every(Number.isFinite)))
    assert.ok(
      bots.some((p, j) => distance(p, before[j]) > 0.3),
      maps[i] + ' bots remained stationary',
    )
    r.lobby()
  }
})
