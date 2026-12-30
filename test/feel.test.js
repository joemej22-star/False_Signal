import test from 'node:test'
import assert from 'node:assert/strict'
import { steering, SnapshotClock, ResolutionBudget } from '../public/handling.js'
import { Room } from '../src/round.js'
import { guns } from '../public/rules.js'
import { Comms } from '../public/audio.js'

test('Shared movement integrates the same distance at 20 Hz and 100 Hz, with a slower aim stance', () => {
  const run = (step, count, aim) => {
    let x = 0,
      z = 0,
      p = { vx: 0, vz: 0 }
    for (let i = 0; i < count; i++) {
      const d = steering(p, { f: 1, s: 0.3, aim }, 0, false, false, true, step)
      x += d.dx
      z += d.dz
    }
    return { x, z, p }
  }
  const a = run(0.05, 20, false),
    b = run(0.01, 100, false),
    c = run(0.05, 20, true)
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1e-8)
  assert.ok(Math.hypot(c.x, c.z) < Math.hypot(a.x, a.z) * 0.8)
  assert.ok(Math.abs(Math.hypot(c.p.vx, c.p.vz) - 3.25) < 0.01)
})

test('Snapshot clock adapts to network jitter without running backwards or projecting indefinitely', () => {
  const clock = new SnapshotClock()
  let prev = 0
  for (let i = 0; i < 20; i++) {
    const t = 1000 + i * 50,
      arrival = 100 + i * 50 + (i % 2 ? 32 : 0)
    clock.push(t, arrival)
    const now = clock.read(arrival + 5)
    assert.ok(now >= prev)
    prev = now
  }
  assert.ok(clock.delay > 85 && clock.delay <= 155)
  assert.ok(clock.read(100000) <= clock.server + 35)
  const budget = new ResolutionBudget()
  for (let i = 0; i < 300; i++) budget.observe(1 / 30, 30)
  assert.equal(budget.scale, 1)
})

test('Automatic cadence does not round each 95ms request up to 100ms forever or accumulate an idle burst', (t) => {
  const r = new Room('FEEL0', () => {})
  t.after(() => r.close())
  r.configure({ deduction:false, bots: false })
  const p = r.add({ name: 'Tester' })
  r.add({ name: 'Peer' })
  r.start()
  r.reveal()
  r.give(p, 'smg')
  r.equip(p, p.inv.indexOf('smg'))
  p.pitch = 1.4
  // Deliberately exercise a non-multiple of the 50ms simulation tick.
  const original = guns.smg[2]
  guns.smg[2] = 95
  t.after(() => {
    guns.smg[2] = original
  })
  const interval = guns.smg[2]
  p.ammo.smg = 200
  const origin = r.now
  r.control(p, { type: 'fire', shot: 1 })
  for (let i = 1; i <= 30; i++) {
    const requested = origin + interval * i
    while (r.now + 50 <= requested) r.step(r.now + 50)
    r.control(p, { type: 'fire', shot: i + 1 })
  }
  r.step(r.now + 50)
  assert.equal(p.shots, 31)
  assert.ok(Math.abs(p.fire - (origin + 31 * interval)) <= 50)
  r.step(r.now + 300)
  r.control(p, { type: 'fire', shot: 999 })
  assert.equal(p.fire, r.now + interval)
})

test('C4 ticks accelerate, stop when removed, and never emit outside the audible radius', () => {
  const a = new Comms(
    () => {},
    () => {},
  )
  a.ctx = {}
  const events = []
  a.tone = (...args) => events.push(args)
  const s = { now: 1000, devices: [{ type: 'bomb', id: 'C4', x: 2, y: 0, z: 0, end: 46000 }] }
  const camera = { x: 0, y: 0, z: 0 }
  a.devices(s, camera, () => true)
  const slow = a.ticks.get('C4') - s.now
  assert.equal(events.length, 1)
  assert.equal(events[0][6].blocked, false)
  s.now = 45000
  a.devices(s, camera, () => true)
  assert.ok(a.ticks.get('C4') - s.now < slow)
  s.devices = []
  a.devices(s, camera, () => false)
  assert.equal(a.ticks.size, 0)
  s.devices = [{ type: 'bomb', id: 'FAR', x: 30, y: 0, z: 0, end: 50000 }]
  a.devices(s, camera, () => false)
  assert.equal(events.length, 2)
})
