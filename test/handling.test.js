import test from 'node:test'
import assert from 'node:assert/strict'
import { Room } from '../src/round.js'
import {
  isCursorWarp,
  steering,
  spreadFor,
  LocalMotion,
  PoseTrack,
  ResolutionBudget,
  clipLead,
  zoomable,
} from '../public/handling.js'
import { encodeFrame, decodeFrame } from '../public/frames.js'
import { guns } from '../public/rules.js'

function match(t) {
  const events = []
  const r = new Room('TRACK', (player, message) => events.push({ player, message }))
  t.after(() => r.close())
  r.configure({ deduction:false, bots: false })
  const list = Array.from({ length: 5 }, (_, id) => r.add({ name: 'Tester ' + id }))
  r.start()
  r.reveal()
  list.forEach((p, i) => (p.role = ['Innocent', 'Traitor', 'Detective', 'Glitch', 'Hypnotist'][i]))
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) r.step(r.now + 50)
  }
  tick(4)
  return { r, list, p: list[0], events, tick }
}
test('Ground acceleration, counter-strafing and braking respect the diagonal cap', () => {
  const v = { vx: 0, vz: 0 },
    a = { f: 1, s: 1 }
  const step = (input, ground = true) => steering(v, input, 0, false, false, ground, 0.05)
  step(a)
  assert.ok(Math.hypot(v.vx, v.vz) > 2.5 && Math.hypot(v.vx, v.vz) < 4.25)
  for (let i = 0; i < 16; i++) step(a)
  assert.ok(Math.abs(Math.hypot(v.vx, v.vz) - 4.25) < 0.001)
  step({ f: -1, s: -1 })
  assert.ok(v.vx < 0 && v.vz > 0)
  step({}, false)
  assert.ok(Math.hypot(v.vx, v.vz) > 2)
  for (let i = 0; i < 4; i++) step({})
  assert.equal(Math.hypot(v.vx, v.vz), 0)
})
test('A tap between server ticks is acknowledged and triggers exactly one jump', (t) => {
  const { r, p, tick } = match(t)
  assert.ok(p.ground)
  const y = p.y
  r.control(p, { type: 'input', inputId: 1, jump: true })
  r.control(p, { type: 'input', inputId: 2, jump: false })
  tick()
  assert.ok(p.y > y + 0.2 && p.vy > 0)
  assert.equal(r.snapshot(p).me.motion[0], 2)
  assert.equal(p.grace, 0)
  tick(23)
  assert.ok(p.ground)
  for (let id = 3; id < 29; id++) {
    r.control(p, { type: 'input', jump: true, inputId: id })
    tick()
  }
  assert.ok(p.ground)
  assert.equal(p.jumpBuffer, 0)
})
test('A jump right off an edge consumes its short grace period', (t) => {
  const { r, p, tick } = match(t)
  p.ground = false
  p.grace = 1
  r.control(p, { type: 'input', jump: true })
  tick()
  const vy = p.vy
  assert.ok(vy > 6)
  r.control(p, { type: 'input', jump: false })
  r.control(p, { type: 'input', jump: true })
  tick()
  assert.ok(p.vy < vy)
  assert.equal(p.grace, 0)
})
test('One early pistol click waits for the cooldown and switching weapons cancels it', (t) => {
  const { r, p, tick, events } = match(t)
  p.pitch = 1.4
  const shoot = (shot) => r.control(p, { type: 'fire', shot })
  shoot(1)
  shoot(2)
  assert.equal(p.shots, 1)
  assert.equal(p.queuedShot, null)
  tick(Math.ceil(guns.pistol[2]/50)-1)
  shoot(3)
  shoot(4)
  assert.equal(p.shots, 1)
  tick()
  assert.equal(p.shots, 2)
  assert.equal(p.ammo.pistol, guns.pistol[3] - 2)
  const echoes = events.filter((x) => x.message.type === 'shot' && x.player === p)
  assert.deepEqual(
    echoes.map((x) => x.message.shot),
    [1, 3],
  )
  tick(Math.ceil(guns.pistol[2]/50)-1)
  shoot(5)
  r.equip(p, 1)
  tick(2)
  assert.equal(p.shots, 2)
  assert.equal(p.queuedShot, null)
})
test('Aim narrows spread and prevents sprinting while alternate gadget controls stay available', (t) => {
  const { r, p, tick } = match(t)
  assert.ok(spreadFor('pistol', 0, false, true) < spreadFor('pistol', 0, false, false))
  assert.ok(spreadFor('smg', 0, true, true) < spreadFor('smg', 4, false, true, true))
  assert.ok(!zoomable('teleporter') && !zoomable('magnet') && zoomable('binoculars'))
  r.control(p, { type: 'input', f: 1, fast: true, aim: true })
  tick(4)
  assert.equal(p.stamina, 100)
  assert.ok(p.moving <= 4.4)
  r.equip(p, 0)
  r.control(p, { type: 'input', aim: true })
  assert.equal(p.input.aim, false)
})
test('Camera prediction reacts before acknowledgement, clips to doors, and resets on teleport', () => {
  const m = new LocalMotion(),
    q = { pos: [0, 0, 0], c: false, lean: 0 },
    me = { stamina: 100, motion: [0, 0, 0, 0, 1, 0] }
  const boxes = [{ k: 'door', x: 0, y: 1, z: -0.6, w: 3, h: 2, d: 0.25 }]
  m.receive(q, me, 0, boxes, {})
  m.record(1, 1, 0, { f: 1 })
  m.update(17, 0.016, {}, 1)
  assert.ok(m.z < 0)
  m.update(92, 0.075, {}, 1)
  assert.ok(Math.abs(m.z + 0.15) < 1e-6)
  assert.equal(clipLead(q.pos, { x: 0, z: -0.4 }, boxes, { door: true }, false).z, -0.4)
  assert.deepEqual(q.pos, [0, 0, 0])
  m.receive({ ...q, pos: [8, 3, 2] }, { ...me, motion: [1, 0, 0, 0, 1, 0] }, 130, boxes, {})
  assert.equal(m.errZ, 0)
  assert.equal(m.y, 3)
  m.reset()
  assert.equal(m.history.length, 0)
})
test('Remote angle interpolation wraps around and a teleport skips smoothing', () => {
  const a = new PoseTrack(),
    base = { pos: [0, 0, 0], yaw: Math.PI - 0.1, pitch: 0, lean: 0 }
  a.push(base, 100)
  a.push({ ...base, pos: [1, 0, 0], yaw: -Math.PI + 0.1, pitch: 0.2, lean: 1 }, 150)
  const p = a.read(125)
  assert.deepEqual(p.pos, [0.5, 0, 0])
  assert.ok(Math.abs(p.yaw - Math.PI) < 0.001)
  assert.equal(p.lean, 0.5)
  a.push({ ...base, pos: [16, 0, 3] }, 200)
  assert.deepEqual(a.read(175).pos, [16, 0, 3])
})
test('Resolution scales down under sustained load, pauses for background gaps and recovers gradually', () => {
  const b = new ResolutionBudget()
  const samples = (n, dt) => {
    for (let i = 0; i < n; i++) b.observe(dt)
  }
  samples(10, 2)
  assert.equal(b.scale, 1)
  samples(500, 1 / 30)
  assert.equal(b.scale, 0.65)
  samples(90, 1 / 60)
  assert.equal(b.scale, 0.65)
  samples(2100, 1 / 60)
  assert.equal(b.scale, 1)
})
const wire = (value) => JSON.parse(JSON.stringify(value))
test('Per-recipient patches preserve privacy, weapon state, doors, loot, corpses and recovery', (t) => {
  const { r, tick, list } = match(t)
  const prev = [],
    client = []
  const check = (expected) => {
    const frame = r.frame()
    for (const [i, p] of list.entries()) {
      const next = r.snapshot(p, frame)
      const packet = wire(encodeFrame(prev[i], next))
      if (expected) assert.equal(packet.type, expected)
      if (packet.type === 'delta') assert.equal(decodeFrame({ ...client[i], seq: 0 }, packet), null)
      const old = client[i] && wire(client[i])
      const result = decodeFrame(client[i], packet)
      if (old) assert.deepEqual(client[i], old)
      assert.deepEqual(result, wire(next))
      prev[i] = next
      client[i] = result
    }
  }
  check('state')
  r.control(list[4], { type: 'voice', mode: 'radio' })
  r.take(list[0], r.loot[0])
  r.arena.toggle('hidden', true)
  r.equip(list[1], 0)
  tick()
  check('delta')
  assert.equal(client[0].roster[4].voice, '')
  assert.equal(client[1].roster[4].voice, 'radio')
  assert.equal(client[0].roster[3].ally, false)
  assert.equal(client[1].roster[3].ally, true)
  r.die(list[3], list[1], 'Pistol')
  tick()
  check('state')
  list[3].confirmed = true
  tick()
  check('delta')
  assert.equal(client[0].roster[3].state, 'Confirmed dead')
  r.finish('Innocents', 'Practice')
  tick()
  check('state')
  r.lobby()
  tick()
  check('state')
})

test('Pointer capture ignores an exact recenter without filtering real flicks', () => {
  const e = { clientX: 400, clientY: 270, screenX: 480, screenY: 365 }
  assert.equal(isCursorWarp({ ...e, movementX: -400, movementY: -270 }), true)
  assert.equal(isCursorWarp({ ...e, movementX: 480, movementY: 365 }), true)
  assert.equal(isCursorWarp({ ...e, movementX: -400, movementY: 135 }), false)
  assert.equal(isCursorWarp({ ...e, movementX: 2, movementY: 1 }), false)
})
