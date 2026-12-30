import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { Room } from '../src/round.js'
import { point } from '../src/world.js'
import { guns, maps, mutations } from '../public/rules.js'
import { firearms, firearmIds, isPistol, automaticGun } from '../public/arsenal.js'
import { zoomable, scope } from '../public/handling.js'
const manifest = JSON.parse(
  fs.readFileSync(new URL('../public/assets/classic/manifest.json', import.meta.url)),
)
function fixture(t) {
  const r = new Room('ARM01', () => {})
  t.after(() => r.close())
  r.configure({ sandbox: true, special: true, bots: false, max: 16 })
  const p = r.add({ name: 'Arsenal' }),
    q = r.add({ name: 'Observer' })
  return { r, p, q }
}
test('All 24 standard firearms have imported view, held, pickup, sound and balance data', () => {
  assert.equal(firearmIds.length, 24)
  assert.deepEqual(
    Object.values(firearms).reduce((n, w) => ((n[w.category] = (n[w.category] || 0) + 1), n), {}),
    { Pistol: 6, Shotgun: 2, SMG: 5, Rifle: 6, Sniper: 4, 'Machine gun': 1 },
  )
  for (const [id, w] of Object.entries(firearms)) {
    assert.ok(manifest.weapons[id]?.view && manifest.weapons[id].held && manifest.weapons[id].world)
    assert.equal(guns[id][3], w.capacity)
    assert.equal(zoomable(id), true)
    assert.equal(scope(id), w.category === 'Sniper')
    assert.equal(automaticGun(id), w.automatic)
    for (const file of [...w.shots, ...w.reloadSounds])
      assert.ok(fs.existsSync(new URL('../public/assets/audio/cs16/' + file + '.wav', import.meta.url)))
    assert.ok(w.capacity > 0 && w.interval > 0 && w.reload > 0 && w.damage > 0)
  }
})
test('Every map spawns the entire ordinary arsenal with unique pickup IDs', (t) => {
  const { r } = fixture(t)
  for (let map = 0; map < maps.length; map++) {
    r.configure({ map })
    r.start()
    assert.deepEqual(
      new Set(r.loot.map((l) => l.item)),
      new Set(firearmIds.filter((id) => id !== 'pistol' && id !== 'sniper')),
      maps[map],
    )
    assert.equal(new Set(r.loot.map((l) => l.id)).size, r.loot.length)
    assert.ok(r.loot.every((l) => [l.x, l.y, l.z].every(Number.isFinite)))
    r.mod = mutations[3]
    assert.ok(r.armory().every((x) => isPistol(x.item)))
    r.lobby()
  }
})
test('Every gun fires and reloads authoritatively using its own capacity, cadence and reload time', (t) => {
  const { r, p, q } = fixture(t)
  r.start()
  r.reveal()
  p.role = 'Innocent'
  q.role = 'Traitor'
  // Shoot against open sky rather than targets; authoritatively count consumed magazines.
  p.pitch = 1.5
  for (const id of firearmIds.filter(id=>id!=='sniper')) {
    const w = firearms[id]
    r.give(p, id)
    r.equip(p, p.inv.indexOf(id))
    p.fire = 0
    const now = r.now
    r.shoot(p)
    assert.equal(p.ammo[id], w.capacity - 1, id)
    assert.equal(p.fire, now + w.interval)
    r.shoot(p)
    assert.equal(p.ammo[id], w.capacity - 1, id + ' cooldown')
    r.reload(p)
    assert.equal(p.reload, now + w.reload, id + ' reload')
    r.step(p.reload)
    assert.equal(p.ammo[id], w.capacity, id + ' full magazine')
  }
})
test('Weapon swaps preserve exact magazine, leave role gear alone and never duplicate pickups', (t) => {
  const { r, p } = fixture(t)
  r.start()
  r.give(p, 'silenced_pistol')
  r.give(p, 'scanner')
  let a = r.loot.find((l) => l.item === 'ak47')
  r.take(p, a)
  assert.ok(p.inv.includes('ak47'))
  r.take(p, a) // stale packet cannot take again
  assert.equal(p.inv.filter((id) => id === 'ak47').length, 1)
  p.ammo.ak47 = 9
  r.take(
    p,
    r.loot.find((l) => l.item === 'm4a1'),
  )
  assert.ok(!p.inv.includes('ak47'))
  assert.equal(r.loot.find((l) => l.item === 'ak47').ammo, 9)
  assert.ok(p.inv.includes('silenced_pistol') && p.inv.includes('scanner'))
  r.take(
    p,
    r.loot.find((l) => l.item === 'deagle'),
  )
  assert.ok(!p.inv.includes('pistol') && p.inv.includes('deagle'))
  r.take(
    p,
    r.loot.find((l) => l.item === 'ak47'),
  )
  assert.equal(p.ammo.ak47, 9)
  assert.equal(p.inv.filter(isPistol).length, 1)
  assert.equal(p.inv.filter((id) => firearms[id] && !isPistol(id)).length, 1)
  r.reveal()
  r.die(p, null, 'Test')
  assert.ok(!p.inv.includes('ak47'))
  assert.equal(r.loot.find((l) => l.item === 'ak47').ammo, 9)
})
