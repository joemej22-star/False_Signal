import * as T from 'three'
import { skinById } from './skins.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { hatFiles, weaponFiles } from './rules.js'
import { classicCharacter, preloadClassic } from './classic-assets.js'
const steel = 0x374452,
  edge = 0x647485,
  dark = 0x181d24,
  black = 0x0e1016,
  leather = 0x5c392b,
  brass = 0xd7a045,
  red = 0xe94234,
  blue = 0x22d9fb,
  cloth = 0x536985
const mats = new Map(),
  shapes = new Map()
function material(c) {
  if (!mats.has(c))
    mats.set(
      c,
      new T.MeshStandardMaterial({
        color: c,
        roughness: [edge, steel, brass].includes(c) ? 0.36 : 0.73,
        metalness: [edge, steel, brass].includes(c) ? 0.68 : 0.08,
        emissive: c === blue ? 0x0088aa : c === red ? 0x690805 : 0,
      }),
    )
  return mats.get(c)
}
export function part(root, shape, c, x, y, z, w, h, d, name = '') {
  let m = new T.Mesh(shape, material(c))
  m.position.set(x, y, z)
  m.scale.set(w, h, d)
  m.name = name
  m.castShadow = m.receiveShadow = true
  root.add(m)
  return m
}
function shape(k) {
  if (!shapes.has(k))
    shapes.set(
      k,
      k === 'box'
        ? new T.BoxGeometry()
        : k === 'round'
          ? new RoundedBoxGeometry(1, 1, 1, 1, 0.16)
          : k === 'ball'
            ? new T.SphereGeometry(0.5, 14, 10)
            : k === 'cone'
              ? new T.CylinderGeometry(0.04, 0.5, 1, 12)
              : new T.CylinderGeometry(0.5, 0.5, 1, 16),
    )
  return shapes.get(k)
}
export const box = (g, ...a) => part(g, shape('box'), ...a),
  round = (g, ...a) => part(g, shape('round'), ...a),
  ball = (g, ...a) => part(g, shape('ball'), ...a),
  tube = (g, ...a) => part(g, shape('tube'), ...a),
  cone = (g, ...a) => part(g, shape('cone'), ...a)
