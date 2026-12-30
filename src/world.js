import R from '@dimforge/rapier3d-compat'
import { layout } from '../public/maps.js'
import { importedLayout } from './imported-map.js'
import { sizes, move, direction, up, distance, clamp, isImportedMap } from '../public/rules.js'
import { steering } from '../public/handling.js'
await R.init()
export const point = (x, y, z) => ({ x, y, z })
export const vec = (p) => [+p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3)]
export const eye = (p) => move(up(p, p.crouch ? 1 : 1.57), direction(p.yaw - Math.PI / 2), p.lean * 0.24)
export function aiming(p, q) {
  return {
    yaw: Math.atan2(p.x - q.x, p.z - q.z),
    pitch: Math.atan2(q.y - p.y, Math.hypot(p.x - q.x, p.z - q.z)),
  }
}
const scl = (v, k) => point(v.x * k, v.y * k, v.z * k)
function mesh(boxes) {
  const pos = [],
    ind = []
  for (let { x, y, z, w, h, d } of boxes) {
    const n = pos.length / 3
    for (let a of [-1, 1])
      for (let b of [-1, 1])
        for (let c of [-1, 1]) pos.push(x + (a * w) / 2, y + (b * h) / 2, z + (c * d) / 2)
    for (let [a, b, c, d] of [
      [0, 1, 3, 2],
      [4, 6, 7, 5],
      [0, 4, 5, 1],
      [2, 3, 7, 6],
      [0, 2, 6, 4],
      [1, 5, 7, 3],
    ])
      ind.push(n + a, n + b, n + c, n + a, n + c, n + d)
  }
  return R.ColliderDesc.trimesh(
    new Float32Array(pos),
    new Uint32Array(ind),
    R.TriMeshFlags.FIX_INTERNAL_EDGES,
  )
}
export class Arena {
  constructor(index, low = false) {
    this.map = isImportedMap(index) ? importedLayout(index) : layout(index)
    this.w = new R.World(point(0, low ? -8 : -21, 0))
    this.w.timestep = 0.05
    this.entities = new Map()
    this.panels = new Map()
    this.open = {}
    this.props = new Map()
    this.next = 0
    const staticBoxes = this.map.boxes.filter((b) => !b.k)
    if (staticBoxes.length) this.w.createCollider(mesh(staticBoxes))
    if (this.map.imported) {
      const trimesh = (q) =>
        R.ColliderDesc.trimesh(
          new Float32Array(q.p),
          new Uint32Array(q.i),
          R.TriMeshFlags.FIX_INTERNAL_EDGES,
        )
      this.w.createCollider(trimesh(this.map.collision))
      for (const p of this.map.panels) {
        const c = this.w.createCollider(trimesh(p))
        this.panels.set(p.k, c)
        this.entities.set(c.handle, { kind: 'wall', key: p.k })
      }
    }
    for (let b of this.map.boxes.filter((b) => b.k)) {
      const c = this.w.createCollider(
        R.ColliderDesc.cuboid(b.w / 2, b.h / 2, b.d / 2).setTranslation(b.x, b.y, b.z),
      )
      this.panels.set(b.k, c)
      this.entities.set(c.handle, { kind: 'wall', key: b.k })
    }
    this.driver = this.w.createCharacterController(0.016)
    this.driver.enableAutostep(0.34, 0.18, false)
    this.driver.enableSnapToGround(0.3)
    this.driver.setApplyImpulsesToDynamicBodies(true)
    this.driver.setCharacterMass(32)
    let barrels = 0
    for (let [x, y, z, k] of this.map.props) this.prop(point(x, y, z), k === 'barrel' && barrels++ % 2 === 0 ? 'explosive_barrel' : k)
    this.gravity = low ? -8 : -21
    this.w.step()
  }
  route(p, goal) {
    const nav = this.map.nav
    if (!nav?.length || this.sight(eye(p), up(goal, 1), true)) return null
    const nearby = (target, excludeCrouch = false) =>
      nav
        .map(([xyz, , crouch], i) => ({ i, d: distance(point(...xyz), target), crouch }))
        .filter((n) => n.d < 30 && (!excludeCrouch || !n.crouch))
        .sort((a, b) => a.d - b.d)
        .slice(0, 12)
    const start = nearby(p).find((n) => this.sight(eye(p), up(point(...nav[n.i][0]), 0.75), true))
    const end = nearby(goal)[0]
    if (!start || !end || start.i === end.i) return null
    const seen = new Map([[start.i, -1]]),
      queue = [start.i]
    let best = start.i,
      bestDist = distance(point(...nav[best][0]), goal)
    for (let k = 0; k < queue.length && k < 220; k++) {
      const at = queue[k],
        node = nav[at],
        d = distance(point(...node[0]), goal)
      if (d < bestDist) {
        best = at
        bestDist = d
      }
      if (at === end.i) break
      for (const link of node[1])
        if (!seen.has(link)) {
          seen.set(link, at)
          queue.push(link)
        }
    }
    if (best === start.i) return null
    const path = []
    for (let at = best; at !== -1; at = seen.get(at)) path.push(at)
    return path.reverse().map((i) => ({ ...point(...nav[i][0]), crouch: nav[i][2] }))
  }
  toggle(key, open = !this.open[key]) {
    let c = this.panels.get(key)
    if (!c) return
    c.setEnabled(!open)
    this.open[key] = !!open
  }
  spawn(p, at) {
    Object.assign(p, up(at), {
      vx: 0,
      vz: 0,
      vy: 0,
      ground: false,
      grace: 0,
      jumpBuffer: 0,
      jumpHeld: false,
      inputId: 0,
      ack: 0,
      winded: false,
      queuedShot: null,
      crouch: false,
      lean: 0,
      boost: point(0, 0, 0),
      moving: 0,
      stamina: 100,
      holding: 0,
      possess: 0,
      ect: 100,
    })
    p.rb = this.w.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x, at.y + 0.9, at.z),
    )
    p.col = this.w.createCollider(R.ColliderDesc.capsule(0.55, 0.33), p.rb)
    this.entities.set(p.col.handle, { kind: 'player', p })
  }
  removePlayer(p) {
    if (p.rb) {
      this.entities.delete(p.col.handle)
      this.w.removeRigidBody(p.rb)
    }
    p.rb = p.col = null
    if (p.holding) this.release(p)
  }
  prop(pos, kind, info = null) {
    let id = ++this.next,
      [w, h, d] = sizes[kind],
      rb = this.w.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(pos.x, pos.y, pos.z)
          .setLinearDamping(0.58)
          .setAngularDamping(1.25)
          .setCcdEnabled(true),
      )
    let c = this.w.createCollider(
      (['barrel', 'explosive_barrel'].includes(kind)
        ? R.ColliderDesc.cylinder(h / 2, w / 2)
        : R.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
      )
        .setFriction(0.88)
        .setMass(info ? 25 : 8),
      rb,
    )
    let ob = { kind, id, rb, c, info, home: { ...pos }, limbs: [], owner: '', curse: 0, ghost: '' }
    this.props.set(id, ob)
    this.entities.set(c.handle, ob)
    if (info) {
      for (let s of [-1, 1])
        for (let leg of [false, true]) {
          const local = point(s * (leg ? 0.12 : 0.27), 0, leg ? 0.15 : -0.52),
            length = leg ? 0.67 : 0.55
          let b = this.w.createRigidBody(
            R.RigidBodyDesc.dynamic()
              .setTranslation(pos.x + local.x, pos.y + 0.14, pos.z + local.z + length / 2)
              .setAngularDamping(3),
          )
          let col = this.w.createCollider(
            R.ColliderDesc.cuboid(0.08, 0.078, length / 2)
              .setMass(2)
              .setCollisionGroups(0x00020001),
            b,
          )
          const joint = this.w.createImpulseJoint(
            R.JointData.spherical(local, point(0, 0, -length / 2)),
            rb,
            b,
            true,
          )
          joint.setContactsEnabled(false)
          ob.limbs.push({ b, col })
          this.entities.set(col.handle, ob)
        }
    }
    return ob
  }
  removeProp(o) {
    for (let { b, col } of o.limbs) {
      this.entities.delete(col.handle)
      this.w.removeRigidBody(b)
    }
    this.entities.delete(o.c.handle)
    this.w.removeRigidBody(o.rb)
    this.props.delete(o.id)
  }
  ray(o, d, range, p, filter) {
    let hit = this.w.castRayAndGetNormal(
      new R.Ray(o, d),
      range,
      true,
      undefined,
      undefined,
      p?.col || undefined,
      undefined,
      filter,
    )
    return hit
      ? {
          obj: this.entities.get(hit.collider.handle),
          pos: move(o, d, hit.timeOfImpact),
          dist: hit.timeOfImpact,
          normal: hit.normal,
        }
      : null
  }
  sight(a, b, skipProps = false, pad = 0.08) {
    const length = distance(a, b)
    if (length < 0.1) return true
    let u = point((b.x - a.x) / length, (b.y - a.y) / length, (b.z - a.z) / length)
    return !this.ray(a, u, Math.max(0, length - pad), null, (c) => {
      let ob = this.entities.get(c.handle)
      return !ob || ob.kind === 'wall' || (!skipProps && ob.kind !== 'player' && ob.kind !== 'body')
    })
  }
  aim(p, len = 50) {
    return this.ray(eye(p), direction(p.yaw, p.pitch), len, p)
  }
  walk(p) {
    let { input: i } = p
    if (!p.alive) return
    let crouch = !!i.crouch
    if (crouch !== p.crouch) {
      if (
        crouch ||
        !this.w.intersectionWithShape(
          up(p, 0.9),
          { x: 0, y: 0, z: 0, w: 1 },
          new R.Capsule(0.55, 0.33),
          undefined,
          undefined,
          p.col,
        )
      ) {
        p.crouch = crouch
        p.col.setHalfHeight(crouch ? 0.27 : 0.55)
        p.rb.setTranslation(up(p, crouch ? 0.6 : 0.88), true)
      }
    }
    p.ack = p.inputId
    p.lean = i.lean || 0
    if (p.lean && !this.sight(up(p, 1), eye(p))) p.lean = 0
    const fast = i.fast && !i.walk && (i.f || i.s) && p.stamina > 1 && !p.crouch && !p.winded && !i.aim
    p.stamina = clamp(p.stamina + (fast ? -1.06 : 0.64), 0, 100)
    if (p.stamina <= 1) p.winded = true
    if (p.stamina > 22) p.winded = false
    const travel = steering(p, i, i.driveYaw ?? p.yaw, p.crouch, fast, p.ground, 0.05)
    // A tap survives key-up between packets. Allow two ticks beyond a ledge.
    if (i.jump && !p.jumpHeld) p.jumpBuffer = 3
    p.jumpHeld = !!i.jump
    if (p.ground) p.grace = 2
    if (p.jumpBuffer > 0 && p.grace > 0) {
      p.vy = 7.5
      p.ground = false
      p.jumpBuffer = p.grace = 0
    } else {
      if (!p.ground && p.grace > 0) p.grace--
      if (p.jumpBuffer > 0) p.jumpBuffer--
    }
    const ladder = this.map.ladders?.find(
      ([lo, hi]) =>
        p.x >= lo[0] - 0.47 &&
        p.x <= hi[0] + 0.47 &&
        p.z >= lo[2] - 0.47 &&
        p.z <= hi[2] + 0.47 &&
        p.y + 0.6 >= lo[1] &&
        p.y < hi[1] + 0.1,
    )
    if (ladder && !i.jump && !i.drive) {
      p.vy = i.f ? (p.pitch < -0.28 ? -1 : 1) * Math.sign(i.f) * 3.1 : 0
      p.jumpBuffer = p.grace = 0
      p.vx *= 0.75
      p.vz *= 0.75
      travel.dx *= 0.75
      travel.dz *= 0.75
    } else p.vy = Math.max(-34, p.vy + this.gravity * 0.05)
    let wish = move(point(travel.dx * 20, p.vy, travel.dz * 20), p.boost)
    p.boost = scl(p.boost, 0.87)
    this.driver.computeColliderMovement(
      p.col,
      scl(wish, 0.05),
      undefined,
      undefined,
      (c) => !p.holding || this.entities.get(c.handle)?.id !== p.holding,
    )
    const delta = this.driver.computedMovement(),
      next = move(p.rb.translation(), delta)
    p.rb.setNextKinematicTranslation(next)
    p.ground = this.driver.computedGrounded() && p.vy <= 0
    // Some BSP floors consist of coplanar triangles whose internal-edge contacts
    // stop the capsule without marking it grounded. Verify close floor support.
    if (this.map.imported && !p.ground && p.vy <= 0 && delta.y > -0.04) {
      const foot = up(next, p.crouch ? -0.6 : -0.88)
      const hit = this.ray(up(foot, 0.24), point(0, -1, 0), 0.34, p)
      p.ground = !!hit && hit.normal.y > 0.64
    }
    p.moving = Math.round(Math.hypot(delta.x, delta.z) * 200) / 10
    if (p.moving < 0.1) p.moving = 0
    p.silent=!!i.walk&&p.ground&&p.moving<=2.05&&!i.jump
    // Lose drive into solid surfaces, preserving the component along the wall.
    if (Math.abs(delta.x * 20) < Math.abs(p.vx) * 0.1) p.vx = 0
    if (Math.abs(delta.z * 20) < Math.abs(p.vz) * 0.1) p.vz = 0
    let fall = 0
    if (p.ground && p.vy < 0) {
      fall = Math.max(0, -p.vy - 12) * 6
      p.vy = 0
    }
    if (p.vy > 0 && delta.y < 0.005) p.vy = 0
    Object.assign(p, up(next, p.crouch ? -0.6 : -0.88))
    if (p.holding) {
      let ob = this.props.get(p.holding),
        tr = ob?.rb.translation()
      if (!ob || distance(tr, p) > 4.5) this.release(p)
      else {
        let target = move(eye(p), direction(p.yaw, p.pitch), 1.83)
        ob.rb.setLinvel(scl(move(target, tr, -1), 11), true)
        ob.rb.setAngvel(point(0, i.rotate ? 4 : 0, 0), true)
      }
    }
    return fall
  }
  release(p, toss = false) {
    let ob = this.props.get(p.holding)
    if (ob) {
      ob.owner = ''
      if (toss) ob.rb.setLinvel(scl(direction(p.yaw, p.pitch + 0.12), 14), true)
    }
    p.holding = 0
  }
  haunt(p) {
    const o = this.props.get(p.possess)
    if (!o || o.owner) {
      this.unhaunt(p)
      return
    }
    const i = p.input,
      v = move(scl(direction(p.yaw), i.f || 0), direction(p.yaw - Math.PI / 2), i.s || 0)
    if (p.ect >= 2 && (i.f || i.s)) {
      o.rb.applyImpulse(scl(v, 5), true)
      p.ect -= 2
    }
    if (p.jumpBuffer > 0 || (i.jump && !p.jumpHeld)) {
      p.jumpBuffer = 0
      if (p.ect >= 25) {
        o.rb.applyImpulse(point(0, 47, 0), true)
        p.ect -= 25
      }
    }
    p.jumpHeld = !!i.jump
    p.ect = clamp(p.ect + 0.65, 0, 100)
  }
  unhaunt(p) {
    let o = this.props.get(p.possess)
    if (o) o.ghost = ''
    p.possess = 0
    p.jumpBuffer = 0
  }
  step(now) {
    for (let o of this.props.values()) {
      if (o.curse && now >= o.curse) {
        o.rb.setLinvel(point(Math.random() * 16 - 8, 7, Math.random() * 16 - 8), true)
        o.curse = now + 2400
      }
      if (
        !o.rb.isSleeping() &&
        o.rb.translation().y < (this.map.imported ? this.map.bounds[0][1] - 5 : -8)
      ) {
        let at = point(0, 2, 9)
        if (this.map.imported) {
          // Recover out-of-bounds props at a known floor away from player starts.
          const neighbors = [...this.entities.values()]
            .filter((e) => e.kind === 'player')
            .map((e) => e.p)
          const pads = this.map.props.map(([x, y, z]) => point(x, y, z))
          const candidates = o.info ? pads : [o.home, ...pads]
          at =
            candidates.find(
              (p) =>
                neighbors.every((q) => distance(p, q) > 2.5) &&
                this.ray(
                  up(p, 0.4),
                  point(0, -1, 0),
                  2,
                  null,
                  (c) => !this.entities.get(c.handle) || this.entities.get(c.handle).kind === 'wall',
                )?.normal.y > 0.65,
            ) || pads[0]
          if (!at) at = o.home
        }
        o.rb.setTranslation(at, true)
        o.rb.setLinvel(point(0, 0, 0), true)
        o.rb.setAngvel(point(0, 0, 0), true)
        o.rb.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true)
      }
    }
    this.w.step()
  }
  snapshot() {
    function pose(b) {
      let q = b.rotation()
      return [...vec(b.translation()), ...vec(q), +q.w.toFixed(3)]
    }
    return [...this.props.values()].map((o) => {
      // Poses are immutable. Sleeping bodies can share their packed data across ticks.
      if (
        o.rest &&
        o.rb.isSleeping() &&
        o.limbs.every((l) => l.b.isSleeping()) &&
        o.rest[11] === !!o.info?.blade
      )
        return o.rest
      const data = [
        o.id,
        o.kind,
        ...pose(o.rb),
        o.info?.id || '',
        o.limbs.map((l) => pose(l.b)),
        !!o.info?.blade,
      ]
      o.rest = o.rb.isSleeping() && o.limbs.every((l) => l.b.isSleeping()) ? data : null
      return data
    })
  }
  close() {
    this.w.free()
  }
}
