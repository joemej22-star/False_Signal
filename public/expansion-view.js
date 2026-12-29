// Original procedural, reusable tactical device meshes. No Workshop models or icons.
import * as T from 'three'
import { expandedGear } from './expansion.js'
const cache = new Map()
const dark = 0x17232a,
  metal = 0x526773,
  base = 0x29373e
const colors = {
  incendiary: 0xff793b,
  smoke: 0xaaaaaa,
  discombobulator: 0x70d8ff,
  cluster_bomb: 0xe8bd48,
  radiant_grenade: 0xe6edf9,
  gravity_bomb: 0xa988ff,
  portal: 0x77d8f4,
  ward: 0x86ffd0,
  shrine: 0xe6bd70,
  microwave: 0x7cffb2,
  supply: 0xf5b65b,
  decoy: 0x82a2ff,
  radio: 0xf0a96b,
  turret: 0xff9474,
  death_station: 0x75ec98,
}
const mats = new Map()
function mat(color, lit = false, rough = 0.55) {
  const key = color + '/' + lit + '/' + rough
  if (!mats.has(key))
    mats.set(
      key,
      new T.MeshStandardMaterial({
        color,
        roughness: rough,
        metalness: lit ? 0.1 : 0.6,
        emissive: lit ? color : 0,
        emissiveIntensity: lit ? 0.75 : 0,
      }),
    )
  return mats.get(key)
}
function mesh(g, geo, c, x, y, z, lit = false) {
  const m = new T.Mesh(geo, mat(c, lit))
  m.position.set(x, y, z)
  m.castShadow = !lit
  m.receiveShadow = true
  g.add(m)
  return m
}
const box = (g, c, x, y, z, a, b, d, lit = false) => mesh(g, new T.BoxGeometry(a, b, d), c, x, y, z, lit)
const cyl = (g, c, x, y, z, r, h, lit = false) =>
  mesh(g, new T.CylinderGeometry(r, r * 0.94, h, 12), c, x, y, z, lit)
const ring = (g, c, x, y, z, r, w, lit = true) =>
  mesh(g, new T.TorusGeometry(r, w, 7, 28), c, x, y, z, lit)