function node(g, name, x, y, z) {
  let n = new T.Group()
  n.name = name
  n.position.set(x, y, z)
  g.add(n)
  return n
}
function character(g, det) {
  let suit = det ? 0x263859 : cloth
  round(g, suit, 0, 1.15, 0, 0.49, 0.61, 0.3, 'jacket')
  round(g, suit, 0, 0.84, 0.02, 0.53, det ? 0.49 : 0.25, 0.34, 'hem')
  round(g, dark, 0, 1.22, -0.055, 0.42, 0.43, 0.3)
  for (let s of [-1, 1]) {
    round(g, steel, s * 0.157, 1.34, -0.142, 0.065, 0.32, 0.12).rotation.z = s * -0.19
    box(g, edge, s * 0.16, 1.31, -0.213, 0.068, 0.04, 0.022)
    let leg = node(g, s < 0 ? 'leftLeg' : 'rightLeg', s * 0.124, 0.87, 0)
    round(leg, 0x303947, 0, -0.218, 0, 0.208, 0.445, 0.219)
    round(leg, steel, 0, -0.583, 0, 0.171, 0.386, 0.18)
    round(leg, dark, s * 0.089, -0.24, 0.01, 0.084, 0.21, 0.163)
    round(leg, dark, 0, -0.444, -0.066, 0.176, 0.171, 0.117)
    round(leg, black, 0, -0.775, -0.038, 0.203, 0.19, 0.31)
    box(leg, dark, 0, -0.849, -0.045, 0.21, 0.042, 0.32)
    for (let i = 0; i < 3; i++) box(leg, edge, 0, -0.68 - i * 0.031, -0.127, 0.104, 0.009, 0.014)
    let arm = node(g, s < 0 ? 'leftArm' : 'rightArm', s * 0.294, 1.39, 0)
    arm.rotation.z = s * 0.39
    round(arm, suit, 0, -0.127, 0, 0.18, 0.344, 0.21, 'sleeve' + s)
    round(arm, steel, 0, -0.031, 0, 0.199, 0.181, 0.226)
    round(arm, dark, 0, -0.397, -0.016, 0.152, 0.276, 0.183)
    round(arm, black, 0, -0.585, -0.033, 0.147, 0.173, 0.155)
    box(arm, det ? brass : red, 0, -0.097, -0.105, 0.108, 0.031, 0.015)
    for (let i = 0; i < 3; i++) box(arm, edge, 0, -0.32 - 0.054 * i, -0.106, 0.116, 0.014, 0.011)
  }
  box(g, dark, 0, 0.952, 0, 0.527, 0.092, 0.36)
  box(g, edge, 0, 0.95, -0.19, 0.134, 0.066, 0.028)
  for (let i = -1; i <= 1; i++) {
    round(g, 0x343d41, i * 0.126, 1.086, -0.226, 0.115, 0.168, 0.096)
    box(g, edge, i * 0.126, 1.13, -0.28, 0.094, 0.037, 0.012)
  }
  tube(g, suit, 0, 1.46, 0, 0.377, 0.161, 0.327)
  tube(g, dark, 0, 1.527, 0, 0.222, 0.17, 0.204)
  ball(g, 0x222936, 0, 1.676, 0, 0.322, 0.397, 0.327)
  round(g, dark, 0, 1.603, -0.079, 0.255, 0.191, 0.195)
  round(g, black, 0, 1.701, -0.076, 0.341, 0.108, 0.224)
  for (let i of [-1, 1]) {
    round(g, det ? blue : 0xad2c23, 0.075 * i, 1.7, -0.18, 0.135, 0.065, 0.044).rotation.z = i * 0.12
    round(g, edge, 0.164 * i, 1.664, 0.003, 0.045, 0.114, 0.103)
  }
  for (let j = -1; j <= 1; j++) box(g, steel, j * 0.036, 1.596, -0.179, 0.016, 0.06, 0.009)
  if (det) {
    tube(g, brass, -0.093, 1.29, -0.229, 0.093, 0.02, 0.093).rotation.x = Math.PI / 2
    box(g, brass, -0.093, 1.264, -0.23, 0.06, 0.054, 0.018)
  }
}
function hat(g, id) {
  if (id === 'fedora') {
    tube(g, 0x383e4e, 0, 0.07, 0, 0.452, 0.028, 0.459)
    round(g, dark, 0, 0.144, 0, 0.331, 0.176, 0.339)
    tube(g, leather, 0, 0.103, 0, 0.347, 0.043, 0.346)
  }
  if (id === 'jester_hat') {
    tube(g, 0xb93680, 0, 0.095, 0, 0.355, 0.111, 0.365)
    for (let i of [-1, 0, 1]) {
      cone(g, i === 0 ? 0x6829a2 : 0xe05299, i * 0.159, 0.204, 0, 0.174, 0.29, 0.171).rotation.z =
        -i * 0.91
      ball(g, brass, i * 0.28, i === 0 ? 0.35 : 0.288, 0, 0.068, 0.068, 0.068)
    }
  }
  if (id === 'tactical_helmet') {
    ball(g, 0x455445, 0, 0.088, 0, 0.385, 0.314, 0.399)
    tube(g, steel, 0, 0.054, 0, 0.41, 0.061, 0.415)
    box(g, dark, 0, 0.079, -0.2, 0.123, 0.116, 0.041)
    for (let i of [-1, 1]) box(g, dark, 0.189 * i, 0.018, 0, 0.056, 0.142, 0.128)
  }
  if (id === 'cyber_visor') {
    round(g, black, 0, 0.012, -0.155, 0.386, 0.128, 0.134)
    round(g, blue, 0, 0.019, -0.224, 0.325, 0.029, 0.012)
    for (let s of [-1, 1]) box(g, steel, 0.177 * s, 0.003, -0.016, 0.048, 0.068, 0.199)
  }
  if (id === 'plague_mask') {
    ball(g, 0xe1d5b4, 0, -0.066, -0.124, 0.327, 0.359, 0.239)
    cone(g, 0xc2ad83, 0, -0.151, -0.299, 0.191, 0.389, 0.154).rotation.x = -2
    for (let s of [-1, 1]) {
      tube(g, brass, s * 0.077, 0, -0.229, 0.13, 0.024, 0.13).rotation.x = 1.57
      ball(g, black, s * 0.077, 0, -0.247, 0.106, 0.106, 0.04)
    }
  }
}
function weapon(g, id) {
  const barrel = (c, z, y, l, r) => {
    let k = tube(g, c, 0, y, z, r, l, r)
    k.rotation.x = Math.PI / 2
    return k
  }
  if (id === 'crowbar') {
    tube(g, 0xb43731, 0, 0.185, 0, 0.038, 0.674, 0.038)
    tube(g, steel, 0, 0.545, -0.025, 0.041, 0.098, 0.043).rotation.x = -0.59
    tube(g, edge, 0, 0.59, -0.097, 0.044, 0.105, 0.043).rotation.x = 1.55
    box(g, steel, 0, 0.555, -0.164, 0.05, 0.098, 0.031).rotation.x = 0.31
    box(g, edge, 0, -0.167, 0, 0.052, 0.089, 0.027)
    return
  }
  if (id === 'tactical_knife') {
    round(g, dark, 0, 0, 0, 0.042, 0.171, 0.048)
    for (let i = 0; i < 7; i++) tube(g, steel, 0, -0.07 + i * 0.021, 0, 0.05, 0.011, 0.051)
    box(g, brass, 0, 0.082, 0, 0.053, 0.019, 0.122)
    box(g, edge, 0, 0.17, 0, 0.017, 0.178, 0.063)
    cone(g, edge, 0, 0.298, 0, 0.02, 0.104, 0.063)
    box(g, steel, 0.009, 0.189, 0, 0.004, 0.121, 0.018)
    return
  }
  if (['c4_bomb', 'health_station', 'teleporter', 'magnet'].includes(id)) {
    let med = id === 'health_station',
      c4 = id === 'c4_bomb',
      light = c4 ? red : med ? 0x4cf29d : blue
    round(g, med ? 0xd2d5c9 : steel, 0, 0, 0, 0.29, 0.21, 0.17)
    round(g, dark, 0, 0, 0.08, 0.25, 0.136, 0.04)
    box(g, light, 0, 0.01, 0.105, 0.14, 0.034, 0.014)
    if (med) box(g, light, 0, 0.01, 0.105, 0.034, 0.114, 0.014)
    for (let i = -1; i <= 1; i++) {
      tube(g, c4 ? leather : edge, i * 0.086, 0, -0.09, 0.085, 0.191, 0.085)
      box(g, light, i * 0.06, 0.107, 0, 0.036, 0.02, 0.025)
    }
    if (!med && !c4) {
      barrel(black, -0.22, 0.01, 0.26, 0.13)
      for (let i = 0; i < 4; i++) barrel(blue, -0.16 - 0.044 * i, 0.01, 0.018, 0.143)
    }
    return
  }
  let gold = id === 'golden_deagle',
    sniper = id === 'sniper',
    shot = id === 'shotgun',
    smg = id === 'smg',
    push = id === 'newton_launcher',
    long = sniper || smg || shot || push,
    c = gold ? brass : steel
  let l = sniper ? 0.83 : shot ? 0.76 : smg ? 0.462 : push ? 0.58 : gold ? 0.298 : 0.231
  round(g, dark, 0, 0, 0, 0.046, 0.147, 0.075).rotation.x = -0.21
  for (let i = 0; i < 5; i++) box(g, steel, 0, -0.05 + i * 0.017, 0.046 - i * 0.003, 0.048, 0.006, 0.009)
  round(g, c, 0, 0.093, -l * 0.29, 0.069, 0.077, l * 0.81)
  box(g, black, 0, 0.06, -l * 0.37, 0.062, 0.032, l * 0.612)
  barrel(c, -l * 0.815, 0.105, l * 0.459, shot ? 0.061 : 0.045)
  barrel(black, -l * 1.048, 0.105, 0.013, 0.035)
  box(g, black, 0, 0.137, 0.016, 0.061, 0.024, 0.038)
  box(g, red, 0, 0.141, 0.036, 0.013, 0.01, 0.003)
  box(g, dark, 0, 0.017, -0.071, 0.02, 0.012, 0.093)
  box(g, dark, 0, 0.036, -0.109, 0.02, 0.05, 0.012)
  for (let i = 0; i < 7; i++) box(g, black, 0, 0.097, 0.019 - i * 0.009, 0.071, 0.041, 0.004)
  if (id === 'silenced_pistol') barrel(dark, -l - 0.081, 0.105, 0.173, 0.059)
  if (long) {
    round(g, shot ? leather : dark, 0, 0.052, 0.194, 0.08, 0.113, 0.271)
    box(g, black, 0, 0.056, 0.344, 0.089, 0.159, 0.036)
    round(g, shot ? leather : black, 0, 0.058, -l * 0.611, 0.091, 0.087, l * 0.335)
    for (let i = 0; i < 8; i++) box(g, edge, 0, 0.068, -l * (0.48 + i * 0.037), 0.094, 0.052, 0.009)
    if (!shot) round(g, black, 0, -0.039, -0.161, 0.061, 0.198, 0.092).rotation.x = 0.15
    if (sniper) {
      box(g, dark, 0, 0.151, -0.14, 0.04, 0.081, 0.12)
      barrel(dark, -0.138, 0.208, 0.34, 0.077)
      for (let z of [-0.31, -0.01]) barrel(edge, z, 0.208, 0.068, 0.099)
      barrel(0x106d87, 0.033, 0.208, 0.01, 0.08)
    }
    if (push)
      for (let i = 0; i < 6; i++) barrel(i % 2 ? blue : steel, -0.36 - i * 0.038, 0.09, 0.031, 0.157)
  }
}
export function build(id) {
  let g = new T.Group()
  g.name = id
  if (['operative_default', 'detective'].includes(id)) character(g, id === 'detective')
  else if (hatFiles.includes(id)) hat(g, id)
  else weapon(g, id)
  return g
}
export const files = Object.fromEntries(
  [...weaponFiles, ...hatFiles.slice(1), 'operative_default', 'detective'].map((id) => [
    id,
    (weaponFiles.includes(id) ? 'weapons/' : 'models/') + id + '.glb',
  ]),
)
const cache = new Map()
export async function preload() {
  const loader = new GLTFLoader()
  await Promise.all([
    preloadClassic(),
    ...Object.entries(files).map(async ([id, path]) => {
      try {
        let loaded = await loader.loadAsync('/assets/' + path)
        let g = loaded.scene,
          b = new T.Box3().setFromObject(g),
          ctr = b.getCenter(new T.Vector3()),
          s = b.getSize(new T.Vector3())
        if (!isFinite(s.length()) || s.length() < 0.001) throw Error('Invalid mesh')
        if (!g.getObjectByName(id)?.userData?.authoredSockets) {
          let ref = new T.Box3().setFromObject(build(id)),
            size = ref.getSize(new T.Vector3()),
            center = ref.getCenter(new T.Vector3())
          let body = id === 'operative_default' || id === 'detective'
          let k = body ? 1.875 / s.y : Math.max(...size.toArray()) / Math.max(...s.toArray())
          g.scale.multiplyScalar(k)
          g.position.copy(center).addScaledVector(ctr, -k)
          if (body) g.position.y = -b.min.y * k
        }
        let root = new T.Group()
        root.add(g)
        cache.set(id, root)
      } catch {
        cache.set(id, build(id))
      }
    }),
  ])
}
export function asset(id) {
  if (!cache.has(id)) cache.set(id, build(id))
  let g = cache.get(id).clone()
  g.traverse((n) => {
    if (n.isMesh) {
      n.castShadow = true
      n.receiveShadow = true
      n.userData.cachedModel = true
    }
  })
  return g
}
// Costume GLBs are loaded on demand and shared across every actor using that skin.
const skinModels = new Map(), skinTasks = new Map(), skinQueue = []
let activeSkinLoads = 0
export function prepareSkinModel(id, scene) {
  if (!id || !skinById(id)) throw new Error('Unknown skin')
  const bounds = new T.Box3().setFromObject(scene)
  const size = bounds.getSize(new T.Vector3())
  if (!Number.isFinite(size.y) || Math.abs(size.y - 1.88) > .06 || Math.abs(bounds.min.y) > .04)
    throw new Error('Invalid costume dimensions')
  for (const joint of ['leftArm', 'rightArm', 'leftLeg', 'rightLeg', 'RightGrip', 'LeftGrip', 'HeadSocket'])
    if (!scene.getObjectByName(joint)) throw new Error('Missing costume joint: ' + joint)
  scene.userData.costume = id
  scene.userData.generatedSkin = true
  scene.traverse(n => {
    if (n.isMesh) {
      n.castShadow = n.receiveShadow = true
      n.userData.cachedModel = true
    }
  })
  return scene
}
function pumpSkinQueue() {
  while (activeSkinLoads < 3 && skinQueue.length) {
    const {id, resolve} = skinQueue.shift()
    activeSkinLoads++
    new GLTFLoader().loadAsync('/assets/skins/' + id + '.glb')
      .then(({scene}) => {
        skinModels.set(id, prepareSkinModel(id, scene))
        resolve(true)
      })
      .catch(() => resolve(false))
      .finally(() => { activeSkinLoads--; pumpSkinQueue() })
  }
}
export const skinReady = id => skinModels.has(id)
export function loadSkin(id) {
  if (!id || !skinById(id) || typeof document === 'undefined') return Promise.resolve(false)
  if (skinModels.has(id)) return Promise.resolve(true)
  if (!skinTasks.has(id)) {
    const task = new Promise(resolve => skinQueue.push({id, resolve}))
    skinTasks.set(id, task)
    pumpSkinQueue()
  }
  return skinTasks.get(id)
}
export function outfit(color, hatId, det = false, legacy = true, skin = "") {
  if (skinModels.has(skin)) return skinModels.get(skin).clone(true)
  if (skin) void loadSkin(skin)
  const custom = costume(skin)
  if (custom) return custom
  const imported = legacy && classicCharacter(det)
  const g = imported || asset(det ? 'detective' : 'operative_default')
  if (imported) {
    g.traverse((n) => {
      if (!n.isMesh) return
      n.material = n.material.clone()
      n.material.color.lerp(new T.Color(color || '#557580'), 0.27)
      if (det) n.material.color.lerp(new T.Color('#415c92'), 0.16)
      n.userData.classicTint = true
    })
    if (hatId) {
      const hat = asset(hatFiles[hatId])
      const head = g.getObjectByName('HeadSocket')
      if (head) {
        // Preserve an upright cosmetic transform, then bind it to the animated head.
        g.updateMatrixWorld(true)
        const center = head.getWorldPosition(new T.Vector3())
        hat.position.copy(center).add(new T.Vector3(0, hatId >= 4 ? 0 : 0.1, 0))
        g.add(hat)
        g.updateMatrixWorld(true)
        head.attach(hat)
      } else {
        hat.position.y = 1.69
        g.add(hat)
      }
    }
    return g
  }
  g.traverse((n) => {
    if (n.isMesh && /^(jacket|sleeve|hem)/.test(n.name)) {
      n.material = n.material.clone()
      n.material.color.set(color)
      n.userData.classicTint = true
      if (det) n.material.color.lerp(new T.Color(0x152f64), 0.73)
    }
  })
  if (hatId) {
    let h = asset(hatFiles[hatId])
    h.position.y = 1.694
    g.add(h)
  }
  return g
}
export function prop(kind) {
  let g = new T.Group()
  if (kind === 'crate') {
    box(g, 0x91603f, 0, 0, 0, 0.872, 0.872, 0.872)
    for (let i = 0; i < 4; i++) {
      let f = node(g, 'side', 0, 0, 0)
      f.rotation.y = (i * Math.PI) / 2
      for (let j of [-1, 1]) {
        box(f, 0xbf8c56, j * 0.404, 0, 0.435, 0.096, 0.9, 0.052)
        box(f, 0xbf8c56, 0, 0.407 * j, 0.435, 0.89, 0.093, 0.058)
      }
      box(f, 0xb18152, 0, 0, 0.431, 0.096, 1.014, 0.057).rotation.z = 0.785
    }
  } else if (kind === 'chair') {
    round(g, leather, 0, -0.045, 0, 0.6, 0.122, 0.59)
    round(g, leather, 0, 0.219, 0.241, 0.6, 0.528, 0.104)
    for (let i of [-1, 1])
      for (let j of [-1, 1]) tube(g, dark, i * 0.24, -0.26, j * 0.241, 0.05, 0.44, 0.05)
  } else {
    tube(g, kind === "explosive_barrel" ? 0xc83323 : 0x913a2b, 0, 0, 0, 0.661, 0.992, 0.661)
    for (let y of [-0.471, -0.2, 0.2, 0.47]) tube(g, steel, 0, y, 0, 0.705, 0.056, 0.705)
    tube(g, kind === 'explosive_barrel' ? 0xf4c94a : brass, 0, 0, 0, 0.675, 0.164, 0.675)
    if (kind === 'explosive_barrel') for (let i=0; i<8; i++) {
      const a = i*Math.PI/4
      const stripe = box(g, dark, Math.sin(a)*0.34, 0, Math.cos(a)*0.34, 0.11, 0.15, 0.015)
      stripe.rotation.y = a; stripe.rotation.z = 0.5
    }
  }
  return g
}

