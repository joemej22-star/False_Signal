// The server owns the capsule. Both sides use this in-plane motor, in metres and seconds.
import { clamp, guns } from './rules.js'
import { firearms } from './arsenal.js'

// Some desktops report the cursor warp to or from (0,0) as movement on capture.
// Reject only a matching two-axis jump, preserving fast turns and small raw input.
export function isCursorWarp({ movementX: x, movementY: y, clientX, clientY, screenX, screenY }) {
  if (Math.abs(x) < 48 || Math.abs(y) < 48) return false
  return (
    (x === clientX && y === clientY) ||
    (x === -clientX && y === -clientY) ||
    (x === screenX && y === screenY) ||
    (x === -screenX && y === -screenY)
  )
}
export const smoothing = (rate, dt) => 1 - Math.exp(-rate * dt)
export const zoomable = (id) => id === 'binoculars' || !!guns[id]?.[3]
export const scope = (id) => !!firearms[id]?.scoped || id === 'binoculars'
export const kicks = {
  ...Object.fromEntries(Object.entries(firearms).map(([id, w]) => [id, w.kick])),
  pistol: 0.66,
  silenced_pistol: 0.48,
  golden_deagle: 1.06,
  smg: 0.39,
  shotgun: 1.22,
  sniper: 1.3,
  newton_launcher: 0.96,
  crowbar: 0.32,
  tactical_knife: 0.26,
}
export function steering(v, input, yaw, crouch, sprint, grounded, dt) {
  const f = input.f || 0,
    s = input.s || 0,
    m = Math.hypot(f, s)
  const scale = (input.drive || (crouch ? 2.15 : input.aim ? 3.25 : sprint ? 6.5 : 4.25)) / Math.max(1, m)
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw)
  const x = (s * cos - f * sin) * scale,
    z = (-f * cos - s * sin) * scale
  // Braking is faster than starting. In the air retain momentum, with limited steering.
  const rate = input.drive ? (m ? 5.4 : 9) : grounded ? (!m ? 42 : v.vx * x + v.vz * z < 0 ? 38 : sprint ? 17 : 26) : m ? 5.8 : 0.78
  const w = smoothing(rate, dt)
  // Integrate the same exponential motor on server ticks and arbitrary render intervals.
  const dx = x * dt + ((v.vx - x) * w) / rate
  const dz = z * dt + ((v.vz - z) * w) / rate
  v.vx += (x - v.vx) * w
  v.vz += (z - v.vz) * w
  if (!m && v.vx * v.vx + v.vz * v.vz < 0.0009) v.vx = v.vz = 0
  return { dx, dz }
}
export function spreadFor(weapon, speed, crouched, aiming, air = false) {
  const gun = guns[weapon]
  if (!gun || !gun[3]) return 0
  const spread = gun[5] + (crouched ? 0 : 0.009 * clamp(speed / 4.25, 0, 1.35)) + (air ? 0.011 : 0)
  return (
    spread *
    (aiming ? (firearms[weapon]?.category === 'Shotgun' ? 0.9 : 0.68) : 1) *
    (crouched ? 0.88 : 1)
  )
}

// Restrict the small visual lead near walls and closed panels. This never sets game coordinates.
export function clipLead(start, target, boxes, open, crouched) {
  let x = start[0],
    z = start[2]
  const low = start[1] + 0.34,
    high = start[1] + (crouched ? 1.16 : 1.71),
    r = 0.325
  for (const b of boxes) {
    if (open[b.k] || b.y + b.h * 0.5 <= low || b.y - b.h * 0.5 >= high) continue
    const minX = b.x - b.w * 0.5 - r,
      maxX = b.x + b.w * 0.5 + r,
      minZ = b.z - b.d * 0.5 - r,
      maxZ = b.z + b.d * 0.5 + r
    if (z > minZ && z < maxZ) {
      if (x <= minX && target.x > minX) target.x = minX
      if (x >= maxX && target.x < maxX) target.x = maxX
    }
    if (target.x > minX && target.x < maxX) {
      if (z <= minZ && target.z > minZ) target.z = minZ
      if (z >= maxZ && target.z < maxZ) target.z = maxZ
    }
  }
  return target
}

