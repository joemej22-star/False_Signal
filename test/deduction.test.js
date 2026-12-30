import test from 'node:test'
import assert from 'node:assert/strict'
import { Room, assign } from '../src/round.js'
import { point, eye, aiming } from '../src/world.js'
import { maps, defaults, traitor, good, guns, shopFor, up, distance } from '../public/rules.js'
import {
  DEDUCTION as D,
  deductionShops,
  deductionGrenades,
  isRegularWeapon,
  weaponCount,
  combatLock,
} from '../public/deduction.js'
import { firearms } from '../public/arsenal.js'
import { encodeFrame, decodeFrame } from '../public/frames.js'
import { tacticalIds } from '../public/grenades.js'
function fixture(t, n = 6) {
  const messages = []
  const r = new Room('DED20', (p, m) => messages.push([p.id, m]))
  t.after(() => r.close())
  r.configure({ bots: false, max: 16, strictEconomy:false, security:false, meetingCount:0, emergencyLimit:0, vents:false, tasks:false })
  const ps = Array.from({ length: n }, (_, i) => r.add({ name: 'Agent ' + i }))
  return { r, ps, messages }
}
function start(r, open = true) {
  r.start()
  r.reveal()
  if (open) r.now = r.ded.briefingUntil + 1
}
function put(r, p, v, offset = 0.45) {
  r.arena.removePlayer(p)
  r.arena.spawn(p, point(v.x + offset, v.y + 0.04, v.z))
  r.arena.w.step()
  Object.assign(p, aiming(eye(p), up(v, 0.6)))
  p.ground = true
  p.input = {}
}
test('Deduction default enforces the three original roles, mandatory objectives and anti-RDM rules', (t) => {
  const { r } = fixture(t)
  r.configure({ special: false, expanded: true, expandedGear: true, objectives: false, karma: false })
  assert.ok(r.deduction)
  assert.equal(r.settings.special, false)
  assert.equal(r.settings.expanded, false)
  assert.equal(r.settings.objectives, true)
  assert.equal(r.settings.karma, true)
  for (let n = 2; n <= 16; n++)
    for (let i = 0; i < 10; i++) {
      const roles = [
        ...assign(
          Array.from({ length: n }, (_, i) => 'p' + i),
          { ...defaults, special: false },
        ).values(),
      ]
      assert.ok(roles.every((x) => ['Innocent', 'Detective', 'Traitor'].includes(x)))
      assert.ok(roles.some(good) && roles.some(traitor))
    }
  assert.deepEqual(shopFor('Traitor', r.settings), [...deductionShops.red,'sniper','shapeshift'])
  assert.deepEqual(shopFor('Detective', r.settings), deductionShops.blue)
  r.configure({ deduction: false })
  assert.ok(!r.deduction && r.balanced)
  assert.ok(shopFor('Traitor', r.settings).includes('c4_bomb'))
  r.configure({ sandbox: true, deduction: true })
  assert.ok(!r.deduction && !r.balanced)
})
test('All maps have scarce one-firearm inventory, limited nonlethal utility, and separated relays', (t) => {
  const { r, ps } = fixture(t, 8)
  for (let map = 0; map < maps.length; map++) {
    r.configure({ map })
    r.start()
    assert.equal(r.relays.length, 4, maps[map])
    assert.equal(r.relayNeeded, 3, maps[map])
    assert.equal(r.vehicles.length, 0)
    assert.ok(
      r.relays.every((v, i) => r.relays.slice(i + 1).every((w) => distance(v, w) >= 3.5)),
      maps[map],
    )
    assert.ok(
      ps.every((p) => p.inv.length === 2 && p.inv.includes('magnet') && p.inv.includes('crowbar')),
    )
    const weapons = r.loot.filter((x) => firearms[x.item]),
      grenades = r.loot.filter((x) => tacticalIds.includes(x.item))
    assert.ok(weapons.length >= 2 && weapons.length <= weaponCount(ps.length), maps[map])
    assert.ok(weapons.every((l) => l.ammo + l.reserve <= guns[l.item][3] + 1))
    assert.ok(grenades.every((l) => deductionGrenades.includes(l.item)))
    r.lobby()
  }
})
test('Opening ceasefire rejects forged fire, damage, grenades, and relay completion without consuming ammo', (t) => {
  const { r, ps } = fixture(t)
  start(r, false)
  const p = ps.find((p) => traitor(p.role)),
    v = ps.find((p) => good(p.role)),
    l = r.loot.find((l) => firearms[l.item])
  r.take(p, l)
  const ammo = p.ammo[l.item]
  r.control(p, { type: 'fire', shot: 100 })
  assert.equal(p.ammo[l.item], ammo)
  assert.equal(p.shots, 0)
  r.damage(v, p, 200, 'Test')
  assert.equal(v.hp, 100)
  r.damage(v, null, 200, 'Physics impact')
  assert.equal(v.hp, 100)
  assert.equal(combatLock(r.snapshot(p)), r.ded.briefingUntil)
  r.give(p, 'flashbang')
  r.equip(p, p.inv.indexOf('flashbang'))
  r.gadget(p, 'flashbang', false)
  assert.ok(p.inv.includes('flashbang'))
  const relay = r.relays[0]
  put(r, p, relay)
  assert.equal(r.beginRelay(p, relay), false)
  r.now = r.ded.briefingUntil + 1
  r.damage(v, p, 100, 'Test')
  assert.ok(v.hp >= 30 && v.hp < 100)
  r.equip(p, p.inv.indexOf(l.item))
  p.fire = 0
  p.pitch = 1.4
  r.shoot(p)
  assert.equal(p.ammo[l.item], ammo - 1)
})
test('Picking up, swapping, buying and dying conserve exact ammo and enforce a single firearm', (t) => {
  const { r, ps } = fixture(t)
  start(r)
  const p = ps.find((p) => traitor(p.role)),
    v = ps.find((p) => good(p.role))
  const first = r.loot.find((x) => firearms[x.item])
  r.take(p, first)
  p.ammo[first.item] = 2
  p.reserves[first.item] = 1
  const second = r.loot.find((x) => firearms[x.item] && x.item !== first.item)
  r.take(p, second)
  const old = r.loot.find((x) => x.item === first.item && x.ammo === 2)
  assert.equal(old.reserve, 1)
  assert.equal(p.inv.filter((x) => isRegularWeapon(x, firearms)).length, 1)
  r.buy(p, 'silenced_pistol')
  assert.equal(p.credits, 0)
  assert.deepEqual(
    p.inv.filter((x) => isRegularWeapon(x, firearms)),
    ['silenced_pistol'],
  )
  p.ammo.silenced_pistol = 3
  p.reserves.silenced_pistol = 2
  r.die(p, v, 'Test')
  assert.ok(r.loot.some((x) => x.item === 'silenced_pistol' && x.ammo === 3 && x.reserve === 2))
})
test('Witness proof is line-of-sight and private; only its living observer can publish once', (t) => {
  const { r, ps } = fixture(t)
  start(r)
  const [p, w, other] = ps
  put(r, p, point(0, 0, 8))
  put(r, w, point(0, 0, 8), 2)
  put(r, other, point(0, 0, 8), 4)
  Object.assign(w, aiming(eye(w), eye(p)))
  Object.assign(other, aiming(eye(other), eye(p)))
  r.arena.sight = (a, b) => Math.abs(a.x - w.x) < 0.02
  const before = r.snapshot(w)
  r.ded.witnessShot(p, 'Rifle', false)
  const obs = w.social.observations[0]
  assert.ok(obs)
  assert.equal(obs.subject, p.id)
  assert.equal(other.social.observations.length, 0)
  const after = r.snapshot(w),
    decoded = decodeFrame(before, encodeFrame(before, after))
  assert.deepEqual(decoded.me.social.observations, after.me.social.observations)
  assert.equal(r.snapshot(other).me.social.observations.length, 0)
  assert.equal(
    r.snapshot(other).deduction.records.some((x) => x.type === 'witness'),
    false,
  )
  assert.equal(r.ded.publish(other, obs.id), false)
  assert.equal(r.ded.publish(w, obs.id), true)
  assert.equal(r.ded.publish(w, obs.id), false)
  const publicRecord = r.snapshot(other).deduction.records.at(-1)
  assert.equal(publicRecord.type, 'witness')
  assert.equal(publicRecord.subject, p.id)
  assert.ok(!('role' in publicRecord) && !('killer' in publicRecord))
  r.now += D.witnessCooldown + 1
  p.hidden = true
  r.ded.witnessShot(p, 'sidearm', true)
  assert.equal(w.social.observations.at(-1).subject, null)
})
test('Security review requires evidence, uses immutable quorum, blocks combat, hides ballots and cannot kill', (t) => {
  const { r, ps } = fixture(t)
  start(r)
  let [caller, target, a, b, c, d] = ps
  assert.equal(r.ded.call(caller, target.id, 0), false)
  r.ded.record('witness', 'Witnessed conduct.', { subject: target.id })
  const end = r.end
  assert.equal(r.ded.call(caller, target.id, 0), true)
  assert.equal(r.end, end + D.councilDuration)
  assert.equal(r.ded.call(a, target.id, 0), false)
  assert.equal(r.ded.vote(a, 'true'), false)
  assert.equal(r.ded.vote(caller, true), true)
  assert.equal(r.ded.vote(caller, false), false)
  r.damage(target, caller, 150, 'Test')
  assert.equal(target.hp, 100)
  const state = r.snapshot(target)
  assert.equal(state.deduction.council.threshold, 4)
  assert.equal(state.deduction.council.cast, 1)
  assert.ok(!('votes' in state.deduction.council))
  assert.equal(state.me.social.voted, false)
  for (const p of [a, b, c]) assert.equal(r.ded.vote(p, true), true)
  r.now = r.ded.council.end
  r.ded.tick()
  assert.equal(r.ded.council, null)
  assert.ok(target.alive)
  assert.equal(target.hp, 100)
  assert.equal(target.social.lock, r.now + D.restraint)
  assert.equal(r.ded.canFight(target), false)
  assert.ok(r.ded.canFight(caller))
  r.now += D.councilCooldown
  assert.ok(r.ded.canFight(target))
  assert.equal(r.ded.call(b, target.id, 0), false)
  assert.equal(r.ded.call(caller, d.id, 0), false)
})
test('Review dissent and missing votes cannot lower the quorum; no role-confirmed sanction', (t) => {
  const { r, ps } = fixture(t)
  start(r)
  const [p, q, a, b, c, d] = ps
  r.ded.record('body', 'Body identified.')
  assert.ok(r.ded.call(p, q.id, 1))
  r.ded.vote(p, true)
  r.ded.vote(a, true)
  r.ded.vote(b, false)
  r.now = r.ded.council.end
  r.ded.tick()
  assert.equal(q.social.lock, 0)
  assert.ok(q.alive)
  assert.match(r.ded.records.at(-1).text, /not restricted/)
})
test('Paired repair is faster but partner movement resets it to a full solo repair', (t) => {
  const { r, ps } = fixture(t)
  start(r)
  const [p, q] = ps,
    v = r.relays[0]
  put(r, p, v, 0.55)
  put(r, q, v, -0.55)
  assert.ok(r.beginRelay(p, v))
  assert.equal(p.relayChannel.end - r.now, D.soloRelay)
  assert.ok(r.beginRelay(q, v))
  assert.equal(p.relayChannel.end - r.now, D.pairedRelay)
  q.x += 5
  r.tickRelay(p)
  assert.equal(p.relayChannel.end - r.now, D.soloRelay)
  r.tickRelay(q)
  assert.equal(q.relayChannel, null)
  put(r, q, v, -0.55)
  assert.ok(r.beginRelay(q, v))
  r.now += D.pairedRelay
  r.tickRelay(p)
  assert.ok(v.done)
  assert.equal(q.relayChannel, null)
  assert.match(r.ded.records.at(-1).text, /and/)
})
test('Traitor interference is local, disruptable, limited to one per player, and cannot undo sealed transmission', (t) => {
  const { r, ps } = fixture(t, 8)
  start(r)
  const b = ps.find((x) => traitor(x.role)),
    g = ps.find((x) => good(x.role)),
    v = r.relays[0]
  v.done = true
  put(r, b, v)
  put(r, g, v, -0.7)
  assert.equal(r.ded.sabotage(g), false)
  assert.equal(r.ded.sabotage(b), true)
  r.damage(b, g, 5, 'Test')
  assert.equal(b.social.sabotage, null)
  assert.equal(v.done, true)
  assert.ok(r.ded.sabotage(b))
  r.now += D.sabotageTime
  r.ded.tick()
  assert.equal(v.done, false)
  assert.equal(v.blockedUntil, r.now + D.sabotageDelay)
  assert.equal(r.ded.records.at(-1).type, 'sabotage')
  assert.ok(!r.ded.records.at(-1).text.includes(b.name))
  assert.equal(r.ded.sabotage(b), false)
  r.now += D.sabotageCooldown + 1
  assert.equal(r.ded.sabotage(b), false)
  const second = ps.find((x) => traitor(x.role) && x !== b)
  if (second) {
    r.relaySent = true
    put(r, second, v)
    assert.equal(r.ded.sabotage(second), false)
  }
})
test('Universal post-kill recovery and next-round friendly fire probation do not expose roles', (t) => {
  const { r, ps } = fixture(t)
  start(r)
  const [p, q, ...rest] = ps.filter((x) => good(x.role))
  const bad = ps.find((x) => traitor(x.role))
  const karma = p.karma
  r.damage(q, p, 1000, 'Test')
  r.damage(q, p, 1000, 'Test')
  assert.equal(q.alive, false)
  assert.equal(p.social.aftermath, r.now + D.aftermath)
  assert.equal(r.ded.canFight(p), false)
  assert.equal(r.snapshot(bad).roster.find((x) => x.id === p.id).karma, karma)
  const victim = rest[0],
    hp = victim.hp
  r.damage(victim, p, 1000, 'Test')
  assert.equal(victim.hp, hp)
  r.finish('Innocents', 'Test')
  assert.ok(p.karma < karma && p.probationNext)
  r.lobby()
  r.start()
  r.reveal()
  assert.equal(p.social.probation, r.ded.briefingUntil + D.probation)
  r.now = r.ded.briefingUntil + 1
  assert.equal(r.ded.canFight(p), false)
  r.now = p.social.probation + 1
  assert.equal(r.ded.canFight(p), true)
})
test('Review restraint releases after hostile injury to prevent defenseless execution', (t) => {
  const { r, ps } = fixture(t)
  start(r)
  const [target, attacker] = ps
  target.social.lock = r.now + D.restraint
  r.damage(target, attacker, 8, 'Test')
  assert.ok(!r.ded.canFight(target))
  r.damage(target, attacker, 12, 'Test')
  assert.ok(r.ded.canFight(target))
  assert.ok(target.alive)
})
test('Room-scoped browser key retains sanctions across reconnect without broadcasting identity', (t) => {
  const { r, ps } = fixture(t)
  const key = 'a'.repeat(32),
    p = r.add({ name: 'Persistent', playerKey: key })
  start(r)
  p.karmaDelta = -250
  p.social.friendlyDamage = 80
  assert.ok(!JSON.stringify(r.snapshot(ps[0])).includes(key))
  r.leave(p)
  r.lobby()
  const rejoined = r.add({ name: 'Renamed', playerKey: key })
  assert.equal(rejoined.karma, 750)
  assert.equal(rejoined.probationNext, true)
  assert.ok(!JSON.stringify(r.snapshot(rejoined)).includes(key))
})
