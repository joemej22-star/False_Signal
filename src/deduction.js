import { DEDUCTION as R, councilReasons, deductionEnabled } from '../public/deduction.js'
import { distance, up, traitor, direction } from '../public/rules.js'
import { smokeObscures } from '../public/grenades.js'
import { eye, vec } from './world.js'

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
    return Math.max(p.social.lock, p.social.aftermath, p.social.probation)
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
      caller: p.id,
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
    for (const q of r.living) {
      q.queuedShot = null
      q.relayChannel = null
      q.social.sabotage = null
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
      !c ||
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
      if (r.now >= c.end - 7000 && r.now < c.end)
        for (const p of r.living.filter((q) => q.bot && !c.votes.has(q.id))) {
          const witnessed = p.social.observations.some((o) => o.subject === c.target)
          this.vote(p, (p.threats?.get(c.target) || 0) > r.now || witnessed)
        }
      if (r.now >= c.end) this.resolveReview()
      return
    }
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
      this.record('sabotage', 'Relay ' + (-99 - v.id) + ' lost synchronization. Interference detected.')
      r.broadcast({
        type: 'toast',
        text: 'Relay interference detected. Try another terminal or wait 12 seconds.',
      })
    }
  }
  publicState() {
    if (!this.enabled || !this.r.arena) return null
    const c = this.council
    return {
      briefingUntil: this.briefingUntil,
      reviewsLeft: R.councilLimit - this.councils,
      reviewReady: this.councilReady,
      records: this.records,
      council: c
        ? {
            caller: c.caller,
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