// Replay unacknowledged controls over the latest authoritative position. Smooth only
// the error at packet boundaries so a new movement key still responds on the next frame.
export class LocalMotion {
  constructor() {
    this.reset()
  }
  reset() {
    this.history = []
    this.delay = 0
    this.pose = null
    this.lastAck = -1
    this.ground = this.pressed = false
    this.errX = this.errZ = this.land = 0
    this.jumpAt = -Infinity
    this.lastAt = -Infinity
    this.stance = 1.57
    this.lean = 0
    this.vx = this.vz = 0
  }
  record(id, at, yaw, input) {
    this.history.push({ id, at, yaw, ...input })
    if (this.history.length > 36) this.history.shift()
    if (input.jump && !this.pressed && this.ground) this.jumpAt = at
    this.pressed = !!input.jump
  }
  receive(q, me, at, boxes, panels) {
    const motion = me.motion || [0, 0, 0, 0, 1, 0]
    const [ack, vx, vz, vy, ground, winded] = motion
    const old = this.pose
    const snap =
      !old ||
      at - this.lastAt > 320 ||
      Math.hypot(q.pos[0] - old[0], q.pos[1] - old[1], q.pos[2] - old[2]) > 2.25
    const before = snap ? null : this.project(at)
    if (this.lastAck !== ack) {
      const consumed = this.history.find((c) => c.id === ack)
      if (consumed) {
        const sample = clamp(at - consumed.at - 20, 0, 135)
        this.delay += (sample - this.delay) * (this.lastAck > 0 ? 0.18 : 1)
      }
      this.lastAck = ack
    }
    while (this.history.length > 1 && this.history[1].id <= ack) this.history.shift()
    this.pose = q.pos
    this.motion = motion
    this.boxes = boxes
    this.panels = panels
    this.lastAt = at
    this.crouch = q.c
    this.winded = !!winded || me.stamina <= 1
    this.serverLean = q.lean
    if (!snap && !this.ground && ground && this.vertical < -3.5)
      this.land = Math.min(1, -this.vertical / 10)
    this.vertical = vy
    this.ground = !!ground
    if (!ground || at - this.jumpAt > 190) this.jumpAt = -Infinity
    const next = this.project(at)
    if (snap) {
      this.errX = this.errZ = this.land = 0
      this.y = q.pos[1]
      this.stance = q.c ? 1 : 1.57
      this.lean = q.lean
    } else {
      this.errX = clamp(this.errX + before.x - next.x, -0.34, 0.34)
      this.errZ = clamp(this.errZ + before.z - next.z, -0.34, 0.34)
    }
    this.vx = vx
    this.vz = vz
  }
  project(at) {
    const [ack, vx, vz] = this.motion,
      start = this.pose
    const result = { x: start[0], z: start[2], vx, vz }
    const end = Math.min(at, this.lastAt + clamp(100 + this.delay * 0.25, 100, 135))
    let from = this.lastAt - Math.min(this.delay, 85),
      active = null
    const advance = (to) => {
      const dt = (to - from) / 1000
      if (dt <= 0) return
      if (active) {
        const delta = steering(
          result,
          active,
          active.yaw,
          this.crouch || active.crouch,
          active.fast && !active.aim && !this.winded,
          this.ground,
          dt,
        )
        result.x += delta.dx
        result.z += delta.dz
      } else {
        result.x += result.vx * dt
        result.z += result.vz * dt
      }
      from = to
    }
    for (const c of this.history) {
      if (c.at > end) break
      if (c.id > ack) advance(c.at)
      active = c
    }
    advance(end)
    return result
  }
  update(at, dt, keys, motionAmount) {
    const p = this.project(at)
    this.errX *= Math.exp(-19 * dt)
    this.errZ *= Math.exp(-19 * dt)
    p.x += this.errX
    p.z += this.errZ
    if (Math.abs(p.x - this.pose[0]) + Math.abs(p.z - this.pose[2]) > 0.0001) {
      clipLead(this.pose, p, this.boxes, this.panels, this.crouch)
      this.clip?.(this.pose, p, this.panels, this.crouch)
    }
    const dy = this.pose[1] - this.y
    const age = clamp((at - this.lastAt) * 0.001, 0, 0.075)
    const lift = this.ground ? 0 : clamp(this.vertical * age - 8 * age * age, -0.45, 0.45)
    const jump = this.ground && at - this.jumpAt < 180 ? Math.min(0.19, (at - this.jumpAt) * 0.005) : 0
    this.y += (dy + lift + jump) * smoothing(this.ground && Math.abs(dy) < 0.36 ? 26 : 42, dt)
    this.stance += ((this.crouch || keys.crouch ? 1 : 1.57) - this.stance) * smoothing(22, dt)
    const last = this.history.at(-1)
    const lean = last && last.id > this.lastAck ? last.lean || 0 : this.serverLean
    this.lean += (lean - this.lean) * smoothing(22, dt)
    this.land *= Math.exp(-12 * dt)
    this.vx = p.vx
    this.vz = p.vz
    this.x = p.x
    this.z = p.z
    this.eyeY = this.y + this.stance - this.land * 0.055 * motionAmount
    return this
  }
}

