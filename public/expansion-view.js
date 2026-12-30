// Original procedural, reusable tactical device meshes. No Workshop models or icons.
import * as T from 'three'
import { expandedGear } from './expansion.js'
import { tacticalGrenades as TG, smokeShape } from './grenades.js'
const cache = new Map()
const dark = 0x17232a,
  metal = 0x526773,
  base = 0x29373e
const colors = {
  ...Object.fromEntries(Object.entries(TG).map(([id, item]) => [id, item.color])),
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
  if (['scanner','defuser','disguiser','teleporter','sabotage'].includes(id)) {
    const tone = { scanner:0x43cbd2, defuser:0x7fefad, disguiser:0xa990ff, teleporter:0x5aaaff, sabotage:0xff8351 }[id]
    box(g,dark,0,0.01,0.03,0.12,0.15,0.13)
    box(g,metal,0,0.078,-0.07,0.19,0.12,0.24)
    box(g,0x122530,0,0.15,-0.065,0.14,0.015,0.13)
    box(g,tone,0,0.162,-0.095,0.095,0.012,0.063,true)
    for(let i=0;i<4;i++) box(g, tone, -0.048+i*0.032,0.16,0.005,0.016,0.01,0.018,true)
    const antenna=cyl(g,metal,0.07,0.16,-0.18,0.013,0.14);antenna.rotation.x=0.5
  } else if(id === 'binoculars') {
    for(const x of [-0.074,0.074]){
      const barrel = cyl(g,dark,x,0.06,-0.12,0.067,0.26);barrel.rotation.x=Math.PI/2
      ring(g,metal,x,0.06,-0.25,0.060,0.012,false)
      const lens=cyl(g,0x458cbe,x,0.06,-0.258,0.048,0.019,true);lens.rotation.x=Math.PI/2
    }
    box(g,metal,0,0.06,-0.08,0.10,0.075,0.11)
    cyl(g,base,0,0.11,-0.07,0.023,0.04)
  } else if(['c4_bomb','health_station','jihad'].includes(id)) {
    const tone=id==='health_station'?0x5ee09b:0xff7054
    box(g,base,0,0.026,-0.05,0.26,0.17,0.24)
    box(g,metal,0,0.12,-0.05,0.265,0.055,0.23)
    box(g,dark,0,0.155,-0.08,0.17,0.012,0.09)
    box(g,tone,0,0.166,-0.08,0.11,0.009,0.061,true)
    for(const x of [-0.095,0.095]) box(g,tone,x,0.026,-0.05,0.037,0.18,0.24,false)
  } else if(id === 'magnet' || id === 'poltergeist') {
    box(g,dark,0,-0.02,0.04,0.084,0.18,0.10)
    box(g,metal,0,0.07,-0.13,0.11,0.11,0.37)
    for(const x of [-0.06,0.06]) {
      box(g,base,x,0.07,-0.29,0.05,0.09,0.19)
      box(g,0x65d3f4,x,0.07,-0.39,0.037,0.055,0.04,true)
    }
    ring(g,0x65d3f4,0,0.07,-0.34,0.07,0.009)
  } else if (id === 'molotov') {
    cyl(g, 0x705b32, 0, -0.005, 0, 0.065, 0.19)
    cyl(g, 0xc49a56, 0, 0.015, 0, 0.067, 0.081)
    cyl(g, 0x705b32, 0, 0.12, 0, 0.031, 0.095)
    box(g, 0xd7c9a7, 0.014, 0.188, 0, 0.041, 0.075, 0.038).rotation.z = -0.4
    orb(g, color, 0.02, 0.22, 0, 0.018, true)
  } else if (id === 'he_grenade') {
    orb(g, 0x3b513e, 0, 0, 0, 0.092)
    for (const y of [-0.045, 0, 0.045]) cyl(g, 0x657d51, 0, y, 0, 0.082, 0.014)
    box(g, metal, 0.041, 0.082, 0, 0.032, 0.094, 0.05)
    ring(g, metal, 0.043, 0.135, 0, 0.032, 0.006, false)
  } else if (item?.kind === 'grenade') {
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
  } else if (['medical_defib', 'defib', 'cure', 'reverse'].includes(id)) {
    box(g, dark, 0, 0, 0.015, 0.12, 0.16, 0.13)
    box(g, 0xb6c4bf, 0, 0.074, -0.10, 0.20, 0.11, 0.23)
    box(g, color, 0, 0.135, -0.07, 0.13, 0.014, 0.065, true)
    for (const side of [-1,1]) {
      box(g, metal, side*0.074, 0.06, -0.24, 0.057, 0.08, 0.16)
      box(g, 0xe5bd6d, side*0.074, 0.055, -0.33, 0.05, 0.065, 0.025)
    }
  } else if (['grappling_hook', 'grapple', 'poltergeist', 'portal_gun', 'grapple_gun', 'stealth_sniper'].includes(id)) {
    box(g, dark, 0, -0.04, 0.01, 0.075, 0.16, 0.085)
    box(g, base, 0, 0.07, -0.13, 0.145, 0.12, 0.32)
    const barrel = cyl(g, metal, 0, 0.074, -0.37, 0.045, 0.24); barrel.rotation.x = Math.PI/2
    for(let i=0;i<4;i++) ring(g, color, 0, 0.074, -0.28-i*0.042, 0.052, 0.009)
    for (const side of [-1,1]) box(g,color,side*0.08,0.075,-0.22,0.018,0.035,0.14,true)
    box(g, metal,0,0.16,-0.09,0.13,0.06,0.12)
  } else if (id === 'prop_disguise' || id === 'cloak') {
    box(g, dark, 0, -0.018, 0.035, 0.09, 0.15, 0.115)
    box(g, metal, 0, 0.07, -0.065, 0.21, 0.13, 0.24)
    box(g, 0x122c39,0,0.149,-0.07,0.158,0.019,0.14)
    box(g,color,0,0.162,-0.07,0.113,0.009,0.096,true)
    for(const side of [-1,1]) {
      const antenna = cyl(g,metal,side*0.095,0.12,-0.19,0.019,0.23); antenna.rotation.x=Math.PI/4
      orb(g,color,side*0.095,0.20,-0.27,0.022,true)
    }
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
  const hash = [...id].reduce((v,c) => ((v*31+c.charCodeAt(0))>>>0),0)
  if (item?.kind !== 'grenade') {
    for (let i=0; i<2+hash%4; i++) box(g, color, -0.083, 0.075, -0.025-i*0.029, 0.012, 0.021, 0.018, true)
    if (item?.kind === 'place') {
      box(g, metal, -0.095, 0.03, -0.09, 0.045, 0.075, 0.17)
      box(g, metal, 0.095, 0.03, -0.09, 0.045, 0.075, 0.17)
    }
  }
  return g
}
function world(id) {
  const g = new T.Group(),
    c = colors[id] || 0xd9a56e
  if(id==='vent'){
    box(g,dark,0,.048,0,1.35,.096,1.1);box(g,metal,0,.105,0,1.2,.055,.98)
    for(let i=0;i<7;i++)box(g,dark,0,.14,(i-3)*.13,1.03,.025,.063)
    for(let x of [-.53,.53])box(g,0xe3b54f,x,.15,0,.06,.025,.94,true)
    return g
  }
  if(id==='power'){
    box(g,dark,0,.08,0,.76,.16,.7);box(g,metal,0,.48,0,.36,.82,.32)
    box(g,base,0,.92,0,.8,.44,.34);box(g,0x19232b,0,.95,-.187,.69,.34,.035)
    for(let i=0;i<5;i++){const x=(i-2)*.122;box(g,0x6f7982,x,.95,-.21,.078,.22,.045);box(g,0xf1b64b,x,.99,-.245,.052,.092,.034,true)}
    box(g,0xe3b54f,0,.72,-.19,.64,.052,.028);orb(g,0x72dcff,.31,1.1,-.21,.035,true)
    return g
  }
  if(id==='emergency'||id==='supply'||id==='task'||id==='reset'){
    box(g,dark,0,.07,0,.72,.14,.65);box(g,metal,0,.42,0,.29,.72,.29);box(g,base,0,.82,0,.68,.18,.56)
    if(id==='emergency'){cyl(g,0x8f1e24,0,.96,0,.18,.13);orb(g,0xff453a,0,1.04,0,.105,true)}
    else{box(g,0x15323b,0,.96,0,.51,.08,.38);box(g,0x5ad2d4,0,1.02,0,.38,.025,.27,true)}
    return g
  }
  if(id==='security'){
    box(g,dark,0,.15,0,.65,.3,.66);box(g,metal,0,.62,0,.76,.43,.65)
    orb(g,0xff4a35,0,.67,-.36,.12,true);for(const x of [-.48,.48])cyl(g,0x242f39,x,.63,0,.24,.13)
    return g
  }
  if(id==='casing'){
    for(let i=0;i<3;i++){const c=cyl(g,0xc4a15a,(i-1)*.12,.03,(i%2)*.12,.035,.115);c.rotation.z=Math.PI/2}
    return g
  }
  if(id==='relay'||id==='relay_done'||id==='relay_blocked'){
    const lit=id==='relay_done'?0x6bbd87:id==='relay_blocked'?0xff6650:0xe7b657
    box(g,dark,0,.08,0,.66,.15,.55)
    box(g,base,0,.44,0,.46,.68,.40)
    box(g,metal,0,.81,0,.56,.14,.46)
    box(g,0x17252a,0,.62,-.218,.29,.23,.035)
    box(g,lit,0,.65,-.24,.24,.052,.016,true)
    for(let i=0;i<3;i++)box(g,i===2?lit:0x777d75,(i-1)*.073,.5,-.234,.042,.03,.020,true)
    cyl(g,metal,.16,1.03,.08,.024,.37)
    orb(g,lit,.16,1.22,.08,.047,true)
    return g
  }
  if (id === 'projectile') return handheld('incendiary')
  if (id === 'decoy_grenade') return handheld(id)
  if (id === 'buggy' || id === 'cart') {
    const buggy = id === 'buggy', paint = buggy ? 0xdd9143 : 0x4f9ca3
    const length = buggy ? 1.75 : 1.42, width = buggy ? 1.04 : 0.89
    box(g, dark, 0, 0.31, 0, width, 0.15, length)
    box(g, paint, 0, 0.47, -0.44, width*0.91, 0.24, length*0.43)
    box(g, base, 0, 0.52, 0.26, 0.46, 0.13, 0.41)
    box(g, dark, 0, 0.79, 0.43, 0.46, 0.50, 0.12)
    for(const x of [-width/2,width/2]) for(const z of [-length*0.34,length*0.34]) {
      const tire=cyl(g,0x1a1d23,x,0.32,z,0.29,0.21);tire.rotation.z=Math.PI/2
      const hub=cyl(g,metal,x+Math.sign(x)*0.115,0.32,z,0.14,0.025);hub.rotation.z=Math.PI/2
    }
    for(const x of [-width*0.40,width*0.40]) {
      box(g, 0xfbf0b5, x, 0.51, -length*0.51, 0.15, 0.09, 0.035,true)
      box(g, 0xd94a37, x, 0.42, length*0.51, 0.14, 0.08, 0.035,true)
    }
    const steering=ring(g,dark,0,0.75,-0.19,0.16,0.026,false);steering.rotation.x=-0.7
    if(buggy) for(const x of [-0.43,0.43]) {
      box(g, metal,x,0.8,0.5,0.055,0.9,0.055)
      box(g, metal,x,1.22,0.0,0.055,0.055,1.0)
    }
  } else if (id === 'smoke') {
    // Two batched clouds: opaque matte core plus irregular soft fringe. No per-puff
    // draw calls and no transparent geometry conversion by batchObject.
    const geo = new T.SphereGeometry(1, 18, 12)
    const puffs = new T.InstancedMesh(geo, new T.MeshLambertMaterial({ color: 0xffffff }), 36)
    const fringe = new T.InstancedMesh(geo, new T.MeshBasicMaterial({
      color: 0xc8cdce, transparent: true, opacity: 0.18, depthWrite: false,
    }), 28)
    const obj = new T.Object3D(), color = new T.Color()
    const { radius, height, center } = smokeShape
    for (let i = 0; i < 36; i++) {
      const angle = i * 2.399963, rad = i === 0 ? 0 : radius * (0.28 + 0.34 * ((i % 7) / 6))
      const size = i === 0 ? radius * 0.66 : radius * (0.31 + 0.10 * ((i % 5) / 4))
      obj.position.set(Math.cos(angle) * rad, center + ((i % 5) - 2) * 0.34, Math.sin(angle) * rad)
      obj.scale.set(size, i === 0 ? height * 0.88 : height * (0.62 + 0.1 * (i % 3)), size * (0.85 + (i % 3) * 0.08))
      obj.updateMatrix()
      puffs.setMatrixAt(i, obj.matrix)
      color.setHSL(0.53, 0.035, 0.63 + ((i * 13) % 11) * 0.019)
      puffs.setColorAt(i, color)
    }
    for (let i = 0; i < 28; i++) {
      const angle = i * 2.399963
      obj.position.set(Math.cos(angle) * radius * 0.66, center + (i % 4) * 0.35, Math.sin(angle) * radius * 0.66)
      obj.scale.set(radius * 0.36, height * 0.73, radius * 0.36)
      obj.updateMatrix(); fringe.setMatrixAt(i, obj.matrix)
    }
    puffs.instanceMatrix.needsUpdate = fringe.instanceMatrix.needsUpdate = true
    puffs.instanceColor.needsUpdate = true
    g.add(puffs, fringe)
  } else if (id === 'molotov') {
    const radius = TG.molotov.radius
    const ground = new T.Mesh(new T.CircleGeometry(radius, 48), new T.MeshBasicMaterial({
      color: 0xdb4a14, transparent: true, opacity: 0.19, depthWrite: false, side: T.DoubleSide,
    }))
    ground.rotation.x = -Math.PI / 2
    ground.position.y = 0.015
    g.add(ground)
    const flames = new T.InstancedMesh(new T.ConeGeometry(1, 1, 9), new T.MeshBasicMaterial({ color: 0xffffff }), 88)
    const obj = new T.Object3D(), color = new T.Color()
    for (let i = 0; i < 88; i++) {
      const a = i * 2.399963, distance = Math.sqrt((i + 0.5) / 88) * radius * 0.94
      const h = 0.60 + ((i * 17) % 13) * 0.14
      obj.position.set(Math.cos(a) * distance, h * 0.39, Math.sin(a) * distance)
      obj.scale.set(0.36 + (i % 5) * 0.09, h, 0.36 + (i % 4) * 0.08)
      obj.rotation.set(Math.sin(a) * 0.18, a, Math.cos(a) * 0.18)
      obj.updateMatrix()
      flames.setMatrixAt(i, obj.matrix)
      color.set([0xffa72d, 0xff6c21, 0xffd363, 0xec4819][i % 4])
      flames.setColorAt(i, color)
    }
    flames.instanceMatrix.needsUpdate = flames.instanceColor.needsUpdate = true
    g.add(flames)
    const sparks = new T.InstancedMesh(new T.IcosahedronGeometry(1,0), new T.MeshBasicMaterial({color:0xffd384}), 56)
    for(let i=0;i<56;i++){
      const a=i*2.399963, d=Math.sqrt((i+0.5)/56)*radius
      obj.position.set(Math.cos(a)*d,0.8+(i%7)*0.27,Math.sin(a)*d)
      obj.scale.setScalar(0.025+(i%3)*0.015); obj.updateMatrix(); sparks.setMatrixAt(i,obj.matrix)
    }
    sparks.instanceMatrix.needsUpdate=true
    sparks.userData.embers=true
    g.add(sparks)
  } else if (id === 'incendiary') {
    const m = ring(g, c, 0, -0.24, 0, 3.7, 0.04)
    m.rotation.x = Math.PI / 2
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4,
        rad = 1 + (i % 4) * 0.75
      orb(g, c, Math.cos(a) * rad, -0.14, Math.sin(a) * rad, 0.16, true)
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
  if (!cache.has(key)) {
    const model = device ? world(id) : handheld(id)
    if (device && ['smoke', 'molotov'].includes(id))
      model.traverse((n) => { if (n.isMesh) n.userData.cachedModel = true })
    cache.set(key, model)
  }
  return cache.get(key).clone()
}
