import test from 'node:test'
import assert from 'node:assert/strict'
import { Room, assign } from '../src/round.js'
import { Arena, point, eye, aiming } from '../src/world.js'
import { traitor, good, defaults, distance, up } from '../public/rules.js'
import { readFileSync } from 'node:fs'
import { files } from '../public/models.js'
function fixture(t, count = 6, map = 0) {
  const messages = [],
    room = new Room('TST01', (p, m) => messages.push({ id: p.id, ...m }))
  room.configure({ sandbox: true, special: true, map, max: 16, bots: false })
  const group = Array.from({ length: count }, (_, i) => room.add({ name: 'Operative ' + i }))
  room.start()
  t.after(() => room.close())
  return { room, group, messages, a: room.arena }
}
function put(a, p, x, y, z, yaw = 0, pitch = 0) {
  a.removePlayer(p)
  a.spawn(p, point(x, y, z))
  p.yaw = yaw
  p.pitch = pitch
  p.input = {}
  a.w.step()
}
test('All exported GLBs have authored sockets and indexed geometry', () => {
  assert.equal(Object.keys(files).length, 19)
  for (let [name, path] of Object.entries(files)) {
    let bin = readFileSync(new URL('../public/assets/' + path, import.meta.url))
    assert.equal(bin.toString('ascii', 0, 4), 'glTF')
    assert.equal(bin.readUInt32LE(8), bin.length)
    const doc = JSON.parse(bin.toString('utf8', 20, 20 + bin.readUInt32LE(12)))
    assert.ok(doc.nodes.find((n) => n.name === name && n.extras.authoredSockets))
    assert.ok(doc.meshes.length > 1 && doc.materials.length > 1)
  }
})
test('Teams are playable for every supported roster and ratio', () => {
  for (let count = 2; count <= 16; count++)
    for (let ratio of [15, 25, 40])
      for (let special of [true, false]) {
        let roles = [
          ...assign(
            Array.from({ length: count }, (_, i) => i),
            { ...defaults, sandbox: true, ratio, special },
          ).values(),
        ]
        assert.equal(roles.length, count)
        assert.ok(roles.some(traitor) && roles.some(good))
        assert.equal(roles.includes('Jester'), special && count >= 5)
        if (!special) assert.ok(!roles.includes('Hypnotist') && !roles.includes('Glitch'))
      }
})
test('Host controls, capacity, bot replacement and host succession', (t) => {
  let r = new Room('TST02', () => {})
  t.after(() => r.close())
  let h = r.add({ name: '1' })
  r.configure({ max: 4, bots: true })
  assert.equal(r.all.length, 4)
  let g = r.add({ name: '2' })
  r.control(g, { type: 'config', settings: { ratio: 40, max: 16 } })
  assert.equal(r.settings.max, 4)
  r.control(g, { type: 'start' })
  assert.equal(r.phase, 'lobby')
  r.leave(h)
  assert.equal(r.host, g.id)
  r.configure({ max: 21, minutes: 1, prep: 222 })
  assert.equal(r.settings.max, 16)
  assert.equal(r.settings.minutes, 3)
  assert.equal(r.settings.prep, 45)
})
test('Secret roles, apparent allies, secret radio, MIA and confirmed intel', (t) => {
  const {
    room: r,
    group: [bad, inn, det, j, g, hyp],
    a,
  } = fixture(t)
  assert.equal(r.phase, 'prep')
  assert.ok(r.snapshot(inn).roster.every((p) => !p.role))
  r.reveal()
  bad.role = 'Traitor'
  inn.role = 'Innocent'
  det.role = 'Detective'
  j.role = 'Jester'
  g.role = 'Glitch'
  hyp.role = 'Hypnotist'
  let pub = r.snapshot(inn)
  assert.equal(pub.roster.filter((p) => p.role).length, 2)
  assert.ok(r.snapshot(bad).roster.filter((q) => q.ally).length === 3)
  assert.deepEqual(r.snapshot(bad).me.radio, [hyp.id])
  r.control(hyp, { type: 'voice', mode: 'radio' })
  assert.equal(r.snapshot(inn).roster.at(-1).voice, '')
  assert.equal(r.snapshot(bad).roster.at(-1).voice, 'radio')
  r.die(g, bad, 'Pistol')
  let ob = [...a.props.values()].find((o) => o.info)
  assert.equal(r.snapshot(inn).roster[4].state, 'MIA')
  assert.equal(r.snapshot(inn).roster[4].role, '')
  r.identify(inn, ob)
  assert.equal(inn.finds, 1)
  assert.equal(r.snapshot(inn).roster[4].role, 'Glitch')
  assert.equal(r.snapshot(inn).roster[4].state, 'Confirmed dead')
})
test('Jester cannot deal damage, immediate win on innocent kill, post lasts 15s', (t) => {
  const {
    room: r,
    group: [j, i],
  } = fixture(t)
  r.reveal()
  j.role = 'Jester'
  i.role = 'Innocent'
  r.damage(i, j, 1e6, 'Pistol')
  assert.equal(i.hp, 100)
  r.damage(j, i, 110, 'Pistol')
  assert.equal(r.phase, 'post')
  assert.equal(r.result.winner, 'Jester')
  assert.equal(r.result.events.length, 1)
  assert.equal(r.end - r.now, 15000)
  r.step(r.end)
  assert.equal(r.phase, 'lobby')
})
test('Hypnotist consumes one defib to bring a dead Innocent back as Traitor', (t) => {
  let {
    room: r,
    a,
    group: [h, v],
  } = fixture(t)
  r.reveal()
  h.role = 'Hypnotist'
  v.role = 'Innocent'
  r.give(h, 'defib')
  r.die(v, h, 'Pistol')
  let o = [...a.props.values()].find((b) => b.info)
  assert.equal(o.limbs.length, 4)
  r.revive(h, o)
  assert.equal(v.role, 'Traitor')
  assert.ok(v.alive)
  assert.ok(!h.inv.includes('defib'))
  assert.ok(!a.props.has(o.id))
})
test('Authoritative raycast, reload and golden shot penalties', (t) => {
  let {
    room: r,
    a,
    group: [p, q],
  } = fixture(t, 2)
  r.reveal()
  put(a, p, 0, 0, 11)
  put(a, q, 0, 0, 8)
  p.role = 'Detective'
  q.role = 'Innocent'
  r.shoot(p)
  assert.ok(q.hp < 100)
  assert.equal(p.ammo.pistol, 11)
  r.shoot(p)
  assert.equal(p.ammo.pistol, 11)
  r.reload(p)
  assert.ok(p.reload > r.now)
  r.equip(p, 1)
  assert.equal(p.reload, 0)
  r.give(p, 'golden_deagle')
  r.equip(p, p.inv.indexOf('golden_deagle'))
  r.now += 2000
  r.shoot(p)
  assert.equal(p.alive, false)
  assert.equal(q.alive, true)
})
test('C4 purchase, wire choice, blast warning, health station and credit enforcement', (t) => {
  let {
    room: r,
    a,
    group: [p, q],
  } = fixture(t)
  r.reveal()
  p.role = 'Traitor'
  p.credits = 2
  p.ground = true
  r.buy(p, 'c4_bomb', 2)
  r.gadget(p, 'c4_bomb', false)
  let b = r.objects[0]
  assert.equal(b.end - r.now, 45000)
  assert.equal(r.frame().devices[0].wire, undefined)
  r.cut(p, b.id, b.wire)
  assert.equal(r.objects.length, 0)
  r.buy(p, 'c4_bomb', 240)
  r.gadget(p, 'c4_bomb', false)
  b = r.objects[0]
  assert.equal(b.end - r.now, 120000)
  r.cut(p, b.id, (b.wire + 1) % 4)
  assert.equal(b.end - r.now, 500)
  r.buy(p, 'radar')
  assert.ok(!p.inv.includes('radar'))
  q.role = 'Detective'
  q.credits = 2
  q.ground = true
  r.buy(q, 'health_station')
  r.gadget(q, 'health_station', false)
  assert.equal(r.objects[1].type, 'station')
  r.step(r.now + 501)
  assert.equal(p.alive, false)
})
test('Prop carrying, throwing, ghost hop and release', (t) => {
  let {
    room: r,
    a,
    group: [p, q],
  } = fixture(t, 3)
  r.reveal()
  let crate = [...a.props.values()][0],
    pos = crate.rb.translation()
  put(a, p, pos.x, 0, pos.z + 2)
  Object.assign(p, aiming(eye(p), pos))
  r.equip(p, 0)
  r.shoot(p)
  assert.equal(p.holding, crate.id)
  a.release(p, true)
  assert.ok(Math.abs(crate.rb.linvel().z) > 5)
  r.die(q, null, 'Fall')
  r.control(q, { type: 'possess', id: crate.id })
  assert.equal(q.possess, crate.id)
  q.input = { jump: true, f: 1 }
  a.haunt(q)
  assert.ok(q.ect < 80)
  a.unhaunt(q)
  assert.equal(crate.ghost, '')
})
for (let i = 0; i < 3; i++)
  test('Map ' + i + ' has traversable stairs and vents, gated secret door, tester and trap', (t) => {
    let {
      room: r,
      a,
      group: [p],
    } = fixture(t, 2, i)
    r.reveal()
    function walk(x, y, z, yaw, crouch, steps) {
      put(a, p, x, y, z, yaw)
      p.input = { f: 1, crouch }
      for (let j = 0; j < steps; j++) {
        a.walk(p)
        a.step(j)
      }
    }
    walk(18, -4, -5, Math.PI, false, 52)
    assert.ok(p.y >= 0 && p.z > 4)
    walk(10, -4, 0, -Math.PI / 2, true, 44)
    assert.ok(p.x > 14 && p.crouch)
    walk(i ? 9 : 3.25, 0, i === 1 ? 21.9 : i === 2 ? 12 : -1, 0, false, 49)
    assert.ok(p.y > 3.9)
    put(a, p, 0, 0, -13)
    p.role = 'Innocent'
    r.interact(p)
    assert.ok(!a.open.hidden)
    p.role = 'Traitor'
    r.interact(p)
    assert.ok(a.open.hidden)
    let u = a.map.switches.find((c) => c.type === 'test')
    put(a, p, u.x, u.y - 0.91, u.z + 1.6)
    r.interact(p)
    assert.ok(r.tested?.red)
    r.invert = true
    r.interact(p)
    assert.equal(r.tested.red, false)
    put(a, p, -5, 0, -11.1)
    r.interact(p)
    assert.ok(r.trapEnd > r.now)
    if (i !== 1) assert.ok(a.open.pit)
  })