// Smooth the render timeline through irregular packet arrival without touching input latency.
export class SnapshotClock {
  reset() {
    this.arrival = this.server = null
    this.jitter = 0
    this.delay = 65
    this.last = 0
  }
  constructor() {
    this.reset()
  }
  push(server, arrival) {
    if (this.server != null && server > this.server) {
      const gap = server - this.server
      const variance = Math.abs(arrival - this.arrival - gap)
      this.jitter += (Math.min(variance, 180) - this.jitter) * 0.12
      this.delay = clamp(60 + this.jitter * 2.4, 65, 155)
    }
    this.server = server
    this.arrival = arrival
  }
  read(now) {
    if (this.server == null) return 0
    return (this.last = Math.max(
      this.last,
      this.server + clamp(now - this.arrival, 0, this.delay + 35) - this.delay,
    ))
  }
}

// Interpolate remote poses on the server timeline, including the short arc at ±pi.
export class PoseTrack {
  constructor() {
    this.samples = []
    this.value = { pos: [0, 0, 0] }
  }
  push(q, now) {
    const a = this.samples,
      prev = a.at(-1)
    if (
      prev &&
      (now <= prev.time ||
        now - prev.time > 300 ||
        Math.hypot(...q.pos.map((n, i) => n - prev.q.pos[i])) > 2.5)
    )
      a.length = 0
    a.push({ q, time: now })
    if (a.length > 8) a.shift()
  }
  read(time) {
    const a = this.samples
    let i = a.length - 1
    while (i > 0 && a[i].time > time) i--
    const left = a[i],
      right = a[i + 1]
    if (!right) return left.q
    const w = clamp((time - left.time) / (right.time - left.time), 0, 1),
      x = left.q,
      y = right.q,
      v = this.value
    for (let k = 0; k < 3; k++) v.pos[k] = x.pos[k] + (y.pos[k] - x.pos[k]) * w
    const delta = y.yaw - x.yaw
    v.yaw = x.yaw + Math.atan2(Math.sin(delta), Math.cos(delta)) * w
    v.pitch = x.pitch + (y.pitch - x.pitch) * w
    v.lean = x.lean + (y.lean - x.lean) * w
    return v
  }
}

// Ignore loading spikes, require sustained pressure and change at most once per window.
export class ResolutionBudget {
  constructor() {
    this.reset()
  }
  reset() {
    this.scale = 1
    this.elapsed = this.frames = this.fast = 0
    this.warmup = 1.5
  }
  observe(dt, target = 60) {
    if (dt <= 0 || dt > 1) return false
    if (this.warmup > 0) {
      this.warmup -= dt
      return false
    }
    this.elapsed += dt
    this.frames++
    if (this.elapsed < 1.25 || this.frames < 3) return false
    const fps = this.frames / this.elapsed,
      old = this.scale
    this.elapsed = this.frames = 0
    this.fast = fps > Math.min(56, target * 0.94) ? this.fast + 1 : 0
    if (fps < Math.min(46, target * 0.78))
      this.scale = Math.max(
        0.65,
        +(this.scale - (fps < Math.min(32, target * 0.55) ? 0.15 : 0.08)).toFixed(2),
      )
    else if (this.fast >= 3) {
      this.scale = Math.min(1, +(this.scale + 0.05).toFixed(2))
      this.fast = 0
    }
    return this.scale !== old
  }
}
