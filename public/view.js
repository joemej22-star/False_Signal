import { TACTICS, BLACKOUT_COLOR, blackoutActive, visibleProfile } from './tactics.js'
import {isRegularWeapon,combatLock} from './deduction.js'
import { sprayFor, sprayIndex } from './combat-extra.js'
import { expandedGear, detective } from './expansion.js'
import { smokeObscures, insideSmoke } from './grenades.js'
import { expandedModel } from './expansion-view.js'
import { firearms, isPistol, isLongGun, fallbackGun } from './arsenal.js'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { box, round, tube, ball, asset, outfit, prop, preload, loadSkin, skinReady } from './models.js'
import { label, traitor, roles, weaponFiles, clamp, direction, mutations, mapTheme } from './rules.js'
import { layout } from './maps.js'
import { importedScenery } from './imported-world.js'
import {
  LocalMotion,
  PoseTrack,
  SnapshotClock,
  ResolutionBudget,
  zoomable,
  scope,
  spreadFor,
  kicks,
  smoothing,
} from './handling.js'
import { Impacts } from './effects.js'
import { classicWeapon, classicVersion, makeAnimator, classicAvailable, preloadClassicCharacter } from './classic-assets.js'
// Collapse rigid subassemblies while leaving pivots and imported textured meshes intact.
const batchCache = new Map()
function batchObject(g, key) {
  if (batchCache.has(key)) return batchCache.get(key).clone()
  let groups = new Map()
  g.updateMatrixWorld(true)
  const inv = g.matrixWorld.clone().invert()
  g.traverse((n) => {
    if (!n.isMesh || n.isSkinnedMesh || n.material.map || !n.material.color) return
    let f = n.geometry.index ? n.geometry.toNonIndexed() : n.geometry.clone()
    f.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, n.matrixWorld))
    let k = n.material.emissive?.getHex() ? 'lit' : n.material.metalness > 0.4 ? 'metal' : 'matte'
    let color = n.material.color,
      arr = new Float32Array(f.attributes.position.count * 3)
    for (let i = 0; i < arr.length; i += 3) color.toArray(arr, i)
    f.setAttribute('color', new T.BufferAttribute(arr, 3))
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(f)
  })
  if (!groups.size) return g
  let root = new T.Group()
  for (let [k, geo] of groups) {
    let mat =
      k === 'lit'
        ? new T.MeshBasicMaterial({ vertexColors: true })
        : new T.MeshStandardMaterial({
            vertexColors: true,
            roughness: k === 'metal' ? 0.33 : 0.75,
            metalness: k === 'metal' ? 0.63 : 0.08,
          })
    let mesh = new T.Mesh(mergeGeometries(geo), mat)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.userData.batched = true
    root.add(mesh)
    geo.forEach((x) => x.dispose())
  }
  batchCache.set(key, root)
  return root.clone()
}
const V = (...v) => new T.Vector3(...v),
  rad = Math.PI / 2,
  $ = (s) => document.querySelector(s)
const loader = new T.TextureLoader(),
  tiles = new Map()
