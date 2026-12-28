// A fixed upper bound on draw calls, even for simultaneous shotgun impacts.
import * as T from 'three'
const v = new T.Vector3(),
  up = new T.Vector3(0, 0, 1),
  flat = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -Math.PI / 2)
class Instances {
  constructor(scene, geometry, material, size) {
    this.mesh = new T.InstancedMesh(geometry, material, size)
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    this.mesh.count = 0
    this.slots = Array.from({ length: size }, () => ({
      model: new T.Object3D(),
      velocity: new T.Vector3(),
      color: new T.Color(),
      life: 0,
    }))
    this.next = 0
    this.busy = false
    scene.add(this.mesh)
  }
  add(pos, color, life, x, y, z, velocity = false) {
    const f = this.slots[this.next]
    this.next = (this.next + 1) % this.slots.length
    this.busy = true
    f.life = life
    f.model.position.copy(pos)
    f.model.scale.set(x, y, z)
    f.model.quaternion.identity()
    f.color.set(color)
    f.dynamic = velocity
    return f
  }
  update(dt) {
    if (!this.busy) return
    let count = 0
    for (const f of this.slots) {
      if (f.life <= 0) continue
      const model = f.model
      if (f.dynamic) {
        f.velocity.y -= dt * 14
        model.position.addScaledVector(f.velocity, dt)
        model.rotation.x += dt * 14
        model.rotation.z += dt * 8
      }
      model.updateMatrix()
      this.mesh.setMatrixAt(count, model.matrix)
      this.mesh.setColorAt(count++, f.color)
      f.life -= dt
    }
    this.mesh.count = count
    this.mesh.visible = this.busy = count > 0
    if (count) {
      this.mesh.instanceMatrix.needsUpdate = true
      this.mesh.instanceColor.needsUpdate = true
    }
  }
}
export class Impacts {
  constructor(scene) {
    this.chips = new Instances(scene, new T.BoxGeometry(), new T.MeshBasicMaterial(), 100)
    this.casings = new Instances(
      scene,
      new T.CylinderGeometry(0.0045, 0.0045, 0.031, 6),
      new T.MeshStandardMaterial({ metalness: 0.44, roughness: 0.37 }),
      14,
    )
    this.marks = new Instances(
      scene,
      new T.CircleGeometry(1, 10),
      new T.MeshBasicMaterial({
        side: T.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
      85,
    )
    this.trails = Array.from({ length: 32 }, () => ({
      start: new T.Vector3(),
      end: new T.Vector3(),
      life: 0,
    }))
    this.head = 0
    this.lines = new T.LineSegments(
      new T.BufferGeometry(),
      new T.LineBasicMaterial({ color: 0xffd297, transparent: true, depthWrite: false, opacity: 0.47 }),
    )
    this.points = new T.BufferAttribute(new Float32Array(32 * 6), 3).setUsage(T.DynamicDrawUsage)
    this.lines.geometry.setAttribute('position', this.points)
    this.lines.frustumCulled = false
    this.lines.visible = false
    scene.add(this.lines)
  }
  trace(start, end) {
    const line = this.trails[this.head++ % this.trails.length]
    line.start.copy(start).lerp(end, 0.09)
    line.end.copy(end)
    line.life = 0.057
  }
  mark(pos, normal, blood) {
    const r = blood ? 0.097 : 0.039
    const f = this.marks.add(pos, blood ? 0x991b1c : 0x181a1c, blood ? 0.23 : 8, r, r, 1)
    f.model.position.addScaledVector(normal, 0.006)
    f.model.quaternion.setFromUnitVectors(up, normal)
  }
  pool(pos, floor) {
    this.marks
      .add(v.set(pos.x, floor + 0.009, pos.z), 0x731711, 16, 0.193, 0.137, 1)
      .model.quaternion.copy(flat)
  }
  particles(p, c, n, scale) {
    for (let i = 0; i < n; i++) {
      const f = this.chips.add(p, c, 0.23 + Math.random() * 0.3, scale, scale * 0.35, scale * 0.55, true)
      f.velocity.set(Math.random() * 5 - 2.5, Math.random() * 4, Math.random() * 5 - 2.5)
    }
  }
  eject(cam) {
    const f = this.casings.add(
      v.set(0.18, -0.14, -0.39).applyQuaternion(cam.quaternion).add(cam.position),
      0xfac965,
      0.61,
      1,
      1,
      1,
      true,
    )
    f.velocity.set(1.6, 1.1 + Math.random() * 0.6, -0.32).applyQuaternion(cam.quaternion)
  }
  update(dt) {
    this.chips.update(dt)
    this.casings.update(dt)
    this.marks.update(dt)
    let count = 0
    for (const f of this.trails)
      if (f.life > 0) {
        this.points.setXYZ(count++, f.start.x, f.start.y, f.start.z)
        this.points.setXYZ(count++, f.end.x, f.end.y, f.end.z)
        f.life -= dt
      }
    this.lines.visible = count > 0
    if (count) {
      this.lines.geometry.setDrawRange(0, count)
      this.points.needsUpdate = true
    }
  }
}
