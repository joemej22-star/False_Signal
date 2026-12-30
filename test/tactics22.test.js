import test from 'node:test'
import assert from 'node:assert/strict'
import { Room } from '../src/round.js'
import { point, eye, aiming } from '../src/world.js'
import { maps, traitor, good, shopFor, up, colors } from '../public/rules.js'
import { TACTICS as T, blackoutActive, visibleProfile } from '../public/tactics.js'
import { encodeFrame, decodeFrame } from '../public/frames.js'
function fixture(t,settings={}){
 const events=[],r=new Room('TACTS',(p,m)=>events.push([p.id,m]))
 t.after(()=>r.close());r.configure({bots:false,max:16,...settings})
 const ps=Array.from({length:9},(_,i)=>r.add({name:'Agent '+i,color:colors[i%colors.length],hat:i%4}))
 r.start();r.reveal();r.now=r.ded.briefingUntil+1
 return {r,ps,events,bad:ps.find(p=>traitor(p.role)),inn:ps.find(p=>good(p.role))}
}
function put(r,p,v,offset=.8){
 r.arena.removePlayer(p);r.arena.spawn(p,point(v.x+offset,v.y+.06,v.z));r.arena.w.step()
 Object.assign(p,aiming(eye(p),up(v,.65)));p.input={};p.ground=true
}
test('Shapeshifter purchases are role- and round-bound; real identity stays intact through frame deltas',t=>{
 const {r,ps,bad,inn}=fixture(t),s=r.snapshot(inn),before=s.roster.find(q=>q.id===bad.id)
 assert.ok(shopFor(bad.role,r.settings).includes('shapeshift'))
 assert.ok(!shopFor(inn.role,r.settings).includes('shapeshift'))
 assert.ok(!shopFor('Killer',r.settings).includes('shapeshift'))
 assert.equal(r.buy(inn,'shapeshift'),false);assert.equal(r.give(bad,'shapeshift'),false)
 bad.credits=2;assert.equal(r.buy(bad,'shapeshift'),true);assert.equal(bad.credits,0)
 assert.equal(r.control(bad,{type:'tactic',action:'shape',target:inn.id}),true)
 r.seq++;const next=r.snapshot(inn),after=decodeFrame(s,encodeFrame(s,next)),q=after.roster.find(q=>q.id===bad.id)
 assert.equal(q.name,before.name);assert.equal(q.skin,before.skin);assert.equal(q.color,before.color);assert.equal(q.role,before.role);assert.equal(q.voice,before.voice)
 assert.equal(visibleProfile(q).name,inn.name);assert.equal(visibleProfile(q).color,inn.color);assert.equal(visibleProfile(q).hat,inn.hat)
 assert.equal(next.me.tactics,null);assert.ok(r.snapshot(bad).me.tactics.shapeUntil>r.now)
 assert.equal(r.tactics.shapeshift(bad,ps.find(p=>p!==inn&&p!==bad).id),false)
 r.now+=T.shapeDuration;r.tactics.tick();r.seq++;const final=r.snapshot(inn)
 assert.equal(visibleProfile(decodeFrame(next,encodeFrame(next,final)).roster.find(q=>q.id===bad.id)).name,bad.name)
 bad.credits=2;assert.equal(r.buy(bad,'shapeshift'),false)
})
test('Host can ban shapeshifter and disable free sabotages',t=>{
 const {r,bad}=fixture(t,{itemToggles:{shapeshift:false},doorSabotage:false,electricalSabotage:false})
 assert.ok(!shopFor(bad.role,r.settings).includes('shapeshift'));assert.equal(r.buy(bad,'shapeshift'),false)
 assert.equal(r.tactics.door(bad,0,'lock'),false);assert.equal(r.tactics.blackout(bad),false)
 assert.equal(r.tactics.station,null)
})
test('Door control excludes non-traitors, prevents obstruction, locks temporarily and shares cooldown',t=>{
 const {r,bad,inn,ps}=fixture(t,{map:0}),d=r.tactics.doors[0];assert.ok(d)
 assert.equal(r.tactics.door(inn,d.id,'lock'),false)
 const p=ps[0],pos={x:p.x,y:p.y,z:p.z}
 Object.assign(p,{x:(d.min[0]+d.max[0])/2,y:d.min[1],z:(d.min[2]+d.max[2])/2})
 assert.equal(r.tactics.occupied(d),true);assert.equal(r.tactics.door(bad,d.id,'lock'),false);Object.assign(p,pos)
 r.tactics.occupied=()=>false
 assert.equal(r.control(bad,{type:'tactic',action:'door',id:d.id,command:'lock'}),true)
 assert.equal(r.tactics.isLocked(d.link),true);assert.equal(r.arena.open[d.link],false)
 assert.equal(r.tactics.door(bad,d.id,'lock'),false)
 assert.ok(r.snapshot(inn).tactics.locks.some(l=>l.key===d.link))
 r.now+=T.doorDuration;r.tactics.tick();assert.equal(r.tactics.isLocked(d.link),false);assert.equal(r.arena.open[d.link],true)
 assert.equal(r.tactics.door(bad,d.id,'lock'),false)
 r.now+=T.doorCooldown;assert.equal(r.tactics.door(bad,d.id,'lock'),true)
 assert.equal(r.tactics.door(bad,d.id,'open'),true);assert.equal(r.arena.open[d.link],true)
})
test('Electrical sabotage can be activated once by traitors, repaired by anyone with validated switches',t=>{
 const {r,bad,inn,events}=fixture(t),panel=r.tactics.station;assert.ok(panel)
 assert.equal(r.tactics.blackout(inn),false)
 assert.equal(r.control(bad,{type:'tactic',action:'blackout'}),true)
 assert.ok(blackoutActive(r.snapshot(inn)));assert.equal(r.snapshot(inn).me.tactics,null)
 assert.equal(r.tactics.blackout(bad),false)
 put(r,inn,panel);r.arena.sight=()=>true;r.target=(_p,arr)=>arr.find(q=>q.id===panel.id)||null
 r.interact(inn);const c=inn.tactical.repair;assert.ok(c)
 assert.ok(events.some(([id,m])=>id===inn.id&&m.type==='powerTask'))
 assert.equal(r.tactics.repair(inn,c.nonce+1,0),false)
 for(let i=0;i<5;i++)if((c.value^c.goal)&(1<<i))assert.equal(r.control(inn,{type:'powerSwitch',nonce:c.nonce,index:i}),true)
 assert.equal(r.tactics.repair(inn,c.nonce,-1),false)
 r.now=c.ready;assert.equal(r.tactics.repair(inn,c.nonce,-1),true)
 assert.equal(blackoutActive(r.snapshot(inn)),false);assert.equal(r.tactics.blackout(bad),false)
})
test('Blackout and disguise time out after the configured duration',t=>{
 const {r,bad,inn}=fixture(t);bad.credits=2;r.buy(bad,'shapeshift');r.tactics.shapeshift(bad,inn.id)
 assert.equal(r.tactics.blackout(bad),true);r.now+=T.blackoutDuration;r.tactics.tick()
 assert.equal(r.tactics.blackoutUntil,0);assert.equal(r.tactics.appearance(bad),undefined)
 assert.equal(r.tactics.blackout(bad),false)
})
test('Meetings clear active deception, reopen locks, cancel repair and retain spent uses',t=>{
 const {r,bad,inn}=fixture(t,{map:0})
 const d=r.tactics.doors[0],panel=r.tactics.station
 r.tactics.occupied=()=>false
 assert.ok(r.tactics.door(bad,d.id,'lock'))
 bad.credits=2;r.buy(bad,'shapeshift');assert.ok(r.tactics.shapeshift(bad,inn.id));assert.ok(r.tactics.blackout(bad))
 put(r,inn,panel);r.arena.sight=()=>true;r.target=(_p,arr)=>arr.find(q=>q.id===panel.id)||null
 r.interact(inn);assert.ok(inn.tactical.repair)
 r.ded.council={kind:'meeting',end:r.now+10000};r.tactics.tick()
 assert.equal(r.tactics.blackoutUntil,0);assert.equal(r.tactics.appearance(bad),undefined)
 assert.equal(r.tactics.isLocked(d.link),false);assert.equal(r.arena.open[d.link],true)
 assert.equal(inn.tactical.repair,null);assert.ok(bad.tactical.shapeUsed);assert.ok(r.tactics.blackoutUsed)
})
test('Every selectable map has a usable electrical panel and validated doors only',t=>{
 const r=new Room('MAPS',()=>{});t.after(()=>r.close());r.configure({bots:false,max:16})
 for(let i=0;i<8;i++)r.add({name:'P'+i})
 for(let map=0;map<maps.length;map++){
  r.configure({map});r.start();assert.ok(r.tactics.station,maps[map]);assert.ok(r.tactics.doors.every(d=>r.arena.panels.has(d.link)),maps[map]);r.lobby()
 }
})