let models
// A cosmetic preview does not need the arsenal, imported maps or game physics.
export function loadLockerAssets(user) {
  return user.skin ? loadSkin(user.skin) : preloadClassicCharacter()
}
export function loadAssets() {
  return (models ??= preload())
}
function renderer(canvas, alpha = false, antialias = true) {
  let r = new T.WebGLRenderer({ canvas, alpha, powerPreference: 'high-performance', antialias })
  r.toneMapping = T.ACESFilmicToneMapping
  r.toneMappingExposure = 1.14
  r.shadowMap.enabled = true
  r.shadowMap.autoUpdate = false
  r.shadowMap.type = T.PCFSoftShadowMap
  return r
}
export function locker(canvas, user) {
  let r = renderer(canvas, true, false),
    s = new T.Scene(),
    c = new T.PerspectiveCamera(34, 1, 0.02, 50)
  c.position.set(0, 1.09, 3.75)
  c.lookAt(0, 0.93, 0)
  let g = outfit(user.color, user.hat, false, true, user.skin)
  const idle = makeAnimator(g)
  idle?.play('idle')
  let lastTime = performance.now()
  g.rotation.y = 3.03
  s.add(g)
  const key = new T.DirectionalLight(0xd8eaff, 3.1),
    rim = new T.DirectionalLight(0xff4532, 3.5)
  key.position.set(-3, 5, 2)
  rim.position.set(3, 1, -2)
  const fill = new T.DirectionalLight(0xd9eaff, 1.55)
  fill.position.set(2, 2.4, 4)
  s.add(key, rim, fill, new T.HemisphereLight(0xf3fcff, 0xb6caec, 1.7))
  const pad = new T.Mesh(
    new T.CylinderGeometry(0.68, 0.71, 0.058, 48),
    new T.MeshStandardMaterial({ color: 0x232b34 }),
  )
  pad.position.y = -0.036
  s.add(pad)
  let held = false,
    frame
  canvas.onpointerdown = (e) => {
    held = true
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove = (e) => {
    if (held) g.rotation.y += e.movementX * 0.014
  }
  canvas.onpointerup = () => (held = false)
  function run() {
    if (!canvas.isConnected) return
    if (performance.now() - lastTime < 33) {
      frame = requestAnimationFrame(run)
      return
    }
    let w = canvas.clientWidth,
      h = canvas.clientHeight
    if (w && h) {
      if (canvas.width !== w || canvas.height !== h) {
        r.setSize(w, h, false)
        c.aspect = w / h
        c.updateProjectionMatrix()
      }
      const time = performance.now()
      idle?.update(Math.min(0.08, (time - lastTime) / 1000))
      lastTime = time
      g.position.y = 0.004 * Math.sin(performance.now() * 0.002)
      r.render(s, c)
    }
    frame = requestAnimationFrame(run)
  }
  run()
  return () => {
    cancelAnimationFrame(frame)
    idle?.dispose()
    r.dispose()
    r.forceContextLoss()
  }
}
function tile(name, type = 'albedo') {
  let k = name + type
  if (tiles.has(k)) return tiles.get(k)
  let tex = loader.load('/assets/textures/' + name + '_' + type + '.png')
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.anisotropy = 2
  if (type === 'albedo') tex.colorSpace = T.SRGBColorSpace
  tiles.set(k, tex)
  return tex
}
function palette(index, used) {
  const colors = {
    plaster: 0xd5bfac,
    metal: 0x455769,
    edge: 0x8999ac,
    bronze: 0x8d5b36,
    brass: 0xc08a45,
    slate: 0x273743,
    hedge: 0x274032,
    cargo: 0x297690,
    oxide: 0xa7442b,
    books: 0x56301f,
    warm: 0xffc772,
    red: 0xff271e,
    cyan: 0x50eaff,
    screen: 0x1d4d56,
    glass: 0x72b1c6,
  }
  const names = {
    ...(index === 1 ? { metal: 'snow_metal' } : {}),
    cobble: 'cobblestone',
    oak: 'oak_wood',
    concrete: 'concrete_bunker',
    snow: 'snow_metal',
    carpet: 'carpet_royal',
    sand: 'sandstone_temple',
    plaster: 'concrete_bunker',
    books: 'oak_wood',
    slate: 'snow_metal',
  }
  const out = {}
  for (let k of new Set([...Object.keys(colors), ...Object.keys(names)])) {
    let lit = ['warm', 'red', 'cyan', 'screen'].includes(k),
      name = names[k]
    let o = {
      color: colors[k] || 0xffffff,
      roughness: 0.83,
      metalness: ['metal', 'bronze', 'brass', 'edge'].includes(k) ? 0.52 : 0.06,
    }
    if (
      name &&
      (used.has(k) || ['oak', 'slate', 'carpet', 'metal'].includes(k)) &&
      !(k === 'sand' && index !== 2) &&
      !(['slate', 'books', 'carpet', 'plaster', 'cobble'].includes(k) && index !== 0) &&
      !(k === 'snow' && index !== 1)
    ) {
      o.map = tile(name)
      o.userData = { source: name }
      o.normalScale = new T.Vector2(0.58, 0.58)
    }
    if (lit) {
      o.emissive = o.color
      o.emissiveIntensity = k === 'screen' ? 0.72 : 2
    }
    if (k === 'glass')
      Object.assign(o, {
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
        roughness: 0.17,
        side: T.DoubleSide,
      })
    out[k] = new T.MeshStandardMaterial(o)
  }
  return out
}
function geom(b) {
  const g = new T.BoxGeometry(b.w, b.h, b.d),
    n = g.attributes.normal,
    uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) {
    let w = Math.abs(n.getX(i)) ? b.d : b.w,
      h = Math.abs(n.getY(i)) ? b.d : b.h
    let x = Math.abs(n.getX(i)) ? b.z : b.x,
      y = Math.abs(n.getY(i)) ? b.z : b.y
    uv.setXY(i, (x + (uv.getX(i) - 0.5) * w) / 4, (y + (uv.getY(i) - 0.5) * h) / 4)
  }
  if (b.rotz) g.rotateZ(b.rotz)
  return g.translate(b.x, b.y, b.z)
}
function sign(b) {
  const canvas = document.createElement('canvas')
  canvas.width = 720
  canvas.height = 104
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#0c1820'
  ctx.fillRect(0, 0, 720, 104)
  ctx.strokeStyle = '#cb9f67'
  ctx.lineWidth = 5
  ctx.strokeRect(5, 5, 710, 94)
  ctx.fillStyle = '#f9dfae'
  ctx.textAlign = 'center'
  ctx.font = 'bold 65px monospace'
  ctx.fillText(b.text, 360, 74, 662)
  let t = new T.CanvasTexture(canvas)
  t.colorSpace = T.SRGBColorSpace
  let m = new T.Mesh(
    new T.PlaneGeometry(b.w, b.w * 0.145),
    new T.MeshBasicMaterial({ map: t, side: T.DoubleSide }),
  )
  m.position.set(b.x, b.y, b.z)
  m.rotation.y = b.angle
  return m
}
function scenery(scene, map) {
  let mats = palette(map.index, new Set([...map.boxes, ...map.decor].map((o) => o.m))),
    groups = {},
    panels = {},
    blocks = [],
    solids = []
  function add(b) {
    if (!b.k) {
      ;(groups[b.m] ??= []).push(geom(b))
      return
    }
    let root = new T.Group(),
      m = new T.Mesh(geom(b), mats[b.m])
    m.castShadow = m.receiveShadow = true
    root.add(m)
    scene.add(root)
    panels[b.k] = root
    const bit = (x, y, z, w, h, d, k) => {
      let e = new T.Mesh(geom({ x: b.x + x, y: b.y + y, z: b.z + z, w, h, d }), mats[k])
      e.receiveShadow = true
      root.add(e)
    }
    if (b.k === 'hidden') {
      if (map.index === 0) {
        for (let i = 0; i < 5; i++)
          for (let j = -6; j <= 6; j++)
            bit(
              j * 0.21,
              -1.24 + i * 0.57,
              0.133,
              0.185,
              0.32 + Math.abs(j % 3) * 0.06,
              0.11,
              ['slate', 'bronze', 'carpet', 'hedge'][Math.abs(i + j) % 4],
            )
        for (let i = 0; i < 6; i++) bit(0, -1.51 + i * 0.57, 0.148, 3, 0.07, 0.15, 'oak')
      }
      return
    }
    if (b.k.startsWith('glass')) {
      for (let j of [-1, 1]) bit(j * b.w * 0.18, 0, 0, 0.033, b.h, 0.12, 'metal')
      bit(0, 0.39, 0, b.w, 0.035, 0.13, 'metal')
      return
    }
    if (b.k === 'pit') return
    let timber = map.index === 0
    for (let side of [-1, 1]) {
      let width = b.w / 2,
        mid = (side * width) / 2,
        face = timber ? 'bronze' : 'edge',
        lip = timber ? 'oak' : 'metal'
      for (let scale of [-1, 1]) {
        let z = scale * 0.16
        for (let j of [-1, 1]) {
          bit(mid + width * 0.432 * j, 0, z, 0.096, 3.04, 0.09, lip)
          bit(mid, j * 1.425, z, width - 0.11, 0.122, 0.1, lip)
          bit(mid, j * 0.715, z, width - 0.45, 1.06, 0.088, face)
          bit(mid, j * 0.715, z * 1.1, width - 0.55, 0.943, 0.116, lip)
          bit(mid, j * 1.21, z * 1.52, width - 0.56, 0.025, 0.019, face)
        }
        bit(mid, 0, z, width - 0.22, 0.144, 0.11, lip)
        bit(side * 0.14, -0.15, z * 1.38, 0.115, 0.49, 0.108, face)
        bit(side * 0.136, -0.13, z * 1.84, 0.055, 0.29, 0.1, 'brass')
        bit(side * 0.032, 0, z, 0.044, 3.02, 0.052, 'slate')
        if (!timber)
          bit(mid, 0.747, z * 1.48, width * 0.42, 0.09, 0.08, map.index === 1 ? 'cyan' : 'warm')
      }
    }
  }
  for (let b of map.boxes) {
    add(b)
    blocks.push([
      new T.Box3(
        V(b.x - b.w / 2, b.y - b.h / 2, b.z - b.d / 2),
        V(b.x + b.w / 2, b.y + b.h / 2, b.z + b.d / 2),
      ),
      b.k,
    ])
    if (b.m === 'books' && !b.k) {
      let across = b.w > b.d
      for (let j = 0; j < 5; j++) {
        for (let i = 0; i < 12; i++) {
          let offset = (i - 5.5) * 0.22,
            ht = 0.29 + (0.13 * ((j + i * 3) % 4)) / 3
          for (let side of [-1, 1])
            add({
              x: b.x + (across ? offset : (side * b.w) / 2),
              y: 0.28 + j * 0.54,
              z: b.z + (across ? (side * b.d) / 2 : offset),
              w: across ? 0.18 : 0.12,
              h: ht,
              d: across ? 0.12 : 0.18,
              m: ['slate', 'carpet', 'bronze', 'hedge'][(i * j + i + j) % 4],
            })
        }
        add({ ...b, y: j * 0.54 + 0.03, w: b.w + 0.21, h: 0.079, d: b.d + 0.21, m: 'oak' })
      }
    }
  }
  for (let d of map.decor) add(d)
  let detail = (x, y, z, w, h, d, m, rotz = 0) => add({ x, y, z, w, h, d, m, rotz })
  if (map.index === 0) {
    for (let x of [-8, 8]) {
      for (let k of [-1, 0, 1]) detail(x + k * 0.89, 5.8, 5.39, 0.095, 2.15, 0.16, 'oak')
      detail(x, 5.8, 5.4, 3, 0.105, 0.19, 'oak')
      for (let k of [-1, 1]) detail(x + 1.58 * k, 5.8, 5.36, 0.27, 2.46, 0.26, 'oak')
      for (let k of [-1, 1]) detail(x, 5.8 + k * 1.14, 5.4, 3.3, 0.18, 0.17, 'oak')
      for (let k of [-1, 1]) detail(x + k * 2.9, 8.7, 5.72, 6.77, 0.39, 0.6, 'slate', -k * 0.42)
      detail(x, 8.84, 5, 5, 1.26, 1.6, 'plaster')
      detail(x, 9.7, 4, 2.5, 1.24, 3.2, 'slate')
      detail(x, 10.02, 4, 1.22, 1, 1.85, 'bronze')
      for (let j of [-1, 1]) detail(x + j * 2.2, 7.08, 5.49, 0.18, 3.52, 0.26, 'oak')
    }
    for (let s of [-1, 1]) {
      for (let z of [-18, -13, -8, -3, 2, 7, 12, 17]) {
        detail(s * 23.9, 2.54, z, 0.45, 5.11, 0.5, 'oak')
        detail(s * 23.65, 2.8, z, 0.22, 0.59, 0.31, 'warm')
      }
      for (let j = 0; j < 6; j++) detail(s * (2.78 + j * 1.83), 7.66, 5.48, 0.19, 1.12, 0.28, 'oak')
      detail(s * 7, 7.99, 5.51, 13.6, 0.18, 0.43, 'oak')
    }
    for (let i = 0; i < 22; i++) {
      let a = i * 0.285
      detail(1.4 * Math.cos(a), 5.48, -1 + 1.4 * Math.sin(a), 0.11, 0.4, 0.11, 'warm')
    }
    detail(0, 6.94, -1, 0.069, 2.75, 0.069, 'brass')
    detail(0, 5.55, -1, 2.82, 0.14, 0.12, 'brass')
  }
  for (let s of [-1, 1])
    for (let i = 0; i < 9; i++) {
      let x = -22 + i * 5.5
      detail(x, 2.88, 21.91 * s, 0.54, 6.15, 0.43, map.index === 2 ? 'bronze' : 'metal')
      detail(x, 3.37, 21.65 * s, 0.18, 0.76, 0.23, map.index === 1 ? 'cyan' : 'warm')
    }
  // Trim, floor cues and recessed vent frames share a single draw per material.
  for (let s of [-1, 1]) {
    for (let z of [-9, 9]) {
      detail(s * 5, -0.75, z, 6, 0.12, 0.78, 'metal')
      detail(s * 5, -3.65, z, 6, 0.17, 0.76, 'metal')
    }
    for (let i = 0; i < 20; i++) {
      detail(s * 18, 0.012 - i * 0.2, 3.638 - i * 0.4, 3.45, 0.018, 0.051, 'brass')
    }
    if (map.index === 0) {
      for (let j = 0; j < 7; j++) detail(s * 7, 0.15 + j * 0.086, 5.26, 5.1, 0.03, 0.12, 'oak')
      for (let z of [-12, -8, -4, 0, 4]) {
        detail(s * 12.7, 0.23, z, 0.22, 0.43, 4, 'oak')
        detail(s * 12.7, 3.6, z, 0.22, 0.2, 4, 'oak')
      }
      for (let y of [3.23, 3.29, 3.93]) detail(0, y, 5.34, 5, 0.046, 0.14, 'brass')
      for (let i = -4; i <= 4; i++) detail(i * 0.353, 5.79, 5.41, 0.04, 2.4, 0.07, 'brass')
      for (let i of [-1, 1]) detail(0, 5.8 + i * 0.56, 5.41, 3.35, 0.04, 0.08, 'brass')
      for (let i = 0; i < 5; i++) detail(s * 2.47, 0.334 + i * 0.585, 5.5, 0.07, 0.035, 0.8, 'brass')
      detail(s * 2.16, 3.06, 5.99, 0.4, 0.055, 0.39, 'brass')
      for (let i = 0; i < 8; i++) detail(s * 2.44, 2.72 + i * 0.027, 5.86, 0.094, 0.016, 0.097, 'warm')
    } else if (map.index === 1) {
      for (let j = 0; j < 13; j++)
        detail(s * (j * 0.42 + 0.29), 3.88, 5.72, 0.182, 0.24, 0.066, 'brass', -0.47)
      for (let z of [-5.8, 5.8]) {
        detail(s * 2.08, 1.56, z, 0.19, 3.15, 0.18, 'edge')
        detail(s * 2.1, 2.3, z + 0.115, 0.072, 1.13, 0.07, 'cyan')
      }
      for (let j = 0; j < 24; j++) {
        detail(s * 8.12, 4.014, -12.4 + j * 1.07, 0.083, 0.022, 0.63, 'brass')
        detail(-7.33 + j * 0.64, 4.015, 9 + s * 0.94, 0.42, 0.023, 0.066, 'brass')
      }
      for (let j = 0; j < 19; j++) detail(s * 2.44, 0.017, 6 + j * 0.66, 0.105, 0.025, 0.43, 'brass')
    } else {
      for (let z of [10, 18]) {
        detail(s * 4, 5.66, z, 1.4, 0.25, 1.4, 'bronze')
        detail(s * 4, 0.64, z, 1.26, 0.21, 1.26, 'bronze')
        for (let i = 0; i < 5; i++) detail(s * 4, 1.01 + i * 0.8, z, 0.76, 0.07, 0.76, 'bronze')
      }
      for (let j = 0; j < 4; j++)
        detail(s * 1.43, 0.024, -4.56 - j * 1.33, 0.17, 0.05, 0.17, 'warm', 0.78)
      for (let i = 0; i < 6; i++)
        detail(s * (1.98 + i * 0.39), 5.92, 10.624, 0.198, 0.206, 0.065, 'brass', 0.78)
    }
  }
  for (let sw of map.switches.filter((x) => x.type === 'trap' || x.type === 'camera')) {
    detail(sw.x, 0.55, sw.z, 0.38, 1.11, 0.4, 'metal')
    detail(sw.x, 1.14, sw.z, 0.55, 0.22, 0.47, 'edge')
    detail(sw.x, 1.32, sw.z, 0.1, 0.3, 0.1, 'brass', 0.28)
    detail(sw.x - 0.053, 1.47, sw.z, 0.18, 0.12, 0.14, sw.type === 'trap' ? 'red' : 'cyan')
  }
  if (map.index === 0) {
    detail(0, 0.014, 7, 3.08, 0.021, 3.97, 'carpet')
    for (let s of [-1, 1]) detail(s * 1.39, 0.029, 7, 0.04, 0.012, 3.97, 'brass')
  }
  for (let [k, geos] of Object.entries(groups)) {
    let m = new T.Mesh(mergeGeometries(geos), mats[k])
    m.receiveShadow = true
    m.castShadow = !['cyan', 'warm', 'red', 'screen'].includes(k)
    scene.add(m)
    solids.push(m)
    geos.forEach((g) => g.dispose())
  }
  // Each panel still opens independently. Collapse local trim and books by material.
  for (const root of Object.values(panels)) {
    const batches = new Map()
    for (const m of root.children) {
      if (!batches.has(m.material)) batches.set(m.material, [])
      batches.get(m.material).push(m.geometry)
    }
    root.clear()
    for (const [material, parts] of batches) {
      const mesh = new T.Mesh(parts.length === 1 ? parts[0] : mergeGeometries(parts), material)
      if (parts.length > 1) for (const part of parts) part.dispose()
      mesh.castShadow = !material.transparent && !material.emissive.getHex()
      mesh.receiveShadow = true
      root.add(mesh)
    }
  }
  for (let l of map.labels) scene.add(sign(l))
  scene.traverse((n) => {
    n.updateMatrix()
    n.matrixAutoUpdate = false
  })
  const night = map.index === 0,
    cold = map.index === 1
  let sky
  if (map.index !== 2) {
    sky = loader.load('/assets/textures/skybox_' + (cold ? 'blizzard' : 'twilight') + '.png')
    sky.mapping = T.EquirectangularReflectionMapping
    sky.colorSpace = T.SRGBColorSpace
  }
  if (map.index === 2) {
    const cv = document.createElement('canvas')
    cv.width = 16
    cv.height = 512
    const c = cv.getContext('2d'),
      grad = c.createLinearGradient(0, 0, 0, 512)
    grad.addColorStop(0, '#1169a5')
    grad.addColorStop(0.37, '#75c8ea')
    grad.addColorStop(0.52, '#ffe4b7')
    grad.addColorStop(1, '#aa7543')
    c.fillStyle = grad
    c.fillRect(0, 0, 16, 512)
    sky = new T.CanvasTexture(cv)
    sky.mapping = T.EquirectangularReflectionMapping
    sky.colorSpace = T.SRGBColorSpace
  }
  scene.background = sky
  scene.backgroundIntensity = night ? 0.62 : 1.12
  const sun = new T.DirectionalLight(
    night ? 0xb4d5ff : cold ? 0xe0efff : 0xffe1af,
    night ? 1.8 : cold ? 2.6 : 3.75,
  )
  sun.position.set(-16, 29, 14)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -33, right: 33, top: 33, bottom: -33, near: 0.5, far: 91 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.0002
  sun.shadow.normalBias = 0.038
  const hemi = new T.HemisphereLight(
    night ? 0xc2dbff : cold ? 0xd6efff : 0xfff1d3,
    night ? 0xb28378 : 0x978a84,
    night ? 1.54 : 1.81,
  )
  scene.add(sun, hemi)
  let bulbs = []
  for (let i = 0; i < 4; i++) {
    let b = new T.PointLight(0xffbd72, 13, 8, 1.65)
    scene.add(b)
    bulbs.push(b)
  }
  let count = night ? 180 : cold ? 60 : 12
  let trees = new T.InstancedMesh(
    new T.ConeGeometry(1, 1, map.index === 2 ? 4 : 8),
    new T.MeshStandardMaterial({ color: night ? 0x182c32 : cold ? 0xa8c4d4 : 0xd69c60 }),
    count,
  )
  let dummy = new T.Object3D()
  for (let j = 0; j < count; j++) {
    const a = j * 2.39996,
      r = (night ? 34 : 47) + Math.sin(j * 88) * 6 + (j % 7) * 2,
      h = 9 + Math.sin(j * 3.8) * 5 + (j % 6) + (map.index === 2 ? 5 : 0)
    dummy.position.set(Math.sin(a) * r, h / 2 - 1, Math.cos(a) * r)
    dummy.scale.set(cold ? 12 : night ? 2.6 : h, h, cold ? 12 : night ? 2.6 : h)
    dummy.rotation.y = a
    dummy.updateMatrix()
    trees.setMatrixAt(j, dummy.matrix)
  }
  scene.add(trees)
  const dust = new T.BufferGeometry(),
    pts = []
  for (let i = 0; i < (cold ? 2200 : 450); i++)
    pts.push(Math.random() * 46 - 23, Math.random() * 19, Math.random() * 43 - 21)
  dust.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
  let specks = new T.Points(
    dust,
    new T.PointsMaterial({
      color: cold ? 0xffffff : 0xffc689,
      size: cold ? 0.062 : 0.032,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    }),
  )
  scene.add(specks)
  return { blocks, panels, bulbs, sun, specks, sky, mats }
}
function tool(id) {
  if (expandedGear[id]) return batchObject(expandedModel(id), 'expanded/pickup/' + id)
  const models = {
    magnet: 'magnet',
    jihad: 'c4_bomb',
    scanner: 'teleporter',
    binoculars: 'teleporter',
    poltergeist: 'newton_launcher',
    defib: 'health_station',
    sabotage: 'c4_bomb',
  }
  const classic = classicWeapon(id, 'world')
  if (classic) return classic
  let n = weaponFiles.includes(id) ? id : fallbackGun(id) || models[id] || 'teleporter'
  return batchObject(asset(n), 'tool/' + n)
}
function equip(g, id, first) {
  if (id === 'holstered') {
    const empty = new T.Group()
    g.add(empty)
    return empty
  }
  let legacy = classicWeapon(id, first ? 'view' : 'held')
  if (legacy && first) {
    const handle = new T.Group()
    legacy.scale.x = -1 // GoldSrc view assets are authored left-handed.
    handle.add(legacy)
    handle.userData.classicView = true
    handle.animator = makeAnimator(legacy)
    handle.animator?.play('draw', { loop: false, duration: 0.4, fade: 0.02 })
    g.add(handle)
    return handle
  }
  if (legacy && !first && g.userData.classic === 'character') {
    const hand = g.getObjectByName('RightHand')
    if (hand) {
      legacy.scale.setScalar(1.12)
      hand.add(legacy)
      return legacy
    }
  }
  let w = (expandedGear[id] || ['scanner','defuser','disguiser','teleporter','sabotage','binoculars','c4_bomb','health_station','jihad','magnet','poltergeist','defib'].includes(id))
      ? batchObject(expandedModel(id), 'expanded/hand/' + id)
      : batchObject(
          asset(
            weaponFiles.includes(id)
              ? id
              : fallbackGun(id) ||
                  {
                    magnet: 'magnet',
                    jihad: 'c4_bomb',
                    scanner: 'teleporter',
                    binoculars: 'teleporter',
                    poltergeist: 'newton_launcher',
                    defib: 'health_station',
                    sabotage: 'c4_bomb',
                  }[id] ||
                  'teleporter',
          ),
          'held/' + id,
        ),
    handle = new T.Group()
  handle.add(w)
  if (first) {
    round(handle, 0x1b242e, 0, -0.034, 0.036, 0.09, 0.122, 0.105).rotation.x = -0.2
    round(handle, 0x384453, 0.028, -0.123, 0.13, 0.111, 0.148, 0.24).rotation.x = 0.49
    for (let i = 0; i < 3; i++)
      round(handle, 0x11161d, -0.025, -0.02 - i * 0.028, 0.001, 0.07, 0.021, 0.078)
    round(handle, 0x151f2a, 0.009, -0.092, 0.094, 0.118, 0.092, 0.12)
    if (isLongGun(id) || id === 'newton_launcher') {
      round(handle, 0x171c23, -0.026, -0.03, -0.27, 0.128, 0.116, 0.165)
      round(handle, 0x42505d, -0.134, -0.129, -0.144, 0.115, 0.13, 0.314).rotation.set(0.54, -0.73, 0)
    }
    if (['crowbar', 'tactical_knife'].includes(id)) {
      handle.rotation.z = -0.32
      w.scale.setScalar(0.65)
    }
  } else {
    const hand = g.getObjectByName('RightHand')
    if (hand && g.userData.classic === 'character') {
      handle.rotation.set(0, Math.PI / 2, -Math.PI / 2)
      handle.scale.setScalar(0.82)
      hand.add(handle)
      return handle
    }
    const grip = g.userData.generatedSkin && g.getObjectByName('RightGrip')
    if (grip) {
      handle.rotation.x = -1.23
      handle.scale.setScalar(.9)
      grip.add(handle)
      return handle
    }
    handle.position.set(0.235, 1.29, -0.474)
  }
  g.add(handle)
  return handle
}
const rotation = new T.Quaternion(),
  pos = V()
