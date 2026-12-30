import assert from 'node:assert/strict'
import test from 'node:test'
import { Room } from '../src/round.js'
import { eye, point } from '../src/world.js'
import { aiming } from '../src/world.js'
import { sprayFor, sprayIndex } from '../public/combat-extra.js'
import { skinCatalog, validSkin } from '../public/skins.js'
import { outfit } from '../public/models.js'
import { expandedModel } from '../public/expansion-view.js'
import { encodeFrame, decodeFrame } from '../public/frames.js'
import { mutations } from '../public/rules.js'
import { randomEvents } from '../public/expansion.js'

function fixture(t) {
  const r = new Room('SAND1', () => {})
  t.after(() => r.close())
  r.configure({ sandbox:true, special:true, bots:false, expandedGear:true, karma:false })
  const p = r.add({name:'Alpha', skin:'banana'}), q = r.add({name:'Beta',skin:'not-in-catalog'})
  r.start();r.reveal();p.role='Traitor';q.role='Innocent'
  return {r,p,q}
}
test('Original costumes are validated, independently built and synchronized', t => {
  const {r,p,q}=fixture(t)
  assert.equal(skinCatalog.length,31)
  assert.equal(validSkin(q.skin),'')
  assert.equal(r.snapshot(q).roster.find(x=>x.id===p.id).skin,'banana')
  for(const [id] of skinCatalog.slice(1)){
    const model=outfit('#333333',0,false,true,id)
    assert.equal(model.userData.costume,id)
    for(const limb of ['leftArm','rightArm','leftLeg','rightLeg']) assert.ok(model.getObjectByName(limb))
    let count=0;model.traverse(n=>{if(n.isMesh) count++})
    assert.ok(count>=15)
  }
})
test('Automatic spray is reproducible, centered on first shot, recoverable and weapon-specific',()=>{
  assert.deepEqual(sprayFor('ak47',0),{yaw:0,pitch:0})
  assert.deepEqual(sprayFor('ak47',12),sprayFor('ak47',12))
  assert.notDeepEqual(sprayFor('ak47',12),sprayFor('m4a1',12))
  assert.ok(sprayFor('ak47',12).pitch>sprayFor('ak47',3).pitch)
  assert.deepEqual(sprayFor('pistol',12),{yaw:0,pitch:0})
  assert.equal(sprayIndex('ak47','ak47',1000,1100,1),2)
  assert.equal(sprayIndex('ak47','ak47',1000,1800,4),0)
})
test('Prop disguiser picks a prop and always cancels on selecting another item or holstering',t=>{
  const {r,p}=fixture(t)
  r.give(p,'prop_disguise');r.equip(p,p.inv.indexOf('prop_disguise'))
  assert.equal(r.exp.gadget(p,'prop_disguise'),true)
  assert.ok(['crate','chair','barrel','explosive_barrel'].includes(p.propShell))
  assert.equal(p.hidden,true)
  r.equip(p,p.inv.indexOf('pistol'))
  assert.equal(p.propShell,false)
  assert.equal(p.hidden,false)
  r.equip(p,p.inv.indexOf('prop_disguise'));p.gearReady={}
  r.exp.gadget(p,'prop_disguise')
  assert.ok(p.propShell)
  r.control(p,{type:'holster'})
  assert.equal(p.propShell,false)
})
test('Vehicles board, prevent firing, steer, sync by delta, and release on death or exit',t=>{
  const {r,p,q}=fixture(t)
  assert.equal(r.vehicles.length,2)
  const v=r.vehicles[0]
  r.exp.teleport(p,v)
  r.arena.w.step()
  const before=r.snapshot(p);before.seq=11
  r.enterVehicle(p,v)
  assert.equal(p.ride,v.id)
  assert.equal(v.driver,p.id)
  r.enterVehicle(q,v)
  assert.equal(v.driver,p.id)
  const ammo=p.ammo.pistol
  r.shoot(p)
  assert.equal(p.ammo.pistol,ammo)
  const after=r.snapshot(p);after.seq=12
  assert.equal(decodeFrame(before,encodeFrame(before,after)).me.ride,v.id)
  const old=v.dir
  p.input={f:1,s:1};p.lastSeen=r.now
  r.step(r.now+50)
  assert.notEqual(v.dir,old)
  assert.equal(v.x,p.x)
  r.exitVehicle(p,true)
  assert.equal(v.driver,'')
  assert.equal(p.ride,0)
  r.exp.teleport(p,v);r.enterVehicle(p,v);r.die(p,q,'Test')
  assert.equal(v.driver,'')
  for(const id of ['buggy','cart']) assert.ok(expandedModel(id,true).children.length>12)
})
test('Explosive barrels take damage, disappear authoritatively, and release held/ghost references',t=>{
  const {r,p,q}=fixture(t)
  const o=[...r.arena.props.values()].find(o=>o.kind==='explosive_barrel')
  assert.ok(o)
  p.holding=o.id;o.owner=p.id
  q.possess=o.id;o.ghost=q.id
  assert.equal(r.barrelHit(o,p,20),false)
  assert.equal(r.barrelHit(o,p,30),true)
  assert.equal(r.arena.props.has(o.id),false)
  assert.equal(p.holding,0);assert.equal(q.possess,0)
})
test('New gameplay modifiers are registered',()=>{
  for(const name of ['Steady Hands','Rapid Reloads','Heavy Gravity','Vampiric Hits']) assert.ok(mutations.includes(name))
  for(const name of ['Grenade resupply','Quick reloads','Heavy gravity','Vampiric hits','Full magazines']) assert.ok(randomEvents.includes(name))
})