const orb = (g, c, x, y, z, r, lit = false) => mesh(g, new T.IcosahedronGeometry(r, 1), c, x, y, z, lit)
function handheld(id) {
  const g = new T.Group(),
    item = expandedGear[id],
    color = colors[id] || item?.color || 0x65b9ba
  if (item?.kind === 'grenade') {
    cyl(g, base, 0, 0.02, 0, 0.067, 0.17)
    cyl(g, metal, 0, 0.115, 0, 0.064, 0.028)
    cyl(g, metal, 0, -0.073, 0, 0.068, 0.035)
    for (let i = 0; i < 3; i++) cyl(g, color, 0, -0.044 + i * 0.047, 0, 0.069, 0.016, true)
    box(g, dark, 0.052, 0.092, 0, 0.034, 0.083, 0.048)
    ring(g, metal, 0.05, 0.134, 0, 0.033, 0.006, false)
  } else if (id === 'homerun_bat' || id === 'harpoon') {
    const k = cyl(g, metal, 0, 0.04, -0.26, 0.036, 0.52)
    k.rotation.x = Math.PI / 2
    for (let i = 0; i < 6; i++) {
      const k = cyl(g, dark, 0, 0.04, 0.02 + i * 0.018, 0.04, 0.014)
      k.rotation.x = Math.PI / 2
    }
    const tip = cyl(g, color, 0, 0.04, -0.5, 0.052, 0.11, true)
    tip.rotation.x = Math.PI / 2
  } else if (
    [
      'jetpack',
      'juggernaut',
      'double_jump',
      'speed_boost',
      'medical_defib',
      'cure',
      'reverse',
      'false_death',
      'cloak',
      'prop_disguise',
      'randomat',
    ].includes(id)
  ) {
    box(g, dark, 0, 0.045, -0.055, 0.145, 0.14, 0.22)
    box(g, metal, 0, 0.065, -0.055, 0.159, 0.087, 0.24)
    box(g, color, 0, 0.111, -0.045, 0.09, 0.017, 0.075, true)
    for (let i = 0; i < 4; i++) box(g, base, -0.063, 0.096, -0.12 + i * 0.04, 0.02, 0.03, 0.014)
    for (let x of [-0.09, 0.09]) cyl(g, metal, x, 0.04, -0.055, 0.024, 0.12)
  } else {
    box(g, dark, 0, -0.025, 0.02, 0.064, 0.16, 0.08).rotation.x = -0.2
    box(g, base, 0, 0.07, -0.1, 0.135, 0.104, 0.28)
    box(g, metal, 0, 0.12, -0.09, 0.12, 0.045, 0.26)
    const barrel = cyl(g, metal, 0, 0.07, -0.27, 0.043, 0.15)
    barrel.rotation.x = Math.PI / 2
    for (let i = 0; i < 3; i++) {
      const r = ring(g, color, 0, 0.07, -0.24 - i * 0.045, 0.052, 0.009)
      r.rotation.y = 0
    }
    box(g, color, 0, 0.15, -0.035, 0.07, 0.01, 0.09, true)
    box(g, dark, 0, 0.047, 0.06, 0.14, 0.095, 0.042)
  }
  return g
}
function world(id) {
  const g = new T.Group(),
    c = colors[id] || 0xd9a56e
  if (id === 'projectile') return handheld('incendiary')
  if (id === 'smoke' || id === 'incendiary') {
    if (id === 'smoke') {
      const material = new T.MeshBasicMaterial({
        color: 0xc0c9cc,
        transparent: true,
        opacity: 0.17,
        depthWrite: false,
      })
      const geo = new T.SphereGeometry(1, 9, 7)
      for (let i = 0; i < 14; i++) {
        const p = new T.Mesh(geo, material),
          a = i * 2.4
        const rad = i < 4 ? 0.7 : 1.8
        p.position.set(Math.sin(a) * rad, 0.35 + (i % 4) * 0.42, Math.cos(a) * rad)
        p.scale.set(1.65, 1.1, 1.65)
        g.add(p)
      }
    } else {
      const m = ring(g, c, 0, -0.24, 0, 3.7, 0.04)
      m.rotation.x = Math.PI / 2
      for (let i = 0; i < 13; i++) {
        const a = i * 2.4,
          rad = 1 + (i % 4) * 0.75
        orb(g, c, Math.cos(a) * rad, -0.14, Math.sin(a) * rad, 0.16, true)
      }
    }
  } else if (id === 'portal' || id === 'ward' || id === 'gravity_bomb' || id === 'cluster_pulse') {
    cyl(g, base, 0, -0.18, 0, 0.54, 0.12)
    const r = ring(g, c, 0, -0.1, 0, 0.61, 0.055)
    r.rotation.x = Math.PI / 2
    if (id === 'portal') {
      for (let s of [-1, 1]) box(g, metal, s * 0.55, 0.38, 0, 0.13, 1.35, 0.2)
      ring(g, c, 0, 0.53, 0, 0.64, 0.043)
    } else {
      orb(g, c, 0, 0.25, 0, 0.26, true)
      const r = ring(g, c, 0, 0.25, 0, 0.43, 0.035)
      r.rotation.x = Math.PI / 3
    }
  } else if (['seeker', 'skitter', 'boomer', 'sentinel', 'turret'].includes(id)) {
    cyl(g, base, 0, -0.13, 0, 0.34, 0.17)
    orb(g, metal, 0, 0.14, 0, 0.28)
    box(g, c, 0, 0.16, -0.24, 0.21, 0.08, 0.04, true)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      const k = box(g, metal, Math.sin(a) * 0.35, -0.11, Math.cos(a) * 0.35, 0.14, 0.1, 0.29)
      k.rotation.y = a
      orb(g, c, Math.sin(a) * 0.47, -0.08, Math.cos(a) * 0.47, 0.048, true)
    }
    if (id === 'turret') {
      const gun = cyl(g, dark, 0, 0.23, -0.32, 0.075, 0.46)
      gun.rotation.x = Math.PI / 2
      ring(g, c, 0, 0.23, -0.55, 0.08, 0.014)
    }
  } else if (['tripmine', 'laser_mine', 'slam_mine', 'ceiling_snare'].includes(id)) {
    cyl(g, dark, 0, -0.23, 0, 0.24, 0.1)
    cyl(g, metal, 0, -0.14, 0, 0.19, 0.09)
    orb(g, c, 0, -0.05, 0, 0.055, true)
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1
      box(g, base, Math.sin(a) * 0.19, -0.18, Math.cos(a) * 0.19, 0.082, 0.066, 0.082)
    }
  } else {
    box(g, base, 0, -0.04, 0, 0.55, 0.43, 0.44)
    box(g, metal, 0, 0.19, 0, 0.58, 0.13, 0.46)
    box(g, c, 0, 0.07, -0.235, 0.21, 0.1, 0.025, true)
    for (let x of [-0.22, 0.22]) for (let z of [-0.17, 0.17]) box(g, dark, x, -0.24, z, 0.12, 0.12, 0.12)
    if (id === 'shrine' || id === 'radio' || id === 'decoy') {
      cyl(g, metal, 0, 0.48, 0, 0.035, 0.48)
      orb(g, c, 0, 0.72, 0, 0.075, true)
    }
  }
  return g
}
export function expandedModel(id, device = false) {
  const key = (device ? 'd/' : 'h/') + id
  if (!cache.has(key)) cache.set(key, device ? world(id) : handheld(id))
  return cache.get(key).clone()
}
