import { Deduction } from './deduction.js'
import { Tactics } from './tactics.js'
import { TACTICS } from '../public/tactics.js'
import { DEDUCTION, deductionEnabled, deductionGrenades, isRegularWeapon, weaponCount, deductionDamage, deductionShops } from '../public/deduction.js'
import { BALANCE, balancedRoles, balancedUtility as balancedGearIds, costFor, impactDamage, safeMutations, reserveFor } from '../public/balance.js'
import { validSkin } from '../public/skins.js'
import { sprayFor, sprayIndex } from '../public/combat-extra.js'
import { Expansion, augmentRoles } from './expansion.js'
import { tacticalIds, isTactical, smokeObscures } from '../public/grenades.js'
import {
  expandedRoles,
  expandedGear,
  roleNames,
  itemNames,
  faction,
  detective,
  harmless,
  hostile,
  publicBadge,
  teamKey,
  equipmentAllowed,
} from '../public/expansion.js'
import { randomInt } from 'node:crypto'
import { spreadFor, zoomable } from '../public/handling.js'
import { firearms, firearmIds, isPistol, automaticGun } from '../public/arsenal.js'
import { Arena, vec, eye, aiming, point } from './world.js'
import {
  training,
  toggleRoles, toggleItems, roleAllowed,
  defaults,
  ranges,
  mutations,
  colors,
  hats,
  emotes,
  traitor,
  apparent,
  good,
  distance,
  move,
  up,
  direction,
  clamp,
  guns,
  shopFor,
  label,
  calls,
} from '../public/rules.js'
// Cache common transforms once per server step. Keep role and voice fields per recipient.
const frameUnits = new WeakMap()
const pick = (a) => a[randomInt(a.length)]
function nearest(list, p) {
  let best,
    min = Infinity
  for (const v of list) {
    const d = (v.x - p.x) ** 2 + (v.y - p.y) ** 2 + (v.z - p.z) ** 2
    if (d < min) {
      best = v
      min = d
    }
  }
  return best
}
const names = [
  'Vesper',
  'Hollow',
  'Kite',
  'Ivy',
  'Rook',
  'Cipher',
  'Echo',
  'Finch',
  'Atlas',
  'Scout',
  'Indigo',
  'Onyx',
  'Ash',
  'Sable',
  'Zero',
]
const clean = (s) =>
  String(s || '')
    .replace(/[^a-z0-9 _.-]/gi, '')
    .trim()
    .slice(0, 18)
