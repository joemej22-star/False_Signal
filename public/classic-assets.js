import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'

const base = '/assets/classic/'
const models = new Map()
const core = [
  'pistol',
  'silenced_pistol',
  'golden_deagle',
  'shotgun',
  'smg',
  'sniper',
  'tactical_knife',
  'c4_bomb',
]
const loader = new GLTFLoader()
const tasks = new Map(),
  queue = []
let running = 0,
  manifest,
  fetchManifest,
  load
export let classicVersion = 0
function getManifest() {
  return (fetchManifest ??= fetch(base + 'manifest.json').then(async (r) => {
    if (!r.ok) throw Error('Classic manifest missing')
    return (manifest = await r.json())
  }))
}
function request(key, file, urgent = false) {
  if (tasks.has(key)) return tasks.get(key)
  const promise = new Promise((resolve) => {
    const job = { key, file, resolve }
    if (urgent) queue.unshift(job)
    else queue.push(job)
  })
  tasks.set(key, promise)
  pump()
  return promise
}
function pump() {
  while (running < 5 && queue.length) {
    const job = queue.shift()
    running++
    loader
      .loadAsync(base + job.file)
      .then((model) => {
        model.scene.traverse((n) => {
          if (n.isMesh) {
            n.castShadow = n.receiveShadow = true
            n.frustumCulled = !n.isSkinnedMesh
            n.userData.classicShared = true
          }
        })
        models.set(job.key, model)
        classicVersion++
      })
      .catch((e) => console.warn('Procedural fallback for ' + job.key, e.message))
      .finally(() => {
        running--
        job.resolve()
        pump()
      })
  }
}
export function preloadClassic() {
  return (load ??= (async () => {
    try {
      const m = await getManifest()
      // Only characters and the already-established weapons block the core load.
      // New equipment streams on demand, with held/view models prioritized.
      await Promise.all([
        ...Object.entries(m.characters).map(([id, f]) => request('character/' + id, f)),
        ...core.flatMap((id) =>
          Object.entries(m.weapons[id] || {}).map(([mode, file]) => request(mode + '/' + id, file)),
        ),
      ])
    } catch (e) {
      console.warn('Using original procedural assets:', e.message)
    } finally {
      classicVersion++
    }
  })())
}
export function classicAvailable(mode, id) {
  return models.has(mode + '/' + id)
}
export function requestClassic(mode, id) {
  const key = mode + '/' + id
  if (tasks.has(key)) return tasks.get(key)
  return getManifest()
    .then((m) => {
      const file = m.weapons?.[id]?.[mode]
      return file ? request(key, file, mode !== 'world') : null
    })
    .catch(() => null)
}
export function classicAsset(mode, id) {
  const model = models.get(mode + '/' + id)
  if (!model) return null
  const g = clone(model.scene)
  g.animations = model.animations
  g.userData.classic = mode
  return g
}
export function classicWeapon(id, mode) {
  if (!classicAvailable(mode, id)) requestClassic(mode, id)
  return classicAsset(mode, id)
}
export function preloadClassicCharacter(det = false) {
  const id = det ? 'detective' : 'operative'
  return getManifest()
    .then(m => m.characters?.[id] ? request('character/' + id, m.characters[id], true) : null)
    .catch(() => null)
}
export function classicCharacter(det) {
  return classicAsset('character', det ? 'detective' : 'operative')
}
export function makeAnimator(g) {
  if (!g?.animations?.length) return null
  const mixer = new T.AnimationMixer(g),
    clips = new Map(g.animations.map((c) => [c.name, c]))
  let active, current
  return {
    get name() {
      return current
    },
    get playing() {
      return !!active?.isRunning()
    },
    has: (name) => clips.has(name),
    play(name, { loop = true, duration, fade = 0.09, restart = false } = {}) {
      const clip = clips.get(name)
      if (!clip) return false
      if (current === name && !restart && active.isRunning()) return true
      const next = mixer.clipAction(clip)
      if (active && active !== next) active.fadeOut(fade)
      if (active === next) next.stop()
      next.reset().setEffectiveWeight(1).setEffectiveTimeScale(1)
      next.setLoop(loop ? T.LoopRepeat : T.LoopOnce, loop ? Infinity : 1)
      next.clampWhenFinished = !loop
      if (duration > 0) next.setDuration(duration)
      next.fadeIn(fade).play()
      active = next
      current = name
      return true
    },
    update(dt) {
      mixer.update(dt)
    },
    dispose() {
      mixer.stopAllAction()
      mixer.uncacheRoot(g)
    },
  }
}