// The costumes are original low-poly, modular silhouettes. They keep the tactical
// arm/leg pivots, so equipment and walking animation stay compatible.
function costume(id) {
  const spec = skinById(id)
  if (!spec || !id) return null
  const [, , theme, primary, accent] = spec, g = new T.Group()
  const visor = 0x202c39, pale = 0xd9b394
  g.userData.costume = id
  // Animated limbs reuse the existing named joints but have original costume shapes.
  for (const s of [-1, 1]) {
    const leg = node(g, s < 0 ? 'leftLeg' : 'rightLeg', s * 0.145, 0.86, 0)
    round(leg, primary, 0, -0.21, 0, 0.23, 0.45, 0.24)
    round(leg, accent, 0, -0.51, 0, 0.21, 0.16, 0.22)
    round(leg, primary, 0, -0.64, 0, 0.17, 0.28, 0.19)
    round(leg, visor, 0, -0.77, -0.035, 0.24, 0.19, 0.31)
    const arm = node(g, s < 0 ? 'leftArm' : 'rightArm', s * 0.31, 1.37, 0)
    round(arm, primary, 0, -0.16, 0, 0.21, 0.39, 0.22)
    round(arm, accent, 0, -0.43, 0, 0.16, 0.25, 0.17)
    ball(arm, visor, 0, -0.57, 0, 0.16, 0.18, 0.16)
  }
  const mascot = ['banana','frog','shark','star','dog','ears'].includes(theme)
  const torso = theme === 'block' || theme === 'stone' ? box : round
  torso(g, primary, 0, 1.15, 0, mascot ? 0.67 : 0.56, mascot ? 0.82 : 0.61, mascot ? 0.52 : 0.37)
  if (mascot) ball(g, accent, 0, 1.13, -0.23, 0.47, 0.62, 0.16)
  else {
    round(g, visor, 0, 0.9, 0, 0.57, 0.09, 0.38)
    box(g, accent, 0, 0.9, -0.2, 0.16, 0.065, 0.035)
    for (const s of [-1,1]) round(g, accent, s * 0.185, 1.33, -0.11, 0.12, 0.24, 0.17)
  }
  if (theme === 'banana') {
    ball(g, primary, 0, 1.57, 0, 0.68, 0.73, 0.53)
    cone(g, primary, 0.08, 1.98, 0.045, 0.34, 0.56, 0.29).rotation.z = -0.35
    box(g, accent, 0.17, 2.16, 0.07, 0.11, 0.12, 0.11).rotation.z = -0.35
    ball(g, visor, 0, 1.67, -0.28, 0.32, 0.2, 0.1)
  } else if (theme === 'shark') {
    ball(g, primary, 0, 1.67, 0, 0.62, 0.53, 0.75)
    ball(g, accent, 0, 1.57, -0.26, 0.51, 0.31, 0.5)
    cone(g, primary, 0, 1.71, 0.38, 0.18, 0.55, 0.33).rotation.x = -0.48
    for (const s of [-1,1]) {
      ball(g, visor, s*0.22, 1.77, -0.28, 0.09, 0.1, 0.08)
      cone(g, primary, s*0.39, 1.13, 0.1, 0.2, 0.36, 0.32).rotation.z = -s*0.95
    }
    box(g, visor, 0, 1.57, -0.49, 0.34, 0.08, 0.04)
  } else if (['frog','dog','ears','star'].includes(theme)) {
    ball(g, primary, 0, 1.67, 0, 0.58, 0.52, 0.52)
    for (const s of [-1,1]) {
      const x = s * 0.225
      if (theme === 'frog') ball(g, primary, x, 1.92, -0.06, 0.23, 0.23, 0.23)
      else if (theme === 'dog') round(g, accent, x, 1.73, 0, 0.17, 0.4, 0.18).rotation.z = -s * 0.35
      else cone(g, accent, x, 1.97, 0, 0.2, 0.33, 0.18).rotation.z = -s * 0.32
      ball(g, pale, s*0.13, theme === 'frog' ? 1.89 : 1.72, -0.27, 0.13, 0.14, 0.08)
      ball(g, visor, s*0.13, theme === 'frog' ? 1.89 : 1.72, -0.315, 0.063, 0.08, 0.035)
    }
    ball(g, accent, 0, 1.56, -0.23, 0.29, 0.19, 0.23)
    if (theme === 'dog') ball(g, visor, 0, 1.59, -0.37, 0.13, 0.09, 0.083)
    if (theme === 'star') for (const s of [-1,1]) cone(g, primary, s*0.41, 1.34, 0.05, 0.32, 0.52, 0.38).rotation.z = -s*1.08
  } else if (theme === 'suit' || theme === 'explorer' || theme === 'idol') {
    round(g, pale, 0, 1.66, 0, 0.34, 0.41, 0.34)
    round(g, visor, 0, 1.82, 0.055, 0.37, 0.16, 0.35)
    for (const s of [-1,1]) box(g, visor, s*0.08, 1.7, -0.18, 0.095, 0.055, 0.028)
    box(g, accent, 0, 1.28, -0.2, 0.085, 0.3, 0.04).rotation.z = 0.08
    if (theme === 'explorer') {
      tube(g, primary, 0, 1.85, 0, 0.55, 0.06, 0.52)
      round(g, primary, 0, 1.93, 0, 0.34, 0.15, 0.33)
      round(g, accent, 0, 1.17, 0.24, 0.39, 0.42, 0.25)
    }
    if (theme === 'idol') for (const s of [-1,1]) {
      round(g, primary, s*0.21, 1.69, 0.12, 0.15, 0.47, 0.19).rotation.z = -s*0.38
      ball(g, accent, s*0.19, 1.83, -0.015, 0.15, 0.15, 0.15)
    }
  } else {
    const shape = theme === 'block' || theme === 'stone' ? box : round
    shape(g, primary, 0, 1.68, 0, 0.43, 0.43, 0.42)
    round(g, visor, 0, 1.72, -0.2, 0.37, 0.15, 0.1)
    box(g, accent, 0, 1.72, -0.26, 0.27, 0.045, 0.027)
    if (theme === 'armor' || theme === 'guard' || theme === 'hazmat') {
      for (const s of [-1,1]) round(g, accent, s*0.29, 1.37, 0, 0.24, 0.22, 0.34)
      round(g, primary, 0, 1.18, -0.21, 0.39, 0.35, 0.15)
      box(g, accent, 0, 1.18, -0.29, 0.17, 0.07, 0.03)
    }
    if (theme === 'racer') {
      cone(g, accent, 0, 1.94, 0.13, 0.19, 0.29, 0.18).rotation.x = -0.5
      for (const s of [-1,1]) round(g, accent, s*0.19, 1.68, 0.08, 0.1, 0.31, 0.37)
    }
    if (theme === 'hood') ball(g, primary, 0, 1.68, 0.11, 0.54, 0.55, 0.48)
    if (theme === 'diver') {
      tube(g, accent, 0, 1.14, 0.28, 0.28, 0.49, 0.28)
      ball(g, visor, 0, 1.69, -0.24, 0.39, 0.37, 0.16)
      round(g, accent, 0, 1.68, -0.32, 0.3, 0.21, 0.06)
    }
    if (theme === 'stone') for (const s of [-1,1]) box(g, accent, s*0.3, 1.35, 0.05, 0.27, 0.28, 0.33).rotation.z = s * 0.2
  }
  g.traverse(n => { if(n.isMesh) n.userData.cachedModel = true })
  return g
}