function pose(g, a, t, start = 0) {
  g.position.lerp(pos.fromArray(a, start), t)
  g.quaternion.slerp(rotation.fromArray(a, start + 3).normalize(), t)
}
function appearanceKey(q) {
  const v=visibleProfile(q)
  return JSON.stringify([v.color,v.hat,v.skin,v.detective??detective(q.role)])
}
function actor(q) {
  const v=visibleProfile(q), det=v.detective??detective(q.role)
  let g = outfit(v.color, v.hat, det, true, v.skin)
  let bones = ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'].map((n) => g.getObjectByName(n))
  let outline = new T.Mesh(
    new T.CapsuleGeometry(0.356, 1.15, 5, 10),
    new T.MeshBasicMaterial({
      color: 0xff352a,
      opacity: 0.42,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      wireframe: true,
    }),
  )
  outline.renderOrder = 9
  outline.position.y = 0.94
  g.add(outline)
  return {
    g,
    bones,
    track: new PoseTrack(),
    elapsed: 0,
    outline,
    det, signature: appearanceKey(q),
    animator: makeAnimator(g),
  }
}
// Rotate a skinned joint toward a world-space direction, leaving its bind attachment intact.
function aimAlong(bone, child, desired, weight = 1) {
  if (!bone || !child || !bone.parent) return
  bone.updateWorldMatrix(true, true)
  const actual = child.getWorldPosition(V()).sub(bone.getWorldPosition(V()))
  if (actual.lengthSq() < 1e-6 || desired.lengthSq() < 1e-6) return
  const world = bone.getWorldQuaternion(new T.Quaternion())
  const target = new T.Quaternion()
    .setFromUnitVectors(actual.normalize(), desired.normalize())
    .multiply(world)
  const parent = bone.parent.getWorldQuaternion(new T.Quaternion()).invert()
  bone.quaternion.slerp(parent.multiply(target), weight)
  bone.updateMatrixWorld(true)
}
function armPose(g, side, upper, lower, strength = 1) {
  const yaw = g.getWorldQuaternion(new T.Quaternion())
  const arm = g.getObjectByName(side + 'UpperArm'),
    elbow = g.getObjectByName(side + 'Forearm')
  aimAlong(arm, elbow, V(...upper).applyQuaternion(yaw), strength)
  aimAlong(elbow, g.getObjectByName(side + 'Hand'), V(...lower).applyQuaternion(yaw), strength)
}
function skinCorpse(o) {
  if (!o.person?.userData.classic) return
  o.g.updateMatrixWorld(true)
  for (let i = 0; i < o.limbs.length; i++) {
    const side = i < 2 ? 'Left' : 'Right',
      leg = i % 2 === 1
    const a = o.person.getObjectByName(side + (leg ? 'Thigh' : 'UpperArm'))
    const b = o.person.getObjectByName(side + (leg ? 'Calf' : 'Forearm'))
    const c = o.person.getObjectByName(side + (leg ? 'Foot' : 'Hand'))
    const direction = V(0, 0, 1).applyQuaternion(o.limbs[i].quaternion)
    aimAlong(a, b, direction.clone(), 0.66)
    aimAlong(b, c, direction.clone(), 0.66)
  }
}
function animate(a, q, t, dt, angles = q) {
  if (a.animator) {
    const stance = q.c
      ? q.speed > 0.5
        ? 'crouchwalk'
        : 'crouch'
      : q.speed > 5
        ? 'run'
        : q.speed > 0.5
          ? 'walk'
          : 'idle'
    const style =
      isPistol(q.held) || ['silenced_pistol', 'golden_deagle'].includes(q.held)
        ? 'pistol'
        : isLongGun(q.held) || ['newton_launcher', 'poltergeist'].includes(q.held)
          ? 'rifle'
          : ['tactical_knife', 'crowbar'].includes(q.held)
            ? 'knife'
            : 'device'
    a.animator.play(stance + '_' + style)
    a.animator.update(dt)
    a.g.rotation.set(q.emote === 3 ? -0.45 : 0, angles.yaw, angles.lean * 0.12, 'YXZ')
    if (q.emote === 0) armPose(a.g, 'Right', [0.75, 0.2, -0.1], [-0.65, 0.95, -0.25], 0.9)
    if (q.emote === 1) armPose(a.g, 'Right', [0.7, 0.75, 0], [Math.sin(t * 10) * 0.65, 1, 0], 0.9)
    if (q.emote === 2) {
      armPose(a.g, 'Left', [-0.7, 1, 0], [-0.15, 1, 0], 0.9)
      armPose(a.g, 'Right', [0.7, 1, 0], [0.15, 1, 0], 0.9)
    }
    a.outline.scale.y = q.c ? 0.71 : 1
    a.outline.position.y = q.c ? 0.66 : 0.94
    return
  }
  const [l, r, L, R] = a.bones
  if (!l || !r) return
  let step = Math.sin(t * (q.speed > 5 ? 14 : 10)) * Math.min(1, q.speed * 0.38)
  L.rotation.x = step * 0.48
  R.rotation.x = -step * 0.48
  r.rotation.set(1.23 + angles.pitch, -0.07, 0.11)
  l.rotation.set(1.06 + angles.pitch, -0.26, -0.55)
  if (q.emote === 0) r.rotation.set(2.61, 0, -0.31)
  if (q.emote === 1) r.rotation.set(2.92, 0, 0.61 + 0.47 * Math.cos(t * 13))
  if (q.emote === 2) {
    l.rotation.set(2.87, 0, -0.72)
    r.rotation.set(2.87, 0, 0.72)
  }
  a.g.rotation.set(q.emote === 3 ? -0.62 : 0, angles.yaw, angles.lean * 0.12, 'YXZ')
  a.g.scale.y = q.c ? 0.66 : 1
}
export class View {
  constructor(canvas, quality = 'Balanced') {
    this.r = renderer(canvas, false, quality !== 'Performance')
    this.motion = new LocalMotion()
    this.budget = new ResolutionBudget()
    this.frustum = new T.Frustum()
    this.proj = new T.Matrix4()
    this.bound = new T.Sphere(V(), 1.49)
    this.lineOfSight = new T.Ray()
    this.contact = V()
    this.tags = []
    this.hud = {
      ids: $('#ids'),
      prompt: $('#prompt'),
      cross: $('#cross'),
      scope: $('#scope'),
      stats: $('#stats'),
      overlay: $('#overlay'),
      chat: $('#chat'),
      minimap: $('#minimap'),
      minimapCtx: $('#minimap')?.getContext('2d'),
      pingHud: $('#pingHud'),
      zoneHud: $('#zoneHud'),
    }
    this.canvas = canvas
    this.overlayScene = new T.Scene()
    this.handCam = new T.PerspectiveCamera(61, 1, 0.012, 5)
    const sun = new T.DirectionalLight(0xffebd1, 2.6)
    sun.position.set(-1, 3, 1)
    this.overlayScene.add(sun, new T.HemisphereLight(0xd8f2ff, 0x6f7584, 1.95))
    this.cam = new T.PerspectiveCamera(76, 1, 0.044, 160)
    this.tick = 0
    this.yaw = 0
    this.pitch = 0
    this.quality = 'Balanced'
    this.spectate = 0
    this.viewMode = 0
    this.cameraFeed = -1
  }
  begin(s, quality, options = {}, imported = null) {
    this.disposeWorld()
    this.options = options
    this.motion.reset()
    this.budget.reset()
    this.s = null
    this.me = null
    this.qualityLevel = null
    this.tags.length = 0
    this.hud.ids.replaceChildren()
    this.scene = new T.Scene()
    this.map = imported || layout(s.settings.map)
    this.terrain = imported
      ? importedScenery(this.scene, this.map, palette, geom, sign, tile)
      : scenery(this.scene, this.map)
    this.theme = mapTheme(s.settings.map)
    this.cam.far = imported
      ? Math.max(160, Math.hypot(...this.map.bounds[1].map((v, i) => v - this.map.bounds[0][i])) * 1.1)
      : 160
    this.normalFar=this.cam.far
    this.normalBackground=this.scene.background
    this.blackoutBackground=new T.Color(BLACKOUT_COLOR)
    this.cam.updateProjectionMatrix()
    this.motion.clip = imported
      ? (start, target, open, crouch) => this.clipImported(start, target, open, crouch)
      : null
    this.actors = new Map()
    this.phys = new Map()
    this.items = new Map()
    this.effects = new Impacts(this.scene)
    this.viewMode = 0
    this.lastSun = 0
    this.lastBulb = 0
    this.statTime = performance.now()
    this.frameCount = 0
    this.scratch = { head: V(), body: V(), delta: V(), point: V() }
    this.clock = new SnapshotClock()
    this.handCache = new Map()
    this.kick =
      this.bounce =
      this.aim =
      this.walkWeight =
      this.sprint =
      this.strafe =
      this.pullX =
      this.pullY =
        0
    this.fired = 0
    this.hud.scope.hidden = true
    this.hud.cross.hidden = false
    this.hud.stats.hidden = true
    this.hud.stats.textContent = ''
    this.gap = -1
    this.cameraFeed = -1
    this.scene.fog = new T.FogExp2(
      [0x546679, 0xb9d7e5, 0xebb574][this.theme],
      s.mod === mutations[2] ? 0.079 : this.map.imported ? 0.006 : [0.024, 0.027, 0.017][this.theme],
    )
    this.lamp = new T.SpotLight(0xf7fcff, 66, 28, 0.41, 0.55, 1.55)
    this.lamp.castShadow = true
    this.lamp.shadow.mapSize.set(768, 768)
    this.lamp.shadow.bias = -0.00035
    this.scene.add(this.lamp, this.lamp.target)
    this.remoteLights = Array.from({ length: 3 }, () => {
      let l = new T.SpotLight(0xe8f7ff, 45, 22, 0.4, 0.46, 1.7)
      this.scene.add(l, l.target)
      return l
    })
    this.test = new T.Mesh(
      new T.TorusGeometry(1.25, 0.056, 8, 44),
      new T.MeshBasicMaterial({ color: 0x4cfbff }),
    )
    let u = this.map.switches.find((c) => c.type === 'test')
    this.test.position.set(u.x, u.y - 0.85, u.z)
    this.test.rotation.x = rad
    this.scene.add(this.test)
    this.flash = new T.PointLight(0xff9a36, 0, 4.4)
    this.scene.add(this.flash)
    this.quality = quality
    this.resize()
    this.me = s.roster.find((q) => q.id === s.me.id)
    this.yaw = this.me.yaw
    this.pitch = this.me.pitch
    this.cam.position.fromArray(this.me.pos || [0, 1, 0]).y += 1.57
    this.sway = 0
    this.current = ''
    this.free = V()
    this.follow = ''
    this.time = performance.now()
    this.sync(s)
  }
  disposeWorld() {
    for (const hand of this.handCache?.values() || []) {
      hand.animator?.dispose()
      hand.removeFromParent()
      hand.traverse((n) => {
        if (n.skeleton) n.skeleton.dispose()
      })
    }
    this.handCache?.clear()
    this.hand = null
    for (const a of this.actors?.values() || []) a.animator?.dispose()
    this.composer?.passes.forEach((p) => p.dispose())
    this.composer?.dispose()
    this.composer = null
    if (!this.scene) return
    this.scene.traverse((o) => {
      if (o.skeleton) o.skeleton.dispose()
      if (o.isInstancedMesh) o.dispose()
      if (o.userData.classicTint) {
        o.material.dispose()
        return
      }
      if (o.userData.classicShared || o.userData.cachedModel || o.userData.batched) return
      if (o.isMesh || o.isPoints || o.isLine) {
        o.geometry.dispose()
        o.material.dispose()
        if (o.material.map?.isCanvasTexture) o.material.map.dispose()
      }
      if (o.shadow) o.shadow.dispose()
    })
    for (const tex of this.terrain.textures?.values() || []) tex.dispose()
    this.terrain.sky.dispose()
    this.scene = this.effects = this.terrain = this.s = null
    this.actors.clear()
    this.items.clear()
    this.phys.clear()
    this.r.renderLists.dispose()
    for (const group of batchCache.values())
      group.traverse((n) => {
        if (n.isMesh) {
          n.geometry.dispose()
          n.material.dispose()
        }
      })
    batchCache.clear()
  }
  resize() {
    const w = innerWidth,
      h = innerHeight,
      ultra = this.quality === 'Ultra',
      low = this.quality === 'Performance'
    if (this.quality !== this.qualityLevel) {
      this.qualityLevel = this.quality
      this.budget.reset()
      this.r.shadowMap.enabled = !low
      const { sun, bulbs, mats } = this.terrain
      const resolution = ultra ? 2048 : 1024
      if (sun.shadow.mapSize.x !== resolution) {
        sun.shadow.dispose()
        sun.shadow.map = null
        sun.shadow.mapSize.set(resolution, resolution)
      }
      sun.shadow.autoUpdate = false
      sun.shadow.needsUpdate = true
      for (let i = 0; i < bulbs.length; i++) bulbs[i].visible = !low || this.map.index === 0 || i < 2
      for (const material of Object.values(mats)) {
        const name = material.userData.source
        if (!name) continue
        material.normalMap = low ? null : tile(name, 'normal')
        material.roughnessMap = low ? null : tile(name, 'roughness')
        material.needsUpdate = true
      }
      if (!ultra && this.composer) {
        this.composer.passes.forEach((p) => p.dispose())
        this.composer.dispose()
        this.composer = null
      }
    }
    const maxRatio = low ? 0.65 : Math.min(ultra ? 1.5 : 0.9, devicePixelRatio)
    const ratio = maxRatio * (this.options.adaptive === false ? 1 : this.budget.scale)
    this.r.setDrawingBufferSize(w, h, ratio)
    for (const c of [this.cam, this.handCam]) {
      c.aspect = w / h
      c.updateProjectionMatrix()
    }
    if (ultra && !this.composer) {
      let co = (this.composer = new EffectComposer(this.r))
      co.addPass(new RenderPass(this.scene, this.cam))
      let ssao = new SSAOPass(this.scene, this.cam, w, h, 12)
      ssao.kernelRadius = 5
      ssao.minDistance = 0.002
      ssao.maxDistance = 0.11
      co.addPass(ssao)
      co.addPass(new UnrealBloomPass(new T.Vector2(w, h), 0.23, 0.47, 0.86))
      co.addPass(new OutputPass())
    }
    if (this.composer) {
      const adaptive = this.options.adaptive !== false
      this.composer.passes[1].enabled = !adaptive || this.budget.scale >= 0.85
      this.composer.passes[2].enabled = !adaptive || this.budget.scale >= 0.7
      this.composer.setPixelRatio(ratio)
      this.composer.setSize(w, h)
    }
  }
  sync(s) {
    const at = performance.now()
    this.received = at
    this.clock.push(s.now, at)
    const prev = this.s
    const players = new Map(s.roster.map((q) => [q.id, q]))
    let me = players.get(s.me.id)
    if (!me.pos && this.me?.pos) {
      this.free.copy(this.cam.position)
      this.viewMode = 0
      this.cameraFeed = -1
    }
    if (me.pos && !this.me?.pos) {
      this.viewMode = 0
      this.yaw = me.yaw
      this.pitch = me.pitch
      this.motion.reset()
    }
    this.me = me
    this.s = s
    if (me.pos) this.motion.receive(me, s.me, at, this.map.boxes, s.panels)
    if (prev?.panels !== s.panels) {
      for (let [key, m] of Object.entries(this.terrain.panels)) m.visible = !s.panels[key]
      this.terrain.sun.shadow.needsUpdate = true
    }
    const previousTracks = new Map()
    for (let [id, a] of this.actors)
      if (
        !players.get(id)?.pos ||
        a.signature !== appearanceKey(players.get(id)) ||
        (a.g.userData.costume && !a.g.userData.generatedSkin && skinReady(a.g.userData.costume)) ||
        (!a.g.userData.costume && !a.g.userData.classic && classicAvailable('character', a.det ? 'detective' : 'operative'))
      ) {
        if (players.get(id)?.pos) previousTracks.set(id, a.track)
        this.scene.remove(a.g)
        a.animator?.dispose()
        a.g.traverse((n) => {
          if (n.skeleton) n.skeleton.dispose()
          if (n.userData.classicTint) n.material.dispose()
        })
        a.outline.material.dispose()
        a.outline.geometry.dispose()
        this.actors.delete(id)
      }
    for (let q of s.roster.filter((q) => q.pos)) {
      let a = this.actors.get(q.id)
      if (!a) {
        a = actor(q)
        if (previousTracks.has(q.id)) a.track = previousTracks.get(q.id)
        a.g.position.fromArray(q.pos)
        this.actors.set(q.id, a)
        this.scene.add(a.g)
      }
      if (
        q.held !== a.held ||
        (a.g.userData.classic === 'character' &&
          classicAvailable('held', q.held) &&
          a.wep?.userData.classic !== 'held')
      ) {
        if (a.wep) a.wep.removeFromParent()
        a.wep = equip(a.g, q.held, false)
        a.held = q.held
      }
      if (q.shell && (!a.shell || a.shellKind !== q.shell)) {
        a.shell?.removeFromParent()
        a.shellKind = q.shell
        a.shell = prop(typeof q.shell === 'string' ? q.shell : 'crate')
        a.shell.position.set(0, 0.48, 0)
        a.g.add(a.shell)
      }
      if (a.shell) {
        a.shell.visible = !!q.shell
        for (const child of a.g.children) if (child !== a.shell) child.visible = !q.shell
      }
      if (a.wep) a.wep.visible = !q.ride && !q.shell
      a.tgt = q
      a.track.push(q, s.now)
    }
    const assetsChanged = this.assetVersion !== classicVersion
    if (assetsChanged) this.assetVersion = classicVersion
    if (prev?.props !== s.props) {
      const exist = new Set()
      for (let arr of s.props) {
        let [id, k] = arr
        exist.add(id)
        let o = this.phys.get(id)
        if (!o) {
          let g,
            person,
            limbs = []
          if (k === 'body') {
            let q = s.roster.find((p) => p.id === arr[9]) || { color: '#40505c', hat: 0 }
            person = outfit(q.color, q.hat, detective(q.role), true, q.skin)
            for (let name of ['leftArm', 'leftLeg', 'rightArm', 'rightLeg']) {
              let part = person.getObjectByName(name),
                seg = new T.Group()
              if (part) {
                part.removeFromParent()
                part.rotation.set(-rad, 0, 0)
                part.position.set(0, 0, -0.33)
                if (name.endsWith('Leg')) part.scale.y = 0.78
                seg.add(part)
              }
              limbs.push(seg)
              this.scene.add(seg)
            }
            g = new T.Group()
            person.rotation.x = -rad
            person.position.z = person.userData.classic ? 0.93 : 1.064
            g.add(person)
            if (arr[11]) {
              let knife = tool('tactical_knife')
              knife.rotation.x = Math.PI
              knife.position.set(0.09, 0.29, -0.19)
              g.add(knife)
            }
          } else g = batchObject(prop(k), 'prop/' + k)
          o = { g, limbs, person }
          this.scene.add(g)
          pose(g, arr, 1, 2)
          this.phys.set(id, o)
        }
        if (
          o.arr !== arr &&
          (!o.arr || o.person || arr.some((v, i) => i >= 2 && i < 9 && v !== o.arr[i]))
        )
          o.movingUntil = at + 420
        o.arr = arr
      }
      for (let [id, o] of this.phys)
        if (!exist.has(id)) {
          this.scene.remove(o.g, ...o.limbs)
          o.g.traverse((n) => {
            n.skeleton?.dispose()
            if (n.userData.classicTint) n.material.dispose()
          })
          this.phys.delete(id)
        }
    }
    if (assetsChanged || s.loot !== prev?.loot || s.devices !== prev?.devices || (s.devices||[]).some(d=>d.type==='relay'&&d.blockedUntil>prev?.now&&d.blockedUntil<=s.now)) {
      let items = [
        ...s.loot.map((l) => ({ ...l, key: 'l' + l.id })),
        ...s.devices.map((d) => ({
          ...d,
          key: 'd' + d.id,
          item:
            d.type === 'bomb'
              ? 'c4_bomb'
              : d.type === 'station'
                ? 'health_station'
                : ['projectile', 'vehicle'].includes(d.type)
                  ? d.item || 'incendiary'
                  : d.type === 'relay' ? (d.blockedUntil>s.now?'relay_blocked':d.done?'relay_done':'relay') : d.type,
        })),
      ]
      const present = new Set(items.map((i) => i.key))
      for (let i of items) {
        let existing = this.items.get(i.key)
        if (
          existing &&
          (existing.userData.itemId !== i.item ||
            existing.userData.deviceType !== i.type ||
            (classicAvailable('world', i.item) && existing.userData.classic !== 'world'))
        ) {
          this.scene.remove(existing)
          existing.traverse((n) => { if (n.isInstancedMesh) n.dispose() })
          this.items.delete(i.key)
          existing = null
        }
        if (!existing) {
          let g =
            ['smoke', 'molotov'].includes(i.type)
              ? expandedModel(i.type, true)
              : i.type && !['bomb', 'station', 'projectile'].includes(i.type)
                ? batchObject(expandedModel(i.type === 'vehicle' || i.type === 'relay' ? i.item : i.type, true), 'expanded/device/' + (i.type === 'vehicle' || i.type === 'relay' ? i.item : i.type))
                : tool(i.item)
          g.userData.itemId = i.item
          g.userData.deviceType = i.type
          if (i.type === 'bomb' || i.type === 'station') g.scale.setScalar(i.type === 'bomb' ? 1.4 : 2.6)
          else if (g.userData.classic === 'world') g.scale.setScalar(1.35)
          g.position.set(i.x, i.y + (i.type ? 0.34 : 0.36), i.z)
          g.userData.restHeight = g.position.y
          this.items.set(i.key, g)
          this.scene.add(g)
        }
        const mesh = this.items.get(i.key)
        if (i.type && mesh) {
          if (i.type === 'vehicle') { mesh.userData.vehicleTarget = [i.x,i.y,i.z,i.dir] } else mesh.position.set(i.x, i.y + (['projectile', 'smoke', 'molotov', 'decoy_grenade', 'vehicle','relay','vent','emergency','supply','security','casing','task','reset','power'].includes(i.type) ? 0 : 0.34), i.z)
          if (i.type !== 'vehicle' && Number.isFinite(i.dir)) mesh.rotation.y = i.dir
        }
      }
      for (let [id, g] of this.items)
        if (!present.has(id)) {
          this.scene.remove(g)
          g.traverse((n) => { if (n.isInstancedMesh) n.dispose() })
          this.items.delete(id)
        }
    }
    this.test.material.color.set(s.tested ? (s.tested.red ? 0xff3020 : 0x51ff71) : 0x63d4ff)
  }
  blocked(a, b) {
    const from = V().fromArray(a),
      to = V().fromArray(b)
    from.y += 1.28
    to.y += 1.28
    return this.occluded(from, to)
  }
  occluded(from, to, pad = 0.15) {
    const ray = this.lineOfSight,
      hit = this.contact
    const length = from.distanceTo(to) - pad
    if (length <= 0) return false
    ray.origin.copy(from)
    ray.direction.subVectors(to, from).normalize()
    if (this.terrain.cast?.(from, ray.direction, length, this.s.panels) != null) return true
    for (const [b, k] of this.terrain.blocks)
      if (!this.s.panels[k] && ray.intersectBox(b, hit) && hit.distanceToSquared(from) < length * length)
        return true
    return false
  }
  clipImported(start, target, open, crouch) {
    const dx = target.x - start[0],
      dz = target.z - start[2],
      length = Math.hypot(dx, dz)
    if (length < 0.001) return
    const dir = V(dx / length, 0, dz / length)
    let best = length
    // Sweep several rays at torso/head height; the server retains full capsule physics.
    for (const h of [0.45, crouch ? 0.95 : 1.4])
      for (const side of [-0.24, 0, 0.24]) {
        const from = V(start[0] + dir.z * side, start[1] + h, start[2] - dir.x * side)
        const hit = this.terrain.cast(from, dir, length + 0.31, open)
        if (hit != null) best = Math.min(best, Math.max(0, hit - 0.31))
      }
    target.x = start[0] + dir.x * best
    target.z = start[2] + dir.z * best
  }
  kickGun(id, quiet, local = false) {
    const now = performance.now()
    this.sprayNext = sprayIndex(id, this.sprayWeapon, this.sprayAt, now, this.sprayNext)
    this.sprayWeapon = id
    this.sprayAt = now
    const amount = (kicks[id] || 0.55)*(this.me?.role==='Killer'?.84:1)
    // Real small aim displacement on local shots, plus deterministic server spray.
    if(local&&guns[id]?.[3]&&this.me?.alive) {
      this.pitch=clamp(this.pitch+amount*.0085,-1.53,1.53)
      this.yaw+=Math.sin(this.sprayNext*.77+(id.charCodeAt(0)||0))*.0028*amount
    }
    this.kick = Math.min(1.7, this.kick * 0.68 + amount)
    this.bounce = Math.min(1.25, this.bounce * 0.48 + amount)
    this.fired = performance.now()
    if (!quiet) {
      this.flash.intensity = 4.3 * amount
      this.flash.position.copy(this.cam.position)
    }
    if (!['tactical_knife', 'crowbar', 'newton_launcher'].includes(id)) this.effects.eject(this.cam)
    this.dualSide = id === 'elite' ? !this.dualSide : false
    this.hand?.animator?.play(id === 'elite' && this.dualSide ? 'fire_alt' : 'fire', {
      loop: false,
      restart: true,
      duration: firearms[id]
        ? Math.min(0.98, Math.max(0.12, (firearms[id].interval / 1000) * 0.96))
        : id === 'tactical_knife'
          ? 0.52
          : 0.34,
      fade: 0.018,
    })
  }
  event(m, predicted = false) {
    if (!this.scene) return
    if (m.type === 'shot') {
      if (!predicted && (m.id === this.me.id || (this.viewMode && this.follow === m.id)))
        this.kickGun(m.weapon, m.quiet)
      const start = V().fromArray(m.origin)
      for (const [point, n, blood] of m.impacts) {
        const end = V().fromArray(point)
        if (!m.quiet) this.effects.trace(start, end)
        if (!n) continue
        this.effects.mark(end, V().fromArray(n), blood)
        this.effects.particles(end, blood ? 0xc02019 : 0xffc863, blood ? 7 : 4, 0.035)
        if (blood) {
          let floor = -4
          for (const [b, k] of this.terrain.blocks)
            if (
              !this.s.panels[k] &&
              b.max.y < end.y &&
              end.x >= b.min.x &&
              end.x <= b.max.x &&
              end.z >= b.min.z &&
              end.z <= b.max.z
            )
              floor = Math.max(floor, b.max.y)
          if (this.terrain.cast) {
            const hit = this.terrain.cast(end, V(0, -1, 0), 30, this.s.panels)
            if (hit != null) floor = end.y - hit
          }
          this.effects.pool(end, floor)
        }
      }
    } else if (['blast', 'glass'].includes(m.effect)) {
      const p = V().fromArray(m.pos)
      this.effects.particles(p, m.effect === 'blast' ? 0xff7139 : 0xb7eaff, 33, 0.12)
      this.flash.position.copy(p)
      this.flash.intensity = 135
    }
  }
  cycle(mode) {
    this.viewMode = mode
    this.spectate = 0
    this.free.copy(this.cam.position)
  }
  drawMinimap() {
    const ctx = this.hud.minimapCtx
    const canvas = this.hud.minimap
    if (!ctx || !canvas || !this.map) return
    const expanded = !!this.minimapExpanded
    const size = expanded ? 400 : 136
    if (canvas.width !== size || canvas.height !== size) {
      canvas.width = size
      canvas.height = size
    }
    const w = canvas.width,
      h = canvas.height,
      r = w * 0.5,
      scale = expanded ? 4.4 : 2.4,
      px = this.cam.position.x,
      pz = this.cam.position.z,
      py = this.cam.position.y
    const dir = this._minimapDir || (this._minimapDir = new T.Vector3())
    this.cam.getWorldDirection(dir)
    const flen = Math.hypot(dir.x, dir.z) || 1
    const fx = dir.x / flen,
      fz = dir.z / flen,
      rx = -fz,
      rz = fx
    ctx.clearRect(0, 0, w, h)
    ctx.save()
    ctx.beginPath()
    ctx.arc(r, r, r - 2, 0, Math.PI * 2)
    ctx.clip()
    // Subtle range ring
    ctx.strokeStyle = 'rgba(255,255,255,0.08)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(r, r, r * 0.5, 0, Math.PI * 2)
    ctx.stroke()
    // Update player site/zone label (cardinal sector + floor)
    if (this.hud.zoneHud) {
      const dist = Math.hypot(px, pz)
      let zone = 'CENTER'
      if (dist >= 8) {
        const ns = pz < -4 ? 'N' : pz > 4 ? 'S' : ''
        const ew = px > 4 ? 'E' : px < -4 ? 'W' : ''
        const map = { N: 'NORTH', S: 'SOUTH', E: 'EAST', W: 'WEST', NE: 'NORTH-EAST', NW: 'NORTH-WEST', SE: 'SOUTH-EAST', SW: 'SOUTH-WEST' }
        zone = map[ns + ew] || 'CENTER'
      }
      if (py > 4.2) zone += ' · UPPER'
      else if (py < -1.5) zone += ' · LOWER'
      if (this.lastZone !== zone) {
        this.lastZone = zone
        this.hud.zoneHud.textContent = zone
      }
    }
    // Nearby map structures: impassable solid walls vs passable/low/enterable areas
    const boxes = this.map.boxes
    if (boxes) {
      const maxDist = r / scale + 6
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i]
        if (!b || b.w === undefined || b.h < 0.35) continue
        const minY = b.y - b.h * 0.5,
          maxY = b.y + b.h * 0.5
        // Skip far-below floors and high ceilings
        if (maxY < py - 2.0 || minY > py + 2.4) continue
        const cx = b.x - px,
          cz = b.z - pz,
          hw = b.w * 0.5,
          hd = b.d * 0.5
        if (Math.abs(cx) > maxDist + hw || Math.abs(cz) > maxDist + hd) continue
        const corners = [
          [cx - hw, cz - hd],
          [cx + hw, cz - hd],
          [cx + hw, cz + hd],
          [cx - hw, cz + hd],
        ]
        ctx.beginPath()
        for (let j = 0; j < 4; j++) {
          const dx = corners[j][0],
            dz = corners[j][1]
          const sx = r + (dx * rx + dz * rz) * scale
          const sy = r - (dx * fx + dz * fz) * scale
          if (j === 0) ctx.moveTo(sx, sy)
          else ctx.lineTo(sx, sy)
        }
        ctx.closePath()
        const passable = !!b.k || minY > py + 0.9 || maxY < py - 0.6
        if (passable) {
          ctx.fillStyle = 'rgba(74,222,128,0.16)'
          ctx.strokeStyle = 'rgba(74,222,128,0.45)'
          ctx.lineWidth = 1
          ctx.fill()
          ctx.stroke()
        } else {
          ctx.fillStyle = 'rgba(148,163,184,0.58)'
          ctx.strokeStyle = 'rgba(226,232,240,0.55)'
          ctx.lineWidth = 0.8
          ctx.fill()
          ctx.stroke()
        }
      }
    }
    for(const relay of this.s?.devices||[]) {
      if(relay.type!=='relay'&&!(relay.type==='power'&&blackoutActive(this.s)))continue
      const dx=relay.x-px,dz=relay.z-pz
      const vx=(dx*rx+dz*rz)*scale,vy=-(dx*fx+dz*fz)*scale
      const len=Math.hypot(vx,vy),limit=r-12,factor=len>limit?limit/len:1
      ctx.fillStyle=relay.type==='power'?'#c6a2ff':relay.blockedUntil>this.s.now?'#ff6650':relay.done?'#72d398':'#f2be63'
      ctx.save();ctx.translate(r+vx*factor,r+vy*factor);ctx.rotate(Math.PI/4)
      ctx.fillRect(-3.2,-3.2,6.4,6.4);ctx.restore()
      if(relay.type==='power'){ctx.fillStyle='#e1cbff';ctx.font='bold 9px sans-serif';ctx.textAlign='center';ctx.fillText('POWER',r+vx*factor,r+vy*factor-7)}
    }
    // Cardinal compass markers (N, E, S, W) on radar rim
    ctx.font = 'bold 9px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const cardinals = [
      ['N', 0, -1, '#f87171'],
      ['S', 0, 1, 'rgba(226,232,240,0.8)'],
      ['E', 1, 0, 'rgba(226,232,240,0.8)'],
      ['W', -1, 0, 'rgba(226,232,240,0.8)'],
    ]
    for (const [label, dx, dz, color] of cardinals) {
      const cx = r + (dx * rx + dz * rz) * (r - 10)
      const cy = r - (dx * fx + dz * fz) * (r - 10)
      ctx.fillStyle = color
      ctx.fillText(label, cx, cy)
    }
    // Player FOV cone
    ctx.fillStyle = 'rgba(56,189,248,0.16)'
    ctx.beginPath()
    ctx.moveTo(r, r)
    ctx.arc(r, r, r * 0.55, -Math.PI * 0.5 - 0.52, -Math.PI * 0.5 + 0.52)
    ctx.closePath()
    ctx.fill()
    // Local player arrow
    ctx.fillStyle = '#38bdf8'
    ctx.beginPath()
    ctx.moveTo(r, r - 6)
    ctx.lineTo(r + 4.5, r + 5)
    ctx.lineTo(r, r + 2.5)
    ctx.lineTo(r - 4.5, r + 5)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
  draw(keys, zoom) {
    const now = performance.now(),
      t = now * 0.001,
      step = Math.max(0.00001, (now - this.time) * 0.001),
      dt = Math.min(0.09, step),
      blend = smoothing(17, dt),
      hud = this.hud,
      prefs = this.options,
      motion = prefs.motion ?? 0.8
    this.time = now
    this.tick++
    if (
      prefs.adaptive !== false &&
      hud.overlay.hidden &&
      !document.hidden &&
      this.budget.observe(step, Math.min(60, prefs.fpsLimit || 60))
    )
      this.resize()
    this.frameCount++
    if (hud.stats.hidden === !!prefs.stats) hud.stats.hidden = !prefs.stats
    if (now - this.statTime >= 650) {
      const ping = Math.round(this.me.ping ?? 0)
      if (hud.pingHud && this.lastPing !== ping) {
        this.lastPing = ping
        hud.pingHud.textContent = ping + ' ms'
        hud.pingHud.className = ping < 80 ? 'good' : ping < 160 ? 'mid' : 'bad'
      }
      if (prefs.stats)
        hud.stats.textContent =
          Math.round((1000 * this.frameCount) / (now - this.statTime)) +
          ' FPS   /   ' +
          ping +
          ' ms   /   ' +
          Math.round(100 * this.r.getPixelRatio()) +
          '%'
      this.statTime = now
      this.frameCount = 0
    }
    if (hud.minimapCtx && now - (this.minimapTime || 0) >= 100) {
      this.minimapTime = now
      this.drawMinimap()
    }
    let s = this.s,
      me = s.me,
      cam = this.cam,
      orig = cam.position,
      view = this.me,
      dead = !me.alive,
      a = this.terrain,
      inFeed = this.cameraFeed >= 0,
      count = 0
    const blackout=!dead&&blackoutActive(s)
    const vision=blackout?TACTICS.blackoutRange:Infinity
    const far=blackout?TACTICS.blackoutRange+.25:this.normalFar
    if(cam.far!==far){cam.far=far;cam.updateProjectionMatrix()}
    this.scene.background=blackout?this.blackoutBackground:this.normalBackground
    const third = !dead && !inFeed && !!(view?.shell || view?.ride)
    const renderTime = this.clock.read(now)
    const motor = !dead && !inFeed && view.pos ? this.motion.update(now, dt, keys, motion) : null
    if (dead && this.viewMode) {
      let options = s.roster.filter((q) => q.pos && (this.viewMode !== 2 || traitor(q.role)))
      view = options[this.spectate % options.length]
      if (!view) this.viewMode = 0
    }
    if (inFeed) {
      let i = this.cameraFeed % 3
      if (this.map.imported) {
        const feed = this.map.cameras[i % this.map.cameras.length]
        orig.fromArray(feed[0])
        cam.lookAt(...feed[1])
      } else {
        orig.set(
          ...[
            [0, 5, 20],
            [20, 5, -18],
            [-17, -0.68, -6],
          ][i],
        )
        cam.lookAt(0, i === 2 ? -3 : 1, 0)
      }
    } else if (view?.pos && !me.possess) {
      const pose = dead ? this.actors.get(view.id).track.read(renderTime) : motor
      const yaw = dead ? pose.yaw : this.yaw,
        pitch = dead ? pose.pitch : this.pitch
      if (dead) orig.fromArray(pose.pos).y += view.c ? 1 : 1.57
      else orig.set(motor.x, motor.eyeY, motor.z)
      orig.x += Math.cos(yaw) * pose.lean * 0.24
      orig.z -= Math.sin(yaw) * pose.lean * 0.24
      // Camera pitch stays aligned with the authoritative shot direction.
      cam.rotation.set(pitch, yaw, -pose.lean * 0.085, 'YXZ')
      if (third) {
        const actual = view.ride ? this.actors.get(view.id)?.track.read(renderTime)?.pos : null
        const target = actual ? V().fromArray(actual) : V(motor.x, motor.y, motor.z)
        target.y += view.ride ? 1.15 : 0.65
        const dir = direction(yaw, pitch)
        const offset = V(-dir.x * 4.5, 1.7 - dir.y * 2.1, -dir.z * 4.5)
        const candidate = target.clone().add(offset)
        if (this.occluded(target, candidate, 0.03)) {
          let lo = 0, hi = 1
          for (let i=0;i<6;i++) {
            const mid=(lo+hi)/2
            if (this.occluded(target, target.clone().addScaledVector(offset, mid), 0.03)) hi=mid
            else lo=mid
          }
          candidate.copy(target).addScaledVector(offset, Math.max(0, lo-0.05))
        }
        orig.copy(candidate)
        if (orig.distanceToSquared(target) > 0.001) cam.lookAt(target)
      }
    } else {
      let obj = this.phys.get(me.possess)
      if (obj) this.free.copy(obj.g.position).add(V(0, 1.16, 0))
      else {
        let dir = direction(this.yaw, this.pitch)
        this.free.addScaledVector(V(dir.x, dir.y, dir.z), keys.f * dt * 8)
        this.free.addScaledVector(V(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), keys.s * dt * 8)
        this.free.y += (+!!keys.jump - +!!keys.crouch) * dt * 7
        if (this.map.imported) this.free.clamp(V(...this.map.bounds[0]), V(...this.map.bounds[1]))
        else this.free.clamp(V(-26, -3.7, -24), V(26, 21, 24))
      }
      orig.copy(this.free)
      cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
    }
    const focus = !!(zoom && !dead && !inFeed && !third && zoomable(view.held) && !(me.reload > s.now))
    const scoped = focus && scope(view.held)
    this.aim += (+focus - this.aim) * smoothing(19, dt)
    const speed = motor ? Math.min(7, Math.hypot(motor.vx, motor.vz)) : view?.speed || 0
    this.walkWeight +=
      ((view?.airborne ? 0 : Math.min(1, speed / 4.2)) - this.walkWeight) * smoothing(15, dt)
    this.sprint += (clamp((speed - 4.4) / 2, 0, 1) * (1 - this.aim) - this.sprint) * smoothing(10, dt)
    this.strafe +=
      ((motor
        ? clamp((motor.vx * Math.cos(this.yaw) - motor.vz * Math.sin(this.yaw)) / 4.25, -1, 1)
        : 0) -
        this.strafe) *
      smoothing(13, dt)
    const base = prefs.fov || 78,
      target = focus ? (scoped ? 25 : base * 0.78) : base + this.sprint * motion * 3
    if (Math.abs(cam.fov - target) > 0.005) {
      cam.fov += (target - cam.fov) * smoothing(19, dt)
      cam.updateProjectionMatrix()
    }
    if (hud.scope.hidden === scoped) hud.scope.hidden = !scoped
    const noCross = !!(scoped || inFeed || third)
    if (hud.cross.hidden !== noCross) hud.cross.hidden = noCross
    const spread = spreadFor(view?.held, speed, view?.c, focus, view?.airborne)
    const n = this.sprayWeapon === view?.held && now - (this.sprayAt || 0) < 430 ? this.sprayNext + 1 : 0
    const pattern = sprayFor(view?.held, n)
    if(this.me?.role==='Killer'){pattern.yaw*=.84;pattern.pitch*=.84}
    const pixels = innerHeight * 0.5 / Math.tan(cam.fov * Math.PI / 360)
    const shift = 'translate(calc(-50% + ' + (-pattern.yaw * pixels).toFixed(1) + 'px),calc(-50% + ' + (-pattern.pitch * pixels).toFixed(1) + 'px))'
    if (this.crossShift !== shift) hud.cross.style.transform = this.crossShift = shift
    const gap = Math.round(
      3 +
        Math.min(24, (spread * innerHeight * 0.5) / Math.tan((cam.fov * Math.PI) / 360)) +
        this.kick * 7,
    )
    if (gap !== this.gap) {
      hud.cross.style.setProperty('--gap', gap + 'px')
      this.gap = gap
    }
    cam.updateMatrixWorld()
    this.frustum.setFromProjectionMatrix(
      this.proj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
    )
    this.follow = view?.id || ''
    const dir = cam.getWorldDirection(V())
    for (const o of this.phys.values()) {
      if (!o.movingUntil) continue
      const weight = now < o.movingUntil ? blend : 1
      pose(o.g, o.arr, weight, 2)
      o.arr[10]?.forEach((p, i) => pose(o.limbs[i], p, weight))
      if (
        o.person?.userData.classic &&
        (weight === 1 || orig.distanceToSquared(o.g.position) < 144 || this.tick % 4 === 1)
      )
        skinCorpse(o)
      if (weight === 1) o.movingUntil = 0
    }
    for (let [key, g] of this.items) {
      if (key.startsWith('l')) {
        g.rotation.y = t
        g.position.y = g.userData.restHeight + Math.sin(t * 3) * 0.031
      } else if (g.userData.deviceType === 'vehicle' && g.userData.vehicleTarget) {
        const [x,y,z,dir] = g.userData.vehicleTarget
        g.position.lerp(V(x,y,z), smoothing(20,dt))
        g.rotation.y += Math.atan2(Math.sin(dir-g.rotation.y), Math.cos(dir-g.rotation.y))*smoothing(20,dt)
      } else if (g.userData.deviceType === 'molotov') {
        g.scale.y = 1 + Math.sin(t * 8 + g.position.x) * 0.11
        for (const child of g.children) if (child.userData.embers) child.position.y = Math.sin(t*2.1+g.position.x)*0.22
      } else if (g.userData.deviceType === 'smoke') {
        // Slowly roll puffs without resizing the gameplay obstruction.
        g.rotation.y = t * 0.13 + g.position.x
      }
    }
    let prompt = '',
      best = 0.959,
      nearest = 4.3
    this.hover = null
    const tag = (p, text, color, cls = '') => {
      if (orig.distanceTo(p)>vision || (!dead && smokeObscures(s.devices, orig, p))) return
      const ndc = p.project(cam)
      if (ndc.z >= 1 || ndc.z <= 0 || Math.abs(ndc.x) >= 1 || Math.abs(ndc.y) >= 1) return
      let node = this.tags[count++]
      if (!node) {
        node = document.createElement('span')
        this.tags.push(node)
        hud.ids.append(node)
      }
      if (node.hidden) node.hidden = false
      if (node.className !== cls) node.className = cls
      if (node.textContent !== text) node.textContent = text
      if (node.tint !== color) node.style.color = node.tint = color
      const x = Math.round((ndc.x + 1) * innerWidth * 0.5),
        y = Math.round((1 - ndc.y) * innerHeight * 0.5)
      if (node.x !== x || node.y !== y) {
        node.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-100%)'
        node.x = x
        node.y = y
      }
    }
    const flashes = []
    for (const [id, a] of this.actors) {
      const q = a.tgt,
        g = a.g,
        angles = a.track.read(renderTime)
      g.position.fromArray(angles.pos)
      if (id === view?.id && third && !view.ride) g.position.set(motor.x,motor.y,motor.z)
      if (q.ride) g.position.y += 0.20
      this.bound.center.copy(g.position).y += 0.92
      const obscuredBySmoke = orig.distanceTo(this.bound.center)>vision || (!dead && smokeObscures(s.devices, orig, this.bound.center))
      if (q.flash && id !== view?.id && !obscuredBySmoke) flashes.push(q)
      g.visible = !obscuredBySmoke && (id !== view?.id || inFeed || third) && this.frustum.intersectsSphere(this.bound)
      a.elapsed = Math.min(a.elapsed + dt, 0.12)
      if (!g.visible) continue
      const head = this.scratch.head.copy(g.position)
      head.y += q.c ? 1.36 : 2.08
      const d = orig.distanceTo(head)
      if (d < 9 || a.elapsed >= (d < 22 ? 0.033 : 0.067)) {
        if (q.shell) { g.rotation.set(0, angles.yaw, 0); g.scale.y=1 }
        else if (q.ride) {
          const v=s.devices.find(v=>v.id===q.ride)
          animate(a, {...q,c:true,speed:0,emote:-1}, t,a.elapsed,{...angles,yaw:v?.dir??angles.yaw,pitch:0,lean:0})
          if (a.animator) g.scale.y=0.9
        } else {
          if (a.animator) g.scale.y=1
          animate(a, q, t, a.elapsed, angles)
        }
        a.elapsed = 0
      }
      a.outline.visible = false
      if (id === view?.id || (q.hidden && !dead)) continue
      const body = this.scratch.body.copy(head)
      body.y -= 0.52
      const facing = this.scratch.delta.copy(body).sub(orig).normalize().dot(dir)
      if (!q.ally && !dead && facing <= 0.955 && d >= 5 && !q.voice) continue
      const open = dead || !this.occluded(orig, body)
      a.outline.visible = !!q.ally && !open
      if (q.ally || open) {
        let color = q.ally ? '#ff6558' : roles[q.role]?.[0] || '#fff'
        tag(
          head,
          (q.voice ? '◖  ' : '') + visibleProfile(q).name + (detective(q.role) ? '  ✦' : q.ally ? '  ◆' : ''),
          color,
        )
      }
    }
    for (let j = 0; j < this.remoteLights.length; j++) {
      let q = flashes[j],
        l = this.remoteLights[j]
      l.visible = !!q
      if (q) {
        l.position.fromArray(q.pos).y += 1.35
        let d = direction(q.yaw, q.pitch)
        l.target.position.copy(l.position).add(V(d.x, d.y, d.z))
      }
    }
    for (let [id, o] of this.phys) {
      const d = orig.distanceTo(o.g.position)
      if (d > (dead ? 9 : view.held === 'binoculars' ? 95 : 4.3)) continue
      const dot = this.scratch.delta.copy(o.g.position).sub(orig).normalize().dot(dir)
      if (dead && o.arr[1] !== 'body' && dot > best && !this.occluded(orig, o.g.position)) {
        this.hover = id
        best = dot
        prompt = 'E  /  Possess ' + o.arr[1]
      }
      if (!dead && dot > 0.91 && !this.occluded(orig, o.g.position)) {
        if (o.arr[1] === 'body' && (d < 3.55 || (view.held === 'binoculars' && dot > 0.9995))) {
          prompt = 'E  /  Search body'
          nearest = 0
        } else if (view.held === 'magnet' && d < nearest) {
          nearest = d
          prompt = 'Left click  /  Carry ' + o.arr[1]
        }
      }
    }
    if (!dead) {
      let control = '',
        distance = 3.2
      for (let u of this.map.switches) {
        if (!['door', 'test'].includes(u.type) && !traitor(me.role)) continue
        const pt = V(u.x, u.y, u.z),
          d = pt.distanceTo(orig)
        if (
          d < distance &&
          (d < 1.45 || pt.clone().sub(orig).normalize().dot(dir) > 0.48) &&
          !this.occluded(orig, pt, u.link ? 0.31 : 0.08)
        ) {
          distance = d
          const locked=s.tactics?.locks?.find(l=>l.key===u.link&&l.end>s.now)
          control = locked?'Door locked · '+Math.ceil((locked.end-s.now)/1000)+'s':s.deduction&&u.type==='trap'?'Sealed in Deduction':'E  /  '+u.name
        }
        if (d < 13 && ['test', 'trap', 'secret'].includes(u.type) && !this.occluded(orig, pt, 0.29))
          tag(pt.clone().add(V(0, 1, 0)), s.deduction&&u.type==='trap'?u.name+' · SEALED':u.name, u.type === 'test' ? '#7ceaff' : '#ff5749')
      }
      if (!control) {
        let distance = 2.6
        for (const l of s.loot) {
          const d = Math.hypot(view.pos[0] - l.x, view.pos[1] - l.y, view.pos[2] - l.z)
          if (d < distance && !this.occluded(orig, V(l.x, l.y + 0.4, l.z))) {
            distance = d
            const carried = s.deduction&&isRegularWeapon(l.item,firearms) ? me.inv.find(id=>isRegularWeapon(id,firearms)) : firearms[l.item]
              ? me.inv.find((id) => firearms[id] && isPistol(id) === isPistol(l.item))
              : null
            control =
              'E  /  ' +
              (carried && carried !== l.item ? 'Swap for ' : carried === l.item ? 'Refill ' : 'Take ') +
              label(l.item)
          }
        }
      }
      for (const b of s.devices) {
        if (['projectile', 'smoke', 'incendiary', 'molotov', 'decoy_grenade'].includes(b.type)) continue
        const pt = V(b.x, b.y + (['relay','emergency','supply','security','task','reset','power'].includes(b.type) ? .65 : .18), b.z),
          d = orig.distanceTo(pt)
        if (d > Math.min(12,vision) || this.occluded(orig, pt, 0.08)) continue
        if (
          b.type === 'bomb' &&
          d < 2.9 &&
          (d < 1.45 || pt.clone().sub(orig).normalize().dot(dir) > 0.48)
        )
          control = 'E  /  Defuse charge'
        if (
          b.type !== 'bomb' &&
          b.type !== 'station' && b.type!=='security' &&
          d < 2.9 &&
          (d < 1.45 || pt.clone().sub(orig).normalize().dot(dir) > 0.48)
        )
          control = b.type==='power'?(blackout?'E / Restore electrical power':'Electrical panel · online'):b.type==='relay' ? (b.blockedUntil>s.now?'Relay disrupted · '+Math.ceil((b.blockedUntil-s.now)/1000)+'s':b.done?(me.social?.canSabotage?'K  /  Interfere with signal':'Relay synchronized'):s.deduction?.briefingUntil>s.now?'Repair opens after briefing':me.repair>s.now?'Repair in progress':s.deduction?'E  /  Repair · second player speeds repair'+(me.social?.canSabotage?' · K interfere':''):'E  /  Repair signal relay') : b.type === 'vehicle' ? (b.driver ? 'Vehicle occupied' : 'E  /  Drive ' + b.item) : b.type==='vent'?'E / Vent '+b.item+' · loud · 22s cooldown':b.type==='emergency'?'E / Emergency discussion':b.type==='supply'?'E / Public supply':b.type==='reset'?'E / Network reset '+b.item:b.type==='task'?'E / '+b.item:b.type==='casing'?'E / Collect weapon casing':'E  /  Inspect device'
        pt.y += 0.39
        tag(
          pt,
          b.type === 'bomb'
            ? 'C4 · ' + Math.ceil((b.end - s.now) / 1000) + 's'
            : b.type === 'station'
              ? 'HEALTH'
              : b.type==='power'?'ELECTRICAL':b.type==='relay' ? (b.blockedUntil>s.now?'RELAY DISRUPTED':b.done?'RELAY ONLINE':'SIGNAL RELAY') : b.type === 'vehicle' ? (b.driver ? 'IN USE' : b.item.toUpperCase()) : b.type==='vent'?'VENT '+b.item:b.type==='emergency'?'EMERGENCY':b.type==='supply'?'SUPPLY':b.type==='security'?'ROGUE DRONE':b.type==='reset'?'RESET '+b.item:b.type==='task'?b.item:b.type==='casing'?'CASING':label(b.type),
          b.type==='power'&&blackout?'#c6a2ff':b.type === 'bomb' || b.blockedUntil>s.now ? '#ff6153' : b.type==='relay'&&!b.done?'#f6cb70':'#77ffab',
        )
      }
      if (nearest && control) prompt = control
      if (this.map.imported && (traitor(me.role) || s.trap)) {
        const g = this.map.gas,
          pt = V(g.x, g.y + 0.35, g.z)
        if (orig.distanceTo(pt) < 22 && !this.occluded(orig, pt))
          tag(pt, s.trap ? 'GAS ACTIVE' : 'GAS ZONE', '#f89b52')
      }
      if (me.holding) prompt = s.deduction&&combatLock(s)?'R Rotate · RMB Drop · Throw restricted':'R  Rotate    ·    LMB  Throw    ·    RMB  Drop'
      for (let loc of me.pulses)
        tag(
          V()
            .fromArray(loc)
            .add(V(0, 1.24, 0)),
          '◇',
          '#ffb855',
          'diamond',
        )
    } else if (me.possess) prompt = 'E  /  Release     SPACE  /  Haunt'
    if (me.ride) prompt = 'E  Exit vehicle   ·   W/S  Throttle   ·   A/D  Steer'
    if (inFeed) prompt = 'CCTV   ' + (this.cameraFeed + 1) + '   ·   Click  /  Next    ·    E  /  Exit'
    if (!document.pointerLockElement && !inFeed && hud.overlay.hidden && hud.chat.hidden)
      prompt = 'Click to take control'
    if (hud.prompt.textContent !== prompt) hud.prompt.textContent = prompt
    for (let i = count; i < this.tags.length; i++) if (!this.tags[i].hidden) this.tags[i].hidden = true
    this.lamp.visible = !!view?.flash && !inFeed
    this.lamp.position.copy(orig)
    this.lamp.target.position.copy(orig).add(dir)
    if (now - this.lastBulb > 115) {
      this.lastBulb = now
      let points = [...this.map.lights].sort(
        (a, b) => orig.distanceToSquared(a) - orig.distanceToSquared(b),
      )
      this.terrain.bulbs.forEach((l, i) => {
        let p = points[i]
        l.position.set(p.x, p.y, p.z)
        l.color.set(p.c === 'warm' ? 0xff9e53 : p.c === 'red' ? 0xff4832 : 0x48e2ff)
      })
    }
    a.specks.position.y = this.map.index === 1 ? -((t * 2) % 9) : Math.sin(t * 0.5) * 0.6
    this.flash.intensity *= Math.exp(-dt * 16)
    this.effects.update(dt)
    if (
      this.quality !== 'Performance' &&
      now - this.lastSun >=
        (this.budget.scale < 0.8 && prefs.adaptive !== false ? 170 : this.quality === 'Ultra' ? 50 : 100)
    ) {
      a.sun.shadow.needsUpdate = true
      this.lastSun = now
    }
    let gas = this.map.imported
      ? !!s.trap &&
        Math.hypot(orig.x - this.map.gas.x, orig.z - this.map.gas.z) < this.map.gas.radius &&
        Math.abs(orig.y - this.map.gas.y) < 3.8
      : !this.map.imported &&
        s.settings.map === 1 &&
        s.trap &&
        Math.abs(orig.x) < 5.5 &&
        Math.abs(orig.z) < 5.5 &&
        orig.y < 4 &&
        orig.y > 0
    this.scene.fog.color.set(gas ? 0x6fab55 : [0x546679, 0xb9d7e5, 0xebb574][this.theme])
    const smoke = s.devices.some((d) => d.type === 'smoke' && insideSmoke(orig, d))
    if (smoke) this.scene.fog.color.set(0xa5aaad)
    this.scene.fog.density = smoke
      ? 1.1
      : gas
        ? 0.27
        : s.mod === mutations[2] || s.event?.name === 'Dense fog'
          ? 0.079
          : this.map.imported
            ? 0.006
            : [0.024, 0.027, 0.017][this.theme]
    if(blackout){this.scene.fog.color.set(BLACKOUT_COLOR);this.scene.fog.density=.43}
    this.r.autoClear = true
    if (this.quality === 'Ultra') {
      try {
        this.composer.render()
      } catch (err) {
        console.warn('Post-processing disabled', err)
        this.quality = 'Balanced'
        this.resize()
        this.r.render(this.scene, cam)
      }
    } else this.r.render(this.scene, cam)
    if (!inFeed && view?.pos && !scoped && !third) {
      const ready = classicAvailable('view', view.held)
      if (view.held !== this.current || !this.hand || (ready && !this.hand.userData.classicView)) {
        this.hand?.removeFromParent()
        this.current = view.held
        let hand = this.handCache.get(view.held)
        if (hand && ready && !hand.userData.classicView) {
          hand.removeFromParent()
          hand.animator?.dispose()
          hand.traverse((n) => n.skeleton?.dispose())
          this.handCache.delete(view.held)
          hand = null
        }
        if (hand) {
          this.overlayScene.add(hand)
          hand.animator?.play('draw', { loop: false, restart: true, duration: 0.28, fade: 0.025 })
        } else {
          hand = equip(this.overlayScene, view.held, true)
          this.handCache.set(view.held, hand)
        }
        this.hand = hand
        this.equipAt = now
      }
      this.sway += dt * (8.8 + this.sprint * 4.4) * (0.32 + 0.68 * this.walkWeight)
      const focus = this.aim,
        amplitude = motion * (1 - focus * 0.83)
      const bob = (0.001 + 0.0065 * this.walkWeight + 0.004 * this.sprint) * amplitude
      const dx = Math.sin(this.sway) * bob - (this.pullX * 0.042 + this.strafe * 0.011) * amplitude
      const dy =
        (Math.cos(this.sway * 2) - 0.4) * bob * 0.68 +
        (0.0017 * Math.sin(t * 2.6) +
          this.pullY * 0.041 -
          (motor?.land || 0) * 0.046 -
          this.sprint * 0.029) *
          amplitude
      const roll = (-this.strafe * 0.05 - this.sprint * 0.13 - this.pullX * 0.12) * amplitude
      const reload = me.reload > s.now && view.id === this.me.id
      const a = this.hand.animator,
        recoil = this.kick * (0.48 + 0.52 * motion) * (1 - 0.45 * focus)
      if (a) {
        if (reload && a.name !== 'reload' && a.has('reload'))
          a.play('reload', { loop: false, duration: (me.reload - s.now) / 1000, fade: 0.05 })
        else if (a.name !== 'idle' && !a.playing && !(reload && a.name === 'reload')) a.play('idle')
        a.update(dt)
        this.hand.position.set(
          0.035 - 0.133 * focus + dx,
          0.022 + 0.03 * focus + dy,
          -0.12 + 0.022 * focus + 0.032 * recoil,
        )
        this.hand.rotation.set(0.048 * recoil - 0.017 * this.bounce * motion, 0, roll)
      } else {
        const swing = ['crowbar', 'tactical_knife'].includes(view.held)
          ? Math.sin(Math.PI * clamp((now - this.fired) / 270, 0, 1))
          : 0
        const gesture = !firearms[view.held] && !['pistol','crowbar','tactical_knife','golden_deagle','silenced_pistol','newton_launcher','holstered'].includes(view.held) ? Math.sin(Math.PI * clamp((now - (this.gadgetAt || -1000)) / 370,0,1)) : 0
        const lower =
          reload || me.warp > s.now ? 1 : Math.max(0, 1 - (now - this.equipAt) / 170) * motion
        this.hand.position.set(
          0.212 - 0.158 * focus + dx - 0.16 * swing,
          -0.218 + 0.086 * focus + dy + 0.021 * recoil - 0.105 * lower - 0.06 * gesture,
          -0.445 + 0.074 * recoil - 0.092 * swing,
        )
        this.hand.rotation.set(
          0.029 + recoil * 0.157 - swing * 0.6 - 0.3 * gesture,
          0.097 * (1 - focus) + swing * 0.42,
          roll - 0.052 - 0.68 * lower,
        )
      }
      this.r.autoClear = false
      this.r.clearDepth()
      this.r.render(this.overlayScene, this.handCam)
    }
    this.kick *= Math.exp(-16 * dt)
    this.bounce *= Math.exp(-8.5 * dt)
    this.pullX *= Math.exp(-13 * dt)
    this.pullY *= Math.exp(-13 * dt)
  }
}
