import { randomInt } from 'node:crypto'
import { DEDUCTION as R, councilReasons, deductionEnabled } from '../public/deduction.js'
import { distance, up, traitor, direction, label, shopFor, guns } from '../public/rules.js'
import { smokeObscures } from '../public/grenades.js'
import { eye, vec, point } from './world.js'

// Only these explicitly constructed records are sent to clients. Never serialize
// a Room, player, private observation, ballot map, or role-dependent counter.
export class Deduction {
  constructor(room) {
    this.r = room
    this.reset()
  }
  get enabled() {
    return deductionEnabled(this.r.settings)
  }
  reset() {
    this.briefingUntil = 0
    this.council = null
    this.councils = 0
    this.councilReady = 0
    this.nominated = new Set()
    this.records = []
    this.serial = 0
    this.sabotages = 0
    this.sabotageReady = 0
    this.nodes=[];this.casings=[];this.sentries=[];this.meetingTimes=[];this.emergencyUsed=0;this.meetingReady=0;this.nextCasing=-6000;this.outageUntil=0;this.outageUsed=false
  }
  resetPlayer(p) {
    p.social = {
      lock: 0,
      aftermath: 0,
      probation: 0,
      observations: [],
      witnessAt: 0,
      publishAt: 0,
      called: false,
      sabotaged: false,
      sabotage: null,
      friendlyDamage: 0,
      reviewHurt: 0,
      vent: null, ventReady: 0, aggression: new Map(), casingAt: 0, earnedRepair:false, earnedEvidence:false, tokens:0, task:null, reset:null, taskDone:[], earnedTask:false,
    }
  }
  // Best-effort room-memory sanctions follow this browser on rejoin; not an
  // account identity or ban. The random key is never sent in snapshots.
  restore(p) {
    if (!p.profileKey) return
    const prior = this.r.sanctions.get(p.profileKey)
    if (prior) {
      p.karma = prior.karma
      p.probationNext = prior.probation
    }
  }
  departing(p) {
    if (!p.profileKey) return
    const active = this.enabled && this.r.phase === 'live'
    const karma = Math.max(
      100,
      Math.min(1000, Math.round(p.karma + (active ? Math.min(0, p.karmaDelta || 0) : 0))),
    )
    const probation = !!(
      p.probationNext ||
      (active &&
        ((p.teamKills || 0) > 0 ||
          (p.social?.friendlyDamage || 0) >= 65 ||
          (p.social?.probation || 0) > this.r.now))
    )
    const m = this.r.sanctions
    m.delete(p.profileKey)
    m.set(p.profileKey, { karma, probation })
    while (m.size > 128) m.delete(m.keys().next().value)
  }
  onDamage(v, k, dealt) {
    if (!this.enabled || !k || k === v || v.social.lock <= this.r.now) return
    v.social.reviewHurt += dealt
    // The vote is not a license to execute a defenseless suspect.
    if (v.social.reviewHurt >= 12) {
      v.social.lock = 0
      this.r.tell(v, 'Review restriction released after incoming damage. Defend yourself if necessary.')
    }
  }
  reveal() {
    if (!this.enabled) return
    const r = this.r
    this.briefingUntil = r.now + R.briefing
    const count=r.settings.meetingCount||0,span=r.end-this.briefingUntil
    this.meetingTimes=Array.from({length:count},(_,i)=>Math.round(this.briefingUntil+span*(i+1)/(count+1)))
    for (const p of r.living) {
      if (p.probationNext) {
        p.social.probation = this.briefingUntil + R.probation
        p.probationNext = false
        r.tell(
          p,
          'Previous-round friendly-fire probation: weapons locked for 25 seconds after briefing.',
        )
      }
    }
    this.record('briefing', 'Briefing began. Weapons locked; establish accounts and gather resources.')
  }
  get protected() {
    return this.enabled && (this.r.phase !== 'live' || this.r.now < this.briefingUntil || !!this.council)
  }
  personalLock(p) {
    if (!this.enabled || !p?.social) return 0
    return Math.max(p.social.lock, p.social.aftermath, p.social.probation,p.social.vent?.end||0)
  }
  canFight(p) {
    return !this.enabled || (!!p?.alive && !this.protected && this.personalLock(p) <= this.r.now)
  }
  allowDamage(v, k, why) {
    if (!this.enabled) return true
    // Physics can have no owner after a disconnected player. During ceasefires
    // protect all players from damage, including falling props and old projectiles.
    if (this.protected) return false
    if (k && !this.canFight(k) && k.alive) return false
    return true
  }
  record(type, text, extra = {}) {
    if (!this.enabled) return
    const r = this.r
    this.records = [
      ...this.records,
      {
        id: ++this.serial,
        type,
        text,
        at: Math.max(0, Math.floor((r.now - (r.started || r.now)) / 1000)),
        ...extra,
      },
    ].slice(-R.reportLimit)
  }
  reportBody(p, info) {
    this.record(
      'body',
      p.name + ' identified ' + info.name + ' (' + info.role + '). Cause: ' + info.why + '.',
      {
        subject: info.id,
        deathAt: Math.max(0, Math.floor((info.time - this.r.started) / 1000)),
        witnesses: [...info.witnesses].slice(0, 8),
      },
    )
  }
  witnessShot(p, weapon, quiet) {
    if (!this.enabled || this.r.now < (p.social?.witnessAt || 0)) return
    const r = this.r
    p.social.witnessAt = r.now + R.witnessCooldown
    // Observations are direct line-of-sight facts, not a hidden role or hit report.
    // A masked shooter cannot be magically named by the evidence system.
    const masked = !!p.hidden
    for (const w of r.living) {
      if (
        w === p ||
        distance(w, p) > (quiet ? 8 : 22) ||
        !r.arena.sight(eye(w), eye(p), true) ||
        smokeObscures(r.objects, eye(w), eye(p))
      )
        continue
      const a = eye(w),
        b = eye(p),
        aim = direction(w.yaw, w.pitch),
        d = distance(a, b) || 1
      if (((b.x - a.x) * aim.x + (b.y - a.y) * aim.y + (b.z - a.z) * aim.z) / d < 0.45) continue
      const event = {
        id: ++this.serial,
        at: Math.floor((r.now - r.started) / 1000),
        text: (masked ? 'A masked person' : p.name) + ' discharged a ' + weapon + '.',
        subject: masked ? null : p.id,
        published: false,
      }
      w.social.observations = [...w.social.observations, event].slice(-R.observationLimit)
    }
  }
  publish(p, id) {
    if (
      !this.enabled ||
      this.r.phase !== 'live' ||
      !p.alive ||
      !Number.isSafeInteger(id) ||
      p.social.publishAt > this.r.now
    )
      return false
    const o = p.social.observations.find((x) => x.id === id && !x.published)
    if (!o) return false
    p.social.publishAt = this.r.now + R.publishCooldown
    p.social.observations = p.social.observations.map((x) => (x === o ? { ...x, published: true } : x))
    this.record('witness', p.name + ' reported: ' + o.text, { subject: o.subject, observedAt: o.at })
    return true
  }
  afterKill(k, v) {
    if (!this.enabled || !k?.alive || k === v) return
    // Same recovery lock for every killer and every faction, never a role signal.
    k.social.aftermath = this.r.now + R.aftermath
    k.queuedShot = null
    this.r.tell(k, 'After-action recovery: weapons locked for 4.5 seconds.')
  }
  finish() {
    if (!this.enabled) return
    for (const p of this.r.all)
      if ((p.teamKills || 0) > 0 || (p.social?.friendlyDamage || 0) >= 65) p.probationNext = true
    this.council = null
  }
  canCall(p, target) {
    const r = this.r
    return (
      this.enabled &&
      r.phase === 'live' &&
      !this.protected &&
      p.alive &&
      target?.alive &&
      target !== p &&
      !p.social.called &&
      !this.nominated.has(target.id) &&
      r.living.length >= 4 &&
      r.end - r.now >= 30000 &&
      !r.relaySent &&
      this.councils < R.councilLimit &&
      r.now >= this.councilReady &&
      this.records.some((e) => ['body', 'witness', 'sabotage'].includes(e.type))
    )
  }
  call(p, targetId, reason) {
    const r = this.r,
      target = r.players.get(targetId)
    if (!Number.isInteger(reason) || !councilReasons[reason] || !this.canCall(p, target)) {
      r.tell(p, 'Review unavailable: needs public evidence, 4 living players and an unused review.')
      return false
    }
    const voters = r.living.map((q) => q.id)
    this.councils++
    this.nominated.add(target.id)
    p.social.called = true
    this.council = {
      kind:'review', caller: p.id,
      target: target.id,
      reason: councilReasons[reason],
      end: r.now + R.councilDuration,
      voters,
      threshold: Math.ceil((voters.length * 2) / 3),
      votes: new Map(),
    }
    this.councilReady = r.now + R.councilCooldown
    // Discussion does not consume task time, and cannot prolong the final escape.
    r.end += R.councilDuration
    this.meetingTimes=this.meetingTimes.map(t=>t+R.councilDuration)
    for (const q of r.living) {
      q.queuedShot = null
      q.relayChannel = null
      q.social.sabotage = null
      q.social.vent = null
      q.social.task = null
      q.social.reset = null
      q.blind = null
    }
    for (const o of [...r.objects])
      if (
        o.type === 'decoy_grenade' ||
        (o.type === 'projectile' && ['flashbang', 'decoy_grenade'].includes(o.item))
      )
        r.exp.remove(o)
    this.record(
      'review',
      p.name + ' requested a review of ' + target.name + ': ' + councilReasons[reason] + '.',
    )
    r.broadcast({ type: 'toast', text: 'Security review · ceasefire. Discuss evidence, J / N to vote.' })
    return true
  }
  vote(p, yes) {
    const c = this.council
    if (
      !c || c.kind==='meeting' ||
      this.r.now >= c.end ||
      typeof yes !== 'boolean' ||
      !p.alive ||
      !c.voters.includes(p.id) ||
      c.votes.has(p.id)
    )
      return false
    c.votes.set(p.id, yes)
    return true
  }
  resolveReview() {
    const r = this.r,
      c = this.council
    if (!c) return
    if(c.kind==='meeting'){this.council=null;this.record('meeting','Discussion closed. Resume objectives.');return}
    const target = r.players.get(c.target)
    const yes = [...c.votes].filter(([id, v]) => v && r.players.get(id)?.alive).length
    const passed = !!target?.alive && yes >= c.threshold
    if (passed) {
      target.social.lock = Math.max(target.social.lock, r.now + R.restraint)
      target.social.reviewHurt = 0
      target.queuedShot = null
    }
    this.record(
      'review',
      (target?.name || 'Departed player') +
        (passed ? ' received a temporary weapon restriction.' : ' was not restricted.') +
        ' (' +
        yes +
        '/' +
        c.threshold +
        ' required). No role was verified.',
    )
    r.broadcast({
      type: 'toast',
      text: passed
        ? 'Review passed: weapon restriction for 22 seconds.'
        : 'Review closed: no restriction.',
    })
    this.council = null
  }
  sabotage(p) {
    const r = this.r
    if (
      !this.enabled ||
      !traitor(p.role) ||
      !this.canFight(p) ||
      p.social.sabotaged ||
      p.social.sabotage ||
      r.relaySent ||
      this.sabotages >= R.sabotageLimit ||
      r.now < this.sabotageReady ||
      r.end - r.now < 35000
    )
      return false
    const relay = r.target(
      p,
      r.relays.filter((v) => !(v.blockedUntil > r.now)).map((v) => ({ ...v, y: v.y + 0.6 })),
      2.65,
    )
    if (!relay) return false
    p.relayChannel = null
    p.social.sabotage = { id: relay.id, end: r.now + R.sabotageTime, origin: vec(p) }
    r.tell(p, 'Interfering with relay. Stay still; firing or damage cancels.')
    return true
  }
  validChannel(p, c, v) {
    return (
      p.alive &&
      v &&
      !p.ride &&
      distance(eye(p), up(v, 0.6)) <= 2.65 &&
      Math.hypot(p.x - c.origin[0], p.y - c.origin[1], p.z - c.origin[2]) <= 0.8 &&
      this.r.arena.sight(eye(p), up(v, 0.6), true)
    )
  }
  tick() {
    if (!this.enabled || this.r.phase !== 'live') return
    const r = this.r
    if (this.council) {
      const c = this.council
      // Bots vote only on observed conduct, not on privileged role knowledge.
      if (c.kind!=='meeting'&&r.now >= c.end - 7000 && r.now < c.end)
        for (const p of r.living.filter((q) => q.bot && !c.votes.has(q.id))) {
          const witnessed = p.social.observations.some((o) => o.subject === c.target)
          this.vote(p, (p.threats?.get(c.target) || 0) > r.now || witnessed)
        }
      if (r.now >= c.end) this.resolveReview()
      return
    }
    if(this.meetingTimes.length && (r.relaySent||r.end-r.now<30000))this.meetingTimes=[]
    if(this.meetingTimes[0]<=r.now && this.meetingReady<=r.now && !this.protected && r.living.length>=3){this.meetingTimes.shift();this.meeting(null);return}
    this.tickSecurity()
    if(this.outageUntil>r.now){const holders=r.living.filter(p=>p.social.reset&&this.validChannel(p,p.social.reset,this.nodes.find(n=>n.id===p.social.reset.id)));for(const p of r.living)if(p.social.reset&&!holders.includes(p))p.social.reset=null;const a=holders.find(p=>p.social.reset.id===-270),b=holders.find(p=>p.social.reset.id===-271);if(a&&b&&r.now-Math.max(a.social.reset.start,b.social.reset.start)>=3000){this.outageUntil=0;for(const q of r.living)q.social.reset=null;this.record('relay','Two distant reset stations restored the network.')}}else for(const q of r.living)q.social.reset=null
    for(const p of r.living){const c=p.social.task;if(!c)continue;const v=this.nodes.find(o=>o.id===c.station);if(!v||r.now>c.until||distance(p,v)>2.5){p.social.task=null;if(!p.bot)r.send(p,{type:'taskComplete'})}}
    this.casings=this.casings.filter(o=>o.end>r.now)
    for (const p of r.living) {
      const c = p.social.sabotage
      if (!c) continue
      const v = r.relays.find((q) => q.id === c.id)
      if (
        !this.canFight(p) ||
        !this.validChannel(p, c, v) ||
        r.relaySent ||
        p.social.sabotaged ||
        this.sabotages >= R.sabotageLimit ||
        r.now < this.sabotageReady
      ) {
        p.social.sabotage = null
        continue
      }
      if (r.now < c.end) continue
      p.social.sabotage = null
      p.social.sabotaged = true
      this.sabotages++
      this.sabotageReady = r.now + R.sabotageCooldown
      // Never undo the sealed final transmission; no infinite reset. Block one
      // relay only, for a fixed interval, and expose the event without the actor.
      v.done = false
      v.blockedUntil = r.now + R.sabotageDelay
      for (const q of r.living) if (q.relayChannel?.id === v.id) q.relayChannel = null
      if(!this.outageUsed&&this.nodes.filter(n=>n.type==='reset').length===2){this.outageUsed=true;this.outageUntil=r.now+18000;for(const q of r.living)q.relayChannel=null;this.record('sabotage','Network outage: hold reset switches A and B simultaneously or wait 18 seconds.')}
      this.record('sabotage', 'Relay ' + (-99 - v.id) + ' lost synchronization. Interference detected.')
      r.broadcast({
        type: 'toast',
        text: 'Relay interference detected. Try another terminal or wait 12 seconds.',
      })
    }
  }
  // Install only on validated floor sites; no vent destination can be inside a wall.
  setupMap() {
    if(!this.enabled)return
    const r=this.r,a=r.arena,m=a.map, valid=[]
    const solid=c=>!a.entities.get(c.handle)||a.entities.get(c.handle).kind==='wall'
    for(const xyz of [...m.patrol,...m.loot,...m.spawns]){
      const p=point(...xyz),hit=a.ray(up(p,.8),point(0,-1,0),1.8,null,solid)
      if(!hit||hit.normal.y<.7||Math.abs(hit.pos.y-p.y)>.8)continue
      const at=up(hit.pos,.05)
      if(valid.some(v=>distance(at,v)<3.5)||r.relays.some(v=>distance(at,v)<3.5)||m.switches.some(v=>distance(at,v)<2.5))continue
      if([point(1,0,0),point(-1,0,0),point(0,0,1),point(0,0,-1)].some(d=>a.ray(up(at,.8),d,.85,null,solid))||a.ray(up(at,.1),point(0,1,0),1.95,null,solid))continue
      valid.push(at)
    }
    const choose=()=>valid.find(v=>!this.nodes.some(n=>distance(n,v)<5)&&!this.sentries.some(n=>distance(n,v)<5))
    if(r.settings.emergencyLimit>0){
      const at=[...valid].sort((x,y)=>Math.hypot(x.x,x.z)-Math.hypot(y.x,y.z)).find(v=>m.spawns.some(s=>distance(point(...s),v)<25))
      if(at)this.nodes.push({...at,type:'emergency',id:-200,end:0})
    }
    if(r.settings.vents)for(let pair=0;pair<2;pair++){
      const from=choose();if(!from)break
      const to=[...valid].filter(v=>distance(from,v)>=8&&distance(from,v)<=36&&!this.nodes.some(n=>distance(n,v)<5)).sort((x,y)=>distance(from,y)-distance(from,x))[0]
      if(!to)break
      const id=-210-pair*2
      this.nodes.push({...from,type:'vent',id,end:0,dir:0,partner:id-1,item:'Link '+(pair+1)},{...to,type:'vent',id:id-1,end:0,dir:0,partner:id,item:'Link '+(pair+1)})
    }
    if(r.settings.strictEconomy){const at=choose();if(at)this.nodes.push({...at,type:'supply',id:-250,end:0});else for(const l of r.loot)l.locked=false}
    if(valid.length>=6){const a=choose();if(a){const b=valid.filter(v=>distance(v,a)>12&&!this.nodes.some(n=>distance(n,v)<5)).sort((x,y)=>distance(a,y)-distance(a,x))[0];if(b)this.nodes.push({...a,type:'reset',id:-270,item:'A',end:0},{...b,type:'reset',id:-271,item:'B',end:0})}}
    if(r.settings.tasks)for(let i=0;i<3;i++){const at=choose();if(at)this.nodes.push({...at,type:'task',id:-280-i,item:['Frequency calibration','Cargo audit','Data routing'][i],end:0})}
    if(r.settings.security)for(let i=0;i<(r.all.length>=9?2:1);i++){
      const at=valid.find(v=>!this.nodes.some(n=>distance(n,v)<5)&&!this.sentries.some(n=>distance(n,v)<10)&&m.spawns.every(s=>distance(point(...s),v)>3))
      if(at)this.sentries.push({...at,type:'security',id:-260-i,end:0,hp:48,ready:0})
    }
  }
  devices(){return this.enabled?[...this.nodes,...this.casings,...this.sentries]:[]}
  interact(p){
    if(!this.enabled||!p.alive)return false
    const r=this.r, match=r.target(p,this.devices().filter(v=>v.type!=='security').map(v=>({...v,y:v.y+(v.type==='vent'||v.type==='casing'?.18:.65)})),2.6)
    if(!match)return false
    const v=this.devices().find(o=>o.id===match.id)
    if(v.type==='casing'){
      if(this.protected)return true
      this.casings=this.casings.filter(c=>c!==v);this.record('casing',p.name+' collected a casing: '+label(v.item)+' ammunition, '+Math.max(0,Math.floor((r.now-v.fired)/1000))+'s old. Weapon type is not proof of identity.')
      this.rewardEvidence(p);return true
    }
    if(v.type==='reset'){if(this.outageUntil<=r.now||this.protected){r.tell(p,'Network reset available only during interference.');return true}p.social.reset={id:v.id,origin:vec(p),start:r.now};p.relayChannel=null;r.tell(p,'Hold position at reset switch. Another player must hold the distant switch.');return true}
    if(v.type==='task'){this.openTask(p,v);return true}
    if(v.type==='supply'){if(!this.protected)this.openSupply(p);return true}
    if(v.type==='emergency'){
      if(!this.protected&&r.living.length>=3&&this.emergencyUsed<r.settings.emergencyLimit&&this.meetingReady<=r.now&&!r.relaySent&&r.end-r.now>=30000){this.emergencyUsed++;this.meeting(p)}
      else r.tell(p,'Emergency meeting unavailable: exhausted, cooldown, or final transmission.')
      return true
    }
    if(v.type==='vent'){
      if(this.protected||!this.canFight(p)||p.social.ventReady>r.now||p.social.vent||p.holding||p.ride){r.tell(p,'Vent unavailable during ceasefire, recovery or cooldown.');return true}
      const dest=this.nodes.find(n=>n.id===v.partner)
      if(!dest)return true
      p.relayChannel=null;p.social.sabotage=null;p.reload=0;p.queuedShot=null
      p.social.vent={id:v.id,dest:dest.id,end:r.now+R.ventTravel,origin:vec(p)}
      p.social.ventReady=r.now+R.ventCooldown
      r.broadcast({type:'fx',effect:'alarm',pos:vec(up(v,.55))})
      r.tell(p,'Vent travel · stay still for 2.1s. Audible at both ends.')
      return true
    }
    return false
  }
  tickVent(p){
    if(!this.enabled||!p.social?.vent)return
    const r=this.r,c=p.social.vent,v=this.nodes.find(n=>n.id===c.dest)
    if(this.protected||!v||Math.hypot(p.x-c.origin[0],p.y-c.origin[1],p.z-c.origin[2])>.65||Math.abs(p.input.f||0)>.2||Math.abs(p.input.s||0)>.2||p.input.jump){p.social.vent=null;r.tell(p,'Vent transit canceled.');return}
    if(r.now<c.end)return
    p.social.vent=null
    if(r.living.some(q=>q!==p&&distance(q,v)<1.4)){r.tell(p,'Exit occupied. Transit canceled.');return}
    // Remove/recreate capsule to reset physics, ground and movement state.
    const stamina=p.stamina,ack=p.ack,inputId=p.inputId;r.arena.removePlayer(p);r.arena.spawn(p,up(v,.06)); p.vx=p.vy=p.vz=0;p.stamina=stamina;p.ack=ack;p.inputId=inputId
    r.broadcast({type:'fx',effect:'alarm',pos:vec(up(v,.55))})
    this.record('vent','Vent movement detected: '+v.item+'. No identity verified.')
  }
  meeting(p){
    const r=this.r
    if(this.protected||r.relaySent||r.end-r.now<30000)return false
    this.council={kind:'meeting',caller:p?.id||null,target:null,reason:p?'Emergency discussion':'Scheduled discussion',end:r.now+R.meetingDuration,voters:[],threshold:0,votes:new Map()}
    r.end+=R.meetingDuration;this.meetingTimes=this.meetingTimes.map(t=>t+R.meetingDuration)
    this.meetingReady=r.now+45000;this.councilReady=Math.max(this.councilReady,r.now+R.meetingDuration+8000)
    for(const q of r.living){q.queuedShot=null;q.relayChannel=null;q.social.sabotage=null;q.social.vent=null;q.social.task=null;q.social.reset=null;q.blind=null}
    for(const o of [...r.objects])if(o.type==='decoy_grenade'||o.type==='projectile')r.exp.remove(o)
    this.record('meeting',p?p.name+' activated the emergency station.':'Scheduled discussion began.')
    r.broadcast({type:'toast',text:'Discussion ceasefire · compare accounts, no execution vote. Voice remains proximity-based.'})
    return true
  }
  onAggression(k,v,damage){
    if(!k.social||!v.social||!k.alive||damage<=0)return
    const r=this.r,m=k.social.aggression
    // Identical for every role; a penalty cannot be used as a role detector.
    if((k.aggressors?.get(v.id)||0)>r.now)return
    for(const [id,at] of m)if(r.now-at>R.aggressionWindow)m.delete(id)
    m.set(v.id,r.now)
    if(m.size>=2){k.social.lock=Math.max(k.social.lock,r.now+R.aggressionLock);k.queuedShot=null;m.clear();r.tell(k,'Safety lock: multiple unprovoked targets in 14s.');this.record('conduct',k.name+' triggered a multi-target safety lock. This does not establish allegiance.')}
  }
  rewardEvidence(p){
    if(p.social.earnedEvidence)return
    p.social.earnedEvidence=true;p.social.tokens=Math.min(2,p.social.tokens+1)
    if(shopFor(p.role,this.r.settings).length)p.credits=Math.min(4,p.credits+1)
    this.r.tell(p,'Verified investigation: one supply token and, if eligible, one private shop credit.')
  }
  casing(p,id){
    const r=this.r
    if(p.social.casingAt>r.now||!guns[id]?.[3])return
    p.social.casingAt=r.now+6500
    this.casings=[...this.casings,{x:p.x,y:p.y+.03,z:p.z,type:'casing',id:this.nextCasing--,item:id,fired:r.now,end:r.now+40000}].slice(-12)
    p.stamina=Math.max(0,p.stamina-3)
  }
  openTask(p,v){
    const r=this.r
    if(this.protected||p.social.taskDone.includes(v.id)||p.relayChannel||p.social.vent)return r.tell(p,'Task unavailable or already completed.')
    if(p.social.task&&p.social.task.until>r.now){this.sendTask(p);return}
    const kind=v.id===-280?'frequency':v.id===-281?'cargo':'routing'
    const values=Array.from({length:3},()=>randomInt(2,9))
    // Three fresh server challenges, not a client-supplied "completed" flag.
    const stages=values.map((n,i)=>{
      if(kind==='frequency')return {prompt:'Select the band matching '+(n*125)+' kHz.',options:[n*125,(n+1)*125,(n-1)*125].map(x=>x+' kHz')}
      if(kind==='cargo')return {prompt:'Manifest: '+n+' crates delivered, '+(i+1)+' damaged. How many usable?',options:[n-i-1,n-i,n-i-2].map(String)}
      return {prompt:'Route channel '+String.fromCharCode(65+i)+' to node '+n+'.',options:[n,n+1,n-1].map(x=>'Node '+x)}
    }).map(stage=>{const correct=stage.options[0];for(let i=stage.options.length-1;i>0;i--){const j=randomInt(i+1);[stage.options[i],stage.options[j]]=[stage.options[j],stage.options[i]]}return {...stage,answer:stage.options.indexOf(correct)}})
    p.social.task={station:v.id,nonce:randomInt(1,2**30),until:r.now+18000,ready:r.now+2800,step:0,stages}
    this.sendTask(p)
  }
  sendTask(p){
    const c=p.social.task, v=this.nodes.find(o=>o.id===c.station),s=c.stages[c.step]
    if(!p.bot)this.r.send(p,{type:'task',nonce:c.nonce,title:v.item,prompt:s.prompt,options:s.options,step:c.step+1,total:c.stages.length,ready:c.ready,now:this.r.now})
  }
  taskAnswer(p,nonce,answer){
    const r=this.r,c=p.social?.task,v=c&&this.nodes.find(o=>o.id===c.station)
    if(!p.alive||this.protected||!c||!v||c.nonce!==nonce||r.now>c.until||r.now<c.ready||distance(p,v)>2.5||!r.arena.sight(eye(p),up(v,.65),true))return false
    if(c.stages[c.step].answer!==answer){c.ready=r.now+1400;this.sendTask(p);return false}
    c.step++
    if(c.step<c.stages.length){c.ready=r.now+900;this.sendTask(p);return true}
    p.social.task=null;p.social.taskDone.push(v.id)
    if(!p.social.earnedTask){p.social.earnedTask=true;p.social.tokens=Math.min(2,p.social.tokens+1);if(shopFor(p.role,r.settings).length)p.credits=Math.min(4,p.credits+1)}
    this.record('task',p.name+' completed '+v.item+'. Any role can perform tasks.')
    r.tell(p,'Task complete. Verified operation; no role established.')
    if(!p.bot)r.send(p,{type:'taskComplete'})
    return true
  }
  // Public supply: one token for utility, two for a high-tier firearm.
  openSupply(p){
    const r=this.r,items=this.supplyStock()
    if(!p.bot)r.send(p,{type:'supply',items,tokens:p.social.tokens})
  }
  supplyStock(){
    return this.r.loot.filter(l=>l.locked).map(l=>({id:l.id,item:l.item,cost:guns[l.item]?2:1}))
  }
  buySupply(p,id){
    const r=this.r,station=this.nodes.find(n=>n.type==='supply'),l=r.loot.find(o=>o.id===id&&o.locked)
    if(!p.alive||this.protected||!station||!l||p.social.tokens<(guns[l.item]?2:1)||distance(p,station)>2.5||!r.arena.sight(eye(p),up(station,.65),true))return false
    if(p.inv.includes(l.item))return false
    if(!guns[l.item]&&p.inv.some(id=>['smoke','flashbang','decoy_grenade'].includes(id)))return false
    const cost=guns[l.item]?2:1;l.locked=false;r.take(p,l);if(r.loot.includes(l)){l.locked=true;return false}p.social.tokens-=cost;return true
  }
  tickSecurity(){
    const r=this.r
    if(this.protected||r.relaySent)return
    for(const v of this.sentries){
      if(v.ready>r.now)continue
      const target=r.living.filter(p=>p.hp>18&&distance(p,v)<7&&r.arena.sight(up(v,.65),eye(p),true)).sort((a,b)=>distance(a,v)-distance(b,v))[0]
      if(!target)continue
      if(v.target===target.id){r.damage(target,null,Math.min(7,target.hp-15),'Security drone');v.target=null;v.ready=r.now+3500}
      else {v.target=target.id;v.ready=r.now+1200;r.broadcast({type:'fx',effect:'alarm',pos:vec(up(v,.65))})}
    }
  }
  hitSecurity(origin,direction,maxDistance,damage,p){
    if(!this.enabled||this.protected||p.role==='Jester')return null
    let best=null
    for(const v of this.sentries){
      const center=up(v,.67),x=center.x-origin.x,y=center.y-origin.y,z=center.z-origin.z,t=x*direction.x+y*direction.y+z*direction.z
      if(t<=0||t>maxDistance||Math.hypot(x-t*direction.x,y-t*direction.y,z-t*direction.z)>.48)continue
      if(!best||t<best.t)best={v,t,center}
    }
    if(!best)return null
    best.v.hp-=Math.min(32,damage)
    if(best.v.hp<=0){this.sentries=this.sentries.filter(n=>n!==best.v);this.r.broadcast({type:'fx',effect:'glass',pos:vec(best.center)});this.record('security','A rogue security drone was disabled.')}
    return best.center
  }
  publicState() {
    if (!this.enabled || !this.r.arena) return null
    const c = this.council
    return {
      briefingUntil: this.briefingUntil,
      outageUntil:this.outageUntil, nextMeeting: this.meetingTimes[0]||0, emergencyLeft:Math.max(0,this.r.settings.emergencyLimit-this.emergencyUsed),
      meetingReady:this.meetingReady,
      reviewsLeft: R.councilLimit - this.councils,
      reviewReady: this.councilReady,
      records: this.records,
      council: c
        ? {
            kind:c.kind||'review',caller: c.caller,
            target: c.target,
            reason: c.reason,
            end: c.end,
            threshold: c.threshold,
            cast: c.votes.size,
            eligible: c.voters.length,
          }
        : null,
    }
  }
  privateState(p) {
    if (!this.enabled || !p.social) return null
    return {
      lockUntil: Math.max(0, this.personalLock(p)),
      observations: p.social.observations,
      called: p.social.called,
      ventUntil:p.social.vent?.end||0,ventReady:p.social.ventReady,tokens:p.social.tokens,taskDone:p.social.taskDone,
      voted: !!this.council?.votes.has(p.id),
      sabotageUntil: p.social.sabotage?.end || 0,
      canSabotage: !!(
        p.alive &&
        traitor(p.role) &&
        this.canFight(p) &&
        !this.r.relaySent &&
        this.r.end - this.r.now >= 35000 &&
        !p.social.sabotaged &&
        this.sabotages < R.sabotageLimit &&
        this.r.now >= this.sabotageReady
      ),
    }
  }
}
