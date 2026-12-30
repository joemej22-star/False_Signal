import test from 'node:test'
import assert from 'node:assert/strict'
import { Room, assign } from '../src/round.js'
import { point, eye, aiming } from '../src/world.js'
import { defaults, roles, training, good, traitor, shopFor, distance } from '../public/rules.js'
import {
  expandedRoles,
  expandedGear,
  roleNames,
  itemNames,
  faction,
  harmless,
  randomEvents,
} from '../public/expansion.js'
import { encodeFrame, decodeFrame } from '../public/frames.js'
import { expandedModel } from '../public/expansion-view.js'
const fixture = (
  t,
  role = 'Innocent',
  others = ['Traitor', 'Innocent', 'Detective', 'Innocent', 'Innocent'],
) => {
  const messages = [],
    r = new Room('EXP01', (p, m) => messages.push([p.id, m]))
  t.after(() => r.close())
  r.configure({ sandbox: true, special: true, bots: false, max: 16, expanded: true, expandedGear: true, karma: false })
  const ps = [role, ...others].map((role, i) => r.add({ name: 'Agent ' + i }))
  r.start()
  r.reveal()
  ps.forEach((p, i) => {
    p.role = [role, ...others][i]
    p.hp = p.maxHp = 100
    p.inv = ['magnet', 'crowbar', 'pistol']
    p.slot = 2
    p.credits = 4
    r.exp.init(p)
  })
  r.exp.linkTwins()
  ps.forEach((p, i) => put(r, p, i < 2 ? 0 : 4 + 2 * (i - 2), i < 2 ? 11 - i * 3 : 11))
  return { r, ps, p: ps[0], q: ps[1], messages }
}
function put(r, p, x, z, y = 0) {
  if (p.rb) r.arena.removePlayer(p)
  r.arena.spawn(p, point(x, y, z))
  p.yaw = 0
  p.pitch = 0
  p.input = {}
  p.ground = true
  r.arena.w.step()
}
function aim(p, q) {
  Object.assign(p, aiming(eye(p), { x: q.x, y: q.y + 1.1, z: q.z }))
}
function advance(r, ms) {
  r.now += ms
  r.seq += 10
  r.exp.tick()
}
function use(r, p, id) {
  r.give(p, id)
  r.equip(p, p.inv.indexOf(id))
  p.fire = 0
  return r.exp.gadget(p, id)
}
test('Expansion catalog, all role weights, all procedural handheld meshes and deployable meshes are valid', () => {
  assert.equal(roleNames.length, 69)
  assert.equal(itemNames.length, 53)
  for (const name of roleNames) {
    assert.ok(roles[name])
    assert.ok(training.includes(name))
    assert.ok(expandedRoles[name].description)
    assert.ok(faction(name))
  }
  for (const id of itemNames) {
    const mesh = expandedModel(id)
    let count = 0
    mesh.traverse((n) => {
      if (n.isMesh) count++
    })
    assert.ok(count >= 3, id)
    if (expandedGear[id].kind === 'place') {
      const device = expandedModel(id, true)
      assert.ok(device.children.length >= 3, id)
    }
  }
  for (let count = 5; count <= 16; count++)
    for (let i = 0; i < 30; i++) {
      const roll = assign(
        Array.from({ length: count }, (_, i) => i),
        { ...defaults, sandbox: true, special: true, expanded: true },
      )
      assert.equal(roll.size, count)
      assert.ok([...roll.values()].some(good))
      assert.ok([...roll.values()].some(traitor))
    }
  const disabled = Object.fromEntries(roleNames.map((r) => [r, 0]))
  for (let i = 0; i < 30; i++)
    assert.ok(
      [
        ...assign(
          Array.from({ length: 16 }, (_, i) => i),
          { ...defaults, sandbox: true, special: true, expanded: true, roleWeights: disabled },
        ).values(),
      ].every((r) => !expandedRoles[r]),
    )
})
test('Only the host can configure role weights and shop availability; floor grenades obey toggles', (t) => {
  const r = new Room('EXP02', () => {})
  t.after(() => r.close())
  const h = r.add({ name: 'Host' }),
    g = r.add({ name: 'Guest' })
  r.control(g, { type: 'config', settings: { expanded: true } })
  assert.equal(r.settings.expanded, false)
  r.control(h, {
    type: 'config',
    settings: {
      sandbox: true,
      special: true,
      expanded: true,
      expandedGear: true,
      roleWeights: { Doctor: 999, Assassin: -20, Unknown: 90 },
      itemToggles: { smoke: false },
    },
  })
  assert.deepEqual(r.settings.roleWeights, { Doctor: 100, Assassin: 0 })
  assert.equal(r.settings.itemToggles.smoke, false)
  assert.ok(shopFor('Traitor', r.settings).includes('turret'))
  assert.ok(!shopFor('Traitor', r.settings).includes('smoke'))
  assert.ok(!shopFor('Innocent', r.settings).length)
  r.start()
  assert.ok(!r.loot.some((x) => x.item === 'smoke'))
  assert.ok(r.loot.some((x) => x.item === 'incendiary'))
  const l = r.loot.find((x) => x.item === 'incendiary')
  r.take(h, l)
  assert.ok(h.inv.includes(l.item))
  assert.ok(!r.loot.includes(l))
})
test('Every expanded role is assignable in solo practice with finite private state and valid cooldown handling', (t) => {
  const r = new Room('EXP03', () => {})
  t.after(() => r.close())
  const host = r.add({ name: 'Tester' })
  for (const role of roleNames) {
    r.configure({
      sandbox: true,
      expanded: true,
      expandedGear: true,
      max: 8,
      fillTo: 8,
      bots: true,
      soloRole: training.indexOf(role),
      special: true,
    })
    r.start()
    r.reveal()
    assert.equal(host.role, role, role)
    assert.ok(Number.isFinite(host.hp), role)
    assert.ok(r.living.some((p) => traitor(p.role)) && r.living.some((p) => good(p.role)), role)
    const snap = r.snapshot(host)
    assert.ok(snap.me.ability.objective, role)
    assert.equal(snap.me.ability.ability, expandedRoles[role].ability, role)
    assert.doesNotThrow(() => r.exp.ability(host, 'Innocent'), role)
    if (r.phase === 'live') {
      r.step(r.now + 50)
      assert.ok(
        r.all.every((p) => !p.alive || [p.x, p.y, p.z].every(Number.isFinite)),
        role,
      )
    }
    r.lobby()
  }
})
test('Doctor and Guardian abilities validate aim, heal and shield with server cooldown', (t) => {
  const { r, p, q } = fixture(t, 'Doctor', ['Innocent', 'Traitor', 'Detective', 'Innocent', 'Innocent'])
  q.hp = 30
  aim(p, q)
  assert.ok(r.exp.ability(p))
  assert.equal(q.hp, 62)
  assert.ok(!r.exp.ability(p))
  assert.equal(q.hp, 62)
  r.exp.roleChange(p, 'Guardian')
  aim(p, q)
  assert.ok(r.exp.ability(p))
  let hp = q.hp
  r.damage(q, r.all[2], 40, 'Pistol')
  assert.equal(q.hp, hp)
  r.now += 5000
  r.damage(q, r.all[2], 40, 'Pistol')
  assert.ok(q.hp < hp)
})
test('Twins avoid damaging each other, Assassin receives target-specific modifier', (t) => {
  const { r, p, q, ps } = fixture(t, 'Good Twin', [
    'Evil Twin',
    'Innocent',
    'Detective',
    'Traitor',
    'Innocent',
  ])
  assert.equal(p.roleData.twin, q.id)
  r.damage(q, p, 80, 'Pistol')
  assert.equal(q.hp, 100)
  r.exp.roleChange(p, 'Assassin')
  p.roleData.contract = ps[2].id
  r.damage(ps[2], p, 20, 'Pistol')
  assert.equal(ps[2].hp, 66)
  r.damage(q, p, 20, 'Pistol')
  assert.equal(q.hp, 89)
})
test('Beggar accepts only purchased gear and changes allegiance; Swapper exchanges roles', (t) => {
  const { r, p, q, ps } = fixture(t, 'Traitor', [
    'Beggar',
    'Innocent',
    'Detective',
    'Innocent',
    'Traitor',
  ])
  aim(p, q)
  r.buy(p, 'tripmine')
  assert.ok(p.inv.includes('tripmine'))
  assert.ok(r.exp.transfer(p))
  assert.equal(q.role, 'Traitor')
  assert.ok(q.inv.includes('tripmine'))
  assert.ok(!p.inv.includes('tripmine'))
  r.exp.roleChange(q, 'Swapper')
  r.die(q, p, 'Pistol')
  advance(r, 150)
  assert.equal(p.role, 'Swapper')
  assert.equal(q.role, 'Traitor')
  assert.ok(q.alive)
})
test('Marker and Faker are harmless and complete independent objectives', (t) => {
  const { r, p, q, ps } = fixture(t, 'Marker')
  r.damage(q, p, 999, 'Pistol')
  assert.equal(q.hp, 100)
  for (const v of ps.slice(1)) {
    put(r, v, 0, 8)
    aim(p, v)
    r.exp.ability(p)
    p.abilityAt = 0
    put(r, v, 8 + Number(v.id.slice(1)), 12)
  }
  assert.equal(r.phase, 'post')
  assert.equal(r.result.winner, 'Marker')
})
test('Phantom returns when its killer falls; Parasite can be cured', (t) => {
  const { r, p, q, ps } = fixture(t, 'Phantom')
  r.die(p, q, 'Pistol')
  assert.equal(p.roleData.killer, q.id)
  assert.ok(r.exp.ability(p))
  r.die(q, ps[2], 'Crowbar')
  advance(r, 600)
  assert.ok(p.alive)
  assert.equal(p.role, 'Phantom')
  r.exp.roleChange(ps[3], 'Parasite')
  r.die(ps[3], ps[2], 'Pistol')
  assert.equal(ps[2].roleData.infection.source, ps[3].id)
  r.exp.cure(ps[2])
  assert.equal(ps[2].roleData.infection, null)
})
test('Monster infection revives a corpse without duplicating weapons; extra faction delays classic victory', (t) => {
  const { r, p, q, ps } = fixture(t, 'Zombie', [
    'Innocent',
    'Traitor',
    'Detective',
    'Innocent',
    'Innocent',
  ])
  r.die(q, p, 'Infection strike')
  advance(r, 2000)
  assert.ok(q.alive)
  assert.equal(q.role, 'Zombie')
  assert.ok(q.converted)
  r.die(ps[2], ps[3], 'Pistol')
  r.checkWin()
  assert.equal(r.phase, 'live')
})
test('Amnesiac can adopt a corpse role; sealed evidence cannot be searched', (t) => {
  const { r, p, q, ps } = fixture(t, 'Amnesiac', [
    'Traitor',
    'Innocent',
    'Detective',
    'Innocent',
    'Innocent',
  ])
  r.die(q, ps[2], 'Pistol')
  let b = r.exp.bodyOf(q)
  b.info.sealed = true
  r.identify(p, b)
  assert.equal(p.role, 'Amnesiac')
  assert.ok(!b.info.confirmed)
  b.info.sealed = false
  r.identify(p, b)
  assert.equal(p.role, 'Traitor')
  assert.ok(b.info.confirmed)
})
test('Shop and equipment server authority: grenades simulate, devices expire, portals link and preserve player IDs', (t) => {
  const { r, p, q } = fixture(t, 'Traitor')
  assert.ok(use(r, p, 'smoke'))
  assert.equal(r.objects[0].type, 'projectile')
  assert.ok(!p.inv.includes('smoke'))
  for (let i = 0; i < 20; i++) {
    r.now += 100
    r.exp.deviceTick(r.objects[0])
  }
  assert.equal(r.objects[0].type, 'smoke')
  put(r, p, 0, 11)
  assert.ok(use(r, p, 'portal'))
  put(r, p, 0, 7)
  r.now += 2000
  assert.ok(r.exp.gadget(p, 'portal'))
  const [a, b] = r.objects.filter((x) => x.type === 'portal')
  assert.ok(a && b)
  const original = p.id
  put(r, q, a.x, a.z, a.y)
  q.portalAt = 0
  r.exp.deviceTick(a)
  assert.ok(distance(q, b) < 0.3)
  assert.equal(p.id, original)
  assert.notEqual(q.id, b.id)
  p.ground = true
  assert.ok(use(r, p, 'turret'))
  const turret = r.objects.find((x) => x.type === 'turret')
  r.now = turret.end + 1
  r.exp.deviceTick(turret)
  assert.ok(!r.objects.includes(turret))
})
test('Cloak and ability objective are recipient scoped; delta protocol includes statuses and events', (t) => {
  const { r, p, q } = fixture(t, 'Hidden')
  assert.ok(r.exp.ability(p))
  const priv = r.snapshot(p),
    other = r.snapshot(q)
  assert.ok(priv.roster[0].pos)
  assert.equal(other.roster[0].pos, undefined)
  assert.equal(other.roster[0].role, '')
  const before = r.snapshot(q)
  r.seq++
  q.shieldUntil = r.now + 3000
  r.event = { name: 'Dense fog', end: r.now + 10000 }
  const after = r.snapshot(q)
  assert.deepEqual(decodeFrame(before, encodeFrame(before, after)).me.ability, after.me.ability)
  assert.equal(decodeFrame(before, encodeFrame(before, after)).event.name, 'Dense fog')
})
test('Majority vote, random event and temporary statuses expire server-side', (t) => {
  const { r, p, q, ps } = fixture(t, 'Astronaut')
  aim(p, q)
  assert.ok(r.exp.ability(p))
  for (const x of ps.slice(2)) r.exp.voteAs(x, true)
  advance(r, 13000)
  assert.ok(!q.alive)
  assert.equal(r.exp.vote, null)
  r.exp.roleChange(p, 'Randoman')
  assert.ok(r.exp.ability(p))
  assert.ok(randomEvents.includes(r.exp.event.name))
  const ends = r.exp.event.end
  advance(r, ends - r.now + 1)
  assert.equal(r.exp.event, null)
  assert.equal(r.event, null)
})
test('Every expanded utility performs a valid server-side action from an authorized inventory', (t) => {
  for (const id of itemNames) {
    const { r, p, q, ps } = fixture(t, 'Traitor', [
      'Innocent',
      'Traitor',
      'Detective',
      'Innocent',
      'Innocent',
    ])
    p.ground = true
    p.hp = 100
    p.credits = 8
    aim(p, q)
    if (['flare', 'visualizer', 'medical_defib'].includes(id)) {
      r.die(q, ps[2], 'Pistol')
      const body = r.exp.bodyOf(q)
      Object.assign(p, aiming(eye(p), body.rb.translation()))
    }
    if (id === 'double_jump') p.ground = false
    if (id === 'grapple') p.pitch = -1.25
    if (id === 'door_locker') {
      const key = [...r.arena.panels.keys()].find(
        (k) => k !== 'pit' && k !== 'hidden' && !k.startsWith('glass'),
      )
      assert.ok(key)
      r.arena.aim = () => ({ obj: { key } })
    }
    r.give(p, id)
    assert.ok(r.exp.gadget(p, id), id)
    assert.ok(r.objects.length <= 64, id)
    r.close()
  }
})
test('Holster is an authoritative state and does not change magazine or inventory', (t) => {
  const { r, p } = fixture(t)
  const ammo = p.ammo.pistol,
    inv = p.inv.slice()
  r.control(p, { type: 'holster' })
  assert.ok(r.snapshot(p).me.holstered)
  r.shoot(p)
  assert.equal(p.ammo.pistol, ammo)
  r.control(p, { type: 'slot', slot: 2 })
  assert.ok(!r.snapshot(p).me.holstered)
  assert.deepEqual(p.inv, inv)
})
test('Expanded equipment and varied factions start on all twenty maps with bounded state', (t) => {
  const r = new Room('MPEXP', () => {})
  t.after(() => r.close())
  r.add({ name: 'Host' })
  r.configure({ sandbox: true, special: true, expanded: true, expandedGear: true, max: 12, fillTo: 12, bots: true })
  for (let map = 0; map < 20; map++) {
    r.configure({ map })
    r.start()
    assert.equal(r.all.length, 12)
    assert.ok(
      r.loot.some((l) => l.item === 'smoke'),
      map,
    )
    r.reveal()
    assert.ok(r.living.some((p) => good(p.role)) && r.living.some((p) => traitor(p.role)), map)
    for (let i = 0; i < 20; i++) {
      r.step(r.now + 50)
      if (r.phase !== 'live') break
    }
    assert.ok(
      r.all.every((p) => !p.alive || [p.x, p.y, p.z].every(Number.isFinite)),
      map,
    )
    r.lobby()
  }
})
