import test from 'node:test'
import assert from 'node:assert/strict'
import { Room } from '../src/round.js'
import { point, eye } from '../src/world.js'
import { tacticalGrenades as TG, tacticalIds, flashOpacity, insideSmoke, smokeObscures } from '../public/grenades.js'
import { equipmentAllowed } from '../public/expansion.js'
import { training } from '../public/rules.js'
import { encodeFrame, decodeFrame } from '../public/frames.js'
import { classicShots } from '../public/audio.js'
import { expandedModel } from '../public/expansion-view.js'

function fixture(t) {
  const events = []
  const r = new Room('TAC01', (p, m) => events.push(m))
  t.after(() => r.close())
  r.configure({ sandbox: true, special: true, bots: false, max: 16, expanded: false, expandedGear: false, karma: false })
  const ps = Array.from({ length: 5 }, (_, i) => r.add({ name: 'Tester ' + i }))
  r.start()
  r.reveal()
  ps.forEach((p, i) => {
    p.role = i === 0 || i === 4 ? 'Traitor' : 'Innocent'
    p.hp = 100
    p.yaw = p.pitch = 0
    place(r, p, 0, i === 0 ? 18 : i === 1 ? 8 : 30 + i * 2)
  })
  return { r, p: ps[0], q: ps[1], far: ps[2], ps, events }
}
function place(r, p, x, z, y = 0) {
  r.arena.removePlayer(p)
  r.arena.spawn(p, point(x, y, z))
  p.ground = true
  r.arena.w.step()
}
function detonate(r, p, id, at) {
  const o = { ...at, id: 9876, type: 'projectile', item: id, owner: p.id, end: r.now, pacifist: false }
  r.objects.push(o)
  r.exp.detonateTactical(o, p)
  return o
}

test('Five grenades are supplied in classic matches and usable by every role, once per item', (t) => {
  const { r, p, ps } = fixture(t)
  for (const q of ps) for (const id of tacticalIds) assert.ok(q.inv.includes(id), id)
  for (const role of training) {
    p.role = role
    r.exp.init(p)
    for (const id of tacticalIds) {
      assert.equal(equipmentAllowed(r.settings, id), true)
      r.give(p, id)
      r.equip(p, p.inv.indexOf(id))
      p.fire = 0
      assert.equal(r.shoot(p), true, role + ': ' + id)
      assert.ok(!p.inv.includes(id))
      assert.equal(r.exp.gadget(p, id), false)
      const o = r.objects.find((o) => o.item === id)
      assert.ok(o)
      assert.equal(o.end - r.now, TG[id].fuse)
      r.exp.remove(o)
    }
  }
  assert.equal(equipmentAllowed({ expandedGear: false, itemToggles: { smoke: false } }, 'smoke'), false)
})

test('Smoke covers a fourteen-unit diameter, blocks a crossing sightline and expires', (t) => {
  const { r, p } = fixture(t)
  const o = detonate(r, p, 'smoke', point(0, 0.2, 8))
  assert.equal(o.type, 'smoke')
  assert.equal(o.end - r.now, TG.smoke.duration)
  assert.ok(insideSmoke(point(o.x + 6.8, o.y + 1.5, o.z), o))
  assert.ok(!insideSmoke(point(o.x + 7.5, o.y + 1.5, o.z), o))
  assert.ok(smokeObscures([o], point(-15, o.y + 1.5, o.z), point(15, o.y + 1.5, o.z)))
  assert.ok(!smokeObscures([o], point(-15, o.y + 12, o.z), point(15, o.y + 12, o.z)))
  const m = expandedModel('smoke', true)
  assert.equal(m.children.filter((g) => g.isInstancedMesh).length, 2)
  r.now = o.end
  r.exp.deviceTick(o)
  assert.ok(!r.objects.includes(o))
})

test('HE detonates lethally up close, leaves distant players alone, respects pacifist roles', (t) => {
  const { r, p, q, far } = fixture(t)
  // Isolate the damage/falloff calculation from map-specific cover.
  r.arena.sight = () => true
  detonate(r, p, 'he_grenade', point(q.x, q.y + 0.3, q.z))
  assert.equal(q.alive, false)
  assert.equal(far.hp, 100)
  assert.equal(r.objects.length, 0)
  p.role = 'Jester'
  detonate(r, p, 'he_grenade', point(far.x, far.y + 0.3, far.z))
  assert.equal(far.hp, 100)
})

test('Molotov creates a wide damaging area with repeated ticks, cover and expiry', (t) => {
  const { r, p, q, far } = fixture(t)
  const o = detonate(r, p, 'molotov', point(q.x + 4, q.y + 0.2, q.z))
  assert.equal(o.end - r.now, TG.molotov.duration)
  r.arena.sight = () => true
  r.exp.deviceTick(o)
  assert.ok(q.hp < 100, 'outer flame area must damage')
  assert.equal(far.hp, 100)
  let hp = q.hp
  r.exp.deviceTick(o)
  assert.equal(q.hp, hp, 'must not damage on every render/tick')
  r.now += 500
  r.exp.deviceTick(o)
  assert.ok(q.hp < hp)
  hp = q.hp
  r.arena.sight = () => false
  r.now += 500
  r.exp.deviceTick(o)
  assert.equal(q.hp, hp)
  const m = expandedModel('molotov', true)
  assert.ok(m.children.some((x) => x.isInstancedMesh && x.count >= 80))
  r.now = o.end
  r.exp.deviceTick(o)
  assert.ok(!r.objects.includes(o))
})

test('Decoy sends realistic spatial weapon effects, never bullets or damage', (t) => {
  const { r, p, q, events } = fixture(t)
  const o = detonate(r, p, 'decoy_grenade', point(q.x, q.y + 0.2, q.z))
  assert.ok(classicShots[o.fakeWeapon]?.length)
  const before = p.ammo.pistol
  events.length = 0
  for (let i = 0; i < 8; i++) {
    r.now = o.next
    r.exp.deviceTick(o)
  }
  const bursts = events.filter((m) => m.type === 'fx' && m.effect === 'decoy_shot')
  assert.ok(bursts.length >= 8)
  assert.ok(bursts.every((m) => classicShots[m.weapon]?.length && m.pos.length === 3 && !m.id))
  assert.ok(!events.some((m) => m.type === 'shot' || m.type === 'hurt'))
  assert.equal(q.hp, 100)
  assert.equal(p.ammo.pistol, before)
  r.now = o.end
  r.exp.deviceTick(o)
  assert.ok(!r.objects.includes(o))
})

test('Flashbang private state survives the delta codec, has white hold and smooth expiry', (t) => {
  const { r, p, q, far } = fixture(t)
  const before = r.snapshot(q)
  r.arena.sight = (_, at) => Math.abs(at.z - q.z) < 0.5
  detonate(r, p, 'flashbang', point(q.x, q.y + 1.1, q.z + 1))
  r.seq++
  const after = r.snapshot(q)
  const decoded = decodeFrame(before, encodeFrame(before, after))
  const blind = decoded.me.ability.blind
  assert.ok(blind)
  assert.deepEqual(blind, q.blind)
  assert.equal(flashOpacity(blind, r.now), 1)
  assert.equal(flashOpacity(blind, blind.full), 1)
  assert.equal(flashOpacity(blind, (blind.full + blind.end) / 2), 0.5)
  assert.equal(flashOpacity(blind, blind.end), 0)
  assert.equal(r.snapshot(far).me.ability.blind, null)
  assert.equal(r.snapshot(p).me.ability.blind, null)
  r.now = blind.end
  assert.equal(r.snapshot(q).me.ability.blind, null)
})