test('16 active clients sustain three rounds with finite physics snapshots', (t) => {
  const { room: r, group } = fixture(t, 16)
  for (let map = 0; map < 3; map++) {
    if (map) {
      r.lobby()
      r.configure({ map })
      r.start()
    }
    r.reveal()
    for (let j = 0; j < 45; j++) {
      for (let [i, p] of group.entries())
        r.control(p, {
          type: 'input',
          f: 1,
          s: Math.cos(i + j / 5),
          yaw: i * 0.451,
          fast: true,
          jump: j === 8,
        })
      r.step(r.now + 50)
      const base = r.frame()
      for (let q of group) {
        let f = r.snapshot(q, base)
        assert.ok(f.roster.every((p) => p.pos.every(Number.isFinite)))
        assert.ok(JSON.stringify(f).length < 32768)
      }
    }
  }
})
test('Solo role selection works for every role and is cleared on human join', (t) => {
  let r = new Room('TRAIN', () => {})
  t.after(() => r.close())
  let host = r.add({ name: 'Solo' })
  for (let [i, role] of [
    'Innocent',
    'Detective',
    'Traitor',
    'Jester',
    'Hypnotist',
    'Glitch',
  ].entries()) {
    r.configure({ sandbox: true, max: 16, fillTo: 8, soloRole: i + 1, special: true })
    r.start()
    r.reveal()
    assert.equal(host.role, role)
    assert.equal(r.all.length, 8)
    assert.ok(r.living.some((p) => traitor(p.role)) && r.living.some((p) => good(p.role)))
    r.lobby()
  }
  r.add({ name: 'Guest' })
  assert.equal(r.settings.soloRole, 0)
  r.configure({ soloRole: 3 })
  assert.equal(r.settings.soloRole, 0)
})
test('A scanner pulse, private radio, disguise, credits and radar are scoped per player', (t) => {
  const {
    room: r,
    a,
    group: [killer, victim, cop, other],
  } = fixture(t, 4)
  r.reveal()
  killer.role = 'Traitor'
  killer.credits = 2
  victim.role = 'Innocent'
  cop.role = 'Detective'
  other.role = 'Innocent'
  put(a, killer, 2, 0, 11)
  put(a, victim, 0, 0, 10)
  put(a, cop, 0, 0, 12)
  r.die(victim, killer, 'Tactical knife')
  a.step(r.now)
  const body = [...a.props.values()].find((o) => o.info)
  assert.ok(body.info.blade)
  Object.assign(cop, aiming(eye(cop), body.rb.translation()))
  r.gadget(cop, 'scanner', false)
  assert.equal(r.snapshot(cop).me.pulses.length, 1)
  assert.deepEqual(r.snapshot(other).me.pulses, [])
  r.buy(killer, 'disguiser')
  r.gadget(killer, 'disguiser')
  assert.ok(killer.hidden)
  r.buy(killer, 'radar')
  r.step(r.now + 50)
  assert.equal(r.snapshot(killer).me.pulses.length, 2)
  r.control(other, { type: 'voice', mode: 'radio' })
  assert.equal(other.voice, '')
})
test('Teleport returns to the saved position after the charge and props can be cursed', (t) => {
  let {
    room: r,
    a,
    group: [p],
  } = fixture(t)
  r.reveal()
  p.role = 'Traitor'
  p.credits = 2
  put(a, p, 0, 0, 12)
  p.ground = true
  r.buy(p, 'teleporter')
  r.gadget(p, 'teleporter', true)
  assert.ok(p.mark)
  put(a, p, 2, 0, 10)
  r.gadget(p, 'teleporter', false)
  r.step(r.now + 500)
  assert.ok(p.x > 1.9)
  r.step(r.now + 610)
  assert.ok(distance(p, p.mark) < 0.1)
  let crate = [...a.props.values()][0],
    loc = crate.rb.translation()
  put(a, p, loc.x, 0, loc.z + 2)
  Object.assign(p, aiming(eye(p), loc))
  r.buy(p, 'poltergeist')
  r.gadget(p, 'poltergeist')
  assert.ok(crate.curse > r.now)
  a.step(r.now + 300)
  assert.ok(crate.rb.linvel().y > 1)
})
test('Destructible glass opens sightlines and walls block fire', (t) => {
  let {
    room: r,
    a,
    group: [p, q],
  } = fixture(t, 2, 0)
  r.reveal()
  p.role = 'Traitor'
  q.role = 'Innocent'
  put(a, p, 7, 0, 7)
  put(a, q, 7, 0, 3)
  assert.equal(a.sight(eye(p), eye(q)), false)
  r.shoot(p)
  a.step(r.now)
  assert.equal(q.hp, 100)
  assert.equal(a.open.glass1, true)
  r.now += 400
  r.shoot(p)
  assert.ok(q.hp < 100)
})
test('Timeout resolves in favor of the innocent team and the lobby reopens', (t) => {
  const { room: r } = fixture(t, 6)
  r.reveal()
  r.step(r.end)
  assert.equal(r.result.winner, 'Innocents')
  r.step(r.end)
  assert.equal(r.phase, 'lobby')
})
