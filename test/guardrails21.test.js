import test from 'node:test'
import assert from 'node:assert/strict'
import { Room, assign } from '../src/round.js'
import { point, eye, aiming } from '../src/world.js'
import { defaults, maps, good, traitor, shopFor, guns, distance, up } from '../public/rules.js'
import { DEDUCTION as D } from '../public/deduction.js'
import { faction } from '../public/expansion.js'
import { costFor } from '../public/balance.js'
import { sprayFor } from '../public/combat-extra.js'
import { encodeFrame,decodeFrame } from '../public/frames.js'
function fixture(t,n=9,settings={}){
 const events=[],r=new Room('FS21X',(p,m)=>events.push([p.id,m]))
 t.after(()=>r.close());r.configure({bots:false,max:16,...settings})
 const ps=Array.from({length:n},(_,i)=>r.add({name:'P'+i}))
 r.start();r.reveal();r.now=r.ded.briefingUntil+1
 return {r,ps,events}
}
function put(r,p,v,offset=.8){
 r.arena.removePlayer(p);r.arena.spawn(p,point(v.x+offset,v.y+.06,v.z));r.arena.w.step()
 Object.assign(p,aiming(eye(p),up(v,.6)));p.input={};p.ground=true
}
test('Curated special pack preserves core factions and honors lobby bans',()=>{
 for(let n=5;n<=16;n++){
  const ids=Array.from({length:n},(_,i)=>i),roll=[...assign(ids,{...defaults,special:true}).values()]
  assert.equal(roll.filter(x=>x==='Jester').length,1)
  assert.equal(roll.filter(x=>x==='Glitch').length,n>=6?1:0)
  assert.equal(roll.filter(x=>x==='Killer').length,n>=9?1:0)
  assert.ok(roll.filter(good).length>roll.filter(traitor).length)
  const banned=[...assign(ids,{...defaults,special:true,roleWeights:{Jester:0,Glitch:0,Killer:0,Detective:0}}).values()]
  assert.ok(banned.every(x=>['Innocent','Traitor'].includes(x)))
 }
})
test('Jester and Glitch visibility; environmental immunity and all-role Jester win',t=>{
 const {r,ps}=fixture(t,9,{special:true})
 const j=ps.find(p=>p.role==='Jester'),g=ps.find(p=>p.role==='Glitch'),k=ps.find(p=>p.role==='Killer'),bad=ps.find(p=>traitor(p.role)),inn=ps.find(p=>p.role==='Innocent')
 assert.equal(faction(k.role),'monster');assert.equal(k.hp,135)
 assert.equal(r.snapshot(bad).roster.find(q=>q.id===j.id).role,'Jester')
 assert.equal(r.snapshot(k).roster.find(q=>q.id===j.id).role,'Jester')
 assert.equal(r.snapshot(bad).roster.find(q=>q.id===g.id).ally,true)
 assert.equal(r.snapshot(g).roster.find(q=>q.id===bad.id).role,'')
 assert.equal(r.snapshot(j).roster.find(q=>q.id===k.id).role,'')
 assert.equal(r.snapshot(j).roster.find(q=>q.id===bad.id).ally,false)
 for(const why of ['High Explosive Grenade','Molotov','Fall','Impact'])r.damage(j,bad,1000,why)
 assert.equal(j.hp,100)
 r.damage(inn,j,1000,'Pistol');assert.equal(inn.hp,100)
 r.die(j,k,'Pistol');assert.equal(r.result.winner,'Jester')
})
test('Killer is independent, passes limited tester, and excludes Jester from required kills',t=>{
 const {r,ps}=fixture(t,9,{special:true})
 const k=ps.find(p=>p.role==='Killer'),j=ps.find(p=>p.role==='Jester')
 assert.equal(k.credits,2);assert.ok(shopFor('Killer',r.settings).includes('silenced_pistol'));assert.ok(!shopFor('Killer',r.settings).includes('sniper'))
 r.target=(p,arr)=>arr.find(x=>x.type==='test')||null
 r.interact(k);assert.equal(r.tested.red,false)
 for(const p of ps.filter(p=>p!==k&&p!==j)){r.die(p,null,'Test');r.checkWin()}
 assert.equal(r.result.winner,'Killer')
})
test('Exclusive AWP one hit, 4 credits, five rounds, no reload, no transfer or repeat purchase',t=>{
 const {r,ps}=fixture(t,8),bad=ps.find(p=>traitor(p.role)),v=ps.find(p=>good(p.role)),other=ps.find(p=>traitor(p.role)&&p!==bad)
 assert.equal(costFor('sniper',r.settings),4)
 assert.ok(!r.loot.some(l=>l.item==='sniper'));assert.ok(!shopFor(v.role,r.settings).includes('sniper'))
 bad.credits=4;r.buy(bad,'sniper');assert.equal(bad.credits,0);assert.equal(bad.ammo.sniper,5);assert.equal(bad.reserves.sniper,0)
 assert.equal(guns.sniper[6],1000)
 r.arena.ray=(_o,_dir,_len)=>({obj:{p:v},pos:up(v,.8),normal:point(0,1,0)})
 r.shoot(bad);assert.equal(v.alive,false);assert.equal(bad.ammo.sniper,4)
 r.reload(bad);assert.equal(bad.reload,0)
 if(other){other.credits=4;r.buy(other,'sniper');assert.ok(!other.inv.includes('sniper'))}
 r.dropWeapon(bad,'sniper');assert.ok(!r.loot.some(l=>l.item==='sniper'));bad.credits=4;r.buy(bad,'sniper');assert.ok(!bad.inv.includes('sniper'))
})
test('Timed discussion and emergency station use a bounded role-neutral ceasefire',t=>{
 const {r,ps}=fixture(t,8,{meetingCount:2,emergencyLimit:1})
 const p=ps[0],q=ps[1],first=r.ded.meetingTimes[0],second=r.ded.meetingTimes[1],end=r.end
 assert.ok(first>r.now&&second>first)
 r.now=first;r.ded.tick();assert.equal(r.ded.council.kind,'meeting');assert.equal(r.end,end+D.meetingDuration)
 r.damage(q,p,100,'Test');assert.equal(q.hp,100);assert.equal(r.ded.vote(p,true),false)
 r.now=r.ded.council.end;r.ded.tick();assert.equal(r.ded.council,null)
 r.now=r.ded.meetingReady+1;const e=r.ded.nodes.find(n=>n.type==='emergency');assert.ok(e)
 put(r,p,e);r.arena.sight=()=>true;r.target=(p,arr)=>arr.find(a=>a.id===e.id)||null;r.interact(p)
 assert.equal(r.ded.emergencyUsed,1);assert.equal(r.ded.council.kind,'meeting')
})
test('Vent transit is two-way, audible at both endpoints, interruptible, and cooldown bound',t=>{
 const {r,ps,events}=fixture(t,8,{vents:true})
 const p=ps[0],v=r.ded.nodes.find(n=>n.type==='vent'),dest=r.ded.nodes.find(n=>n.id===v.partner)
 assert.ok(v&&dest);assert.equal(dest.partner,v.id);assert.ok(distance(v,dest)>=8)
 put(r,p,v);r.target=(p,arr)=>arr.find(a=>a.id===v.id)||null
 r.interact(p);assert.ok(p.social.vent);assert.equal(r.ded.canFight(p),false)
 r.now=p.social.vent.end;r.ded.tickVent(p)
 assert.ok(distance(p,dest)<.15);assert.ok(events.filter(([,m])=>m.type==='fx'&&m.effect==='alarm').length>=2)
 assert.ok(p.social.ventReady>r.now)
})
test('Interactive tasks require server nonce, time and nearby station; tokens shared across roles',t=>{
 const {r,ps}=fixture(t,8,{tasks:true})
 const p=ps[0],node=r.ded.nodes.find(n=>n.type==='task');assert.ok(node)
 put(r,p,node);r.arena.sight=()=>true
 r.ded.openTask(p,node);let c=p.social.task;assert.ok(c)
 assert.equal(r.ded.taskAnswer(p,c.nonce,c.stages[0].answer),false)
 r.now=c.ready;assert.equal(r.ded.taskAnswer(p,c.nonce+1,c.stages[0].answer),false)
 while(p.social.task){c=p.social.task;r.now=c.ready;r.ded.taskAnswer(p,c.nonce,c.stages[c.step].answer)}
 assert.equal(p.social.tokens,1);assert.ok(p.social.taskDone.includes(node.id));r.ded.openTask(p,node);assert.equal(p.social.task,null)
 assert.equal(r.snapshot(ps[1]).roster.find(q=>q.id===p.id).tokens,undefined)
})
test('Strict economy basic pistols, locked stock, server-side gadget bans and token purchase',t=>{
 const {r,ps}=fixture(t,8,{strictEconomy:true,itemToggles:{sniper:false,smoke:false}})
 const p=ps.find(p=>good(p.role))
 assert.ok(ps.every(p=>p.inv.includes('pistol')&&p.reserves.pistol===0))
 assert.ok(!r.loot.some(l=>l.item==='smoke'));assert.ok(!shopFor('Traitor',r.settings).includes('sniper'))
 const l=r.loot.find(l=>l.locked),station=r.ded.nodes.find(n=>n.type==='supply');assert.ok(l&&station)
 r.take(p,l);assert.ok(r.loot.includes(l));assert.ok(!r.snapshot(p).loot.some(x=>x.id===l.id))
 put(r,p,station);r.arena.sight=()=>true;p.social.tokens=0;assert.equal(r.ded.buySupply(p,l.id),false)
 p.social.tokens=2;assert.equal(r.ded.buySupply(p,l.id),true);assert.ok(!r.loot.includes(l));assert.ok(p.inv.includes(l.item))
})
test('Original community layouts have 17 spawns with separated relays, devices, and real floor colliders',t=>{
 for(let i=maps.length-3;i<maps.length;i++){
  const {r}=fixture(t,8,{map:i});assert.ok(!r.arena.map.imported);assert.equal(r.arena.map.spawns.length,17);assert.ok(r.arena.map.boxes.length>35)
  assert.ok(r.relays.length>=3);assert.ok(r.ded.nodes.some(n=>n.type==='vent'))
 }
})
test('CS-style spray climbs and crosses; reduced one-hit envelope and silent-walk state serialize',t=>{
 assert.ok(sprayFor('ak47',8).pitch>sprayFor('ak47',3).pitch)
 assert.ok(sprayFor('ak47',7).yaw*sprayFor('ak47',12).yaw<0)
 assert.notDeepEqual(sprayFor('ak47',8),sprayFor('m4a1',8))
 assert.equal(D.maximumHit,55)
 const {r,ps}=fixture(t,6),p=ps[0],old=r.snapshot(p)
 p.silent=true;r.seq++;const next=r.snapshot(p),applied=decodeFrame(old,encodeFrame(old,next))
 assert.equal(applied.roster.find(q=>q.id===p.id).silent,true)
 r.control(p,{type:'input',f:1,walk:true,fast:true});assert.equal(p.input.walk,true)
})
test('Two separated reset switches require simultaneous holds; safety lock is role neutral',t=>{
 const {r,ps}=fixture(t,8),a=r.ded.nodes.find(n=>n.id===-270),b=r.ded.nodes.find(n=>n.id===-271)
 assert.ok(a&&b);assert.ok(distance(a,b)>12)
 const [p,q,v]=ps
 r.ded.outageUntil=r.now+18000;put(r,p,a);put(r,q,b);r.arena.sight=()=>true
 p.social.reset={id:a.id,origin:[p.x,p.y,p.z],start:r.now}
 r.now+=3100;r.ded.tick();assert.ok(r.ded.outageUntil>r.now)
 q.social.reset={id:b.id,origin:[q.x,q.y,q.z],start:r.now};r.now+=3100;r.ded.tick();assert.equal(r.ded.outageUntil,0)
 r.damage(q,p,10,'Pistol');r.damage(v,p,10,'Pistol');assert.ok(p.social.lock>r.now)
})
test('All selectable maps get validated role-neutral task, vent and meeting facilities',t=>{
 const r=new Room('TEST',()=>{});t.after(()=>r.close());r.configure({bots:false,max:16});for(let i=0;i<8;i++)r.add({name:'P'+i})
 for(let map=0;map<maps.length;map++){r.configure({map});r.start();const nodes=r.ded.nodes;assert.equal(nodes.filter(v=>v.type==='vent').length,4,maps[map]);assert.equal(nodes.filter(v=>v.type==='task').length,3,maps[map]);assert.equal(nodes.filter(v=>v.type==='emergency').length,1,maps[map]);assert.equal(nodes.filter(v=>v.type==='reset').length,2,maps[map]);assert.ok(r.ded.sentries.length>0,maps[map]);r.lobby()}
})