const publicInfo = (p) => ({
  id: p.id,
  name: p.name,
  color: p.color,
  hat: p.hat,
  skin: p.skin || '',
  bot: p.bot,
  ping: p.ping,
})
export function assign(ids, settings) {
  let pool = ids.slice(),
    count = pool.length,
    result = new Map()
  function draw(role) {
    result.set(pool.splice(randomInt(pool.length), 1)[0], role)
  }
  if (settings.sandbox === false) {
    // Keep the hostile team substantially outnumbered, even with a high host ratio.
    const n = Math.min(count-1, Math.max(1, Math.floor(count * clamp(settings.ratio,20,30)/100 + .25)), Math.max(1,Math.floor(count*.34)))
    for (let i=0;i<n;i++) draw('Traitor')
    if (count >= settings.detective && pool.length > 1 && roleAllowed(settings,'Detective')) draw('Detective')
    // One of each curated optional role; preserve an innocent majority.
    if(settings.special){
      if(count>=5 && pool.length>2 && roleAllowed(settings,'Jester'))draw('Jester')
      if(count>=6 && pool.length>2 && roleAllowed(settings,'Glitch'))draw('Glitch')
      if(count>=9 && pool.length>2 && roleAllowed(settings,'Killer'))draw('Killer')
    }
    for (let id of pool) result.set(id,'Innocent')
    if (!deductionEnabled(settings) && settings.special && count >= 8 && ![...result.values()].some(r=>r==='Killer')) {
      const variant = randomInt(2) === 0 ? 'Deputy' : 'Informant'
      const base = variant === 'Deputy' ? 'Innocent' : 'Traitor'
      if (variant !== 'Deputy' || [...result.values()].includes('Detective')) {
        const candidates = [...result].filter(([,r])=>r===base)
        if(candidates.length && roleAllowed(settings,variant)) result.set(pick(candidates)[0],variant)
      }
    }
    return result
  }
  let n = Math.min(count - 1, Math.max(1, Math.round((count * settings.ratio) / 100)))
  const special = settings.special && count >= 5
  for (let i = 0; i < n; i++)
    draw(i === 0 && special && roleAllowed(settings,'Hypnotist') && (n > 1 || randomInt(2)) ? 'Hypnotist' : 'Traitor')
  if (count >= settings.detective && pool.length > 1 && roleAllowed(settings,'Detective')) draw('Detective')
  if (special && pool.length > 1 && roleAllowed(settings,'Jester')) draw('Jester')
  if (special && pool.length > 1 && roleAllowed(settings,'Glitch')) draw('Glitch')
  for (let id of pool) result.set(id, 'Innocent')
  return augmentRoles(result, settings)
}
export class Room {
  constructor(code, send) {
    this.code = code
    this.players = new Map()
    this.sanctions = new Map()
    this.host = ''
    this.send = send
    this.settings = { ...defaults, roleWeights: {}, itemToggles: {} }
    this.exp = new Expansion(this)
    this.ded = new Deduction(this)
    this.tactics = new Tactics(this)
    this.phase = 'lobby'
    this.now = Date.now()
    this.round = 0
    this.nextId = 1
    this.seq = 0
    this.chatLog = []
    this.result = null
  }
  get balanced() { return !this.settings.sandbox }
  get deduction() { return this.ded.enabled }
  get all() {
    return [...this.players.values()]
  }
  get humans() {
    return this.all.filter((a) => !a.bot)
  }
  get living() {
    return this.all.filter((a) => a.alive)
  }
  broadcast(event, filter = () => true) {
    for (let p of this.humans) if (filter(p)) this.send(p, event)
  }
  tell(p, text) {
    if (!p.bot) this.send(p, { type: 'toast', text })
  }
  add(profile, bot = false) {
    if (this.phase !== 'lobby') throw Error('Round underway. Join in the next lobby.')
    if (this.humans.length >= this.settings.max) throw Error('Room full.')
    if (!bot && this.all.length >= this.settings.max) {
      let npc = this.all.find((q) => q.bot)
      if (npc) this.players.delete(npc.id)
    }
    const id = 'u' + this.nextId++
    let name = clean(profile.name) || 'Agent ' + id.slice(1)
    if (this.all.some((a) => a.name.toLowerCase() === name.toLowerCase()))
      name = name.slice(0, 13) + ' ' + id.slice(1)
    const p = {
      id,
      bot,
      name,
      profileKey: !bot&&typeof profile.playerKey==='string'&&/^[a-f0-9]{32}$/.test(profile.playerKey)?profile.playerKey:null,
      skin: validSkin(profile.skin),
      karma: 1000,
      ping: 0,
      hat: Math.floor(clamp(profile.hat, 0, hats.length - 1)),
      color: colors.includes(profile.color) ? profile.color : colors[0],
      emote: Math.floor(clamp(profile.emote, 0, emotes.length - 1)),
      alive: false,
      role: '',
      input: {},
      voice: '',
      lastSeen: 0,
    }
    this.ded.restore(p)
    this.players.set(id, p)
    if (!this.host) this.host = id
    else if (!bot) this.settings.soloRole = 0
    return p
  }
  fill() {
    if (this.phase !== 'lobby') return
    const target = this.settings.bots
      ? Math.max(
          0,
          Math.min(this.settings.max, Math.max(this.settings.fillTo, this.humans.length + 1)) -
            this.humans.length,
        )
      : 0
    let bots = this.all.filter((p) => p.bot)
    while (bots.length > target) this.players.delete(bots.pop().id)
    while (bots.length < target) {
      let n = bots.length
      bots.push(
        this.add(
          {
            name: names[n],
            color: colors[(n + 1) % colors.length],
            hat: (n + 1) % hats.length,
            emote: n % 4,
          },
          true,
        ),
      )
    }
  }
  configure(data) {
    if (this.phase !== 'lobby' || !data) return
    for (let [k, v] of Object.entries(data)) {
      if (!Object.hasOwn(defaults, k)) continue
      if (k === 'roleWeights' || k === 'itemToggles') {
        if (!v || typeof v !== 'object' || Array.isArray(v)) continue
        const names = k === 'roleWeights' ? toggleRoles : toggleItems
        const next = { ...this.settings[k] }
        for (const name of names)
          if (Object.hasOwn(v, name))
            next[name] = k === 'roleWeights' ? Math.round(clamp(v[name], 0, 100)) : v[name] === true
        this.settings[k] = next
      } else
        this.settings[k] = Object.hasOwn(ranges, k) ? Math.round(clamp(v, ...ranges[k])) : v === true
    }
    if (this.balanced) {
      this.settings.expanded = false
      this.settings.expandedGear = false
      if (this.deduction) {this.settings.objectives=true;this.settings.karma=true}
      this.settings.ratio = Math.round(clamp(this.settings.ratio,20,30))
      const role=training[this.settings.soloRole]
      if (role && role!=='Random' && (!balancedRoles.includes(role) || !roleAllowed(this.settings,role) || (!this.settings.special && !['Innocent','Detective','Traitor'].includes(role)))) this.settings.soloRole=0
    }
    this.settings.max = Math.max(this.humans.length, this.settings.max)
    this.settings.fillTo = Math.min(this.settings.max, this.settings.fillTo)
    if (!roleAllowed(this.settings,training[this.settings.soloRole]))this.settings.soloRole=0
    if (!this.settings.bots || this.humans.length !== 1) this.settings.soloRole = 0
    if (
      (!this.settings.special && this.settings.soloRole > 3) ||
      (!this.balanced && !this.settings.expanded && this.settings.soloRole > 6)
    )
      this.settings.soloRole = 0
    this.fill()
  }
  leave(p) {
    if (!this.players.has(p.id)) return
    if (this.arena && p.alive) this.die(p, null, 'Disconnected')
    this.ded.departing(p)
    if (this.arena) this.arena.unhaunt(p)
    this.players.delete(p.id)
    if (p.id === this.host) this.host = this.humans[0]?.id
    if (!this.humans.length) {
      this.close()
      return
    }
    if (this.phase === 'prep' && this.living.length < 2) this.lobby()
    this.fill()
    this.checkWin()
  }
  close() {
    this.arena?.close()
    this.arena = null
  }
  lobby() {
    this.close()
    this.phase = 'lobby'
    this.result = null
    this.end = 0
    for (let p of this.all)
      Object.assign(p, {
        role: '',
        alive: false,
        voice: '',
        rb: null,
        col: null,
        possess: 0,
        confirmed: false,
      })
    this.fill()
  }
  start() {
    if (this.phase !== 'lobby') return
    this.fill()
    if (this.all.length < 2) {
      this.tell(this.players.get(this.host), 'Invite another player or enable bots.')
      return
    }
    this.round++
    this.phase = 'prep'
    this.exp.reset()
    this.ded.reset()
    this.tactics.reset()
    this.event = null
    this.end = this.now + this.settings.prep * 1000
    this.mod = this.settings.mutators ? pick(this.balanced ? safeMutations : mutations) : ''
    this.arena = new Arena(this.settings.map, this.mod === mutations[0])
    if(this.deduction)for(const o of this.arena.props.values())if(o.kind==='explosive_barrel')o.kind='barrel'
    if (this.mod === 'Heavy Gravity') { this.arena.gravity = -28; this.arena.w.gravity = point(0, -28, 0) }
    this.objects = []
    this.events = []
    this.wires = 0
    this.trapEnd = 0
    this.trapReady = 0
    this.tested = null
    this.awpPurchased = false
    this.c4Purchased = false
    this.invert = false
    this.testsLeft = this.all.length >= 8 ? 2 : 1
    this.testReady = 0
    this.relays = []
    this.relayNeeded = 0
    this.relaySent = false
    this.trapUsed = false
    this.alarm = null
    this.noise = null
    this.result = null
    this.loot = this.armory()
    this.nextLoot = this.loot.length
    this.all.forEach((p, i) => {
      const map = this.arena.map
      const spawnIndex = map.imported
        ? Math.floor((i * map.spawns.length) / this.all.length)
        : [0, 5, 11, 3, 14, 8, 9, 6, 13, 2, 16, 7, 10, 4, 15, 1][i]
      const [x, y, z] = map.spawns[spawnIndex]
      Object.assign(p, {
        role: '',
        alive: true,
        confirmed: false,
        voice: '',
        yaw: map.imported ? map.spawnYaw[spawnIndex] : Math.atan2(x, z),
        pitch: y > 3 ? -0.28 : 0,
        input: {},
        hp: this.mod === mutations[1] ? 1 : 100,
        credits: 0,
        inv: ['magnet', 'crowbar', ...(this.deduction&&!this.settings.strictEconomy ? [] : ['pistol']), ...(this.balanced ? [] : tacticalIds.filter((id) => equipmentAllowed(this.settings, id)))],
        ammo: this.deduction?(this.settings.strictEconomy?{pistol:6}:{}):{ pistol: guns.pistol[3] },
        reserves: this.deduction?(this.settings.strictEconomy?{pistol:0}:{}):{ pistol: guns.pistol[3] * 2 },
        relayChannel: null,
        aggressors: new Map(),
        karmaDelta: 0,
        teamKills: 0,
        scanAt: 0,
        scanBodies: new Set(),
        testedOnce: false,
        slot: this.deduction&&!this.settings.strictEconomy?1:2,
        reload: 0,
        fire: 0,
        action: 0,
        emoting: 0,
        flash: false,
        holstered: false,
        ride: 0,
        sprayCount: 0,
        sprayAt: 0,
        words: '',
        lastCall: 0,
        scan: 0,
        radar: 0,
        mark: null,
        warp: 0,
        boom: 0,
        hidden: false,
        threats: new Map(),
        target: null,
        goal: null,
        nextLoot: 0,
        route: null,
        rethink: 0,
        stuck: 0,
        exitUntil: 0,
        lastPush: null,
        winded: false,
        prev: null,
        kills: 0,
        shots: 0,
        hits: 0,
        finds: 0,
        oldKarma: p.karma,
        pulses: [],
        pulsed: 0,
        wounds: 0,
        attacker: null,
        brain: 0,
        spent: 0,
        cover: 0,
        taunt: 0,
      })
      this.exp.resetPlayer(p)
      this.ded.resetPlayer(p)
      this.tactics.resetPlayer(p)
      p.purchased = new Set()
      this.arena.spawn(p, point(x, y + 0.03, z))
    })
    this.arena.w.step()
    if(!this.deduction)this.spawnVehicles();else this.vehicles=[]
    this.setupRelays()
    this.ded.setupMap()
    this.tactics.setup()
  }
  // Choose reachable, separated floor sites from authored loot/patrol and spawn points.
  setupRelays() {
    if (!this.balanced || !this.settings.objectives || this.all.length < 4) return
    const a=this.arena,m=a.map
    const candidates=[...m.loot,...m.patrol,...m.spawns]
    const goal=this.all.length>=8?3:2
    const valid=[]
    const isStatic=c=>!a.entities.get(c.handle)||a.entities.get(c.handle).kind==='wall'
    for(const xyz of candidates) {
      const p=point(...xyz),hit=a.ray(up(p,.75),point(0,-1,0),1.8,null,isStatic)
      if(!hit||hit.normal.y<.65||Math.abs(hit.pos.y-p.y)>.9)continue
      const at=up(hit.pos,.04)
      if(valid.some(v=>distance(v,at)<3.5)||m.switches.some(c=>distance(c,at)<2.6))continue
      if([point(1,0,0),point(-1,0,0),point(0,0,1),point(0,0,-1)].some(d=>a.ray(up(at,.6),d,.7,null,isStatic)))continue
      valid.push(at)
    }
    if(valid.length<goal) return // Tiny or custom floors fall back to elimination/timeout.
    const selected=[pick(valid)]
    while(selected.length<Math.min(goal+1,valid.length)) {
      const next=valid.filter(x=>!selected.includes(x)).sort((a,b)=>Math.min(...selected.map(x=>distance(x,b)))-Math.min(...selected.map(x=>distance(x,a))))[0]
      if(!next)break
      selected.push(next)
    }
    this.relays=selected.map((v,i)=>({...v,type:'relay',id:-100-i,end:0,done:false}))
    this.relayNeeded=goal
  }
  relayCount() { return this.relays?.filter(v=>v.done).length || 0 }
  beginRelay(p,v) {
    if (!this.balanced || this.phase!=='live'||(this.deduction&&(this.ded.protected||this.ded.outageUntil>this.now))||!p.alive||p.ride||!v||v.done||this.relaySent||p.relayChannel||!this.relays.includes(v)) return false
    if(distance(eye(p),up(v,.6))>BALANCE.relayRange||!this.arena.sight(eye(p),up(v,.6),true))return false
    if(this.deduction&&v.blockedUntil>this.now){this.tell(p,'Relay temporarily disrupted.');return true}
    const partners=this.living.filter(q=>q!==p&&q.relayChannel?.id===v.id)
    if(partners.length>=(this.deduction?2:1)) {this.tell(p,'Relay already being repaired.');return true}
    p.social && (p.social.sabotage=null)
    p.relayChannel={id:v.id,end:this.now+(this.deduction?DEDUCTION.soloRelay:BALANCE.relayTime),origin:vec(p),partner:null}
    if(this.deduction&&partners.length===1){
      const other=partners[0]
      if(this.ded.validChannel(other,other.relayChannel,v)){
        const end=this.now+DEDUCTION.pairedRelay
        p.relayChannel.end=other.relayChannel.end=end
        p.relayChannel.partner=other.id;other.relayChannel.partner=p.id
        this.tell(other,'Partner joined: fast synchronized repair.')
      }
    }
    this.tell(p,this.deduction?'Repairing relay: stay still. A second player speeds the repair.':'Repairing relay: stay still, do not shoot.')
    return true
  }
  tickRelay(p) {
    const c=p.relayChannel
    if(!c)return
    const v=this.relays?.find(q=>q.id===c.id)
    if(!p.alive||!v||v.done||this.relaySent||p.ride||(this.deduction&&(this.ded.protected||this.ded.outageUntil>this.now||v.blockedUntil>this.now))||distance(eye(p),up(v,.6))>BALANCE.relayRange||Math.hypot(p.x-c.origin[0],p.y-c.origin[1],p.z-c.origin[2])>.8||!this.arena.sight(eye(p),up(v,.6),true)) {
      p.relayChannel=null;this.tell(p,'Relay repair interrupted.');return
    }
    if(this.deduction&&c.partner){
      const q=this.players.get(c.partner), partner=q?.relayChannel
      if(!partner||partner.id!==v.id||partner.partner!==p.id||!this.ded.validChannel(q,partner,v)){
        c.partner=null;c.end=this.now+DEDUCTION.soloRelay;this.tell(p,'Partner interrupted. Continuing slower solo repair.')
      }
    }
    if(this.now<c.end)return
    v.done=true; p.relayChannel=null
    if(this.deduction){
      const partner=this.players.get(c.partner)
      if(partner?.relayChannel?.id===v.id)partner.relayChannel=null
      for(const q of [p,partner].filter(Boolean))if(!q.social.earnedRepair){q.social.earnedRepair=true;q.social.tokens=Math.min(2,q.social.tokens+1);if(shopFor(q.role,this.settings).length)q.credits=Math.min(4,q.credits+1);this.tell(q,'Supply token earned for a verified relay repair.')}
      this.ded.record('relay',p.name+(partner?' and '+partner.name:'')+' synchronized relay '+(-99-v.id)+'.')
    }
    this.broadcast({type:'toast',text:'Relay synchronized · '+this.relayCount()+'/'+this.relayNeeded})
    if(this.relayCount()>=this.relayNeeded){
      this.relaySent=true; this.end=Math.min(this.end,this.now+BALANCE.relaySurvive)
      this.broadcast({type:'toast',text:'Transmission sent. Innocents must survive the remaining time.'})
    }
  }
  armory() {
    const a = this.arena,
      m = a.map
    let allowed = firearmIds.filter(
      (id) => id!=='sniper' && equipmentAllowed(this.settings,id) && (this.deduction||id !== 'pistol') && (this.mod !== mutations[3] || isPistol(id)),
    )
    if (this.balanced) {
      // The full catalog rotates across matches, while the number of pickups is tied to lobby size.
      const selection=[]
      for(const category of ['Pistol','SMG','Rifle','Shotgun','Sniper','Machine gun']) {
        const pool=allowed.filter(id=>firearms[id].category===category)
        const n=category==='Pistol'||category==='SMG'||category==='Rifle'?2:1
        for(let i=0;i<n&&pool.length;i++)selection.push(pool.splice(randomInt(pool.length),1)[0])
      }
      allowed=selection.length?selection:allowed
    }
    // Sandbox includes every regular gun; balanced games rotate a tighter pool.
    // Keep authored pickup spots, then choose spaced walkable patrol locations.
    const anchors = m.loot.map(([x, y, z]) => point(x, y, z))
    const candidates = [...m.patrol, ...m.spawns].map(([x, y, z]) => point(x, y, z))
    const isStatic = (c) => !a.entities.get(c.handle) || a.entities.get(c.handle).kind === 'wall'
    const required = this.deduction ? Math.min(allowed.length,weaponCount(this.all.length)) : this.balanced ? Math.max(4, Math.min(allowed.length,Math.ceil(this.all.length*.85)+2)) : allowed.length
    for (const gap of [2.1, 1.35, 0.9]) {
      for (const p of candidates) {
        if (anchors.length >= required) break
        if (anchors.some((q) => distance(q, p) < gap)) continue
        const hit = a.ray(up(p, 0.55), point(0, -1, 0), 1.65, null, isStatic)
        if (!hit || hit.normal.y < 0.65 || Math.abs(hit.pos.y - p.y) > 0.7) continue
        const at = up(hit.pos, 0.04)
        const center = up(at, 0.55)
        if (
          [point(1, 0, 0), point(-1, 0, 0), point(0, 0, 1), point(0, 0, -1)].some((dir) =>
            a.ray(center, dir, 0.38, null, isStatic),
          )
        )
          continue
        anchors.push(at)
      }
    }
    // Sparse tiny maps can reuse an authored site with a small neighboring offset.
    for (let i = 0; anchors.length < required && i < m.loot.length * 8; i++) {
      const [x, y, z] = m.loot[i % m.loot.length],
        angle = ((i % 8) * Math.PI) / 4
      const p = point(x + Math.cos(angle) * 0.85, y, z + Math.sin(angle) * 0.85)
      if (anchors.some((q) => distance(q, p) < 0.55)) continue
      const hit = a.ray(up(p, 0.55), point(0, -1, 0), 1.4, null, isStatic)
      if (hit && hit.normal.y > 0.65 && Math.abs(hit.pos.y - y) < 0.5) anchors.push(up(hit.pos, 0.04))
    }
    // Fisher–Yates gives each round a new distribution while including the full set.
    for (let i = allowed.length - 1; i > 0; i--) {
      const j = randomInt(i + 1)
      ;[allowed[i], allowed[j]] = [allowed[j], allowed[i]]
    }
    const loot = (allowed.length?anchors:[])
      .slice(0, this.balanced ? required : Math.max(required, m.loot.length))
      .map((p, id) => {
        const item=allowed[id % allowed.length]
        return {...p,id,item,...(this.deduction&&this.settings.strictEconomy&&['Rifle','Shotgun','Sniper','Machine gun'].includes(firearms[item]?.category)?{locked:true}:{}),...(this.deduction?{ammo:Math.max(1,Math.ceil(guns[item][3]*.65)),reserve:Math.max(1,Math.floor(guns[item][3]*.35))}:{})}
      })
    if (this.balanced && this.mod !== mutations[3]) {
      const count=this.deduction?Math.min(3,Math.max(1,Math.floor(this.all.length/4))):Math.min(6,Math.max(2,Math.ceil(this.all.length/3)))
      const possible=(this.deduction?deductionGrenades:['smoke','flashbang','he_grenade','molotov','decoy_grenade']).filter(id=>equipmentAllowed(this.settings,id))
      for(let i=0;i<count&&possible.length;i++){
        const at=candidates.find(p=>loot.every(q=>distance(q,p)>2.5)&&a.ray(up(p,.65),point(0,-1,0),1.5,null,isStatic)?.normal.y>.65)
        if(at)loot.push({...at,id:loot.length,item:possible[i%possible.length],...(this.deduction&&this.settings.strictEconomy&&i===0?{locked:true}:{})})
      }
    }
    if (!this.balanced && this.settings.expandedGear)
      for (const id of ['incendiary', ...tacticalIds, 'discombobulator']) {
        if (!equipmentAllowed(this.settings, id)) continue
        const at = candidates.find(
          (p) =>
            loot.every((q) => distance(q, p) > 1.35) &&
            a.ray(up(p, 0.55), point(0, -1, 0), 1.3, null, isStatic)?.normal.y > 0.65,
        )
        if (at) loot.push({ ...at, id: loot.length, item: id })
      }
    return loot
  }
  reveal() {
    this.phase = 'live'
    this.started = this.now
    this.end = this.now + this.settings.minutes * 60000
    let roll = assign(
      this.living.map((p) => p.id),
      this.settings,
    )
    // Practice overrides are applied only to a lone human in a bot match.
    if (this.settings.soloRole && roleAllowed(this.settings,training[this.settings.soloRole]) && this.humans.length === 1 && this.settings.bots) {
      const wanted = training[this.settings.soloRole],
        host = this.humans[0],
        others = this.living.filter((q) => q.bot)
      let donor = others.find((q) => roll.get(q.id) === wanted)
      if (donor) roll.set(donor.id, roll.get(host.id))
      roll.set(host.id, wanted)
      if (![...roll.values()].some(traitor)) roll.set(others[0].id, 'Traitor')
      if (![...roll.values()].some(good)) roll.set(others.at(-1).id, 'Innocent')
      if (wanted === 'Good Twin' || wanted === 'Evil Twin') {
        const other = wanted === 'Good Twin' ? 'Evil Twin' : 'Good Twin'
        const donor = others.find((q) =>
          wanted === 'Good Twin' ? traitor(roll.get(q.id)) : good(roll.get(q.id)),
        )
        if (donor) roll.set(donor.id, other)
      }
      if (wanted === 'Hypnotist' && !Array.from(roll.values()).includes('Innocent'))
        roll.set(others.at(-1).id, 'Innocent')
    }
    for (let p of this.living) p.role = roll.get(p.id)
    for (let p of this.living) {
      p.voice = ''
      if (traitor(p.role) || detective(p.role)) p.credits = this.mod === mutations[4] ? 4 : 2
      if (p.role === 'Detective' && equipmentAllowed(this.settings,'scanner')) this.give(p, 'scanner')
      if (p.role === 'Hypnotist' && !this.balanced) this.give(p, 'defib')
      this.exp.init(p)
      if(this.balanced) p.credits = traitor(p.role)||detective(p.role)||p.role==='Killer'?BALANCE.creditBudget:0
      if (p.bot && p.role === 'Detective' && p.credits) this.buy(p, 'armor')
      if (p.bot && traitor(p.role) && p.credits && Math.random() < 0.48) this.buy(p, 'silenced_pistol')
      p.brain = this.now + 3200 + randomInt(4200)
      p.radar = this.now
    }
    this.exp.linkTwins()
    this.ded.reveal()
  }
  checkWin() {
    if (this.phase !== 'live') return
    const killer=this.living.find(p=>p.role==='Killer')
    if(killer){
      if(this.living.every(p=>p===killer||p.role==='Jester'))return this.finish('Killer','The Killer eliminated every other active operative.')
      if(this.now>=this.end){
        const innocent=this.living.some(p=>good(p.role)),bad=this.living.some(p=>traitor(p.role))
        return this.finish(innocent&&(!bad||this.relaySent||!this.relayNeeded)?'Innocents':bad?'Traitors':'Stalemate','The Killer ran out of time.')
      }
      if(this.balanced)return
    }
    if (this.exp.checkWin()) return
    if (!this.living.some((p) => traitor(p.role))) this.finish('Innocents', 'The last traitor fell.')
    else if (!this.living.some((p) => good(p.role)))
      this.finish('Traitors', 'The innocent team was eliminated.')
    else if (this.now >= this.end) {
      if (this.balanced && this.relayNeeded && !this.relaySent) this.finish('Traitors','Transmission failed: the signal relays were not repaired.')
      else this.finish('Innocents', this.relaySent ? 'The transmission was secured.' : 'The clock ran out.')
    }
  }
  finish(winner, reason) {
    if (this.phase !== 'live') return
    this.ded.finish()
    this.tactics.finish()
    this.phase = 'post'
    this.end = this.now + 15000
    if(this.balanced && this.settings.karma) for(const p of this.all){
      p.karma=Math.round(clamp(p.karma+(p.karmaDelta||0)+((p.karmaDelta||0)>=0?20:0),100,1000))
      p.relayChannel=null
    }
    const scores = this.all.map((p) => ({
      ...publicInfo(p),
      role: p.role,
      kills: p.kills,
      finds: p.finds,
      accuracy: p.shots ? Math.round((p.hits / p.shots) * 100) : 0,
      delta: p.karma - p.oldKarma,
      alive: p.alive,
      bonus:
        p.alive &&
        (p.role === 'Old Man' ||
          (p.role === 'Cupid' &&
            p.roleData?.bound?.length === 2 &&
            p.roleData.bound.every((id) => this.players.get(id)?.alive)) ||
          (p.role === 'Pharaoh' && this.objects.some((o) => o.type === 'shrine' && o.owner === p.id)) ||
          (p.role === 'Bodyguard' && this.players.get(p.roleData?.bond)?.alive)),
    }))
    const best = (fn) => {
      let p = [...scores].sort((a, b) => fn(b) - fn(a))[0]
      return fn(p) > 0 ? p.name : '—'
    }
    this.result = {
      winner,
      reason,
      scores,
      awards: [
        best((p) => p.accuracy),
        best((p) => (traitor(p.role) ? p.kills + Number(p.alive) : 0)),
        best((p) => p.finds),
      ],
      events: this.events,
    }
    for (let p of this.all) {
      p.voice = ''
      p.emoting = this.now + 15000
    }
  }
  give(p, item) {
    if(item==='shapeshift')return false
    if (!equipmentAllowed(this.settings,item) || (item==='sniper'&&!traitor(p.role)))return false
    if (!p.inv.includes(item)) {
      p.inv.push(item)
    }
    if (guns[item]) {
      p.ammo[item] = guns[item][3]
      p.reserves ??= {}
      p.reserves[item] = reserveFor(item,guns)
    }
    return true
  }
  equip(p, slot) {
    if (!p.inv[slot]) return
    if (p.holstered) p.holstered = false
    if (slot === p.slot) return
    this.clearShell(p)
    p.sprayCount = 0; p.sprayAt = 0
    this.arena.release(p)
    p.slot = slot
    p.lastFireWeapon = null
    p.queuedShot = null
    p.input.aim = false
    p.reload = 0
  }
  clearShell(p) { if (p.propShell) { p.propShell = false; p.hidden = false } }
  useUp(p, id) {
    this.clearShell(p)
    p.inv = p.inv.filter((k) => k !== id)
    p.slot = Math.min(2, p.inv.length - 1)
    p.holstered = false
    p.queuedShot = null
    p.reload = 0
  }
  buy(p, id, timer) {
    if(id==='shapeshift')return this.tactics.purchase(p)
    let list = shopFor(p.role, this.settings)
    const cost=costFor(id,this.settings)
    if(id==='sniper'&&(this.awpPurchased||p.purchased?.has(id)||!traitor(p.role)||this.mod===mutations[3]))return this.tell(p,'One AWP per round. No refill or transfer.')
    if (!p.alive || !list.includes(id) || p.credits<cost || p.inv.includes(id) || p.inv.length >= 16 || (this.balanced&&p.purchased?.has(id))) return
    if (this.mod === mutations[3] && id === 'newton_launcher')
      return this.tell(p, 'Heavy guns are disabled.')
    if(this.balanced && isTactical(id)&&p.inv.some(isTactical)) return this.tell(p,'Only one grenade may be carried.')
    if(this.deduction&&id==='c4_bomb'){if(this.c4Purchased)return;this.c4Purchased=true}
    if(id==='sniper')this.awpPurchased=true
    p.credits-=cost
    if(this.deduction&&isRegularWeapon(id,firearms)){
      const old=p.inv.find(w=>isRegularWeapon(w,firearms))
      if(old)this.dropWeapon(p,old)
    }
    this.give(p, id)
    if(id!=='sniper'&&this.deduction&&isRegularWeapon(id,firearms)){
      p.ammo[id]=Math.ceil(guns[id][3]*.65);p.reserves[id]=Math.floor(guns[id][3]*.35)
    }
    p.purchased ??= new Set()
    p.purchased.add(id)
    if (id === 'c4_bomb') p.fuse = this.deduction?clamp(timer,60,90):clamp(timer,45,120)
    if (!['radar', 'armor'].includes(id)) this.equip(p, p.inv.indexOf(id))
    this.tell(p, label(id) + ' acquired.')
  }
  damage(v, k, n, why, instant = false) {
    if (!v?.alive || this.phase !== 'live' || !Number.isFinite(n) || n <= 0) return
    if(this.deduction&&!this.ded.allowDamage(v,k,why))return
    if(k?.role==='Jester')return
    if(v.role==='Jester'&&/grenade|molotov|incendiary|^impact$|^fall$/i.test(why))return
    const awp=instant&&why==='AWP'&&traitor(k?.role)&&k.inv[k.slot]==='sniper'
    if(this.deduction&&k&&!awp)n=deductionDamage(n)
    if(awp)n=Math.max(n,v.hp+1)
    n = this.exp.damage(v, k, n, why, instant)
    if (n <= 0 || !v.alive || this.phase !== 'live') return
    if (!instant && v.inv.includes('armor')) n *= this.balanced ? BALANCE.armor : .65
    if (!instant && k && k !== v && this.settings.karma) n *= Math.max(this.balanced?BALANCE.karmaFloor:.4, k.karma / 1000)
    const dealt = Math.min(v.hp, Math.ceil(n))
    this.ded.onDamage(v,k,dealt)
    v.hp = Math.max(0, v.hp - Math.ceil(n))
    if(this.deduction&&k&&k!==v)this.ded.onAggression(k,v,dealt)
    if(v.social){v.social.vent=null;v.social.task=null;v.social.reset=null}
    this.tactics.cancelRepair(v)
    if (k && k !== v && k.alive && (this.mod === 'Vampiric Hits' || this.event?.name === 'Vampiric hits')) this.exp.heal(k, Math.ceil(dealt * 0.25))
    v.wounds = this.now
    if (v.relayChannel) {v.relayChannel=null;this.tell(v,'Relay repair interrupted by damage.')}
    if(v.social?.sabotage)v.social.sabotage=null
    if (this.balanced && k && k!==v) {
      const selfDefense=(k.aggressors?.get(v.id)||0)>this.now
      if (this.settings.karma && !selfDefense && teamKey(k)===teamKey(v) && ['good','traitor'].includes(teamKey(k)))
        {k.karmaDelta=(k.karmaDelta||0)-dealt*BALANCE.friendlyDamageKarma*(this.deduction?1.7:1)
        if(this.deduction)k.social.friendlyDamage+=dealt}
      v.aggressors?.set(k.id,this.now+25000)
    }
    if (k && k !== v) {
      v.threats.set(k.id, this.now + 26000)
      if (!v.cover || v.cover + 2500 < this.now) v.cover = this.now + 950
      v.attacker = k
    }
    if (!v.bot) this.send(v, { type: 'hurt', from: k ? vec(k) : null })
    if (v.hp <= 0) this.die(v, k, why)
  }
  die(v, k, why) {
    if (!v.alive) return
    let seen = this.living.filter(
      (q) => q !== v && q !== k && distance(v, q) < 32 && this.arena.sight(eye(q), eye(v)),
    )
    this.exitVehicle(v)
    this.clearShell(v)
    this.tactics.cancelRepair(v)
    if(v.tactical)v.tactical.shape=null
    v.alive = false
    v.relayChannel=null
    v.queuedShot = null
    v.jumpBuffer = 0
    v.reload = 0
    v.hp = 0
    v.voice = ''
    v.flash = false
    v.boom = 0
    v.warp = 0
    v.input = {}
    this.arena.removePlayer(v)
    const primary = v.inv.find((id) => this.deduction?isRegularWeapon(id,firearms):firearms[id]&&!isPistol(id))
    if(primary)this.dropWeapon(v,primary)
    if(v.social)v.social.sabotage=null
    let info = {
      id: v.id,
      name: v.name,
      role: v.role,
      time: this.now,
      why,
      killer: k?.id,
      last: v.words || 'No transmission',
      witnesses: seen.map((q) => q.name),
      blade: why === 'Tactical knife',
    }
    const o = this.arena.prop(up(v, 0.34), 'body', info)
    o.rb.setAngvel(point(0.1, 1, 0.1), true)
    if (k && k !== v) {
      k.kills++
      if(!this.deduction&&v.role!=='Jester'&&teamKey(k)!==teamKey(v)&&shopFor(k.role,this.settings).length)k.credits=Math.min(4,k.credits+1)
      this.ded.afterKill(k,v)
      k.taunt = this.now + 5000
      if(this.balanced) {
        if(this.settings.karma && teamKey(k)===teamKey(v)&&['good','traitor'].includes(teamKey(k))&&!(k.aggressors?.get(v.id)>this.now)){
          k.karmaDelta=(k.karmaDelta||0)-BALANCE.friendlyKillKarma*(this.deduction?1.8:1)
          k.teamKills=(k.teamKills||0)+1
        } else if(teamKey(k)!==teamKey(v)) k.karmaDelta=(k.karmaDelta||0)+30
      } else if (teamKey(k) === teamKey(v) && !['neutral', ''].includes(teamKey(k)))
        k.karma = Math.max(100, k.karma - 140)
      else if (v.role !== 'Jester') k.karma = Math.min(1000, k.karma + 25)
      if (info.blade) this.useUp(k, 'tactical_knife')
      for (let q of seen) if ((!this.balanced || publicBadge(v)) && this.arena.sight(eye(q), eye(k))) q.threats.set(k.id, this.now + 30000)
    }
    this.events.push({
      at: Math.floor((this.now - this.started) / 1000) || 0,
      k: k?.name || 'World',
      v: v.name,
      why,
      from: k ? vec(k) : null,
      to: vec(v),
    })
    if (v.role === 'Jester' && k && k!==v && k.role!=='Jester' && why!=='Disconnected') this.finish('Jester', v.name + ' baited ' + k.name + '.')
    else this.exp.onDeath(v, k, o)
  }
  identify(p, ob) {
    if (!this.exp.identify(p, ob)) return
    let info = ob.info,
      v = this.players.get(info.id)
    if (!info.confirmed) {
      info.confirmed = true
      if (v) v.confirmed = true
      p.finds++
      this.ded.reportBody(p,info)
      if(this.deduction)this.ded.rewardEvidence(p)
      this.broadcast({ type: 'toast', text: p.name + ' identified ' + info.name + ' · ' + info.role })
    }
    if (!p.bot)
      this.send(p, {
        type: 'evidence',
        details: {
          name: info.name,
          role: info.role,
          why: info.why,
          seconds: Math.floor((this.now - info.time) / 1000),
          last: info.last,
          witnesses: info.witnesses,
          blade: info.blade,
        },
      })
  }
  pulse(p, people) {
    p.pulses = people.map((q) => vec(q))
    p.pulsed = this.now + 5300
  }
  revive(p, ob) {
    let q = this.players.get(ob.info.id)
    if (!q || q.alive || ob.info.role !== 'Innocent')
      return this.tell(p, 'Only a fallen Innocent can be converted.')
    let pos = ob.rb.translation()
    this.arena.unhaunt(q)
    this.arena.removeProp(ob)
    this.arena.spawn(q, up(pos, 0.13))
    Object.assign(q, {
      role: 'Traitor',
      alive: true,
      confirmed: false,
      hp: this.mod === mutations[1] ? 1 : 75,
      slot: 2,
      credits: 0,
      voice: '',
      input: {},
      threats: new Map(),
      target: null,
      hidden: false,
      brain: this.now + 2200,
    })
    this.exp.init(q)
    q.hp = this.mod === mutations[1] ? 1 : 75
    this.useUp(p, 'defib')
    this.tell(q, 'Revived by the Hypnotist. You now fight for the Traitors.')
    this.events.push({
      at: Math.floor((this.now - this.started) / 1000),
      k: p.name,
      v: q.name,
      why: 'Brainwashed',
      from: vec(p),
      to: vec(q),
    })
  }
  target(p, objects, r = 2.9) {
    const a = eye(p),
      v = direction(p.yaw, p.pitch)
    return nearest(
      objects.filter((o) => {
        let l = distance(o, a),
          d = move(o, a, -1),
          dot = (v.x * d.x + v.y * d.y + v.z * d.z) / (l || 1)
        return l <= r && (dot > 0.48 || l < 1.45) && this.arena.sight(a, o, true, o.link ? 0.31 : 0.08)
      }),
      a,
    )
  }
  spawnVehicles() {
    this.vehicles = []
    const a = this.arena, m = a.map
    const candidates = [...m.patrol, ...m.spawns]
    for (const xyz of candidates) {
      if (this.vehicles.length >= 2) break
      const center = point(...xyz)
      if (this.living.some(p => distance(p, center) < 3) ||
          this.vehicles.some(v => distance(v, center) < 8) || m.switches.some(sw => distance(sw, center) < 5)) continue
      const floor = a.ray(up(center, 1.1), point(0, -1, 0), 3, null)
      if (!floor || floor.normal.y < 0.7) continue
      const at = up(floor.pos, 0.04)
      if (Array.from({length: 8}, (_,i) => direction(i * Math.PI / 4)).some(d =>
        a.ray(up(at, 0.6), d, 1.4, null))) continue
      this.vehicles.push({...at, id: -(this.vehicles.length + 1), type: 'vehicle',
        item: this.vehicles.length ? 'cart' : 'buggy', dir: 0, driver: '', end: 0})
    }
  }
  enterVehicle(p, vehicle) {
    if (vehicle.driver) return this.tell(p, 'Vehicle occupied.')
    if (!p.alive || p.cuffedUntil > this.now || p.bot || distance(p, vehicle) > 3) return
    if (!this.exp.teleport(p, vehicle)) return
    this.clearShell(p)
    p.ride = vehicle.id
    vehicle.driver = p.id
    p.queuedShot = null
    p.reload = 0
    this.tell(p, 'W/S throttle · A/D steer · E exit')
  }
  exitVehicle(p, notify = false) {
    if (!p.ride) return
    const vehicle = this.vehicles?.find(o => o.driver === p.id)
    if (vehicle) vehicle.driver = ''
    p.ride = 0
    p.vx = p.vz = 0
    if (notify) this.tell(p, 'Vehicle exited.')
  }
  interact(p) {
    if (p.ride) return this.exitVehicle(p, true)
    if(this.tactics.interact(p))return
    if(this.ded.interact(p))return
    let a = this.arena,
      item = p.inv[p.slot],
      hit = a.aim(p, item === 'binoculars' ? 95 : 3.35)?.obj
    if (hit?.kind === 'body') {
      this.identify(p, hit)
      return
    }
    if(this.balanced&&this.relayNeeded){
      const relay=this.target(p,this.relays.filter(q=>!q.done).map(q=>({...q,y:q.y+.6})),BALANCE.relayRange)
      if(relay&&this.beginRelay(p,this.relays.find(q=>q.id===relay.id)))return
    }
    let device = this.target(
      p,
      this.objects.map((o) => ({ ...o, y: o.y + 0.25 })),
    )
    let obj = this.objects.find((o) => o.id === device?.id)
    if (obj && this.exp.deviceUse(p, obj)) return
    if (obj?.type === 'bomb') {
      if (item === 'defuser') return this.disarm(p, obj)
      if (!p.bot) this.send(p, { type: 'wires', id: obj.id, hint: obj.wire, end: obj.end })
      return
    }
    let control = this.target(
      p,
      a.map.switches.filter((x) => !['secret', 'trap', 'camera'].includes(x.type) || traitor(p.role)),
      3.2,
    )
    if (control) {
      let { type, link } = control
      if (type === 'door' || type === 'secret') {
        if(this.deduction&&a.map.community&&type==='door'&&!a.open[link]&&!p.social.taskDone.length)return this.tell(p,'Complete an operation task for a service keycard, or use the alternate route.')
        if (this.tactics.isLocked(link) || this.exp.locked.get(link) > this.now) return this.tell(p, 'Door temporarily locked.')
        if (this.trapEnd > this.now && link.startsWith('blast'))
          return this.tell(p, 'Blast doors locked.')
        a.toggle(link)
        return
      }
      if (this.phase !== 'live') return this.tell(p, 'Available during the round.')
      if (type === 'camera') {
        if (!p.bot) this.send(p, { type: 'camera' })
        return
      }
      if (type === 'trap') {
        if(this.deduction)return this.tell(p,'Lethal map traps are disabled in Deduction. Use relay interference instead.')
        if (this.trapReady > this.now) return this.tell(p, 'Trap cooling down.')
        if(this.balanced&&this.trapUsed)return this.tell(p,'Map trap expended this round.')
        this.trapUsed=true
        this.trapEnd = this.now + (this.balanced?5500:8500)
        this.trapReady = this.now + 37000
        this.trapper = p
        if (a.map.imported) {
          /* localized gas zone */
        } else if (this.settings.map === 1) {
          a.toggle('blast-5.5', false)
          a.toggle('blast5.5', false)
        } else a.toggle('pit', true)
        this.broadcast({
          type: 'fx',
          effect: 'alarm',
          pos: a.map.imported ? vec(up(a.map.gas, 1)) : [0, 1, 0],
        })
        return
      }
      if (type === 'test') {
        if(this.deduction&&this.ded.protected)return this.tell(p,'Tester offline during ceasefire.')
        if(this.balanced){
          if(p.testedOnce||this.testsLeft<=0||this.testReady>this.now)return this.tell(p,'Tester unavailable: limited round charges.')
          p.testedOnce=true;this.testsLeft--;this.testReady=this.now+BALANCE.testerCooldown
        }
        this.tested = {
          red: traitor(p.role) !== this.invert,
          until: this.now + 5500,
          name: p.hidden ? 'Unknown' : p.name,
        }
        this.broadcast({ type: 'fx', effect: 'test', pos: vec(control) })
        if(this.deduction)this.ded.record('tester','A limited tester scan was used. Its green result does not guarantee innocence.')
        return
      }
    }
    const nearVehicle = this.target(p, this.vehicles.map(v => ({...v, y:v.y+0.65})), 3)
    if (nearVehicle) return this.enterVehicle(p, this.vehicles.find(v => v.id === nearVehicle.id))
    let l = nearest(this.loot.filter(l=>!l.locked), p)
    if (l && distance(l, p) < 2.6 && a.sight(eye(p), up(l, 0.4), true)) this.take(p, l)
  }
  dropWeapon(p,id) {
    if(id!=='sniper')this.loot=[...this.loot,{x:p.x,y:p.y+.04,z:p.z,item:id,id:this.nextLoot++,ammo:p.ammo[id]||0,reserve:p.reserves?.[id]||0}]
    delete p.ammo[id];if(p.reserves)delete p.reserves[id]
    p.inv=p.inv.filter(w=>w!==id);p.slot=Math.min(p.slot,p.inv.length-1)
    p.reload=0;p.queuedShot=null
  }
  take(p, l) {
    if (!p.alive || !this.loot.includes(l) || l.locked || l.item==='sniper' || !equipmentAllowed(this.settings,l.item)) return
    if (expandedGear[l.item]?.kind === 'grenade') {
      if(this.deduction&&!deductionGrenades.includes(l.item))return
      if (
        !equipmentAllowed(this.settings, l.item) ||
        p.inv.includes(l.item) ||
        (this.balanced&&p.inv.some(id=>expandedGear[id]?.kind==='grenade')) ||
        p.inv.length >= 16
      )
        return
      this.loot = this.loot.filter((q) => q !== l)
      this.give(p, l.item)
      this.equip(p, p.inv.indexOf(l.item))
      this.tell(p, 'Picked up ' + label(l.item))
      return
    }
    if (!(firearms[l.item]||(this.deduction&&l.item==='silenced_pistol'))) return
    if ((this.mod === mutations[3] || this.event?.name === 'Sidearms only') && !isPistol(l.item)) return
    const oldSlot = p.inv.findIndex((id) => this.deduction?isRegularWeapon(id,firearms):firearms[id]&&isPistol(id)===isPistol(l.item))
    const old = p.inv[oldSlot]
    if (old === l.item) {
      // Do not consume a pickup when it provides no ammunition.
      if(this.balanced) {
        p.reserves??={}
        const limit=guns[old][3]*(this.deduction?1:2)
        if((p.reserves[old]||0)>=limit)return
        p.reserves[old]=Math.min(limit,(p.reserves[old]||0)+(l.ammo??guns[old][3])+(l.reserve??0))
      }else{
        if (p.ammo[old] >= guns[old][3]) return
        p.ammo[old] = Math.min(guns[old][3], (p.ammo[old] || 0) + (l.ammo ?? guns[old][3]))
      }
      this.loot = this.loot.filter((q) => q !== l)
      this.tell(p, label(old) + ' replenished.')
      return
    }
    this.loot = this.loot.filter((q) => q !== l)
    if (oldSlot >= 0) {
      // A swapped firearm remains available, with its own magazine. Preserve role gear.
      if(old!=='sniper')this.loot.push({ ...l, locked:false, id: this.nextLoot++, item: old, ammo: p.ammo[old] || 0, reserve: p.reserves?.[old]||0 })
      delete p.ammo[old]
      if(p.reserves)delete p.reserves[old]
      p.inv[oldSlot] = l.item
    } else p.inv.push(l.item)
    p.ammo[l.item] = clamp(l.ammo ?? guns[l.item][3], 0, guns[l.item][3])
    p.reserves??={}
    p.reserves[l.item]=clamp(l.reserve??(this.deduction?0:guns[l.item][3]),0,guns[l.item][3]*(this.deduction?1:2))
    this.arena.release(p)
    p.slot = p.inv.indexOf(l.item)
    p.queuedShot = null
    p.input.aim = false
    p.reload = 0
    this.tell(p, 'Picked up ' + label(l.item))
  }
  disarm(p, b) {
    this.objects = this.objects.filter((o) => o !== b)
    this.broadcast({ type: 'toast', text: p.name + ' defused a charge.' })
  }
  cut(p, id, wire) {
    let b = this.objects.find((q) => q.id === id && q.type === 'bomb')
    if (!b || !p.alive || (this.balanced && b.cutReady > this.now) || distance(p, b) > 3 || !this.arena.sight(eye(p), up(b, 0.2), true)) return
    if (wire === b.wire) this.disarm(p, b)
    else if (this.balanced) { b.end=Math.min(b.end,this.now+6000); b.cutReady=this.now+1100; this.tell(p,'Wrong wire: countdown accelerated.'); }
    else b.end = this.now + 500
  }
  barrelHit(o, owner, damage, depth = 0) {
    if (!this.arena.props.has(o.id) || o.kind !== 'explosive_barrel' || damage <= 0) return false
    o.barrelHp = (o.barrelHp ?? 45) - damage
    if (o.barrelHp > 0) return false
    const at = {...o.rb.translation()}
    for (const p of this.all) {
      if (p.holding === o.id) this.arena.release(p)
      if (p.possess === o.id) this.arena.unhaunt(p)
    }
    this.arena.removeProp(o)
    this.explode(at, owner, 6.5, 'Explosive barrel', depth + 1)
    return true
  }
  explode(origin, owner, r, why, depth = 0) {
    this.broadcast({ type: 'fx', effect: 'blast', pos: vec(origin) })
    for (let v of this.living) {
      let d = distance(origin, up(v, 0.72))
      if (d < r)
        this.damage(
          v,
          owner,
          (this.balanced ? (why==='C4 charge'?115:why==='Explosive barrel'?83:72) * Math.max(0,1-(d/r)**1.5)
            : (d < r * 0.46 ? 200 : 165 * (1 - d / r))) *
            (this.arena.sight(up(origin, 0.55), up(v, 0.7), true) ? 1 : this.balanced ? .08 : .25),
          why,
        )
    }
    for (let o of [...this.arena.props.values()]) {
      if (!this.arena.props.has(o.id)) continue
      const d = distance(origin, o.rb.translation())
      if (d >= r) continue
      if (depth < 12 && d < r * 0.8 && o.kind === 'explosive_barrel' &&
          this.arena.sight(up(origin, 0.25), o.rb.translation(), true) &&
          this.barrelHit(o, owner, 80 * (1 - d / r), depth)) continue
      o.rb.setLinvel(move(point(0, 6, 0), move(o.rb.translation(), origin, -1), 1.75), true)
    }
  }
  gadget(p, id, alt) {
    let a = this.arena,
      ob = a.aim(p, id === 'poltergeist' || id === 'binoculars' ? 96 : 3.4)?.obj
    if (id === 'magnet') {
      if(this.deduction&&!this.ded.canFight(p)&&p.holding&&!alt)return this.tell(p,'Drop with RMB while weapons are restricted.')
      if (p.holding) a.release(p, !alt)
      else if (!alt && ob?.rb && !ob.owner && !ob.ghost) {
        p.holding = ob.id
        ob.owner = p.id
      } else if (!alt) this.tell(p, 'Aim at an unoccupied movable prop.')
      return
    }
    if (this.phase !== 'live') return
    if(this.deduction&&(!['scanner',...(this.settings.itemToggles.c4_bomb===true?['c4_bomb']:[]),...Object.values(deductionShops).flat(),...deductionGrenades].includes(id)||(!this.ded.canFight(p)&&['flashbang','smoke','decoy_grenade','prop_disguise','disguiser','c4_bomb','health_station'].includes(id))))return
    if(this.balanced && !['scanner','defuser','binoculars','disguiser','c4_bomb','health_station',...balancedGearIds].includes(id)) return
    if (expandedGear[id]) return this.exp.gadget(p, id, alt)
    let device = this.objects.find((o) => distance(p, o) < 2.9 && a.sight(eye(p), up(o, 0.25), true))
    if (id === 'scanner') {
      if(this.balanced && (p.scanAt>this.now || !ob?.info?.confirmed || p.scanBodies?.has(ob.info.id)))
        return this.tell(p,'Identify a new corpse first. Scanner recharges every 35s.')
      let k = this.players.get(ob?.info?.killer || device?.owner)
      if (k?.alive) {
        if(this.balanced){p.scanAt=this.now+BALANCE.scanCooldown;p.scanBodies.add(ob.info.id)}
        if(this.deduction){
          // Report a coarse grid cell, not a player position or unique identity.
          const cell=[Math.round(k.x/12)*12,k.y,Math.round(k.z/12)*12]
          p.pulses=[cell];p.pulsed=this.now+2800
          this.tell(p,'DNA indicates a broad area, not a verified identity.')
        }else {this.pulse(p, [k]);this.tell(p, 'DNA trace locked for 5 seconds.')}
      } else this.tell(p, 'No live trace. Aim at a body or approach a charge.')
    } else if (id === 'defib') {
      if (ob?.info && p.role === 'Hypnotist') this.revive(p, ob)
      else this.tell(p, 'Aim at a valid corpse to revive.')
    } else if (id === 'defuser') {
      if (device?.type === 'bomb') this.disarm(p, device)
      else this.tell(p, 'Approach an armed C4 charge.')
    } else if (id === 'binoculars') {
      if (ob?.info) this.identify(p, ob)
      else this.tell(p, 'Aim at a corpse to identify it remotely.')
    }
    else if (id === 'disguiser') {
      p.hidden = !p.hidden
      this.tell(p, p.hidden ? 'Identity masked.' : 'Identity visible.')
    } else if (id === 'poltergeist') {
      if (!ob?.rb) return this.tell(p, 'Aim at a movable physics prop.')
      ob.curse = this.now + 200
      this.tell(p, 'Prop haunted.')
    } else if (id === 'teleporter') {
      if (alt && p.ground) {
        p.mark = up(p)
        this.tell(p, 'Return point set.')
      } else if (p.mark && !p.warp) p.warp = this.now + 1100
      else this.tell(p, 'Right-click on solid ground to set an anchor.')
    } else if (id === 'c4_bomb' || id === 'health_station') {
      if (!p.ground) return this.tell(p, 'Stand on solid ground to deploy.')
      if (this.objects.length >= 64) return this.tell(p, 'Too many active devices.')
      this.objects.push({
        ...up(p, 0.03),
        id: ++this.wires,
        owner: p.id,
        type: id === 'c4_bomb' ? 'bomb' : 'station',
        end: this.now + (id==='health_station'&&this.balanced?45:p.fuse || 45) * 1000,
        budget: id==='health_station'&&this.balanced?80:Infinity,
        wire: randomInt(4),
        tripped: false,
      })
      this.useUp(p, id)
    } else if (id === 'sabotage') {
      if (device?.type === 'station') {
        device.tripped = true
        device.owner = p.id
      } else if (
        this.target(
          p,
          a.map.switches.filter((c) => c.type === 'test'),
        )
      )
        this.invert = true
      else return this.tell(p, 'Approach a tester or health station.')
      this.useUp(p, id)
      this.tell(p, 'Sabotage armed.')
    } else if (id === 'jihad' && !p.boom) {
      p.boom = this.now + 2000
      this.broadcast({ type: 'fx', effect: 'cry', pos: vec(p) })
    }
  }
  reload(p) {
    if (p.ride || p.inv[p.slot]==='sniper') return
    let id = p.inv[p.slot],
      cap = guns[id]?.[3]
    if (cap && !p.reload && p.ammo[id] < cap) {
      if(this.balanced && !(p.reserves?.[id]>0))return this.tell(p,'No reserve ammunition. Find another weapon.')
      p.queuedShot = null
      p.sprayAt = 0; p.sprayCount = 0
      p.reload = this.now + Math.round((firearms[id]?.reload ?? 1350) * (this.mod === 'Rapid Reloads' || this.event?.name === 'Quick reloads' ? 0.55 : 1))
      this.broadcast({type:'reloadSound',id:p.id,weapon:id,duration:p.reload-this.now,pos:vec(p)},q=>q!==p&&distance(q,p)<22)
    }
  }
  shoot(p, alt = false, extra = 0, shot = 0) {
    let id = p.inv[p.slot],
      g = guns[id]
    if (p.ride || p.fire > this.now || p.reload || !id || p.holstered || p.cuffedUntil > this.now) return
    if(this.balanced && ['golden_deagle','newton_launcher'].includes(id))return
    if(id==='sniper'&&!traitor(p.role))return
    if(p.social?.vent){p.social.vent=null;return}
    if(this.deduction&&g&&!this.ded.canFight(p))return
    if(this.deduction&&p.social?.sabotage)p.social.sabotage=null
    this.tactics.cancelRepair(p)
    if(p.social?.task)p.social.task=null
    if(p.social?.reset)p.social.reset=null
    if (p.relayChannel) {p.relayChannel=null;this.tell(p,'Relay repair interrupted.')}
    if (!g) {
      p.fire = this.now + 350
      return this.gadget(p, id, alt)
    }
    if (alt && id === 'tactical_knife' && this.phase === 'live' && !harmless(p)) {
      if(this.balanced)return this.tell(p,'Knife is melee only in balanced mode.')
      const hit = this.arena.aim(p, 14),
        v = hit?.obj?.p
      p.fire = this.now + 1000
      if (v?.alive) this.damage(v, p, 45, 'Tactical knife', false)
      this.useUp(p, id)
      this.broadcast({
        type: 'fx',
        effect: 'test',
        pos: vec(hit?.pos || move(eye(p), direction(p.yaw, p.pitch), 12)),
      })
      return
    }
    if (alt || this.phase !== 'live') return
    if (this.event?.name === 'Sidearms only' && firearms[id] && !isPistol(id))
      return this.tell(p, 'Sidearms only event.')
    if (p.cloakUntil > this.now) p.cloakUntil = 0
    let [name, dmg, delay, cap, count, , len] = g
    if (cap && !p.ammo[id]) {
      this.reload(p)
      return
    }
    if (cap) p.ammo[id]--
    // Preserve the automatic cadence when a tick lands slightly after its deadline.
    // Never stack overdue shots or borrow from a different weapon.
    const late =
      automaticGun(id) && p.lastFireWeapon === id && p.fire > 0 ? clamp(this.now - p.fire, 0, 49) : 0
    p.fire = this.now + delay - (this.now - p.fire < 50 ? late : 0)
    p.sprayCount = sprayIndex(id, p.lastFireWeapon, p.sprayAt, this.now, p.sprayCount)
    p.sprayAt = this.now
    p.lastFireWeapon = id
    p.shots++
    let a = this.arena,
      origin = eye(p),
      quiet = id === 'silenced_pistol' || !cap,
      hitAny = false,
      impacts = []
    if (!quiet) this.noise = { ...up(p), until: this.now + 3500 }
    if(this.deduction&&cap){this.ded.witnessShot(p,firearms[id]?.category||'sidearm',quiet);if(!quiet)this.ded.casing(p,id)}
    const killerAim=p.role==='Killer'?.84:1
    const spread = (spreadFor(id, p.moving, p.crouch, p.input.aim, !p.ground) + extra) * (this.mod === 'Steady Hands' ? 0.5 : this.balanced ? .92 : .75)*killerAim
    const spray = sprayFor(id, p.sprayCount)
    const jitter = () => (Math.random() - 0.5) * 2 * spread
    let headshot = false
    for (let j = 0; j < count; j++) {
      let d = direction(p.yaw + spray.yaw*killerAim + jitter(), clamp(p.pitch + spray.pitch*killerAim + jitter(), -1.53, 1.53)),
        hit = a.ray(origin, d, len, p)
      let obj = hit?.obj,
        v = obj?.p
      const drone=this.ded.hitSecurity(origin,d,hit?distance(origin,hit.pos):len,dmg,p)
      if(drone){impacts.push([vec(drone),null,false]);continue}
      if (!hit) {
        if (!quiet) impacts.push([vec(move(origin, d, len)), null, false])
        continue
      }
      impacts.push([vec(hit.pos), vec(hit.normal), !!v])
      if (obj?.key?.startsWith('glass') && !harmless(p)) {
        a.toggle(obj.key, true)
        this.broadcast({ type: 'fx', effect: 'glass', pos: vec(hit.pos) })
      }
      if (v?.alive && !harmless(p)) {
        hitAny = true
        if (id === 'newton_launcher') {
          v.boost = move(point(0, 5, 0), d, 23)
          v.vy = 6
          v.lastPush = { p, at: this.now }
          continue
        }
        if (id === 'golden_deagle' && good(v.role)) {
          this.damage(p, p, 2000, 'Golden Deagle · misjudgment', true)
          break
        }
        let head = hit.pos.y - v.y > (v.crouch ? 0.91 : 1.43)
        if (head && cap) headshot = true
        let critical =
          (id === 'tactical_knife' && Math.cos(p.yaw - v.yaw) > 0.38) ||
          (id === 'golden_deagle' && traitor(v.role))
        let amount=this.balanced?impactDamage(id,dmg,head&&!!cap,distance(origin,hit.pos),firearms[id]?.category||(id==='silenced_pistol'?'Pistol':'')):dmg*(head&&cap?1.85:1)
        if(this.deduction&&head&&cap&&id!=='sniper'&&firearms[id]?.category!=='Shotgun')amount*=1.28/(firearms[id]?.category==='Sniper'?1.65:1.75)
        this.damage(v,p,id==='sniper'?Math.max(1000,v.hp+1):critical?(this.balanced?75:2000):amount*(p.role==='Killer'?1.08:1),name,id==='sniper'||(critical&&!this.balanced))
        if (quiet) continue
        for (let w of this.living)
          if (
            w !== p &&
            w !== v &&
            (!this.balanced || publicBadge(v)) &&
            distance(w, p) < 24 &&
            a.sight(eye(w), origin) &&
            a.sight(eye(w), up(v, 1))
          )
            w.threats.set(p.id, this.now + 23000)
      } else if (obj?.rb && !harmless(p)) {
        if (obj.kind === 'explosive_barrel' && this.barrelHit(obj, p, dmg)) continue
        obj.rb.applyImpulse(move(point(0, 0, 0), d, id === 'newton_launcher' ? 150 : 7), true)
      }
    }
    if (hitAny) {
      p.hits++
      if (!p.bot) this.send(p, { type: 'hit', headshot })
    }
    this.broadcast(
      { type: 'shot', id: p.id, weapon: id, origin: vec(origin), impacts, quiet, shot },
      (q) => !quiet || distance(q, p) < 9 || q.id === p.id,
    )
  }
  botWants(p, l) {
    if(l.locked)return false
    if (expandedGear[l.item]?.kind === 'grenade')
      return equipmentAllowed(this.settings, l.item) && !p.inv.includes(l.item) && (!this.balanced||!p.inv.some(id=>expandedGear[id]?.kind==='grenade')) && (isTactical(l.item) || (!harmless(p) && !p.inv.some((id) => expandedGear[id]?.kind === 'grenade' && !isTactical(id))))
    if (!(firearms[l.item]||(this.deduction&&l.item==='silenced_pistol')) || p.inv.includes(l.item)) return false
    if(this.deduction&&(l.ammo??guns[l.item][3])+(l.reserve??0)<=0)return false
    const old = p.inv.find((id) => this.deduction?isRegularWeapon(id,firearms):firearms[id]&&isPistol(id)===isPistol(l.item))
    if(this.deduction&&old)return !(p.ammo[old]>0||p.reserves?.[old]>0)
    if (!old) return true
    // During pistols-only rounds, a stronger sidearm is worth replacing the starter.
    return (
      this.mod === mutations[3] && isPistol(l.item) && firearms[l.item].damage > firearms[old].damage
    )
  }
  bot(p) {
    const now = this.now,
      a = this.arena
    const electrical=this.tactics.blackoutUntil>now&&this.tactics.station
    // Innocent bots can discover and repair the public breaker station. They
    // still need physical proximity and sight, and use the same puzzle delays.
    if(electrical&&good(p.role)&&!this.ded.protected){
      if(p.tactical?.repair){
        const c=p.tactical.repair
        if(!this.tactics.nearPower(p))this.tactics.cancelRepair(p,false)
        else {p.input={};if(now>=c.ready){const i=[0,1,2,3,4].find(i=>(c.goal^c.value)&(1<<i));this.tactics.repair(p,c.nonce,i??-1)}return}
      }
      if(this.tactics.nearPower(p)){
        Object.assign(p,aiming(eye(p),up(electrical,.65)))
        if(this.tactics.interact(p)){p.input={};return}
      }
    }
    if (this.seq % 5 === Number(p.id.slice(1)) % 5 || !p.goal) {
      if (!(p.exitUntil > now) && (now > p.rethink || !p.goal || distance(p, p.goal) < 1.4)) {
        let loot = nearest(
          this.loot.filter((l) => this.botWants(p, l) && Math.abs(p.y - l.y) < 2.2),
          p,
        )
        let found = [...a.props.values()].find(
          (b) =>
            b.info &&
            !b.info.confirmed &&
            distance(p, b.rb.translation()) < 10 &&
            a.sight(eye(p), b.rb.translation(), true),
        )
        const nearby = a.map.imported
          ? a.map.patrol
              .filter((o) => Math.abs(o[1] - p.y) < 3 && Math.hypot(o[0] - p.x, o[2] - p.z) < 20)
              .sort((a, b) => Math.hypot(a[0] - p.x, a[2] - p.z) - Math.hypot(b[0] - p.x, b[2] - p.z))
              .slice(0, 24)
          : a.map.patrol
        let candidates = nearby
          .map(([x, y, z]) => point(x, y, z))
          .filter(
            (o) => Math.abs(o.y - p.y) < 2.5 && distance(o, p) > 3 && a.sight(eye(p), up(o, 1), true),
          )
        if (!a.map.imported && p.y < -2.3 && (!found || this.seq % 2 === 0)) {
          let sx = p.x < 0 ? -18 : 18
          if (Math.abs(p.x) < 11) p.goal = point(sx * 0.83, -4, -5.9)
          else if (Math.abs(p.x - sx) < 1.52 && p.z <= -3.74) {
            p.goal = point(sx, 0, 6)
            p.exitUntil = now + 3900
          } else p.goal = point(sx, -4, -5.65)
        } else if (electrical&&good(p.role)&&Math.random()<.75) p.goal=electrical
        else if (found) p.goal = found.rb.translation()
        else if(this.deduction&&this.phase==='live'&&!this.ded.protected&&!p.social.earnedTask&&this.ded.nodes.some(n=>n.type==='task')&&Math.random()<.25)p.goal=nearest(this.ded.nodes.filter(n=>n.type==='task'),p)
        else if(this.deduction&&this.phase==='live'&&p.social.tokens>=2&&this.ded.supplyStock().length&&Math.random()<.35)p.goal=this.ded.nodes.find(n=>n.type==='supply')||pick(candidates.length?candidates:[p])
        else if(this.balanced&&this.phase==='live'&&good(p.role)&&this.relayNeeded&&!this.relaySent&& (p.inv.some(id=>this.deduction?isRegularWeapon(id,firearms):firearms[id]&&!isPistol(id)) || !this.loot.some(l=>firearms[l.item]&&distance(p,l)<10)) &&Math.random()<.75){
          p.goal=nearest(this.relays.filter(q=>!q.done),p)||pick(candidates.length?candidates:[p])
        }
        else if (loot && distance(p, loot) < 12 && a.sight(eye(p), up(loot, 0.34), true)) p.goal = loot
        else if (this.noise?.until > now && Math.random() < 0.55) p.goal = this.noise
        else if (
          this.phase === 'live' &&
          (hostile(p.role) || p.activeRole) &&
          !harmless(p) &&
          Math.random() < 0.6
        )
          p.goal =
            nearest(
              this.living.filter(
                (q) => q !== p && (!electrical||distance(p,q)<=TACTICS.blackoutRange) && !(p.role==='Killer'&&q.role==='Jester') && (traitor(p.role) ? !apparent(q.role) : teamKey(q) !== teamKey(p)),
              ),
              p,
            ) || (a.map.imported ? point(...pick(a.map.patrol)) : point(0, 0, 10))
        else
          p.goal = candidates.length
            ? pick(candidates)
            : a.map.imported
              ? point(...pick(a.map.patrol))
              : point(0, p.y, 10)
        p.route = a.map.imported ? a.route(p, p.goal) : null
        p.rethink = now + 3000 + randomInt(3400)
      }
      const l = nearest(
        this.loot.filter((l) => this.botWants(p, l)),
        p,
      )
      if (
        l &&
        this.now > (p.nextLoot || 0) &&
        distance(p, l) < 1.9 &&
        a.sight(eye(p), up(l, 0.2), true)
      ) {
        this.take(p, l)
        p.nextLoot = this.now + 3000
      }
      const bodies = [...a.props.values()].filter(
        (o) => o.info && !o.info.confirmed && distance(o.rb.translation(), p) < 2.6,
      )
      for (let b of bodies) if (a.sight(eye(p), b.rb.translation(), true)) this.identify(p, b)
      let hit = a.aim(p, 2.2)?.obj
      if (
        hit?.key &&
        hit.key !== 'pit' &&
        hit.key !== 'hidden' &&
        !hit.key.startsWith('glass') &&
        this.trapEnd < now
      )
        if (!this.tactics.isLocked(hit.key)&&!(this.exp.locked.get(hit.key) > now)) a.toggle(hit.key, true)
      if (now > p.brain && this.phase === 'live' && (!this.deduction||this.ded.canFight(p))) {
        const bad = hostile(p.role) || !!p.activeRole
        let targets = this.living.filter(
          (q) =>
            q !== p && !(p.role==='Killer'&&q.role==='Jester') &&
            ((bad && (traitor(p.role) ? !apparent(q.role) : teamKey(q) !== teamKey(p))) ||
              p.threats.get(q.id) > now) &&
            distance(q, p) < (electrical?TACTICS.blackoutRange:38) &&
            !(p.blind?.end > now) &&
            !smokeObscures(this.objects, eye(p), eye(q)) &&
            a.sight(eye(p), up(q, q.crouch ? 0.8 : 1.1)),
        )
        let target = nearest(targets, p)
        if(this.deduction&&bad&&target&&!(p.threats.get(target.id)>now)&&this.end-now>45000){
          const others=this.living.filter(q=>q!==p&&q!==target&&!traitor(q.role)&&distance(q,p)<14&&a.sight(eye(q),eye(p),true))
          if(others.length)target=null
        }
        if (!target && bad && this.living.every((q) => apparent(q.role)))
          target = nearest(
            this.living.filter((q) => q !== p && !traitor(q.role) && (!electrical||distance(p,q)<=TACTICS.blackoutRange) && !(p.blind?.end > now) && !smokeObscures(this.objects, eye(p), eye(q)) && a.sight(eye(p), eye(q))),
            p,
          )
        if (target !== p.target) p.aimTime = now + 420 + randomInt(550)
        p.target = target
        if (target && p.cover > now && !(p.exitUntil > now)) {
          let hiding = candidatesForCover(p, target, a)
          if (hiding) p.goal = hiding
        }
      }
      if (p.prev && distance(p.prev, p) < 0.18 && p.input.f && !(p.exitUntil > now)) {
        p.stuck = now + 630
        p.side = Math.random() < 0.5 ? -1 : 1
        p.rethink = 0
      }
      p.prev = up(p)
    }
    let target = (this.tactics.blackoutUntil<=now||!p.target||distance(p,p.target)<=TACTICS.blackoutRange) && (!this.deduction||this.ded.canFight(p)) && p.target?.alive && !(p.blind?.end > now) && !smokeObscures(this.objects, eye(p), eye(p.target)) ? p.target : null
    const fight = target && now > p.cover && !(p.exitUntil > now),
      waypoint = p.route?.length ? p.route[0] : null
    if (waypoint && distance(waypoint, p) < 1.1) {
      p.route.shift()
    }
    const at = fight ? up(target, target.crouch ? 0.76 : 1.1) : up(p.route?.[0] || p.goal, 1.25)
    let look = aiming(eye(p), at)
    p.yaw = look.yaw
    p.pitch = clamp(look.pitch, -1.32, 1.32)
    p.input = {
      f: fight ? (distance(p, target) > 13 ? 1 : 0) : 1,
      s: fight ? Math.sin(now / 610 + Number(p.id.slice(1))) : p.stuck > now ? p.side : 0,
      jump: p.stuck > now && p.ground,
      crouch: !!(!fight && p.route?.[0]?.crouch) || (p.y < -2 && p.stuck > now),
    }
    if(this.deduction&&p.social.sabotage){p.input={};return}
    if(this.deduction&&p.social.task){const c=p.social.task;p.input={};if(now>=c.ready)this.ded.taskAnswer(p,c.nonce,c.stages[c.step].answer);return}
    if(this.deduction&&!fight&&!this.ded.protected&&this.seq%20===Number(p.id.slice(1))%20){
      const task=nearest(this.ded.nodes.filter(n=>n.type==='task'&&!p.social.taskDone.includes(n.id)),p)
      const supply=this.ded.nodes.find(n=>n.type==='supply')
      if(task&&distance(p,task)<1.9&&!p.social.earnedTask&&a.sight(eye(p),up(task,.65),true)){this.ded.openTask(p,task);p.input={};return}
      if(supply&&distance(p,supply)<2.2&&p.social.tokens>=2){const item=this.ded.supplyStock().find(o=>!p.inv.includes(o.item));if(item)this.ded.buySupply(p,item.id)}
    }
    if(this.deduction&&traitor(p.role)&&!fight&&this.seq%20===Number(p.id.slice(1))%20){
      const v=nearest(this.relays.filter(v=>v.done),p)
      if(v&&distance(p,v)<2.2){
        Object.assign(p,aiming(eye(p),up(v,.6)))
        if(this.ded.sabotage(p)){p.input={};return}
      }
    }
    if(this.balanced&&good(p.role)&&this.phase==='live'&&!fight&&this.relayNeeded&&!this.relaySent){
      const near=nearest(this.relays.filter(q=>!q.done),p)
      if(near&&distance(p,near)<2.0&&this.beginRelay(p,near)){p.input={};return}
      if(p.relayChannel){p.input={};return}
    }
    if (fight && now >= p.aimTime && !harmless(p)) {
      if (this.exp.botTactical(p, target)) { p.aimTime = now + 900; return }
      let id = p.inv[p.slot]
      if (this.event?.name === 'Sidearms only' && !isPistol(id)) {
        const slot = p.inv.findIndex(isPistol)
        if (slot >= 0) this.equip(p, slot)
        id = p.inv[p.slot]
      }
      if (!guns[id] || !guns[id][3] || p.slot < 2) {
        const slot = p.inv.findIndex((id) => this.deduction?isRegularWeapon(id,firearms):firearms[id]&&!isPistol(id))
        this.equip(p, slot >= 0 ? slot : this.deduction?1:2)
        id = p.inv[p.slot]
      }
      if(this.balanced&&!p.ammo[id]&&!(p.reserves?.[id]>0)){
        const slot=p.inv.findIndex(i=>guns[i]?.[3]&&(p.ammo[i]>0||p.reserves?.[i]>0))
        if(slot>=0)this.equip(p,slot)
      }
      this.shoot(p, false, 0.035 + Math.random() * 0.045)
      p.aimTime =
        now + Math.max(guns[id]?.[2] || 220, firearms[id]?.automatic ? 130 : 230) + randomInt(210)
    }
  }
  control(p, m) {
    if (m.type === 'config' && p.id === this.host) return this.configure(m.settings)
    if (m.type === 'start' && p.id === this.host) return this.start()
    if (m.type === 'lobby' && p.id === this.host && this.phase !== 'lobby') return this.lobby()
    if (m.type === 'voice') {
      p.voice =
        m.mode === 'radio' && p.alive && traitor(p.role) && this.event?.name !== 'Silent radios'
          ? 'radio'
          : m.mode === 'talk'
            ? 'talk'
            : ''
      p.voiceTime = this.now
      return
    }
    if (m.type === 'say' && this.now - (p.lastSay || 0) > 650) {
      let text = String(m.text || '')
        .trim()
        .replace(/[<>\x00-\x1f]/g, '')
        .slice(0, 120)
      if (text) {
        p.words = text
        p.lastSay = this.now
        this.broadcast(
          { type: 'chat', name: p.name, text },
          (q) => p.alive || !q.alive || this.phase !== 'live',
        )
      }
      return
    }
    if (!['prep', 'live'].includes(this.phase)) return
    if (m.type === 'input') {
      p.yaw = clamp(m.yaw, -1e5, 1e5)
      p.pitch = clamp(m.pitch, -1.54, 1.54)
      p.lastSeen = this.now
      if (Number.isSafeInteger(m.inputId) && m.inputId > 0) p.inputId = m.inputId
      if (m.jump && !p.input.jump && (p.alive || p.possess)) p.jumpBuffer = 3
      p.input = {
        aim: !!m.aim && !p.holstered && zoomable(p.inv[p.slot]),
        f: clamp(m.f, -1, 1),
        s: clamp(m.s, -1, 1),
        lean: clamp(m.lean, -1, 1),
        jump: !!m.jump,
        fast: !!m.fast,
        crouch: !!m.crouch,
        walk: !!m.walk,
        rotate: !!m.rotate,
      }
      return
    }
    if(m.type==='tactic'){
      if(m.action==='blackout')return this.tactics.blackout(p)
      if(m.action==='shape'&&typeof m.target==='string')return this.tactics.shapeshift(p,m.target)
      if(m.action==='unshape')return this.tactics.cancelShape(p)
      if(m.action==='door'&&Number.isSafeInteger(m.id))return this.tactics.door(p,m.id,m.command)
    }
    if(m.type==='powerSwitch'&&Number.isSafeInteger(m.nonce)&&Number.isInteger(m.index))return this.tactics.repair(p,m.nonce,m.index)
    if(m.type==='powerCancel')return this.tactics.cancelRepair(p,false)
    if(this.deduction&&m.type==='taskAnswer'&&Number.isSafeInteger(m.nonce)&&Number.isInteger(m.answer))return this.ded.taskAnswer(p,m.nonce,m.answer)
    if(this.deduction&&m.type==='supplyBuy'&&Number.isSafeInteger(m.id))return this.ded.buySupply(p,m.id)
    if(this.deduction&&m.type==='publish')return this.ded.publish(p,m.id)
    if(this.deduction&&m.type==='review'&&typeof m.target==='string')return this.ded.call(p,m.target,m.reason)
    if(this.deduction&&m.type==='reviewVote')return this.ded.vote(p,m.yes)
    if(this.deduction&&m.type==='interfere')return this.ded.sabotage(p)
    if (m.type === 'ability' && this.phase === 'live' && this.now >= (p.nextAbilityMessage || 0)) {
      p.nextAbilityMessage = this.now + 300
      return this.exp.ability(p, typeof m.guess === 'string' ? m.guess.slice(0, 32) : undefined)
    }
    if (m.type === 'vote' && this.phase === 'live') return this.exp.voteAs(p, m.yes)
    if (m.type === 'share' && !this.balanced && this.phase === 'live' && this.now >= (p.action || 0)) {
      p.action = this.now + 600
      return this.exp.transfer(p)
    }
    if (!p.alive) {
      if (m.type === 'possess' && this.now > (p.lastGhost || 0) + 250) {
        p.lastGhost = this.now
        if (p.possess) this.arena.unhaunt(p)
        else {
          let o = this.arena.props.get(m.id)
          if (o && !o.ghost && !o.owner && !o.info) {
            p.possess = o.id
            o.ghost = p.id
          }
        }
      }
      return
    }
    if (m.type === 'holster') {
      p.holstered = !p.holstered
      if (p.holstered) this.clearShell(p)
      this.arena.release(p)
      p.reload = 0
      p.queuedShot = null
      return
    }
    if (m.type === 'slot' && Number.isInteger(m.slot)) this.equip(p, m.slot)
    if (m.type === 'flash' && this.now > (p.lastFlash || 0) + 180) {
      p.flash = !p.flash
      p.lastFlash = this.now
    }
    if (m.type === 'fire') {
      if(this.deduction&&guns[p.inv[p.slot]]&&!this.ded.canFight(p))return
      if (p.ride) return
      const id = p.inv[p.slot],
        shot = Number.isSafeInteger(m.shot) ? m.shot : 0
      // A single early click can wait for the end of the cooldown. Never shorten it.
      if (
        this.phase === 'live' &&
        !m.alt &&
        guns[id] &&
        !p.reload &&
        p.fire > this.now &&
        p.fire - this.now <= 75
      ) {
        p.queuedShot ??= { id, shot, expires: p.fire + 100 }
      } else if (!p.queuedShot) this.shoot(p, !!m.alt, 0, shot)
    }
    if (m.type === 'reload') this.reload(p)
    if (m.type === 'use' && this.now >= p.action) {
      p.action = this.now + 320
      this.interact(p)
    }
    if (m.type === 'taunt' && this.now < p.taunt) p.emoting = this.now + 2200
    if (m.type === 'call' && Number.isInteger(m.n) && calls[m.n] && this.now - p.lastCall >= 1400) {
      let q = this.arena.aim(p, 65)?.obj?.p
      p.words = calls[m.n].replace('@', q && !q.hidden ? q.name : 'someone')
      p.lastCall = this.now
      this.broadcast({ type: 'chat', name: p.name, text: p.words, radio: true })
    }
    if (this.phase !== 'live') return
    if (m.type === 'buy' && typeof m.item === 'string') this.buy(p, m.item, m.timer)
    if (m.type === 'wire') this.cut(p, m.id, m.wire)
  }
  step(now) {
    this.now = now
    this.seq++
    for (let p of this.humans) if (now - p.voiceTime > 1800) p.voice = ''
    if (this.phase === 'lobby') return
    if (this.phase === 'post') {
      if (now >= this.end) this.lobby()
      return
    }
    if (this.phase === 'prep' && now >= this.end) this.reveal()
    this.ded.tick()
    this.tactics.tick()
    let a = this.arena
    if (this.trapEnd && this.trapEnd <= now) {
      this.trapEnd = 0
      if (a.map.imported) {
        /* gas expires automatically */
      } else if (this.settings.map === 1) {
        a.toggle('blast-5.5', true)
        a.toggle('blast5.5', true)
      } else a.toggle('pit', false)
    }
    if (this.tested && now > this.tested.until) this.tested = null
    for (let p of this.all) {
      if (this.phase === 'post') return
      if (!p.bot && now - p.lastSeen > 400) p.input = {}
      if (!p.alive) {
        if (p.possess) a.haunt(p)
        continue
      }
      if (p.reload && p.reload <= now) {
        let id = p.inv[p.slot]
        if(this.balanced){
          const need=Math.max(0,(guns[id]?.[3]||0)-(p.ammo[id]||0))
          const amount=Math.min(need,p.reserves?.[id]||0)
          p.reserves??={};p.reserves[id]=(p.reserves[id]||0)-amount;p.ammo[id]=(p.ammo[id]||0)+amount
        }else p.ammo[id]=guns[id]?.[3]||0
        p.reload = 0
      }
      if (p.queuedShot && now >= p.fire) {
        const pending = p.queuedShot
        p.queuedShot = null
        if (now <= pending.expires && pending.id === p.inv[p.slot]) this.shoot(p, false, 0, pending.shot)
      }
      if (p.bot) this.bot(p)
      this.ded.tickVent(p)
      this.exp.beforeMove(p)
      if (p.warp && now >= p.warp) {
        p.warp = 0
        p.rb.setTranslation(up(p.mark, p.crouch ? 0.61 : 0.89), true)
        Object.assign(p, p.mark)
        p.vx = p.vy = p.vz = 0
        p.jumpBuffer = p.grace = 0
      }
      if (p.propShell && (p.holstered || p.inv[p.slot] !== 'prop_disguise')) this.clearShell(p)
      const originalInput = p.input
      const vehicle = p.ride && this.vehicles.find(o => o.id === p.ride && o.driver === p.id)
      if (vehicle) {
        vehicle.dir -= (originalInput.s || 0) * 0.085
        p.input = { ...originalInput, drive: vehicle.item === 'buggy' ? 9 : 7, driveYaw: vehicle.dir, s: 0, aim: false, crouch: false, fast: false, jump: false, lean: 0 }
        p.jumpBuffer = 0
      } else if (p.ride) p.ride = 0
      let fall = a.walk(p)
      if (vehicle) {
        p.input = originalInput
        Object.assign(vehicle, { x: p.x, y: p.y, z: p.z })
      }
      if (fall > 0) this.damage(p, now - p.lastPush?.at < 4000 ? p.lastPush.p : null, fall, 'Impact')
      if (!p.alive) continue
      this.tickRelay(p)
      if (
        this.trapEnd &&
        this.settings.map === 1 &&
        p.y >= -0.15 &&
        p.y < 4 &&
        Math.abs(p.x) < 5.5 &&
        Math.abs(p.z) < 5.5
      )
        if(!this.balanced||this.seq%4===0)this.damage(p, this.trapper, 1, 'Reactor gas')
      if (
        this.trapEnd &&
        !a.map.imported &&
        this.settings.map !== 1 &&
        p.y < -2.5 &&
        Math.abs(p.x) < 2.5 &&
        Math.abs(p.z) < (this.settings.map ? 4 : 2.5)
      )
        if(!this.balanced||this.seq%10===0)this.damage(p, this.trapper, this.balanced?10:150, 'Pit trap')
      if (
        a.map.imported &&
        this.trapEnd &&
        Math.hypot(p.x - a.map.gas.x, p.z - a.map.gas.z) < a.map.gas.radius &&
        Math.abs(p.y - a.map.gas.y) < 2.5
      )
        if(!this.balanced||this.seq%4===0)this.damage(p, this.trapper, 1, 'Gas trap')
      if (p.y < (a.map.imported ? a.map.bounds[0][1] - 6 : -10)) {
        if(p.role==='Jester'||(this.deduction&&this.ded.protected)){
          const spawn=point(...a.map.spawns[Number(p.id.slice(1))%a.map.spawns.length]);a.removePlayer(p);a.spawn(p,up(spawn,.06));p.relayChannel=null;p.social.sabotage=null
          this.tell(p,'Returned to a safe spawn during ceasefire.')
        }else this.damage(p,null,500,'Fall')
      }
      if (p.boom && now >= p.boom) {
        p.boom = 0
        this.explode(p, p, 14, 'Jihad bomb')
        if (p.alive) this.damage(p, p, 500, 'Jihad bomb', true)
      }
      if (p.inv.includes('radar') && now >= p.radar) {
        this.pulse(p, [
          ...this.living.filter((q) => q !== p),
          ...this.objects.filter((o) => o.type === 'decoy'),
        ])
        p.radar = now + 30000
      }
    }
    this.exp.tick()
    if (this.phase === 'post') return
    for (let b of [...this.objects]) {
      if(b.type==='bomb'&&this.deduction&&this.ded.protected){b.end+=50;continue}
      if (b.type === 'bomb' && now >= b.end) {
        this.explode(b, this.players.get(b.owner), this.balanced?8:15, 'C4 charge')
        this.objects.splice(this.objects.indexOf(b), 1)
      }
      if (b.type === 'station' && this.seq % 10 === 0) {
        let near = this.living.filter((p) => distance(p, b) < 3.25 && a.sight(up(b, 0.35), eye(p), true))
        if (b.tripped && near.some((p) => good(p.role))) {
          this.explode(b, this.players.get(b.owner), 9, 'Sabotage')
          this.objects.splice(this.objects.indexOf(b), 1)
        } else if (this.mod !== mutations[1]) {
          if(this.balanced&&(b.end<=now||b.budget<=0)){this.objects.splice(this.objects.indexOf(b),1);continue}
          for(let p of near){
            const gain=Math.min(this.balanced?2:4,Math.max(0,(p.maxHp||100)-p.hp),b.budget??Infinity)
            p.hp+=gain
            if(this.balanced)b.budget-=gain
          }
        }
      }
    }
    a.step(now)
    this.checkWin()
  }
  frame() {
    const frame = {
      type: 'state',
      event: this.event || null,
      seq: this.seq,
      code: this.code,
      host: this.host,
      settings: this.settings,
      phase: this.phase,
      now: this.now,
      round: this.round,
      end: this.end,
      mod: this.mod,
      ...(this.arena
        ? {
            props: this.arena.snapshot(),
            panels: { ...this.arena.open },
            loot: this.loot.filter(l=>!l.locked),
            devices: [...this.objects, ...this.vehicles, ...(this.relays||[]), ...this.ded.devices(), ...this.tactics.devices()].map(({ x, y, z, type, id, end, item, dir, driver, done }) => ({
              x,
              y,
              z,
              type: type === 'death_station' ? 'station' : type,
              id,
              end,
              ...(item ? { item } : {}),
              ...(dir !== undefined ? { dir } : {}),
              ...(driver ? { driver } : {}),
              ...(type==='relay'?{done:!!done,blockedUntil:this.relays.find(v=>v.id===id)?.blockedUntil||0}:{}),
            })),
            deduction: this.ded.publicState(),
            tactics: this.tactics.publicState(),
            objective: this.relayNeeded ? {done:this.relayCount(),need:this.relayNeeded,sent:this.relaySent}:null,
            trap: this.trapEnd,
            tested: this.tested,
            result: this.result,
          }
        : {}),
    }
    const shared = new Map()
    for (const q of this.players.values()) {
      const unit = { ...publicInfo(q), karma: q.karma }
      if (this.arena && q.alive)
        Object.assign(unit, {
          pos: vec(q),
          yaw: +q.yaw.toFixed(4),
          pitch: +q.pitch.toFixed(4),
          c: q.crouch,
          silent:!!q.silent,
          appearance:this.tactics.appearance(q),
          lean: q.lean,
          speed: q.moving,
          airborne: !q.ground,
          held: q.holstered ? 'holstered' : q.inv[q.slot],
          flash: q.flash,
          hidden: q.hidden || q.cloakUntil > this.now,
          cloaked: q.cloakUntil > this.now,
          shell: q.propShell || false,
          ride: q.ride || 0,
          emote: q.emoting > this.now ? q.emote : -1,
        })
      shared.set(q.id, unit)
    }
    const all = this.all
    const humans = all.filter((q) => !q.bot)
    const silent = this.event?.name === 'Silent radios'
    const glitches = this.settings.expanded ? all.filter((q) => q.alive && q.role === 'Glitch') : []
    const blocked = new Set(
      all.filter((q) => silent || glitches.some((g) => distance(g, q) < 7)).map((q) => q.id),
    )
    frameUnits.set(frame, { shared, all, humans, blocked })
    return frame
  }
  snapshot(p, base = this.frame()) {
    const active = !!this.arena,
      post = this.phase === 'post',
      radio = traitor(p.role) && p.alive
    const { shared, all, humans, blocked } = frameUnits.get(base)
    const radioBlocked = (q) => blocked.has(q.id)

    const roster = all.map((q) => {
      let publicRole =
        post || q === p || q.confirmed || ((radio||p.role==='Killer')&&q.role==='Jester') || (!p.alive && active)
          ? q.role
          : publicBadge(q) ||
              this.event?.name === 'Public badges' ||
              this.event?.name === 'Everyone investigated'
            ? this.event?.name === 'Everyone investigated'
              ? q.role
              : detective(q.role)
                ? q.role
                : 'Detective'
            : ''
      let state = q.alive ? 'Alive' : q.confirmed || !p.alive || post ? 'Confirmed dead' : 'MIA'
      let ally =
        ((radio && apparent(q.role)) ||
          (p.role!=='Killer'&&q.role!=='Killer'&&['monster', 'hive'].includes(faction(p.role)) && faction(p.role) === faction(q.role))) &&
        q !== p
      let voice =
        (this.phase === 'lobby' || post || q.alive === p.alive) &&
        (q.voice !== 'radio' || (radio && !radioBlocked(q) && !radioBlocked(p)))
          ? q.voice
          : ''
      let unit = { ...shared.get(q.id), voice, role: publicRole, state, ally }
      if (q.cloakUntil > this.now && p.alive && q !== p && !ally) delete unit.pos
      return unit
    })
    const me = active
      ? {
          id: p.id,
          role: p.role,
          alive: p.alive,
          hp: p.hp,
          maxHp: p.maxHp || 100,
          holstered: !!p.holstered,
          ride: p.ride || 0,
          spray: p.sprayCount || 0,
          ability: this.exp.state(p),
          inv: p.inv.slice(),
          motion: [
            p.ack,
            Math.round(p.vx * 100) / 100,
            Math.round(p.vz * 100) / 100,
            Math.round(p.vy * 100) / 100,
            +p.ground,
            +p.winded,
          ],
          slot: p.slot,
          ammo: p.ammo[p.inv[p.slot]],
          reserve: p.inv[p.slot]==='sniper'?0:this.balanced ? (p.reserves?.[p.inv[p.slot]]||0) : null,
          repair: p.relayChannel?.end||0,
          purchased: [...(p.purchased||[]), ...(this.awpPurchased&&traitor(p.role)?['sniper']:[]),...(this.deduction&&this.c4Purchased&&traitor(p.role)?['c4_bomb']:[])],
          social: this.ded.privateState(p),
          tactics:this.tactics.privateState(p),
          reload: p.reload,
          stamina: Math.round(p.stamina),
          ect: Math.round(p.ect),
          possess: p.possess,
          credits: p.credits,
          holding: p.holding,
          hidden: p.hidden,
          warp: p.warp,
          boom: p.boom,
          taunt: p.taunt,
          pulses: p.pulsed > this.now ? p.pulses : [],
          radio:
            radio && !radioBlocked(p)
              ? humans
                  .filter((q) => q !== p && traitor(q.role) && q.alive && !radioBlocked(q))
                  .map((q) => q.id)
              : [],
        }
      : { id: p.id }
    return { ...base, roster, me }
  }
}
function candidatesForCover(p, target, a) {
  let options = []
  for (let o of a.props.values()) {
    let pos = o.rb.translation()
    if (o.info || distance(pos, p) > 6) continue
    let pt = move(pos, direction(aiming(target, pos).yaw), 1.2)
    pt.y = p.y
    if (a.sight(eye(p), up(pt, 1.3))) options.push(pt)
  }
  return nearest(options, p)
}
