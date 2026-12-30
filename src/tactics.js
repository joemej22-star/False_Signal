import { randomInt } from 'node:crypto'
import { TACTICS as T } from '../public/tactics.js'
import { distance, up, traitor } from '../public/rules.js'
import { detective } from '../public/expansion.js'
import { eye, point, vec } from './world.js'

// Separate from voice, roles, evidence and the existing relay sabotage. Only cosmetic
// attributes are copied. No names, actor IDs, voice channels or verdicts are mutated.
export class Tactics {
  constructor(room) { this.r = room; this.reset() }
  reset() {
    this.doors = []
    this.locks = new Map()
    this.doorReady = 0
    this.blackoutUntil = 0
    this.blackoutUsed = false
    this.station = null
  }
  resetPlayer(p) {
    p.tactical = { shapeOwned:false, shapeUsed:false, shape:null, repair:null }
  }
  allowed(p) {
    const r=this.r
    return !!(p?.alive && r.phase==='live' && traitor(p.role) &&
      (!r.deduction || r.ded.canFight(p)))
  }
  get protected() {
    return this.r.phase!=='live'||(this.r.deduction&&this.r.ded.protected)
  }
  setup() {
    const r=this.r,a=r.arena,m=a.map
    // Imported maps may have no movable ordinary doors; never treat windows,
    // secret entrances, trap floors, or map walls as a controllable door.
    const seen=new Set()
    for(const s of m.switches){
      if(s.type!=='door'||!s.link||!a.panels.has(s.link)||seen.has(s.link))continue
      if(['pit','hidden'].includes(s.link)||s.link.startsWith('glass')||s.link.startsWith('blast'))continue
      seen.add(s.link)
      const b=m.boxes.find(o=>o.k===s.link)
      const panel=m.panels?.find(o=>o.k===s.link)
      let min,max
      if(b){
        min=[b.x-b.w/2,b.y-b.h/2,b.z-b.d/2]
        max=[b.x+b.w/2,b.y+b.h/2,b.z+b.d/2]
      }else if(panel?.p?.length){
        min=[Infinity,Infinity,Infinity];max=[-Infinity,-Infinity,-Infinity]
        for(let i=0;i<panel.p.length;i++){
          const j=i%3;min[j]=Math.min(min[j],panel.p[i]);max[j]=Math.max(max[j],panel.p[i])
        }
      }else continue
      this.doors.push({id:this.doors.length,link:s.link,name:s.name||'Service door',x:s.x,y:s.y,z:s.z,min,max})
    }
    if(!r.settings.electricalSabotage)return
    const solid=c=>!a.entities.get(c.handle)||a.entities.get(c.handle).kind==='wall'
    for(const xyz of [...m.patrol,...m.loot,...m.spawns]){
      const p=point(...xyz),hit=a.ray(up(p,.8),point(0,-1,0),1.8,null,solid)
      if(!hit||hit.normal.y<.7||Math.abs(hit.pos.y-p.y)>.8)continue
      const at=up(hit.pos,.05)
      if([...r.ded.nodes,...r.relays,...m.switches,...r.ded.sentries].some(v=>distance(at,v)<3))continue
      if([point(1,0,0),point(-1,0,0),point(0,0,1),point(0,0,-1)].some(d=>a.ray(up(at,.8),d,.85,null,solid))||a.ray(up(at,.1),point(0,1,0),1.95,null,solid))continue
      this.station={...at,id:-29999,type:'power',item:'Electrical panel',end:0}
      break
    }
  }
  devices(){return this.station?[this.station]:[]}
  isLocked(key) {return (this.locks.get(key)||0)>this.r.now}
  occupied(door) {
    // A closing shutter must not embed a capsule or a moved prop in its collision.
    const intersects=(p,radius,height)=>p.x>=door.min[0]-radius&&p.x<=door.max[0]+radius&&p.z>=door.min[2]-radius&&p.z<=door.max[2]+radius&&p.y+height>=door.min[1]&&p.y<=door.max[1]+.12
    return this.r.living.some(p=>intersects(p,.65,1.9))||
      [...this.r.arena.props.values()].some(o=>{const p=o.rb?.translation?.();return p&&intersects({...p,y:p.y-.45},.65,.9)})
  }
  door(p,id,action) {
    const r=this.r,d=this.doors[id]
    if(!this.allowed(p)||!r.settings.doorSabotage||!d||!Number.isSafeInteger(id)||!['lock','open'].includes(action))return false
    const a=r.arena
    if(r.exp.locked.get(d.link)>r.now)return this.say(p,'Door is restricted by an existing effect.')
    if(action==='open'&&this.isLocked(d.link)){
      this.unlock(d.link)
      return this.say(p,'Door lock released early.',true)
    }
    if(r.now<this.doorReady)return this.say(p,'Door control is cooling down.')
    if(action==='open'&&a.open[d.link])return this.say(p,'That door is already open.')
    if(action==='lock'&&this.occupied(d))return this.say(p,'Door obstructed. Wait until the opening is clear.')
    this.doorReady=r.now+T.doorCooldown
    a.toggle(d.link,action==='open')
    if(action==='lock'){
      this.locks.set(d.link,r.now+T.doorDuration)
      r.broadcast({type:'fx',effect:'alarm',pos:[d.x,d.y,d.z]})
      if(r.deduction)r.ded.record('sabotage','A service door locked briefly. The controller is unknown.')
    }else if(r.deduction)r.ded.record('sabotage','A service door was opened remotely. The controller is unknown.')
    return this.say(p,action==='lock'?'Door locked for 8 seconds.':'Door opened remotely.',true)
  }
  unlock(key) {
    this.locks.delete(key)
    this.r.arena?.toggle(key,true)
  }
  purchase(p) {
    if(!this.allowed(p)||p.tactical.shapeOwned||p.tactical.shapeUsed||this.r.settings.itemToggles?.shapeshift===false||p.credits<T.shapeCost)return false
    p.credits-=T.shapeCost
    p.tactical.shapeOwned=true
    p.purchased??=new Set()
    p.purchased.add('shapeshift')
    return this.say(p,'Shapeshifter acquired. Press P to choose an appearance.',true)
  }
  shapeshift(p,targetId) {
    const r=this.r
    if(!this.allowed(p)||!p.tactical.shapeOwned||p.tactical.shapeUsed||p.propShell||p.hidden||p.cloakUntil>r.now)return false
    const target=r.players.get(targetId)
    if(!target?.alive||target===p)return false
    // Clone the true target profile once; don't chain into somebody else's disguise.
    p.tactical.shapeUsed=true
    p.tactical.shape={until:r.now+T.shapeDuration,appearance:{name:target.name,color:target.color,hat:target.hat,skin:target.skin||'',detective:detective(target.role)}}
    return this.say(p,'Appearance copied for 30 seconds. Your actual identity and voice are unchanged.',true)
  }
  cancelShape(p) {
    if(!p.tactical?.shape)return false
    p.tactical.shape=null
    return this.say(p,'True appearance restored.',true)
  }
  appearance(p) {
    const shape=p.tactical?.shape
    return p.alive && traitor(p.role) && !this.protected && shape?.until>this.r.now?shape.appearance:undefined
  }
  blackout(p) {
    const r=this.r
    if(!this.allowed(p)||!r.settings.electricalSabotage||!this.station||this.blackoutUsed)return false
    this.blackoutUsed=true
    this.blackoutUntil=r.now+T.blackoutDuration
    r.broadcast({type:'toast',text:'Electrical failure · find Electrical panel and restore the breakers. Power returns automatically in 30 seconds.'})
    r.broadcast({type:'fx',effect:'alarm',pos:vec(up(this.station,.65))})
    if(r.deduction)r.ded.record('sabotage','Electrical failure. Restore power at the breaker panel.')
    return true
  }
  say(p,text,ok=false){this.r.tell(p,text);return ok}
  nearPower(p) {
    const r=this.r,v=this.station
    return !!(v&&p.alive&&!p.ride&&!p.social?.vent&&!p.propShell&&distance(p,v)<=T.repairRange&&r.arena.sight(eye(p),up(v,.65),true))
  }
  interact(p) {
    if(!this.station||!p.alive)return false
    const r=this.r
    if(!r.target(p,[{...this.station,y:this.station.y+.65}],2.75))return false
    if(this.protected||this.blackoutUntil<=r.now)return this.say(p,'Electrical panel: power normal or unavailable.',true)
    if(!this.nearPower(p))return this.say(p,'Move closer to the breaker panel.',true)
    let c=p.tactical.repair
    if(!c){
      const goal=randomInt(1,31)
      c=p.tactical.repair={nonce:randomInt(1,2**30),goal,value:(goal^randomInt(1,32))&31,ready:r.now+T.repairDelay,until:this.blackoutUntil}
      p.relayChannel=null
      if(p.social){p.social.task=null;p.social.sabotage=null;p.social.reset=null}
      p.reload=0;p.queuedShot=null
    }
    this.sendRepair(p)
    return true
  }
  sendRepair(p) {
    const c=p.tactical.repair
    if(!p.bot&&c)this.r.send(p,{type:'powerTask',nonce:c.nonce,goal:c.goal,value:c.value,ready:c.ready,now:this.r.now,end:this.blackoutUntil})
  }
  repair(p,nonce,index) {
    const c=p.tactical?.repair,r=this.r
    if(!c||c.nonce!==nonce||this.protected||r.now>=this.blackoutUntil||!this.nearPower(p))return false
    if(index===-1){
      if(c.goal!==c.value||r.now<c.ready){this.sendRepair(p);return false}
      this.restorePower('Power restored at the breaker panel.')
      return true
    }
    if(!Number.isInteger(index)||index<0||index>4)return false
    c.value^=1<<index
    this.sendRepair(p)
    return true
  }
  cancelRepair(p,notify=true) {
    if(!p.tactical?.repair)return
    p.tactical.repair=null
    if(notify&&!p.bot)this.r.send(p,{type:'powerComplete'})
  }
  restorePower(reason) {
    if(!this.blackoutUntil)return
    this.blackoutUntil=0
    for(const p of this.r.all)this.cancelRepair(p)
    if(reason){
      this.r.broadcast({type:'toast',text:reason})
      if(this.r.deduction)this.r.ded.record('task',reason)
    }
  }
  tick() {
    const r=this.r
    // Locks always expire, even through a disconnected controller or a ceasefire.
    for(const [key,end] of this.locks)if(end<=r.now||this.protected)this.unlock(key)
    if(this.blackoutUntil&&(this.protected||r.now>=this.blackoutUntil))this.restorePower('Electrical power restored.')
    for(const p of r.all){
      const t=p.tactical
      if(!t)continue
      if(t.shape&&(!p.alive||!traitor(p.role)||this.protected||r.now>=t.shape.until))t.shape=null
      if(t.repair&&(!this.nearPower(p)||this.protected||!this.blackoutUntil))this.cancelRepair(p)
    }
  }
  finish() {
    for(const key of this.locks.keys())this.unlock(key)
    this.restorePower()
    for(const p of this.r.all){if(p.tactical){p.tactical.shape=null;p.tactical.repair=null}}
  }
  publicState() {
    return {blackoutUntil:this.blackoutUntil,locks:[...this.locks].map(([key,end])=>({key,end}))}
  }
  privateState(p) {
    if(!p.alive||!traitor(p.role)||!p.tactical)return null
    const r=this.r,t=p.tactical
    return {allowed:this.allowed(p),shapeOwned:t.shapeOwned,shapeUsed:t.shapeUsed,shapeUntil:t.shape?.until||0,
      doorReady:this.doorReady,doorEnabled:r.settings.doorSabotage,doors:this.doors.map(d=>({id:d.id,name:d.name,x:d.x,z:d.z,open:!!r.arena.open[d.link],lockedUntil:this.locks.get(d.link)||0})),
      electricalEnabled:!!(this.station&&r.settings.electricalSabotage),blackoutUsed:this.blackoutUsed}
  }
}
