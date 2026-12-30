import test from 'node:test'
import assert from 'node:assert/strict'
import {Room,assign} from '../src/round.js'
import {point,eye} from '../src/world.js'
import {maps,defaults,traitor,good,guns,shopFor,distance,up} from '../public/rules.js'
import {BALANCE,balancedRoles,balancedShops,impactDamage} from '../public/balance.js'
import {firearms} from '../public/arsenal.js'
import {encodeFrame,decodeFrame} from '../public/frames.js'
import {tacticalIds} from '../public/grenades.js'
const fixture=(t,n=6)=>{const r=new Room('BAL19',()=>{});t.after(()=>r.close());r.configure({deduction:false,bots:false,max:16});const ps=Array.from({length:n},(_,i)=>r.add({name:'Player '+i}));return {r,ps}}
test('Balanced roles always keep two playable teams; optional support is at most one',()=>{
  for(let count=2;count<=16;count++)for(const special of [false,true])for(const ratio of [20,25,30])for(let i=0;i<8;i++){
    const roles=[...assign(Array.from({length:count},(_,i)=>i),{...defaults,deduction:false,ratio,special}).values()]
    assert.equal(roles.length,count);assert.ok(roles.some(good)&&roles.some(traitor))
    assert.ok(roles.every(x=>balancedRoles.includes(x)))
    assert.ok(roles.filter(traitor).length<=Math.max(1,Math.floor(count*.34)))
    assert.ok(roles.filter(x=>['Deputy','Informant'].includes(x)).length<=(special&&count>=8?1:0))
  }
})
test('Every map has separated relay sites and bounded weapon and grenade loot',t=>{
  const {r,ps}=fixture(t)
  for(let map=0;map<maps.length;map++){
    r.configure({map});r.start();r.reveal()
    assert.equal(r.relayNeeded,2,maps[map]);assert.equal(r.relays.length,3,maps[map])
    assert.ok(r.relays.every((v,i)=>r.relays.slice(i+1).every(w=>distance(v,w)>=3.5)),maps[map])
    assert.ok(r.relays.every(v=>[v.x,v.y,v.z].every(Number.isFinite)))
    assert.ok(r.loot.filter(x=>firearms[x.item]).length<=9)
    assert.ok(r.loot.filter(x=>tacticalIds.includes(x.item)).length<=3)
    assert.ok(ps.every(p=>!p.inv.some(x=>tacticalIds.includes(x))))
    r.lobby()
  }
})
test('Relay repair is interruptible, synchronized across deltas, and shortens survival window',t=>{
  const {r,ps}=fixture(t);r.start();r.reveal()
  const p=ps.find(p=>good(p.role)); const bad=ps.find(p=>traitor(p.role))
  const first=r.relays[0]
  function place(v){ r.arena.removePlayer(p);r.arena.spawn(p,point(v.x,v.y+.05,v.z+.35));r.arena.w.step() }
  place(first)
  assert.equal(r.beginRelay(p,first),true)
  r.damage(p,bad,1,'Test')
  assert.equal(p.relayChannel,null)
  assert.equal(r.beginRelay(p,first),true)
  const before=r.snapshot(bad);r.now+=BALANCE.relayTime;r.tickRelay(p)
  assert.equal(first.done,true)
  const after=r.snapshot(bad);const decoded=decodeFrame(before,encodeFrame(before,after))
  assert.equal(decoded.objective.done,1)
  assert.equal(decoded.devices.find(x=>x.id===first.id).done,true)
  place(r.relays[1]);assert.equal(r.beginRelay(p,r.relays[1]),true);r.now+=BALANCE.relayTime;r.tickRelay(p)
  assert.equal(r.relaySent,true);assert.ok(r.end-r.now<=BALANCE.relaySurvive)
  r.now=r.end;r.checkWin();assert.equal(r.result.winner,'Innocents')
})
test('Unfinished signal loses at deadline, while Traitor elimination still wins',t=>{
  const {r}=fixture(t);r.start();r.reveal();r.now=r.end;r.checkWin();assert.equal(r.result.winner,'Traitors')
  r.lobby();r.start();r.reveal();const p=r.living.find(x=>good(x.role))
  for(const q of r.living.filter(x=>traitor(x.role)))r.damage(q,p,1000,'Test')
  r.checkWin();assert.equal(r.result.winner,'Innocents')
})
test('Restricted shopping, ammo conservation and private delayed karma',t=>{
  const {r,ps}=fixture(t);r.configure({expanded:true,expandedGear:true});assert.equal(r.settings.expanded,false)
  r.start();r.reveal()
  const bad=ps.find(x=>traitor(x.role)), goodGuys=ps.filter(x=>good(x.role)), p=goodGuys[0],q=goodGuys[1]
  assert.deepEqual(shopFor('Traitor',r.settings),[...balancedShops.red,'sniper','shapeshift'])
  for(const id of ['jihad','turret','golden_deagle','newton_launcher'])r.buy(bad,id)
  assert.equal(bad.credits,2)
  r.buy(bad,'c4_bomb',60);assert.equal(bad.credits,0);assert.ok(bad.inv.includes('c4_bomb'))
  r.useUp(bad,'c4_bomb');bad.credits=2;r.buy(bad,'c4_bomb',60);assert.ok(!bad.inv.includes('c4_bomb'))
  r.equip(p,p.inv.indexOf('pistol'));p.ammo.pistol=1;p.reserves.pistol=3;r.reload(p);r.step(p.reload)
  assert.equal(p.ammo.pistol,4);assert.equal(p.reserves.pistol,0);r.reload(p);assert.equal(p.reload,0)
  const karma=p.karma;r.damage(q,p,20,'Friendly');assert.equal(p.karma,karma)
  assert.ok(p.karmaDelta<0);assert.equal(r.snapshot(bad).roster.find(x=>x.id===p.id).karma,karma)
  const delta=q.karmaDelta;r.damage(p,q,10,'Self defense');assert.equal(q.karmaDelta,delta)
  r.finish('Innocents','Test');assert.ok(p.karma<karma)
})
test('TTK, shotgun and utility damage stay inside a reasonable damage envelope',t=>{
  for(const [id,g] of Object.entries(firearms)){
    const body=impactDamage(id,g.damage,false,10,g.category)
    if(g.category==='Rifle')assert.ok((Math.ceil(100/body)-1)*g.interval>=440,id)
    if(g.category==='Shotgun')assert.ok(Math.ceil(impactDamage(id,g.damage,true,1,g.category))*guns[id][4]<100,id)
    assert.ok(body>0,id)
  }
  const {r,ps}=fixture(t);r.start();r.reveal();const bad=ps.find(x=>traitor(x.role)),v=ps.find(x=>good(x.role))
  r.arena.sight=()=>true;r.explode(up(v,.72),bad,6,'High Explosive Grenade')
  assert.ok(v.hp>0&&v.hp<=28);v.hp=100;r.arena.sight=()=>false;r.explode(up(v,.72),bad,6,'High Explosive Grenade');assert.ok(v.hp>=90)
})
test('Balanced testers are not repeatedly usable for rapid role confirmation',t=>{
  const {r,ps}=fixture(t);r.start();r.reveal()
  const p=ps.find(x=>traitor(x.role)), tester=r.arena.map.switches.find(x=>x.type==='test')
  assert.ok(tester)
  r.arena.removePlayer(p);r.arena.spawn(p,point(tester.x,tester.y-.91,tester.z+.47));r.arena.w.step()
  const orig=r.target.bind(r);r.target=(p,arr,range)=>arr.find(v=>v.type==='test')||null
  const initial=r.testsLeft;r.interact(p);assert.equal(r.testsLeft,initial-1);assert.equal(r.tested.red,true)
  r.invert=true;r.interact(p);assert.equal(r.testsLeft,initial-1);assert.equal(r.tested.red,true)
  r.now+=BALANCE.testerCooldown+1;r.interact(p);assert.equal(r.testsLeft,initial-1)
  r.target=orig
})
