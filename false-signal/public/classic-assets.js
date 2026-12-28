import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'

const base = '/assets/classic/'
const models = new Map()
const STATIC = {
  pistol: 'pistol',
  silenced_pistol: 'silenced_pistol',
  golden_deagle: 'golden_deagle',
  shotgun: 'shotgun',
  smg: 'smg',
  sniper: 'sniper',
  tactical_knife: 'tactical_knife',
  c4_bomb: 'c4_bomb',
}
export let classicVersion = 0
let load
export function preloadClassic() {
  return (load ??= (async () => {
    try {
      const res = await fetch(base + 'manifest.json')
      if (!res.ok) throw new Error('Classic manifest missing')
      const manifest = await res.json(),
        loader = new GLTFLoader()
      const entries = [
        ...Object.entries(manifest.characters).map(([id, f]) => ['character/' + id, f]),
        ...Object.entries(manifest.weapons).flatMap(([id, modes]) =>
          Object.entries(modes).map(([k, f]) => [k + '/' + id, f]),
        ),
      ]
      await Promise.all(
        entries.map(async ([key, file]) => {
          try {
            const model = await loader.loadAsync(base + file)
            model.scene.traverse((n) => {
              if (n.isMesh) {
                n.castShadow = n.receiveShadow = true
                n.frustumCulled = !n.isSkinnedMesh
                n.userData.classicShared = true
              }
            })
            models.set(key, model)
          } catch (e) {
            console.warn('Procedural fallback for ' + key, e.message)
          }
        }),
      )
    } catch (e) {
      console.warn('Using original procedural assets:', e.message)
    } finally {
      classicVersion++
    }
  })())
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
  return STATIC[id] ? classicAsset(mode, id) : null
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
