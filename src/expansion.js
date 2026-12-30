import { randomInt } from 'node:crypto'
import { tacticalGrenades as TG, tacticalIds, isTactical } from '../public/grenades.js'
import {
  expandedRoles as R,
  expandedGear as G,
  roleNames,
  equipmentAllowed,
  faction,
  detective,
  publicBadge,
  harmless,
  hostile,
  teamKey,
  randomEvents,
} from '../public/expansion.js'
import {
  clamp,
  distance,
  up,
  move,
  direction,
  guns,
  label,
  good,
  traitor,
  mutations,
  shopFor,
} from '../public/rules.js'
import { point, eye, vec, aiming } from './world.js'
const choose = (a) => (a.length ? a[randomInt(a.length)] : null)
const nearest = (arr, p) =>
  arr.reduce((best, q) => (!best || distance(q, p) < distance(best, p) ? q : best), null)
const norm = (a, b) => {
  const d = distance(a, b) || 1
  return point((b.x - a.x) / d, (b.y - a.y) / d, (b.z - a.z) / d)
}
const same = (a, b) => !!a && !!b && teamKey(a) === teamKey(b) && !['neutral', ''].includes(teamKey(a))
export function augmentRoles(roll, settings) {
  if (!settings.expanded || !settings.special || roll.size < 5) return roll
  const used = new Set()
  const weight = (r) => Math.max(0, Math.min(100, settings.roleWeights?.[r] ?? (R[r] ? 60 : 100)))
  function select(team, base, force = false) {
    const pool = [
      ...(base ? [base] : []),
      ...roleNames.filter(
        (r) => R[r].team === team && !used.has(r) && !['Good Twin', 'Evil Twin'].includes(r),
      ),
    ].filter((r) => weight(r) > 0)
    if (!pool.length) return base || null
    let i = randomInt(pool.reduce((n, r) => n + Math.round(weight(r)), 0) || 1)
    for (const r of pool) {
      i -= Math.round(weight(r))
      if (i < 0) {
        if (R[r]) used.add(r)
        return r
      }
    }
    return base || null
  }
  for (const [id, r] of roll) {
    if (r === 'Traitor' || r === 'Hypnotist') roll.set(id, select('traitor', r) || 'Traitor')
    else if (r === 'Detective') roll.set(id, select('detective', r) || 'Detective')
    else if (r === 'Jester') roll.set(id, select('neutral', 'Jester') || 'Jester')
    else if (r === 'Glitch' || r === 'Innocent') roll.set(id, select('good', r) || 'Innocent')
  }
  // At most two extra hostile/neutral factions, and always preserve a friendly and traitor side.
  if (roll.size >= 7) {
    const slots = [...roll].filter(([, r]) => good(r) && !detective(r))
    const count = roll.size >= 12 ? 2 : 1
    for (let k = 0; k < count && slots.length > 1; k++) {
      const [id] = slots.splice(randomInt(slots.length), 1)[0]
      const team = choose(['solo', 'monster', 'hive', 'neutral'])
      const next = select(team, null)
      if (next) roll.set(id, next)
    }
  }
  if (
    roll.size >= 6 &&
    weight('Good Twin') &&
    weight('Evil Twin') &&
    randomInt(100) < Math.min(weight('Good Twin'), weight('Evil Twin')) / 5
  ) {
    const a = choose([...roll].filter(([, r]) => good(r) && !detective(r))),
      b = choose([...roll].filter(([, r]) => traitor(r)))
    if (a && b) {
      roll.set(a[0], 'Good Twin')
      roll.set(b[0], 'Evil Twin')
    }
  }
  return roll
}
export class Expansion {
  constructor(room) {
    this.r = room
    this.reset()
  }
  reset() {
    this.event = null
    this.vote = null
    this.locked = new Map()
    this.links = new Map()
    this.deferred = []
    this.epoch = 0
    this.inDamage = false
  }
  resetPlayer(p) {
    Object.assign(p, {
      abilityAt: 0,
      activeRole: '',
      fakeBadge: false,
      cloakUntil: 0,
      propShell: false,
      shieldUntil: 0,
      poisonUntil: 0,
      poisonBy: null,
      stunUntil: 0,
      cuffedUntil: 0,
      slowUntil: 0,
      boostUntil: 0,
      reflectUntil: 0,
      powerUntil: 0,
      roleData: {},
      maxHp: 100,
      portalAt: 0,
      gearReady: {},
      blind: null,
      nextTactical: this.r.now + 12000 + randomInt(11000),
      converted: false,
    })
  }
  init(p) {
    this.resetPlayer(p)
    const r = this.r,
      meta = R[p.role]
    if (!meta) return
    p.maxHp = meta.health || 100
    if (r.mod !== mutations[1]) p.hp = p.maxHp
    if (meta.credits) p.credits = meta.credits * (r.mod === mutations[4] ? 2 : 1)
    if (detective(p.role)) r.give(p, 'scanner')
    for (const id of meta.start || []) r.give(p, id)
    if (['Assassin', 'Hitman'].includes(p.role)) this.contract(p)
    if (['Revenger', 'Bodyguard'].includes(p.role)) {
      p.roleData.bond =
        choose(r.living.filter((q) => q !== p && good(q.role)))?.id ||
        choose(r.living.filter((q) => q !== p))?.id
    }
    if (['Drunk', 'Defector'].includes(p.role))
      p.roleData.changeAt = r.now + (p.role === 'Drunk' ? 42000 : 25000)
    if (p.role === 'Taskmaster') {
      p.roleData.tasks = []
      const spots = r.arena.map.patrol
      for (const a of [...spots].sort(() => Math.random() - 0.5)) {
        const at = point(...a)
        if (p.roleData.tasks.every((q) => distance(q, at) > 5)) p.roleData.tasks.push(at)
        if (p.roleData.tasks.length >= 3) break
      }
      p.roleData.task = 0
    }
    if (p.role === 'Pharaoh') p.roleData.shrinePlaced = false
  }
  linkTwins() {
    const { r } = this
    const a = r.living.find((p) => p.role === 'Good Twin'),
      b = r.living.find((p) => p.role === 'Evil Twin')
    if (a && b) {
      a.roleData.twin = b.id
      b.roleData.twin = a.id
    }
  }
  contract(p) {
    const q = choose(this.r.living.filter((q) => q !== p && !same(p, q) && good(q.role)))
    p.roleData.contract = q?.id
  }
  name(id) {
    return this.r.players.get(id)?.name || '—'
  }
  say(p, msg) {
    this.r.tell(p, msg)
    return false
  }
  roleChange(p, role) {
    const hp = p.hp
    const twin = this.r.players.get(p.roleData?.twin)
    if (twin?.roleData) twin.roleData.twin = null
    p.role = role
    p.voice = ''
    p.hidden = false
    this.init(p)
    p.hp = Math.min(p.maxHp, Math.max(1, hp))
    if (role === 'Hypnotist') this.r.give(p, 'defib')
    if (detective(role)) this.r.give(p, 'scanner')
    if (traitor(role) || detective(role)) p.credits = Math.max(p.credits, 1)
    this.r.tell(p, 'New assignment: ' + role)
  }
  revive(q, body, role, health = 65, active = '') {
    const r = this.r
    if (!q || q.alive || !body?.info || body.info.fake || !r.arena.props.has(body.id)) return false
    const pos = body.rb.translation()
    const floor = r.arena.ray(up(pos, 0.8), point(0, -1, 0), 3, null, (c) => {
      const ob = r.arena.entities.get(c.handle)
      return !ob || ob.kind === 'wall'
    })
    const at = floor && floor.normal.y > 0.45 ? up(floor.pos, 0.08) : point(...r.arena.map.spawns[0])
    r.arena.unhaunt(q)
    r.arena.removeProp(body)
    r.arena.spawn(q, at)
    Object.assign(q, {
      alive: true,
      confirmed: false,
      role,
      voice: '',
      input: {},
      slot: Math.min(2, q.inv.length - 1),
      hidden: false,
      threats: new Map(),
      target: null,
      brain: r.now + 2000,
      fire: r.now + 400,
      reload: 0,
    })
    this.init(q)
    q.activeRole = active
    q.hp = r.mod === mutations[1] ? 1 : Math.min(q.maxHp, health)
    r.tell(q, 'Returned to the round: ' + role)
    return true
  }
  bodyOf(p) {
    return [...this.r.arena.props.values()].find((o) => o.info?.id === p.id && !o.info.fake)
  }
  winPersonal(p, why) {
    this.r.finish(p.role, p.name + ' · ' + why)
    return true
  }
  bodyTarget(p, len = 4) {
    return this.r.arena.aim(p, len)?.obj?.info ? this.r.arena.aim(p, len).obj : null
  }
  playerTarget(p, len = 25) {
    const q = this.r.arena.aim(p, len)?.obj?.p
    return q?.alive && q !== p ? q : null
  }
  near(p, radius, fn = () => true) {
    return this.r.living.filter(
      (q) => q !== p && distance(q, p) < radius && fn(q) && this.r.arena.sight(eye(p), eye(q), true),
    )
  }
  fx(effect, p) {
    this.r.broadcast({ type: 'fx', effect, pos: vec(p) })
  }
  heal(p, n) {
    if (p.alive && this.r.mod !== mutations[1]) p.hp = Math.min(p.maxHp || 100, p.hp + n)
  }
  strip(p, id) {
    if (!p.inv.includes(id)) return
    this.r.useUp(p, id)
  }
  aimBody(p) {
    const b = this.bodyTarget(p)
    if (!b || b.info.fake) return null
    return b
  }
  cure(q) {
    q.poisonUntil = q.stunUntil = q.cuffedUntil = q.slowUntil = 0
    q.roleData.infection = null
  }
  ability(p, guess) {
    const r = this.r,
      meta = R[p.role],
      name = p.role
    if (r.phase !== 'live' || !meta?.ability || r.now < p.abilityAt || (!p.alive && name !== 'Phantom'))
      return false
    const q = this.playerTarget(p, 35),
      b = this.aimBody(p),
      data = p.roleData
    const requirePlayer = () => this.say(p, 'Aim at a nearby operative first.')
    const requireBody = () => this.say(p, 'Aim at a fallen operative first.')
    let success = false
    switch (name) {
      case 'Doctor':
        if (!q || distance(q, p) > 6) return requirePlayer()
        this.heal(q, 32)
        this.cure(q)
        success = true
        break
      case 'Paramedic':
        if (!p.inv.includes('medical_defib')) return this.say(p, 'No medical charge left.')
        success = this.gadget(p, 'medical_defib')
        break
      case 'Phantom': {
        const k = r.players.get(data.killer)
        if (!k?.alive) return false
        data.haunt = (data.haunt || 0) + 1
        const mode = data.haunt % 3
        if (mode === 1) {
          k.boost = point(0, 8, 0)
          k.stunUntil = r.now + 1700
        } else if (mode === 2) {
          const id = k.inv[k.slot]
          if (
            guns[id]?.[3] &&
            id !== 'pistol' &&
            !['silenced_pistol', 'golden_deagle', 'newton_launcher'].includes(id)
          ) {
            r.loot.push({ ...up(k, 0.05), id: r.nextLoot++, item: id, ammo: k.ammo[id] || 0 })
            r.useUp(k, id)
            delete k.ammo[id]
          } else k.stunUntil = r.now + 2400
        } else {
          if (k.inv[k.slot] && guns[k.inv[k.slot]]) r.shoot(k)
          else k.stunUntil = r.now + 1700
        }

        r.tell(k, 'A ghost disturbs your movement.')
        success = true
        break
      }
      case 'Revenger':
      case 'Bodyguard': {
        const ally = r.players.get(data.bond),
          killer = r.players.get(data.nemesis)
        if (name === 'Bodyguard') {
          if (!ally?.alive) return this.say(p, 'Your client has fallen.')
          ally.shieldUntil = r.now + 4800
          success = true
        } else {
          const target = killer?.alive ? killer : ally
          if (!target?.alive) return false
          r.pulse(p, [target])
          success = true
        }
        break
      }
      case 'Spy':
        if (!b || b.info.spyTaken) return requireBody()
        b.info.spyTaken = true
        p.credits++
        success = true
        break
      case 'Marshal':
        if (!q || distance(q, p) > 9) return requirePlayer()
        if (detective(q.role) || q === p) return false
        this.roleChange(q, traitor(q.role) ? 'Impersonator' : good(q.role) ? 'Deputy' : 'Detectoclown')
        success = true
        break
      case 'Medium':
        r.pulse(
          p,
          [...r.arena.props.values()]
            .filter((x) => x.info && !x.info.fake)
            .map((x) => x.rb.translation()),
        )
        success = true
        break
      case 'Paladin':
      case 'Guardian':
      case 'Occultist': {
        if (name === 'Occultist') {
          success = !!this.place(p, 'ward', 16000)
        } else {
          if (!q || distance(q, p) > 10) return requirePlayer()
          q.shieldUntil = r.now + 4500
          this.heal(q, 10)
          success = true
        }
        break
      }
      case 'Quartermaster':
        success = !!this.place(p, 'supply', 45000)
        break
      case 'Randoman':
        success = this.randomEvent(p)
        break
      case 'Tracker':
        r.pulse(
          p,
          r.living.filter((q) => q !== p && q.moving > 0.5).map((q) => q.roleData.lastTrail || q),
        )
        success = true
        break
      case 'Assassin':
      case 'Hitman':
        if (!r.players.get(data.contract)?.alive) this.contract(p)
        if (!data.contract) return false
        r.pulse(p, [r.players.get(data.contract)])
        success = true
        break
      case 'Informant':
      case 'Clairvoyant':
        if (!q) return requirePlayer()
        if(r.balanced && name==='Informant' && (data.scans||0)>=2)return this.say(p,'Both intel scans expended.')
        if(r.balanced && name==='Informant')data.scans=(data.scans||0)+1
        r.tell(p, q.name + ' · ' + (name === 'Informant' ? q.role : faction(q.role)))
        r.pulse(p, [q])
        success = true
        break
      case 'Loot Goblin':
      case 'Independent Goblin':
        p.boost = move(point(0, 1.5, 0), direction(p.yaw), 9)
        success = true
        break
      case 'Quack':
        success = !!this.place(p, 'death_station', 45000)
        break
      case 'Summoner':
        success = !!this.place(p, 'seeker', 23000)
        break
      case 'Taxidermist':
      case 'Blocker':
      case 'Janitor': {
        if (!b) return requireBody()
        if (b.info.confirmed) return this.say(p, 'Already confirmed.')
        if (name === 'Janitor') r.arena.removeProp(b)
        else b.info.sealed = true
        success = true
        break
      }
      case 'Bodysnatcher':
      case 'Amnesiac':
        if (!b) return requireBody()
        success = this.steal(p, b)
        break
      case 'Cupid': {
        if (!q || data.bound?.includes(q.id)) return requirePlayer()
        data.bound ??= []
        if (data.bound.length >= 2) return this.say(p, 'Your bond is complete.')
        data.bound.push(q.id)
        if (data.bound.length === 2) {
          this.links.set(data.bound[0], data.bound[1])
          this.links.set(data.bound[1], data.bound[0])
          for (const id of data.bound)
            r.tell(r.players.get(id), 'Your fate is linked to ' + this.name(this.links.get(id)))
        }
        success = true
        break
      }
      case 'Faker': {
        const witness = this.near(p, 7).find((q) => !(data.displays || []).includes(q.id))
        if (!witness) return this.say(p, 'Find a new witness.')
        data.displays ??= []
        data.displays.push(witness.id)
        this.fx('test', p)
        if (data.displays.length >= 3) return this.winPersonal(p, 'Three convincing displays completed.')
        success = true
        break
      }
      case 'Guesser':
        if (
          !q ||
          (!Object.hasOwn(R, guess) &&
            !['Innocent', 'Detective', 'Traitor', 'Jester', 'Hypnotist', 'Glitch'].includes(guess))
        )
          return this.say(p, 'Choose a role and aim at an operative.')
        if (q.role === guess) {
          const original = p.role
          this.roleChange(p, q.role)
          this.roleChange(q, original)
        } else r.damage(p, p, 999, 'Incorrect role guess', true)
        success = true
        break
      case 'Arsonist': {
        data.marked ??= []
        const others = r.living.filter((x) => x !== p)
        if (others.length && others.every((x) => data.marked.includes(x.id)))
          return this.winPersonal(p, 'Every remaining signal marked.')
        if (!q || distance(p, q) > 4) return requirePlayer()
        if (!data.marked.includes(q.id)) data.marked.push(q.id)
        success = true
        break
      }
      case 'Cannibal':
        if (!q || distance(q, p) > 2.5) return requirePlayer()
        r.damage(q, p, 1000, 'Banishment', true)
        this.heal(p, 18)
        success = true
        break
      case 'Hive Mind':
        r.pulse(
          p,
          r.living.filter((q) => q !== p && faction(q.role) === 'hive'),
        )
        success = true
        break
      case 'Killer':
      case 'Serial Killer':
      case 'Restless':
        r.pulse(
          p,
          r.living.filter((q) => q !== p),
        )
        success = true
        break
      case 'Mad Scientist':
      case 'Necromancer':
        if (!b) return requireBody()
        success = this.revive(r.players.get(b.info.id), b, 'Zombie', 70)
        break
      case 'Taskmaster': {
        const at = data.tasks?.[data.task]
        if (!at || distance(p, at) > 3) return this.say(p, 'Reach the highlighted checkpoint.')
        data.task++
        if (data.task >= data.tasks.length) return this.winPersonal(p, 'All checkpoints completed.')
        r.pulse(p, [data.tasks[data.task]])
        success = true
        break
      }
      case 'Vindicator': {
        const k = r.players.get(data.nemesis)
        if (!k?.alive) return false
        r.pulse(p, [k])
        success = true
        break
      }
      case 'Zombie':
      case 'Vampire': {
        if (!q || distance(q, p) > 3) {
          if (name === 'Vampire') {
            p.cloakUntil = r.now + 5000
            success = true
            break
          }
          return requirePlayer()
        }
        r.damage(
          q,
          p,
          name === 'Zombie' ? 42 : 36,
          name === 'Zombie' ? 'Infection strike' : 'Energy drain',
        )
        if (name === 'Vampire') this.heal(p, 24)
        success = true
        break
      }
      case 'Astronaut':
      case 'Defector': {
        if (name === 'Defector') {
          this.roleChange(p, 'Traitor')
          success = true
          break
        }
        if (!q) return requirePlayer()
        success = this.startVote(p, q)
        break
      }
      case 'Venom':
        if (!q) return requirePlayer()
        q.poisonUntil = r.now + 9000
        q.poisonBy = p.id
        success = true
        break
      case 'Heretic':
        if (p.hp <= 20) return false
        p.hp -= 15
        p.powerUntil = r.now + 9000
        success = true
        break
      case 'Lycanthrope':
        if (r.living.length > Math.ceil(r.all.length / 2) && !data.transformed)
          return this.say(p, 'Too many operatives remain.')
        data.transformed = true
        p.maxHp = 150
        this.heal(p, 60)
        p.powerUntil = r.now + 15000
        success = true
        break
      case 'Marker': {
        if (!q) return requirePlayer()
        data.marked ??= []
        if (!data.marked.includes(q.id)) data.marked.push(q.id)
        this.fx('test', q)
        if (r.living.filter((x) => x !== p).every((x) => data.marked.includes(x.id)))
          return this.winPersonal(p, 'Every remaining operative marked.')
        success = true
        break
      }
      case 'Hidden':
        p.cloakUntil = r.now + 6500
        success = true
        break
      case 'Wrath':
        p.powerUntil = r.now + 8000
        success = true
        break
      case 'Sniffer': {
        const body =
          b ||
          [...r.arena.props.values()]
            .filter((o) => o.info)
            .sort((a, b) => distance(a.rb.translation(), p) - distance(b.rb.translation(), p))[0]
        if (!body) return requireBody()
        const k = r.players.get(body.info.killer)
        r.pulse(p, k?.alive ? [k] : [body.rb.translation()])
        success = true
        break
      }
      case 'Banker':
        p.credits = Math.min(8, p.credits + 1)
        success = true
        break
      case 'Pharaoh':
        if (
          (data.shrineUses || 0) >= 2 ||
          (data.shrinePlaced && r.objects.some((o) => o.type === 'shrine' && o.owner === p.id))
        )
          return false
        success = !!this.place(p, 'shrine', 600000)
        if (success) {
          data.shrinePlaced = true
          data.shrineUses = (data.shrineUses || 0) + 1
        }
        break
      case 'Priest':
        if (!q || distance(q, p) > 7) return requirePlayer()
        this.cure(q)
        q.shieldUntil = r.now + 3500
        success = true
        break
      default:
        return false
    }
    if (success) {
      p.abilityAt = r.now + meta.cooldown * 1000
      this.fx('test', p)
    }
    return success
  }
  steal(p, b) {
    if (!b?.info || b.info.fake || b.info.sealed || !b.info.role || b.info.role === p.role) return false
    this.roleChange(p, b.info.role)
    return true
  }
  identify(p, b) {
    if (b.info.fake) {
      this.r.tell(p, 'This signal is an artificial body decoy.')
      return false
    }
    if (
      b.info.sealed ||
      (this.r.living.some((q) => q.role === 'Blocker' && q !== p) && !traitor(p.role))
    ) {
      this.r.tell(p, 'The evidence is sealed.')
      return false
    }
    if (p.role === 'Amnesiac') this.steal(p, b)
    return true
  }
  damage(v, k, n, why, instant) {
    const r = this.r,
      now = r.now
    if (k && k !== v && harmless(k) && !(k.role === 'Arsonist' && why === 'Marked objective')) return 0
    if (k !== v && k && r.living.length > 2 && v.roleData?.twin === k.id && k.roleData?.twin === v.id)
      return 0
    if (v.shieldUntil > now && !instant && k !== v) return 0
    if (k && k !== v) {
      if (k.role === 'Assassin') n *= k.roleData.contract === v.id ? 1.7 : 0.55
      if (k.roleData.veteran || k.powerUntil > now) n *= 1.45
      if (k.activeRole === 'clown') n *= 1.2
      if (k.role === 'Zombie' && why !== 'Infection strike') n *= 0.65
    }
    if (
      !instant &&
      (v.roleData?.reinforced ||
        r.living.some((q) => q.role === 'Paladin' && same(q, v) && distance(q, v) < 5))
    )
      n *= 0.68
    if (!instant && r.objects.some((o) => o.type === 'ward' && distance(o, v) < 4)) n *= 0.75
    if (!instant && r.event?.name === 'Glass cannon') n *= 1.55
    if (!this.inDamage && !instant && n > 0) {
      this.inDamage = true
      try {
        if (k?.alive && k !== v && v.reflectUntil > now) r.damage(k, v, n * 0.35, 'Reflected signal')
        const sponge = r.living.find((q) => q !== v && q.role === 'Sponge' && distance(q, v) < 4)
        if (sponge) {
          r.damage(sponge, null, n * 0.35, 'Absorbed impact')
          n *= 0.65
        }
        if (faction(v.role) === 'hive') {
          const q = r.living.find((q) => q !== v && faction(q.role) === 'hive')
          if (q) {
            r.damage(q, k, n * 0.35, 'Shared hive damage')
            n *= 0.65
          }
        }
      } finally {
        this.inDamage = false
      }
    }
    return n
  }
  onDeath(v, k, body) {
    const r = this.r,
      now = r.now,
      d = v.roleData || {}
    if (r.phase !== 'live') return
    if (v.role === 'Sponge' && k && k !== v && !harmless(k))
      return this.winPersonal(v, 'Absorbed the final blow.')
    if (v.role === 'Swapper' && k?.alive && k !== v) {
      this.deferred.push({
        at: now + 100,
        kind: 'swap',
        v: v.id,
        k: k.id,
        role: k.role,
        from: vec(v),
        to: vec(k),
      })
      return
    }
    if (['Phantom', 'Medium'].includes(v.role) && k && k !== v) d.killer = k.id
    if (v.role === 'Parasite' && !v.converted && k?.alive && k !== v)
      k.roleData.infection = { source: v.id, at: now + 15000 }
    if (v.role === 'Blight' && k?.alive && k !== v) {
      k.poisonUntil = now + 10000
      k.poisonBy = v.id
    }
    if (['Loot Goblin', 'Independent Goblin'].includes(v.role)) this.place(v, 'supply', 50000, true)
    if (v.role === 'Restless' && !d.returned && !v.converted)
      this.deferred.push({ at: now + 3500, kind: 'return', v: v.id, role: v.role })
    if (['Vindicator', 'Wrath'].includes(v.role) && !v.converted && k && k !== v)
      this.deferred.push({ at: now + 2500, kind: 'revenge', v: v.id, k: k.id, role: v.role })
    for (const q of r.all) {
      if (q.roleData?.bond === v.id && k && q.role === 'Revenger') q.roleData.nemesis = k.id
      if (
        !q.alive &&
        ['Phantom', 'Medium'].includes(q.role) &&
        q.roleData?.killer === v.id &&
        !q.converted
      )
        this.deferred.push({ at: now + 500, kind: 'return', v: q.id, role: q.role })
      if (q.alive && ['Assassin', 'Hitman'].includes(q.role) && q.roleData?.contract === v.id) {
        if (q === k && q.role === 'Hitman') q.credits = Math.min(8, q.credits + 2)
        this.contract(q)
      }
      if (q.alive && q.activeRole === 'vengeance' && q.roleData.nemesis === v.id && q === k) {
        this.winPersonal(q, 'Justice served.')
        return
      }
    }
    const mate = r.players.get(this.links.get(v.id))
    if (mate?.alive) {
      this.links.delete(v.id)
      this.links.delete(mate.id)
      r.damage(mate, null, 1000, 'Broken bond', true)
    }
    if (
      k &&
      k !== v &&
      k.alive &&
      !v.converted &&
      ['Zombie', 'Vampire', 'Hive Mind'].includes(k.role) &&
      faction(k.role) !== faction(v.role)
    )
      this.deferred.push({
        at: now + 1800,
        kind: 'convert',
        v: v.id,
        role: k.role === 'Hive Mind' ? 'Hive Mind' : 'Zombie',
      })
  }
  place(p, type, ttl = 25000, atDead = false, position = null) {
    const r = this.r
    if (!p || r.objects.length >= 64 || (!atDead && (!p.alive || (!p.ground && !position)))) return null
    if (r.objects.filter((o) => o.owner === p.id && o.type === type).length >= 3) return null
    const obj = {
      ...(position || up(p, 0.04)),
      id: ++r.wires,
      type,
      owner: p.id,
      end: r.now + ttl,
      next: r.now + 450,
      armed: r.now + 800,
      dir: p.yaw,
    }
    r.objects.push(obj)
    return obj
  }
  remove(o) {
    this.r.objects = this.r.objects.filter((x) => x !== o)
  }
  teleport(p, at) {
    if (!p?.alive || !p.rb || !at) return false
    const r = this.r
    r.arena.release(p)
    p.rb.setTranslation(up(at, p.crouch ? 0.6 : 0.88), true)
    p.rb.setNextKinematicTranslation(up(at, p.crouch ? 0.6 : 0.88))
    Object.assign(p, point(at.x, at.y, at.z))
    p.vx = p.vy = p.vz = 0
    p.boost = point(0, 0, 0)
    p.jumpBuffer = p.grace = 0
    p.portalAt = r.now + 1500
    return true
  }
  throw(p, id) {
    const r = this.r,
      d = direction(p.yaw, p.pitch),
      origin = eye(p),
      hit = r.arena.ray(origin, d, 0.5, p),
      pos = hit ? move(hit.pos, hit.normal, 0.13) : move(origin, d, 0.5)
    const obj = this.place(p, 'projectile', 2500, false, pos)
    if (!obj) return this.say(p, 'Too many active devices. Try again shortly.')
    obj.item = id
    obj.vel = move(point(0, 3.5, 0), d, isTactical(id) ? 15 : 12)
    obj.end = r.now + (TG[id]?.fuse ?? 1600)
    obj.thrown = r.now
    obj.pacifist = harmless(p)
    if (isTactical(id)) p.cloakUntil = 0
    this.strip(p, id)
    return true
  }
  gadget(p, id, alt = false) {
    const r = this.r,
      now = r.now,
      a = r.arena,
      g = G[id]
    if (!g || r.phase !== 'live' || !p.alive || (!p.inv.includes(id) && !['medical_defib'].includes(id)))
      return false
    if (p.gearReady[id] > now) return this.say(p, 'Recharging.')
    if (
      harmless(p) &&
      !isTactical(id) &&
      ![
        'cloak',
        'medical_defib',
        'portal',
        'grapple',
        'jetpack',
        'double_jump',
        'speed_boost',
        'cure',
        'shrine',
      ].includes(id)
    )
      return this.say(p, 'Your role cannot use this offensive utility.')
    if (g.kind === 'grenade') return !alt && equipmentAllowed(r.settings, id) && p.cuffedUntil <= now && this.throw(p, id)
    let q = this.playerTarget(p, id === 'stealth_sniper' ? 95 : 32),
      b = this.aimBody(p),
      success = false,
      consume = true
    switch (id) {
      case 'flare':
        if (!b || b.info.confirmed) return this.say(p, 'Aim at unconfirmed evidence.')
        a.removeProp(b)
        success = true
        break
      case 'visualizer':
        if (!b) return false
        r.pulse(p, [b.rb.translation(), ...[r.players.get(b.info.killer)].filter((x) => x?.alive)])
        r.tell(p, 'Evidence trace · ' + b.info.why)
        consume = false
        success = true
        break
      case 'medical_defib':
        if (!b || !good(b.info.role)) return this.say(p, 'Aim at a fallen friendly player.')
        success = this.revive(r.players.get(b.info.id), b, b.info.role, 70)
        break
      case 'ump_prototype':
      case 'brain_parasite':
      case 'freeze':
      case 'taser':
      case 'cuffs':
      case 'poison_dart': {
        if (!q) return this.say(p, 'Aim at an operative.')
        if (id === 'poison_dart') {
          q.poisonUntil = now + 10000
          q.poisonBy = p.id
        } else if (id === 'cuffs') {
          if (distance(q, p) > 4) return false
          q.cuffedUntil = now + 6500
        } else if (id === 'freeze') q.slowUntil = now + 3600
        else q.stunUntil = now + 4400
        if (id === 'ump_prototype') r.damage(q, p, 12, 'Disruption pulse')
        success = true
        break
      }
      case 'harpoon':
      case 'stealth_sniper':
        if (!q || (id === 'harpoon' && distance(q, p) > 15))
          return this.say(p, 'Aim at an operative in range.')
        r.damage(q, p, id === 'harpoon' ? 110 : 135, label(id))
        success = true
        break
      case 'door_locker': {
        const hit = a.aim(p, 5)?.obj
        if (!hit?.key || r.tactics.isLocked(hit.key) || ['pit', 'hidden'].includes(hit.key) || hit.key.startsWith('glass'))
          return this.say(p, 'Aim at an ordinary door.')
        a.toggle(hit.key, false)
        this.locked.set(hit.key, now + 16000)
        success = true
        break
      }
      case 'prop_disguise':
        if (p.propShell) r.clearShell(p)
        else {
          const kind = a.aim(p, 6)?.obj?.kind
          p.propShell = ['crate', 'chair', 'barrel', 'explosive_barrel'].includes(kind) ? kind : 'crate'
          p.hidden = true
        }
        consume = false
        success = true
        break
      case 'cloak':
        p.cloakUntil = now + 6500
        consume = false
        success = true
        break
      case 'false_death': {
        const info = {
          id: p.id,
          name: p.name,
          role: p.role,
          time: now,
          why: 'Decoy signal',
          last: '—',
          witnesses: [],
          fake: true,
          expires: now + 14000,
        }
        a.prop(up(p, 0.34), 'body', info)
        p.cloakUntil = now + 6500
        success = true
        break
      }
      case 'homerun_bat':
        if (!q || distance(q, p) > 3.1) return this.say(p, 'Aim at a close operative.')
        q.boost = move(point(0, 7, 0), direction(p.yaw), 24)
        q.vy = 6
        q.lastPush = { p, at: now }
        r.damage(q, p, 18, 'Impact baton')
        consume = false
        success = true
        break
      case 'grapple': {
        const hit = a.aim(p, 28)
        if (!hit || hit.obj?.p) return this.say(p, 'Aim at a solid point.')
        const d = norm(eye(p), hit.pos)
        p.boost = move(point(0, 2, 0), d, 22)
        consume = false
        success = true
        break
      }
      case 'jetpack':
      case 'double_jump':
        if (id === 'double_jump' && p.ground) return this.say(p, 'Use air assist while airborne.')
        p.vy = Math.max(p.vy, 0) + 7
        p.boost = point(0, 7, 0)
        consume = false
        success = true
        break
      case 'speed_boost':
        p.boostUntil = now + 10000
        consume = false
        success = true
        break
      case 'juggernaut':
        p.maxHp = 150
        p.roleData.reinforced = true
        this.heal(p, 50)
        success = true
        break
      case 'portal': {
        const own = r.objects.filter((o) => o.owner === p.id && o.type === 'portal')
        if (own.length >= 2) own.forEach((o) => this.remove(o))
        if (!p.ground) return this.say(p, 'Stand on a stable floor.')
        const dest = up(p, 0.04)
        if (own.length === 1 && distance(own[0], dest) < 3)
          return this.say(p, 'Place the second gate farther away.')
        success = !!this.place(p, 'portal', 85000, false, dest)
        consume = false
        p.portalAt = now + 2000
        break
      }
      case 'randomat':
        success = this.randomEvent(p)
        break
      case 'reverse':
        p.reflectUntil = now + 7500
        success = true
        break
      case 'random_launcher': {
        if (a.props.size > 100) return this.say(p, 'Physics prop limit reached.')
        const d = direction(p.yaw, p.pitch),
          pos = move(eye(p), d, 1.15)
        if (a.ray(eye(p), d, 1.15, p)) return false
        const o = a.prop(pos, choose(['crate', 'barrel', 'chair']))
        o.rb.setLinvel(move(point(0, 3, 0), d, 16), true)
        o.curse = now + 450
        o.launch = { owner: p.id, end: now + 6500, hits: new Set() }
        consume = false
        success = true
        break
      }
      case 'cure':
        if (!q || distance(q, p) > 5) return this.say(p, 'Aim at a close operative.')
        this.cure(q)
        this.heal(q, 10)
        success = true
        break
      case 'swarm':
        success = !!this.place(p, 'skitter', 25000)
        if (success) this.place(p, 'seeker', 25000, false, move(p, direction(p.yaw), 0.6))
        break
      default:
        if (g.kind === 'place') {
          const ttl =
            {
              gravity_bomb: 8500,
              death_station: 60000,
              portal: 80000,
              microwave: 50000,
              shrine: 600000,
              supply: 50000,
              ward: 18000,
              radio: 25000,
              decoy: 35000,
            }[id] || 28000
          success = !!this.place(p, id, ttl)
        }
    }
    if (success) {
      p.gearReady[id] =
        now +
        (['portal', 'homerun_bat'].includes(id)
          ? 1000
          : ['grapple', 'jetpack', 'double_jump'].includes(id)
            ? 5000
            : 10000)
      if (consume) this.strip(p, id)
      this.fx('test', p)
    }
    return success
  }
  startVote(p, q) {
    if (this.vote || q === p || !q.alive)
      return this.say(p, 'A vote is already underway or target invalid.')
    this.vote = { target: q.id, end: this.r.now + 12000, votes: new Map([[p.id, true]]) }
    this.r.broadcast({ type: 'toast', text: 'Vote to suspend ' + q.name + ' · J yes / N no' })
    return true
  }
  voteAs(p, yes) {
    if (this.vote && p.alive && this.r.phase === 'live' && this.r.now < this.vote.end)
      this.vote.votes.set(p.id, yes === true)
  }
  transfer(p) {
    const q = this.playerTarget(p, 5)
    if (!q || !p.alive || this.r.phase !== 'live') return false
    const id = p.inv[p.slot]
    if (id==='sniper'||!p.purchased?.has(id) || q.inv.includes(id) || q.inv.length >= 16)
      return this.say(p, 'Equip a purchased gadget to share it.')
    this.r.give(q, id)
    this.strip(p, id)
    p.purchased.delete(id)
    q.purchased ??= new Set()
    q.purchased.add(id)
    if (q.role === 'Beggar')
      this.roleChange(q, traitor(p.role) ? 'Traitor' : good(p.role) ? 'Innocent' : p.role)
    return true
  }
  randomEvent(p) {
    const r = this.r
    if (this.event) return this.say(p, 'An event is already active.')
    const name = choose(randomEvents)
    this.event = { name, end: r.now + 25000 }
    r.event = this.event
    if (name === 'Moon gravity') {
      r.arena.gravity = -8
      r.arena.w.gravity = point(0, -8, 0)
    }
    if (name === 'Heavy gravity') { r.arena.gravity = -28; r.arena.w.gravity = point(0, -28, 0) }
    if (name === 'Grenade resupply') for (const q of r.living) for (const id of tacticalIds)
      if (q.inv.length < 16 && equipmentAllowed(r.settings, id) && !q.inv.includes(id)) r.give(q, id)
    if (name === 'Full magazines') for (const q of r.living) for (const id of q.inv)
      if (id!=='sniper'&&guns[id]?.[3]) q.ammo[id] = guns[id][3]
    if (name === 'Sudden death') for (const q of r.living) q.hp = 1
    if (name === 'Credit windfall')
      for (const q of r.living)
        if (shopFor(q.role, r.settings).length) q.credits = Math.min(8, q.credits + 2)
    if (name === 'Democracy') {
      const target = choose(r.living.filter((q) => q !== p))
      if (target) this.startVote(p, target)
    }
    if (name === 'Healing pulse') for (const q of r.living) this.heal(q, 30)
    r.broadcast({ type: 'toast', text: 'EVENT · ' + name })
    return true
  }
  deviceUse(p, obj) {
    const r = this.r
    if (obj.type === 'supply' && obj.owner !== p.id) {
      p.credits = Math.min(8, p.credits + 1)
      this.remove(obj)
      r.tell(p, 'Recovered one credit.')
      return true
    }
    if (obj.type === 'shrine' && obj.owner !== p.id) {
      this.remove(obj)
      r.tell(p, 'Shrine disabled.')
      return true
    }
    if (obj.type === 'death_station') {
      r.explode(obj, r.players.get(obj.owner), 7, 'False station')
      this.remove(obj)
      return true
    }
    if (obj.type === 'portal') {
      const other = r.objects.find((o) => o.type === 'portal' && o.owner === obj.owner && o !== obj)
      if (other && p.portalAt < r.now) {
        this.teleport(p, other)
        return true
      }
    }
    if (
      [
        'tripmine',
        'laser_mine',
        'slam_mine',
        'ceiling_snare',
        'turret',
        'seeker',
        'skitter',
        'boomer',
        'sentinel',
        'decoy',
        'radio',
        'gravity_bomb',
      ].includes(obj.type)
    ) {
      if (p.inv.includes('defuser') || obj.owner === p.id) {
        this.remove(obj)
        r.tell(p, 'Device disabled.')
        return true
      }
    }
    return false
  }
  projectile(o) {
    const r = this.r,
      a = r.arena,
      dt = 0.1
    o.vel.y -= 9.8 * dt
    const d = move(point(0, 0, 0), o.vel, dt),
      len = Math.hypot(d.x, d.y, d.z)
    const hit = a.ray(o, norm(point(0, 0, 0), d), len, r.players.get(o.owner))
    if (hit) {
      Object.assign(o, move(hit.pos, hit.normal, 0.12))
      const dot = o.vel.x * hit.normal.x + o.vel.y * hit.normal.y + o.vel.z * hit.normal.z
      o.vel = move(o.vel, hit.normal, -1.55 * dot)
      o.vel = move(point(0, 0, 0), o.vel, 0.65)
    } else Object.assign(o, move(o, d))
    if (o.item === 'molotov' && hit && r.now >= o.thrown + 100) o.end = r.now
    if (r.now < o.end) return
    const owner = r.players.get(o.owner)
    if (isTactical(o.item)) {
      this.detonateTactical(o, owner)
      return
    }
    if (o.item === 'incendiary') {
      o.type = o.item
      o.end = r.now + 7500
      o.next = r.now
      return
    }
    if (o.item === 'discombobulator') {
      this.fx('blast', o)
      for (const p of r.living)
        if (distance(p, o) < 8 && a.sight(up(o, 0.3), eye(p), true)) {
          p.boost = move(point(0, 5, 0), norm(o, p), 15)
          p.lastPush = { p: owner, at: r.now }
        }
    } else if (o.item === 'cluster_bomb') {
      r.explode(o, owner, 5, 'Cluster pulse')
      for (let i = 0; i < 3; i++) {
        const at = move(o, direction(i * 2.1), 2)
        const x = this.place(owner || o, 'cluster_pulse', 1500, true, at)
        if (x) {
          x.owner = o.owner
          x.end = r.now + 600 + i * 350
        }
      }
    } else r.explode(o, owner, 10, 'Radiant pulse')
    this.remove(o)
  }
  detonateTactical(o, owner) {
    const r = this.r, a = r.arena, now = r.now, id = o.item, config = TG[id]
    if (!config) return
    // Persistent areas settle on the first solid surface below the grenade.
    if (['smoke', 'molotov', 'decoy_grenade'].includes(id)) {
      const floor = a.ray(up(o, 0.12), point(0, -1, 0), 6, null, (c) => {
        const ob = a.entities.get(c.handle)
        return !ob || ob.kind === 'wall'
      })
      if (floor?.normal.y > 0.45) Object.assign(o, up(floor.pos, 0.12))
    }
    if (id === 'smoke' || id === 'molotov' || id === 'decoy_grenade') {
      o.type = id
      o.end = now + config.duration
      o.next = now
      if (id === 'molotov') this.fx('glass', o)
      if (id === 'decoy_grenade') {
        o.fakeWeapon = choose(['ak47', 'm4a1', 'smg'])
        o.burstLeft = 0
      }
      return
    }
    if (id === 'he_grenade') {
      if (o.pacifist || (owner && harmless(owner))) this.fx('blast', o)
      else r.explode(o, owner, config.radius, 'High Explosive Grenade')
    } else if (id === 'flashbang') {
      this.fx('blast', o)
      for (const p of r.living) {
        const at = eye(p), from = up(o, 0.2), d = distance(from, at)
        if (d >= config.radius || !a.sight(from, at, true)) continue
        const to = norm(at, from), facing = direction(p.yaw, p.pitch)
        const dot = to.x * facing.x + to.y * facing.y + to.z * facing.z
        // All exposed victims get a solid-white flash; distance and direction shorten the hold.
        const strength = Math.max(0.15, (1 - d / config.radius) * (d < 5 ? 1 : dot > 0.15 ? 1 : 0.45))
        const full = now + Math.round(250 + 1050 * strength)
        const end = full + Math.round(500 + 1250 * strength)
        p.blind = {
          full: Math.max(p.blind?.full || 0, full),
          end: Math.max(p.blind?.end || 0, end),
        }
        if (p.bot) p.target = null
      }
    }
    this.remove(o)
  }
  botTactical(p, q) {
    const r = this.r
    if (r.now < p.nextTactical || !p.ground || p.holstered || p.cuffedUntil > r.now || p.blind?.end > r.now) return false
    const d = distance(p, q)
    if (d < 9 || d > 19 || !r.arena.sight(eye(p), eye(q), true)) return false
    p.nextTactical = r.now + 18000 + randomInt(18000)
    if (Math.random() > 0.45) return false
    const id = choose((p.hp < 35 ? ['smoke', 'flashbang'] : ['he_grenade', 'molotov', 'flashbang']).filter((id) => p.inv.includes(id) && equipmentAllowed(r.settings, id)))
    if (!id) return false
    Object.assign(p, aiming(eye(p), up(q, 1.2 + Math.max(0, d - 8) * 0.11)))
    return this.gadget(p, id)
  }
  deviceTick(o) {
    const r = this.r,
      now = r.now,
      a = r.arena,
      owner = r.players.get(o.owner)
    if (o.type === 'vehicle') return
    if (o.type === 'projectile') {
      this.projectile(o)
      return
    }
    if (now >= o.end) {
      if (o.type === 'cluster_pulse') r.explode(o, owner, 4, 'Cluster pulse')
      this.remove(o)
      return
    }
    if (o.type === 'smoke' || o.type === 'decoy' || o.type === 'supply' || o.type === 'shrine') return
    if (o.type === 'molotov') {
      if (now >= o.next) {
        o.next = now + 500
        if (!o.pacifist && !(owner && harmless(owner))) {
          for (const q of r.living) {
            const d = Math.hypot(q.x - o.x, q.z - o.z)
            if (d < TG.molotov.radius && Math.abs(q.y - o.y) < 1.65 && a.sight(up(o, 0.35), up(q, 0.7), true))
              r.damage(q, owner, d < TG.molotov.radius * 0.65 ? 5 : 3, 'Molotov')
          }
        }
      }
      return
    }
    if (o.type === 'decoy_grenade') {
      if (now >= o.next) {
        if (!o.burstLeft) o.burstLeft = 2 + randomInt(5)
        // Same exact spatial gunshot sample pipeline as real gunfire. No shot packet,
        // muzzle tracer, hit test, ammo, damage, or fake player identity.
        r.broadcast({ type: 'fx', effect: 'decoy_shot', weapon: o.fakeWeapon, pos: vec(up(o, 0.3)) })
        r.noise = { ...o, until: now + 3500 }
        o.burstLeft--
        o.next = now + (o.burstLeft > 0 ? 100 + randomInt(80) : 650 + randomInt(1650))
      }
      return
    }
    if (o.type === 'portal') {
      const pair = r.objects.find((x) => x !== o && x.type === 'portal' && x.owner === o.owner)
      if (pair)
        for (const p of r.living) if (p.portalAt < now && distance(p, o) < 0.8) this.teleport(p, pair)
      return
    }
    if (o.type === 'radio' && now >= o.next) {
      o.next = now + 6500
      this.fx('radio', o)
      r.noise = { ...o, until: now + 3500 }
      return
    }
    if (o.type === 'gravity_bomb') {
      for (const p of r.living)
        if (distance(o, p) < 8 && a.sight(up(o, 0.4), eye(p), true)) {
          p.boost = move(point(0, 0.6, 0), norm(p, o), 5.5)
          if (now >= o.next && distance(p, o) < 2) r.damage(p, owner, 12, 'Gravity field')
        }
      for (const prop of a.props.values())
        if (distance(o, prop.rb.translation()) < 8) {
          prop.rb.applyImpulse(move(point(0, 0.6, 0), norm(prop.rb.translation(), o), 5), true)
        }
      if (now >= o.next) o.next = now + 600
      return
    }
    if (o.type === 'ward') return
    if (o.type === 'microwave' && now >= o.next) {
      o.next = now + 600
      for (const q of r.living)
        if (distance(q, o) < 3.8 && a.sight(up(o, 0.3), eye(q), true)) this.heal(q, 5)
      return
    }
    if (o.type === 'incendiary' && now >= o.next) {
      o.next = now + 500
      for (const q of r.living)
        if (distance(q, o) < 4.3 && a.sight(up(o, 0.3), eye(q), true))
          r.damage(q, owner, 9, 'Energy field')
      return
    }
    if (o.type === 'death_station') return
    const enemies = r.living.filter(
      (q) =>
        q !== owner &&
        (!owner || !same(q, owner)) &&
        distance(o, q) < (o.type === 'turret' ? 16 : 12) &&
        a.sight(up(o, 0.6), eye(q), true),
    )
    const target = nearest(enemies, o)
    if (!target || o.armed > now) return
    const d = distance(o, target)
    if (['tripmine', 'laser_mine', 'slam_mine', 'ceiling_snare'].includes(o.type)) {
      if (d > 2.3) return
      if (o.type === 'ceiling_snare') {
        target.slowUntil = now + 5000
        r.damage(target, owner, 28, 'Snare')
      } else r.explode(o, owner, o.type === 'slam_mine' ? 4 : 6, label(o.type))
      this.remove(o)
      return
    }
    if (['seeker', 'skitter', 'boomer', 'sentinel'].includes(o.type)) {
      if (o.type === 'sentinel') {
        const watched = r.living.some((q) => {
          const d = norm(eye(q), up(o, 0.6)),
            f = direction(q.yaw, q.pitch)
          return d.x * f.x + d.y * f.y + d.z * f.z > 0.91 && a.sight(eye(q), up(o, 0.6), true)
        })
        if (watched) return
      }
      const dir = norm(o, target)
      dir.y = 0
      if (d > 1.35) {
        const next = move(o, dir, o.type === 'skitter' ? 0.52 : 0.27)
        if (
          !a.ray(
            up(o, 0.45),
            dir,
            0.65,
            null,
            (c) => !a.entities.get(c.handle) || a.entities.get(c.handle).kind === 'wall',
          )
        ) {
          const floor = a.ray(
            up(next, 1),
            point(0, -1, 0),
            2,
            null,
            (c) => !a.entities.get(c.handle) || a.entities.get(c.handle).kind === 'wall',
          )
          if (floor && Math.abs(o.y - floor.pos.y) < 0.75) Object.assign(o, up(floor.pos, 0.07))
        }
        return
      }
      if (o.type === 'boomer') {
        r.explode(o, owner, 5, 'Burst drone')
        this.remove(o)
        return
      }
      if (now >= o.next) {
        o.next = now + 900
        r.damage(target, owner, 14, label(o.type) || 'Drone strike')
        this.fx('test', target)
      }
      return
    }
    if (o.type === 'turret' && now >= o.next) {
      o.next = now + 500
      r.damage(target, owner, 9, 'Sentry pulse')
      this.fx('test', target)
    }
  }
  beforeMove(p) {
    const r = this.r,
      now = r.now
    if (p.slowUntil > now) {
      p.input = { ...p.input, f: 0, s: 0, jump: false, fast: false }
      p.vx *= 0.45
      p.vz *= 0.45
    } else if (p.stunUntil > now) {
      p.input = { ...p.input, f: (p.input.f || 0) * 0.4, s: (p.input.s || 0) * 0.4, fast: false }
      p.input.aim = false
    }
    if (
      (p.boostUntil > now ||
        r.event?.name === 'Speed surge' ||
        ['Loot Goblin', 'Independent Goblin'].includes(p.role)) &&
      (p.input.f || p.input.s)
    ) {
      p.stamina = 100
      if (!p.crouch)
        p.boost = move(point(0, 0, 0), direction(p.yaw), p.input.f ? Math.sign(p.input.f) * 1.8 : 0)
    }
  }
  tick() {
    const r = this.r,
      now = r.now
    if (r.phase !== 'live') return
    r.event = this.event
    if (this.event && now >= this.event.end) {
      if (['Moon gravity', 'Heavy gravity'].includes(this.event.name)) {
        const gravity = r.mod === mutations[0] ? -8 : r.mod === 'Heavy Gravity' ? -28 : -21
        r.arena.gravity = gravity
        r.arena.w.gravity = point(0, gravity, 0)
      }
      this.event = r.event = null
    }
    for (const [key, end] of this.locked) if (end <= now) this.locked.delete(key)
    if (this.vote) {
      for (const p of r.living)
        if (p.bot && !this.vote.votes.has(p.id) && Math.random() < 0.15)
          this.vote.votes.set(p.id, !!p.threats.get(this.vote.target))
      if (now >= this.vote.end) {
        const yes = [...this.vote.votes].filter(([id, v]) => v && r.players.get(id)?.alive).length
        const target = r.players.get(this.vote.target)
        if (yes > r.living.length / 2 && target?.alive)
          r.damage(target, null, 1000, 'Majority vote', true)
        else r.broadcast({ type: 'toast', text: 'Vote did not reach a majority.' })
        this.vote = null
      }
    }
    for (const task of [...this.deferred]) {
      if (task.at > now) continue
      this.deferred = this.deferred.filter((x) => x !== task)
      const v = r.players.get(task.v),
        k = r.players.get(task.k),
        b = v && this.bodyOf(v)
      if (!v || v.alive || !b) continue
      if (task.kind === 'swap' && k?.alive) {
        const original = k.role
        this.roleChange(k, 'Swapper')
        if (this.revive(v, b, original, 80)) {
          v.converted = true
          const at = point(...task.to)
          this.teleport(v, at)
          this.teleport(k, point(...task.from))
        }
      } else if (
        this.revive(
          v,
          b,
          task.role,
          70,
          task.kind === 'revenge' && task.role === 'Vindicator' ? 'vengeance' : '',
        )
      ) {
        v.converted = true
        v.roleData.returned = true
        if (task.kind === 'revenge') {
          v.roleData.nemesis = task.k
          v.powerUntil = now + 15000
        }
      }
    }
    if (r.seq % 2 === 0)
      for (const o of [...r.objects])
        if (o.type !== 'bomb' && o.type !== 'station' && r.phase === 'live') this.deviceTick(o)
    for (const prop of r.arena.props.values())
      if (prop.launch) {
        const tag = prop.launch
        if (tag.end <= now) {
          delete prop.launch
          continue
        }
        const velocity = prop.rb.linvel()
        if (Math.hypot(velocity.x, velocity.y, velocity.z) < 3) continue
        for (const q of r.living)
          if (
            q.id !== tag.owner &&
            !tag.hits.has(q.id) &&
            distance(up(q, 0.85), prop.rb.translation()) < 0.95
          ) {
            tag.hits.add(q.id)
            r.damage(q, r.players.get(tag.owner), 22, 'Physics impact')
          }
      }
    if (r.seq % 10 !== 0) return
    for (const b of [...r.arena.props.values()])
      if (b.info?.fake && b.info.expires <= now) r.arena.removeProp(b)
    for (const p of r.living) {
      if (r.phase !== 'live') break
      const d = p.roleData
      if (p.poisonUntil > now) r.damage(p, r.players.get(p.poisonBy), 4, 'Status damage')
      if (!p.alive) continue
      if (d.infection?.at <= now) {
        const parasite = r.players.get(d.infection.source)
        d.infection = null
        if (parasite && !parasite.alive && !parasite.converted) {
          const b = this.bodyOf(parasite)
          if (b) {
            r.damage(p, parasite, 1000, 'Parasite emergence', true)
            if (this.revive(parasite, b, 'Parasite', 80)) parasite.converted = true
          }
        }
      }
      if (!p.alive) continue
      if (p.role === 'Deputy' && !r.living.some((q) => detective(q.role)))
        this.roleChange(p, 'Detective')
      if (p.role === 'Impersonator' && !r.living.some((q) => detective(q.role))) p.fakeBadge = true
      if (p.role === 'Veteran' && !d.veteran && r.living.filter((q) => good(q.role)).length === 1) {
        d.veteran = true
        this.heal(p, 100)
        r.tell(p, 'Last line activated.')
      }
      if (p.role === 'Paladin')
        for (const q of r.living) if (same(p, q) && distance(p, q) < 5) this.heal(q, 2)
      if (p.role === 'Drunk' && d.changeAt <= now) this.roleChange(p, choose(['Innocent', 'Traitor']))
      if (p.role === 'Defector' && d.changeAt <= now) this.roleChange(p, 'Traitor')
      if (p.role === 'Taskmaster' && d.tasks?.[d.task] && p.pulsed < now) r.pulse(p, [d.tasks[d.task]])
      if (p.role === 'Tracker' || p.moving > 1) d.lastTrail = up(p)
      if (p.role === 'Revenger' && r.players.get(d.nemesis)?.alive && p.pulsed < now)
        r.pulse(p, [r.players.get(d.nemesis)])
      if (p.role === 'Lycanthrope' && !d.transformed && r.living.length <= Math.ceil(r.all.length / 2)) {
        d.transformed = true
        p.maxHp = 150
        this.heal(p, 50)
        p.powerUntil = now + 15000
      }
      if (p.bot && R[p.role]?.ability && now >= p.abilityAt) this.botAbility(p)
      if (p.bot && r.settings.expandedGear && !harmless(p) && now >= (p.nextExtraBot || 0)) {
        p.nextExtraBot = now + 3000 + randomInt(4500)
        const shop = shopFor(p.role, r.settings).filter(
          (id) =>
            G[id] &&
            !p.inv.includes(id) &&
            ![
              'portal',
              'randomat',
              'false_death',
              'prop_disguise',
              'door_locker',
              'visualizer',
            ].includes(id),
        )
        if (p.credits && shop.length && Math.random() < 0.4) r.buy(p, choose(shop))
        const id = choose(p.inv.filter((id) => G[id] && !isTactical(id) && (!p.gearReady[id] || p.gearReady[id] <= now)))
        if (id) {
          const q = this.near(p, 12, (other) => !same(p, other))[0]
          const offensive =
            G[id].kind === 'grenade' ||
            [
              'poison_dart',
              'harpoon',
              'stealth_sniper',
              'freeze',
              'taser',
              'cuffs',
              'brain_parasite',
              'ump_prototype',
              'homerun_bat',
            ].includes(id)
          if (q && offensive) {
            Object.assign(p, aiming(eye(p), up(q, 1.15)))
            this.gadget(p, id)
          } else if (!offensive && G[id].kind === 'place' && p.ground) this.gadget(p, id)
          else if (['juggernaut', 'speed_boost', 'cloak', 'reverse'].includes(id)) this.gadget(p, id)
        }
      }
    }
  }
  botAbility(p) {
    const r = this.r
    if (Math.random() < 0.6) return
    const meta = R[p.role]
    const bodyRoles = [
      'Paramedic',
      'Spy',
      'Taxidermist',
      'Blocker',
      'Janitor',
      'Bodysnatcher',
      'Amnesiac',
      'Mad Scientist',
      'Necromancer',
      'Sniffer',
    ]
    const friendRoles = ['Doctor', 'Paladin', 'Guardian', 'Priest', 'Marshal']
    let target
    if (bodyRoles.includes(p.role)) {
      const b = [...r.arena.props.values()].find(
        (o) =>
          o.info &&
          distance(o.rb.translation(), p) < 3.3 &&
          r.arena.sight(eye(p), o.rb.translation(), true),
      )
      if (b) target = b.rb.translation()
    } else if (friendRoles.includes(p.role))
      target = this.near(p, 8, (q) => same(p, q) && (q.hp < 90 || p.role === 'Marshal'))[0]
    else if (
      [
        'Marker',
        'Arsonist',
        'Cannibal',
        'Cupid',
        'Vampire',
        'Zombie',
        'Informant',
        'Clairvoyant',
        'Venom',
        'Astronaut',
        'Guesser',
      ].includes(p.role)
    )
      target = this.near(
        p,
        p.role === 'Cannibal' || p.role === 'Zombie' ? 2.5 : 15,
        (q) => !same(p, q),
      )[0]
    if (target) {
      Object.assign(p, aiming(eye(p), target.id ? up(target, 1) : target))
      this.ability(p, p.role === 'Guesser' ? choose(['Innocent', 'Traitor', 'Detective']) : undefined)
    } else if (!bodyRoles.includes(p.role) && !friendRoles.includes(p.role)) this.ability(p)
    if (p.role === 'Taskmaster' && p.roleData.tasks?.[p.roleData.task]) {
      p.goal = p.roleData.tasks[p.roleData.task]
      p.route = r.arena.route(p, p.goal)
      p.rethink = r.now + 5000
    }
  }
  checkWin() {
    const r = this.r
    if (r.phase !== 'live') return true
    const living = r.living,
      hasGood = living.some((p) => good(p.role) && !p.activeRole),
      hasBad = living.some((p) => traitor(p.role) && !p.activeRole)
    const extra = living.filter(
      (p) =>
        p.activeRole === 'clown' ||
        p.activeRole === 'vengeance' ||
        ['solo', 'monster', 'hive'].includes(faction(p.role)),
    )
    if ((!hasGood || !hasBad) && !this.deferred.length) {
      for (const p of living.filter(
        (p) => ['Clown', 'Detectoclown'].includes(p.role) && !p.activeRole,
      )) {
        p.activeRole = 'clown'
        p.maxHp = 130
        this.heal(p, 100)
        r.tell(p, 'Your final objective is active.')
        extra.push(p)
      }
    }
    if (this.deferred.length || r.all.some((p) => p.alive && p.roleData?.infection)) return true
    if (!extra.length) {
      if (!hasGood && !hasBad) {
        r.finish('Stalemate', 'No active faction remains.')
        return true
      }
      return false
    }
    const competitors = living.filter((p) => faction(p.role) !== 'neutral' || p.activeRole)
    const keys = new Set(competitors.map(teamKey))
    if (keys.size === 1) {
      const key = [...keys][0],
        w = competitors[0]
      r.finish(
        key === 'monster'
          ? 'Monsters'
          : key === 'hive'
            ? 'Hive Mind'
            : key === 'good'
              ? 'Innocents'
              : key === 'traitor'
                ? 'Traitors'
                : w.role,
        'Last active faction remains.',
      )
      return true
    }
    if (nowExpired(r)) {
      r.finish(hasGood ? 'Innocents' : hasBad ? 'Traitors' : 'Stalemate', 'Round timer expired.')
      return true
    }
    return true
  }
  objective(p) {
    const d = p.roleData || {},
      role = p.role,
      r = this.r,
      meta = R[role]
    if (!meta) return ''
    if (d.contract) return 'Contract: ' + this.name(d.contract)
    if (d.nemesis) return 'Nemesis: ' + this.name(d.nemesis)
    if (d.bond) return 'Bond: ' + this.name(d.bond)
    if (d.twin) return 'Twin: ' + this.name(d.twin)
    if (d.tasks) return 'Checkpoints ' + d.task + '/' + d.tasks.length
    if (d.marked) return 'Marked ' + d.marked.length + ' / ' + Math.max(0, r.living.length - 1)
    if (d.bound) return 'Bonded ' + d.bound.length + '/2'
    if (d.displays) return 'Displays ' + d.displays.length + '/3'
    if (d.changeAt)
      return 'Assignment changes in ' + Math.max(0, Math.ceil((d.changeAt - r.now) / 1000)) + 's'
    if (p.activeRole === 'clown') return 'Final act: eliminate the field.'
    return meta.description
  }
  state(p) {
    const r = this.r,
      now = r.now
    return {
      objective: this.objective(p),
      ability: R[p.role]?.ability || '',
      ready: Math.max(0, Math.ceil(((p.abilityAt || 0) - now) / 1000)),
      blind: p.alive && p.blind?.end > now ? p.blind : null,
      status: [
        p.blind?.end > now ? 'Blinded' : '',
        p.cloakUntil > now ? 'Cloaked' : '',
        p.shieldUntil > now ? 'Protected' : '',
        p.poisonUntil > now ? 'Poisoned' : '',
        p.stunUntil > now ? 'Disrupted' : '',
        p.slowUntil > now ? 'Immobilized' : '',
        p.cuffedUntil > now ? 'Restrained' : '',
        p.roleData?.infection ? 'Infected' : '',
        p.reflectUntil > now ? 'Reversal' : '',
      ].filter(Boolean),
      vote: this.vote
        ? {
            target: this.name(this.vote.target),
            end: this.vote.end,
            yes: [...this.vote.votes.values()].filter(Boolean).length,
            no: [...this.vote.votes.values()].filter((x) => !x).length,
            voted: this.vote.votes.has(p.id),
          }
        : null,
    }
  }
}
const nowExpired = (r) => r.now >= r.end
