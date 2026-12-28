import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { box, round, tube, ball, asset, outfit, prop, preload } from './models.js'
import { label, traitor, roles, weaponFiles, clamp, direction, mutations } from './rules.js'
import { layout } from './maps.js'
import { classicWeapon, classicVersion, makeAnimator } from './classic-assets.js'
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
    root.add(mesh)
    geo.forEach((x) => x.dispose())
  }
  batchCache.set(key, root)
  return root.clone()
}
const V = (...v) => new T.Vector3(...v),
  lerp = T.MathUtils.lerp,
  rad = Math.PI / 2,
  $ = (s) => document.querySelector(s)
const loader = new T.TextureLoader(),
  tiles = new Map()
let models
export function loadAssets() {
  return (models ??= preload())
}
function renderer(canvas, alpha = false) {
  let r = new T.WebGLRenderer({ canvas, alpha, powerPreference: 'high-performance', antialias: true })
  r.toneMapping = T.ACESFilmicToneMapping
  r.toneMappingExposure = 1.14
  r.shadowMap.enabled = true
  r.shadowMap.type = T.PCFSoftShadowMap
  return r
}
export function locker(canvas, user) {
  let r = renderer(canvas, true),
    s = new T.Scene(),
    c = new T.PerspectiveCamera(34, 1, 0.02, 50)
  c.position.set(0, 1.09, 3.75)
  c.lookAt(0, 0.93, 0)
  let g = outfit(user.color, user.hat)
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
  tex.anisotropy = 4
  if (type === 'albedo') tex.colorSpace = T.SRGBColorSpace
  tiles.set(k, tex)
  return tex
}
function palette(index) {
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
      !(k === 'sand' && index !== 2) &&
      !(['slate', 'books', 'carpet', 'plaster', 'cobble'].includes(k) && index !== 0) &&
      !(k === 'snow' && index !== 1)
    ) {
      o.map = tile(name)
      o.normalMap = tile(name, 'normal')
      o.roughnessMap = tile(name, 'roughness')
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
  let mats = palette(map.index),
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
  for (let l of map.labels) scene.add(sign(l))
  const night = map.index === 0,
    cold = map.index === 1
  let sky = loader.load('/assets/textures/skybox_' + (cold ? 'blizzard' : 'twilight') + '.png')
  sky.mapping = T.EquirectangularReflectionMapping
  sky.colorSpace = T.SRGBColorSpace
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
  return { blocks, panels, bulbs, sun, specks, sky }
}
function tool(id) {
  const models = {
    magnet: 'magnet',
    jihad: 'c4_bomb',
    scanner: 'teleporter',
    binoculars: 'teleporter',
    poltergeist: 'newton_launcher',
    defib: 'health_station',
    sabotage: 'c4_bomb',
  }
  let n = weaponFiles.includes(id) ? id : models[id] || 'teleporter'
  return classicWeapon(n, 'world') || batchObject(asset(n), 'tool/' + n)
}
function equip(g, id, first) {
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
  let w = batchObject(
      asset(
        weaponFiles.includes(id)
          ? id
          : {
              magnet: 'magnet',
              jihad: 'c4_bomb',
              scanner: 'teleporter',
              binoculars: 'teleporter',
              poltergeist: 'newton_launcher',
              defib: 'health_station',
              sabotage: 'c4_bomb',
            }[id] || 'teleporter',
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
    if (['shotgun', 'smg', 'sniper', 'newton_launcher'].includes(id)) {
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
function actor(q) {
  let g = outfit(q.color, q.hat, q.role === 'Detective')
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
    outline,
    det: q.role === 'Detective',
    animator: makeAnimator(g),
    version: classicVersion,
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
function animate(a, q, t, dt) {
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
    const style = ['pistol', 'silenced_pistol', 'golden_deagle'].includes(q.held)
      ? 'pistol'
      : ['shotgun', 'smg', 'sniper', 'newton_launcher', 'poltergeist'].includes(q.held)
        ? 'rifle'
        : ['tactical_knife', 'crowbar'].includes(q.held)
          ? 'knife'
          : 'device'
    a.animator.play(stance + '_' + style)
    a.animator.update(dt)
    a.g.rotation.set(q.emote === 3 ? -0.45 : 0, q.yaw, q.lean * 0.12, 'YXZ')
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
  r.rotation.set(1.23 + q.pitch, -0.07, 0.11)
  l.rotation.set(1.06 + q.pitch, -0.26, -0.55)
  if (q.emote === 0) r.rotation.set(2.61, 0, -0.31)
  if (q.emote === 1) r.rotation.set(2.92, 0, 0.61 + 0.47 * Math.cos(t * 13))
  if (q.emote === 2) {
    l.rotation.set(2.87, 0, -0.72)
    r.rotation.set(2.87, 0, 0.72)
  }
  a.g.rotation.set(q.emote === 3 ? -0.62 : 0, q.yaw, q.lean * 0.12, 'YXZ')
  a.g.scale.y = q.c ? 0.66 : 1
}
export class View {
  constructor(canvas) {
    this.r = renderer(canvas)
    this.canvas = canvas
    this.overlayScene = new T.Scene()
    this.handCam = new T.PerspectiveCamera(61, 1, 0.012, 5)
    const sun = new T.DirectionalLight(0xffebd1, 2.6)
    sun.position.set(-1, 3, 1)
    this.overlayScene.add(sun, new T.HemisphereLight(0xd8f2ff, 0x6f7584, 1.95))
    this.cam = new T.PerspectiveCamera(76, 1, 0.044, 160)
    this.tick = 0
    this.fx = []
    this.yaw = 0
    this.pitch = 0
    this.quality = 'Balanced'
    this.spectate = 0
    this.viewMode = 0
    this.cameraFeed = -1
  }
  begin(s, quality) {
    this.disposeWorld()
    this.scene = new T.Scene()
    this.map = layout(s.settings.map)
    this.terrain = scenery(this.scene, this.map)
    this.actors = new Map()
    this.phys = new Map()
    this.items = new Map()
    this.fx = []
    this.viewMode = 0
    this.cameraFeed = -1
    this.scene.fog = new T.FogExp2(
      [0x546679, 0xb9d7e5, 0xebb574][s.settings.map],
      s.mod === mutations[2] ? 0.079 : [0.024, 0.027, 0.017][s.settings.map],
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
    this.cam.position.fromArray(this.me.pos).y += 1.57
    this.recoil = 0
    this.sway = 0
    this.current = ''
    this.free = V()
    this.follow = ''
    this.time = performance.now()
    this.sync(s)
  }
  disposeWorld() {
    this.hand?.animator?.dispose()
    this.hand?.removeFromParent()
    this.hand = null
    for (const a of this.actors?.values() || []) a.animator?.dispose()
    this.composer?.passes.forEach((p) => p.dispose())
    this.composer?.dispose()
    this.composer = null
    if (!this.scene) return
    this.scene.traverse((o) => {
      if (o.userData.classicShared) {
        if (o.userData.classicTint) o.material.dispose()
        return
      }
      if (o.isMesh || o.isPoints || o.isLine) {
        o.geometry.dispose()
        o.material.dispose()
        if (o.material.map?.isCanvasTexture) o.material.map.dispose()
      }
      if (o.shadow) o.shadow.dispose()
    })
    this.terrain.sky.dispose()
    this.scene = null
    batchCache.clear()
  }
  resize() {
    let w = innerWidth,
      h = innerHeight
    this.r.setPixelRatio(
      this.quality === 'Performance'
        ? 0.75
        : Math.min(this.quality === 'Ultra' ? 1.5 : 1, devicePixelRatio),
    )
    this.r.setSize(w, h, false)
    this.r.shadowMap.enabled = this.quality !== 'Performance'
    for (let c of [this.cam, this.handCam]) {
      c.aspect = w / h
      c.updateProjectionMatrix()
    }
    if (this.quality === 'Ultra' && this.scene && !this.composer) {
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
    this.composer?.setSize(w, h)
  }
  sync(s) {
    let me = s.roster.find((q) => q.id === s.me.id)
    if (!me.pos && this.me?.pos) {
      this.free.copy(this.cam.position)
      this.viewMode = 0
      this.cameraFeed = -1
    }
    if (me.pos && !this.me?.pos) {
      this.viewMode = 0
      this.yaw = me.yaw
      this.pitch = me.pitch
    }
    this.me = me
    this.s = s
    for (let [key, m] of Object.entries(this.terrain.panels)) m.visible = !s.panels[key]
    for (let [id, a] of this.actors)
      if (
        !s.roster.some(
          (q) =>
            q.id === id && q.pos && a.det === (q.role === 'Detective') && a.version === classicVersion,
        )
      ) {
        this.scene.remove(a.g)
        a.animator?.dispose()
        a.g.traverse((n) => {
          if (n.userData.classicTint) n.material.dispose()
        })
        this.actors.delete(id)
      }
    for (let q of s.roster.filter((q) => q.pos)) {
      let a = this.actors.get(q.id)
      if (!a) {
        a = actor(q)
        a.g.position.fromArray(q.pos)
        this.actors.set(q.id, a)
        this.scene.add(a.g)
      }
      if (q.held !== a.held) {
        if (a.wep) a.wep.removeFromParent()
        a.wep = equip(a.g, q.held, false)
        a.held = q.held
      }
      a.tgt = q
    }
    if (this.assetVersion !== classicVersion) {
      for (const item of this.items.values()) this.scene.remove(item)
      this.items.clear()
      this.assetVersion = classicVersion
      this.current = ''
    }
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
          person = outfit(q.color, q.hat, q.role === 'Detective')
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
      o.arr = arr
    }
    for (let [id, o] of this.phys)
      if (!exist.has(id)) {
        this.scene.remove(o.g, ...o.limbs)
        this.phys.delete(id)
      }
    let items = [
      ...s.loot.map((l) => ({ ...l, key: 'l' + l.id })),
      ...s.devices.map((d) => ({
        ...d,
        key: 'd' + d.id,
        item: d.type === 'bomb' ? 'c4_bomb' : 'health_station',
      })),
    ]
    for (let i of items)
      if (!this.items.has(i.key)) {
        let g = tool(i.item)
        if (i.type) g.scale.setScalar(i.type === 'bomb' ? 1.4 : 2.6)
        else if (g.userData.classic === 'world') g.scale.setScalar(1.35)
        g.position.set(i.x, i.y + (i.type ? 0.34 : 0.36), i.z)
        this.items.set(i.key, g)
        this.scene.add(g)
      }
    for (let [id, g] of this.items)
      if (!items.some((i) => i.key === id)) {
        this.scene.remove(g)
        this.items.delete(id)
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
    const dir = to.clone().sub(from),
      length = dir.length() - pad,
      ray = new T.Ray(from, dir.normalize()),
      temp = V()
    return this.terrain.blocks.some(
      ([b, k]) => !this.s.panels[k] && ray.intersectBox(b, temp) && temp.distanceTo(from) < length,
    )
  }
  event(m) {
    if (!this.scene) return
    if (m.type === 'shot') {
      let self = m.id === this.me.id
      if (self || (this.viewMode && this.follow === m.id)) {
        this.hand?.animator?.play('fire', {
          loop: false,
          restart: true,
          duration: m.weapon === 'smg' ? 0.13 : m.weapon === 'tactical_knife' ? 0.52 : 0.34,
          fade: 0.025,
        })
      }
      if (self) {
        this.recoil = 0.083
        this.flash.intensity = m.quiet ? 0 : 4
        this.flash.position.copy(this.cam.position)
      }
      for (let [point, n, blood] of m.impacts) {
        let end = V().fromArray(point),
          start = V().fromArray(m.origin)
        if (!m.quiet) {
          let line = new T.Line(
            new T.BufferGeometry().setFromPoints([start.lerp(end, 0.08), end]),
            new T.LineBasicMaterial({ color: 0xffd28b, transparent: true, opacity: 0.58 }),
          )
          this.effect(line, 0.072)
        }
        if (!n) continue
        const normal = V().fromArray(n)
        let d = new T.Mesh(
          new T.CircleGeometry(blood ? 0.109 : 0.048, 8),
          new T.MeshBasicMaterial({ color: blood ? 0x9b1a16 : 0x191713, side: T.DoubleSide }),
        )
        d.position.copy(end).addScaledVector(normal, 0.009)
        d.lookAt(d.position.clone().add(normal))
        this.effect(d, blood ? 0.28 : 9)
        this.particles(end, blood ? 0xc02019 : 0xffc863, blood ? 7 : 4, 0.035)
        if (blood) {
          let decal = new T.Mesh(
            new T.CircleGeometry(0.21, 8),
            new T.MeshBasicMaterial({ color: 0x731711, transparent: true, opacity: 0.8 }),
          )
          let floor = -4
          for (let [b, k] of this.terrain.blocks)
            if (
              !this.s.panels[k] &&
              b.max.y < end.y &&
              end.x >= b.min.x &&
              end.x <= b.max.x &&
              end.z >= b.min.z &&
              end.z <= b.max.z
            )
              floor = Math.max(floor, b.max.y)
          decal.position.set(end.x, floor + 0.012, end.z)
          decal.rotation.x = -rad
          decal.scale.y = 0.65
          this.effect(decal, 18)
        }
      }
      if (self && !['tactical_knife', 'crowbar'].includes(m.weapon)) {
        let e = new T.Mesh(
          new T.CylinderGeometry(0.009, 0.009, 0.037, 7),
          new T.MeshStandardMaterial({ color: 0xfac965 }),
        )
        e.position.copy(this.cam.position).add(V(0.2, -0.13, -0.39).applyQuaternion(this.cam.quaternion))
        this.effect(e, 0.73, V(1.7, 1.33, -0.38).applyQuaternion(this.cam.quaternion))
      }
    } else if (['blast', 'glass'].includes(m.effect)) {
      let p = V().fromArray(m.pos)
      this.particles(p, m.effect === 'blast' ? 0xff7139 : 0xb7eaff, 33, 0.12)
      this.flash.position.copy(p)
      this.flash.intensity = 135
    }
  }
  particles(p, c, n, scale) {
    for (let j = 0; j < n; j++) {
      let g = new T.Mesh(
        new T.BoxGeometry(scale, scale * 0.37, scale * 0.61),
        new T.MeshBasicMaterial({ color: c }),
      )
      g.position.copy(p)
      this.effect(g, 0.57, V(Math.random() * 6 - 3, Math.random() * 5, Math.random() * 6 - 3))
    }
  }
  effect(g, life, v) {
    this.scene.add(g)
    this.fx.push({ g, life, v })
  }
  cycle(mode) {
    this.viewMode = mode
    this.spectate = 0
    this.free.copy(this.cam.position)
  }
  draw(keys, zoom) {
    let now = performance.now(),
      t = now / 1000,
      dt = Math.min(0.09, (now - this.time) / 1000),
      blend = 1 - Math.exp(-dt * 17)
    this.time = now
    this.tick++
    let s = this.s,
      me = s.me,
      cam = this.cam,
      orig = cam.position,
      view = this.me,
      dead = !me.alive,
      a = this.terrain,
      inFeed = this.cameraFeed >= 0,
      looks = []
    if (dead && this.viewMode) {
      let options = s.roster.filter((q) => q.pos && (this.viewMode !== 2 || traitor(q.role)))
      view = options[this.spectate % options.length]
      if (!view) this.viewMode = 0
    }
    if (inFeed) {
      let i = this.cameraFeed % 3
      orig.set(
        ...[
          [0, 5, 20],
          [20, 5, -18],
          [-17, -0.68, -6],
        ][i],
      )
      cam.lookAt(0, i === 2 ? -3 : 1, 0)
    } else if (view?.pos && !me.possess) {
      let eye = V().fromArray(view.pos),
        yaw = dead ? view.yaw : this.yaw,
        pitch = dead ? view.pitch : this.pitch
      eye.y += view.c ? 1 : 1.57
      eye.x += Math.cos(yaw) * view.lean * 0.24
      eye.z -= Math.sin(yaw) * view.lean * 0.24
      if (orig.distanceTo(eye) > 3) orig.copy(eye)
      else orig.lerp(eye, dead ? blend : 1 - Math.exp(-dt * 39))
      cam.rotation.set(pitch + this.recoil * 0.39, yaw, -view.lean * 0.105, 'YXZ')
    } else {
      let obj = this.phys.get(me.possess)
      if (obj) this.free.copy(obj.g.position).add(V(0, 1.16, 0))
      else {
        let dir = direction(this.yaw, this.pitch)
        this.free.addScaledVector(V(dir.x, dir.y, dir.z), keys.f * dt * 8)
        this.free.addScaledVector(V(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), keys.s * dt * 8)
        this.free.y += (+!!keys.jump - +!!keys.crouch) * dt * 7
        this.free.clamp(V(-26, -3.7, -24), V(26, 21, 24))
      }
      orig.copy(this.free)
      cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
    }
    let focus = zoom && ['sniper', 'binoculars'].includes(view?.held)
    cam.fov = lerp(cam.fov, focus ? 25 : 76, blend)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    this.follow = view?.id || ''
    const dir = cam.getWorldDirection(V())
    for (let o of this.phys.values()) {
      pose(o.g, o.arr, blend, 2)
      o.arr[10]?.forEach((p, i) => pose(o.limbs[i], p, blend))
      if (o.person?.userData.classic) skinCorpse(o)
    }
    for (let [key, g] of this.items)
      if (key.startsWith('l')) {
        g.rotation.y = t
        g.position.y += Math.sin(t * 3) * dt * 0.092
      }
    let prompt = '',
      best = 0.959,
      nearest = 4.3
    this.hover = null
    const tag = (p, text, color, cls = '') => {
      const ndc = p.clone().project(cam)
      if (ndc.z < 1 && ndc.z > 0 && Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1)
        looks.push(
          '<span class="' +
            cls +
            '" style="left:' +
            (ndc.x + 1) * 50 +
            '%;top:' +
            (1 - ndc.y) * 50 +
            '%;color:' +
            color +
            '">' +
            text +
            '</span>',
        )
    }
    let flashes = []
    for (let [id, a] of this.actors) {
      let q = a.tgt,
        g = a.g
      g.visible = id !== view?.id || inFeed
      g.position.lerp(V().fromArray(q.pos), blend)
      animate(a, q, t, dt)
      if (!g.visible) continue
      let head = g.position.clone().add(V(0, q.c ? 1.36 : 2.08, 0)),
        d = orig.distanceTo(head),
        body = head.clone().add(V(0, -0.52, 0))
      let facing = body.clone().sub(orig).normalize().dot(dir),
        open = !this.occluded(orig, body)
      a.outline.visible = q.ally && !open
      if (q.flash) flashes.push(q)
      if (q.hidden && !dead) continue
      if (q.ally || dead || (open && (facing > 0.955 || d < 5 || q.voice))) {
        let color = q.ally ? '#ff6558' : roles[q.role]?.[0] || '#fff'
        tag(
          head,
          (q.voice ? '◖  ' : '') + q.name + (q.role === 'Detective' ? '  ✦' : q.ally ? '  ◆' : ''),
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
      let d = orig.distanceTo(o.g.position),
        dot = o.g.position.clone().sub(orig).normalize().dot(dir)
      if (dead && o.arr[1] !== 'body' && d < 9 && dot > best && !this.occluded(orig, o.g.position)) {
        this.hover = id
        best = dot
        prompt = 'E  /  Possess ' + o.arr[1]
      }
      if (!dead && dot > 0.91 && d < nearest && !this.occluded(orig, o.g.position)) {
        nearest = d
        if (o.arr[1] === 'body') prompt = 'E  /  Search body'
        else if (view.held === 'magnet') prompt = 'Left click  /  Carry ' + o.arr[1]
      }
    }
    if (!dead) {
      for (let u of this.map.switches) {
        if (!['door', 'test'].includes(u.type) && !traitor(me.role)) continue
        let pt = V(u.x, u.y, u.z),
          d = pt.distanceTo(orig)
        if (
          d < 3.17 &&
          !this.occluded(orig, pt, 0.27) &&
          (d < 1.45 || pt.clone().sub(orig).normalize().dot(dir) > 0.48)
        )
          prompt = 'E  /  ' + u.name
        if (d < 13 && ['test', 'trap', 'secret'].includes(u.type) && !this.occluded(orig, pt, 0.29))
          tag(pt.clone().add(V(0, 1, 0)), u.name, u.type === 'test' ? '#7ceaff' : '#ff5749')
      }
      for (let l of s.loot) {
        let pt = V(l.x, l.y + 0.48, l.z)
        if (orig.distanceTo(pt) < 2.68 && !this.occluded(orig, pt))
          prompt = 'E  /  Take ' + label(l.item)
      }
      for (let b of s.devices) {
        let pt = V(b.x, b.y + 0.64, b.z),
          d = orig.distanceTo(pt)
        if (d < 12 && !this.occluded(orig, pt))
          tag(
            pt,
            b.type === 'bomb' ? 'C4 · ' + Math.ceil((b.end - s.now) / 1000) + 's' : 'HEALTH',
            b.type === 'bomb' ? '#ff6153' : '#77ffab',
          )
        if (b.type === 'bomb' && d < 2.9) prompt = 'E  /  Defuse charge'
      }
      if (me.holding) prompt = 'R  Rotate    ·    LMB  Throw    ·    RMB  Drop'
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
    if (inFeed) prompt = 'CCTV   ' + (this.cameraFeed + 1) + '   ·   Click  /  Next    ·    E  /  Exit'
    if (!document.pointerLockElement && !inFeed && $('#overlay').hidden && $('#chat').hidden)
      prompt = 'Click to take control'
    $('#prompt').textContent = prompt
    $('#ids').innerHTML = looks.join('')
    this.lamp.visible = !!view?.flash && !inFeed
    this.lamp.position.copy(orig)
    this.lamp.target.position.copy(orig).add(dir)
    if (this.tick % 6 === 1) {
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
    for (let i = this.fx.length - 1; i >= 0; i--) {
      let f = this.fx[i]
      f.life -= dt
      if (f.v) {
        f.v.y -= dt * 14
        f.g.position.addScaledVector(f.v, dt)
        f.g.rotation.x += dt * 14
      }
      if (f.life <= 0 || this.fx.length > 170) {
        this.scene.remove(f.g)
        f.g.material.dispose()
        f.g.geometry.dispose()
        this.fx.splice(i, 1)
      }
    }
    let gas =
      s.settings.map === 1 &&
      s.trap &&
      Math.abs(orig.x) < 5.5 &&
      Math.abs(orig.z) < 5.5 &&
      orig.y < 4 &&
      orig.y > 0
    this.scene.fog.color.set(gas ? 0x6fab55 : [0x546679, 0xb9d7e5, 0xebb574][s.settings.map])
    this.scene.fog.density = gas
      ? 0.27
      : s.mod === mutations[2]
        ? 0.079
        : [0.024, 0.027, 0.017][s.settings.map]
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
    this.recoil *= Math.exp(-dt * 13)
    if (!inFeed && view?.pos && !focus) {
      if (view.held !== this.current || !this.hand) {
        this.hand?.animator?.dispose()
        if (this.hand) this.overlayScene.remove(this.hand)
        this.current = view.held
        this.hand = equip(this.overlayScene, this.current, true)
      }
      this.sway += dt * (view.speed > 5 ? 14 : 9)
      let bob = view.speed > 0 ? 0.012 : 0.002,
        anim = me.reload > s.now || me.warp > s.now
      if (this.hand.animator) {
        const a = this.hand.animator
        if (me.reload > s.now && view.id === this.me.id && a.name !== 'reload' && a.has('reload'))
          a.play('reload', { loop: false, duration: (me.reload - s.now) / 1000, fade: 0.05 })
        else if (a.name !== 'idle' && !a.playing && !(me.reload > s.now && a.name === 'reload'))
          a.play('idle')
        a.update(dt)
        this.hand.position.set(
          0.035 + Math.sin(this.sway) * bob,
          0.022 + Math.sin(this.sway * 2) * bob,
          -0.12 + this.recoil * 0.45,
        )
        this.hand.rotation.set(this.recoil * 0.32, 0, 0)
      } else {
        this.hand.position.set(
          0.212 + Math.sin(this.sway) * bob,
          -0.218 + Math.sin(this.sway * 2) * bob + this.recoil * 0.2 - (anim ? 0.105 : 0),
          -0.445 + this.recoil,
        )
        this.hand.rotation.set(0.029 + this.recoil * 1.9, 0.097, anim ? -0.76 : -0.052)
      }
      this.r.autoClear = false
      this.r.clearDepth()
      this.r.render(this.overlayScene, this.handCam)
    }
  }
}
