import * as T from 'three'
import { importedMaps } from './map-catalog.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
let cached, pending
export function loadImported(index) {
  if (index < 3) return Promise.resolve(null)
  const entry = importedMaps[index - 3]
  if (!entry) return Promise.reject(Error('Unknown map'))
  if (cached?.asset === entry.asset) return Promise.resolve({ ...cached, index, id: entry.id })
  if (pending?.asset !== entry.asset) {
    const promise = fetch('/assets/maps/' + entry.asset + '/world.json').then(async (r) => {
      if (!r.ok) throw Error('Map data unavailable')
      const data = await r.json()
      const result = { ...data, asset: entry.asset }
      if (pending?.promise === promise) cached = result
      return result
    })
    pending = { asset: entry.asset, promise }
    promise.then(
      () => {
        if (pending?.promise === promise) pending = null
      },
      () => {
        if (pending?.promise === promise) pending = null
      },
    )
  }
  return pending.promise.then((data) => ({ ...data, index, id: entry.id }))
}
// A compact bounding-volume hierarchy over the actual supplied collision mesh, including doors.
export class TriangleTree {
  constructor(data) {
    const { p, i } = data
    this.p = p
    this.i = i
    const tris = Array.from({ length: i.length / 3 }, (_, j) => j)
    const centers = new Float32Array(tris.length * 3),
      bounds = new Float32Array(tris.length * 6)
    for (const j of tris) {
      for (let k = 0; k < 3; k++) {
        const a = p[3 * i[3 * j] + k],
          b = p[3 * i[3 * j + 1] + k],
          c = p[3 * i[3 * j + 2] + k]
        centers[3 * j + k] = (a + b + c) / 3
        bounds[6 * j + k] = Math.min(a, b, c)
        bounds[6 * j + 3 + k] = Math.max(a, b, c)
      }
    }
    const build = (list) => {
      const lo = [Infinity, Infinity, Infinity],
        hi = [-Infinity, -Infinity, -Infinity]
      for (const j of list)
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k], bounds[6 * j + k])
          hi[k] = Math.max(hi[k], bounds[6 * j + 3 + k])
        }
      const node = { box: new T.Box3(new T.Vector3(...lo), new T.Vector3(...hi)) }
      if (list.length <= 12) {
        node.list = list
        return node
      }
      const axis = hi.map((v, k) => v - lo[k]).reduce((best, v, k, a) => (v > a[best] ? k : best), 0)
      list.sort((a, b) => centers[3 * a + axis] - centers[3 * b + axis])
      const mid = list.length >> 1
      node.left = build(list.slice(0, mid))
      node.right = build(list.slice(mid))
      return node
    }
    this.root = tris.length ? build(tris) : null
    this.ray = new T.Ray()
    this.a = new T.Vector3()
    this.b = new T.Vector3()
    this.c = new T.Vector3()
    this.hit = new T.Vector3()
  }
  cast(origin, direction, limit) {
    const { p, i, ray, a, b, c, hit } = this
    ray.origin.copy(origin)
    ray.direction.copy(direction)
    let best = limit
    const visit = (node) => {
      if (!node) return
      const inside = node.box.containsPoint(origin)
      if (!inside && (!ray.intersectBox(node.box, hit) || hit.distanceToSquared(origin) > best * best))
        return
      if (node.list) {
        for (const j of node.list) {
          a.fromArray(p, i[3 * j] * 3)
          b.fromArray(p, i[3 * j + 1] * 3)
          c.fromArray(p, i[3 * j + 2] * 3)
          if (ray.intersectTriangle(a, b, c, false, hit)) {
            const d = hit.distanceTo(origin)
            if (d > 0.002 && d < best) best = d
          }
        }
      } else {
        visit(node.left)
        visit(node.right)
      }
    }
    visit(this.root)
    return best < limit ? best : null
  }
}
export function importedScenery(scene, map, palette, geom, sign, tile) {
  const path = '/assets/maps/' + map.asset + '/'
  const loader = new T.TextureLoader(),
    textures = new Map()
  const image = (file, light = false) => {
    if (!textures.has(file)) {
      const tex = loader.load(path + file)
      tex.colorSpace = T.SRGBColorSpace
      tex.anisotropy = 2
      if (light) {
        tex.channel = 1
        tex.generateMipmaps = false
        tex.minFilter = T.LinearFilter
      } else tex.wrapS = tex.wrapT = T.RepeatWrapping
      textures.set(file, tex)
    }
    return textures.get(file)
  }
  const mats = palette(map.theme, new Set([...map.boxes, ...map.decor].map((b) => b.m)))
  const panels = {},
    blocks = [],
    groups = {}
  const names = {
    oak: 'oak_wood',
    metal: 'snow_metal',
    snow: 'snow_metal',
    cobble: 'cobblestone',
    sand: 'sandstone_temple',
    concrete: 'concrete_bunker',
    carpet: 'carpet_royal',
  }
  const surface = (name, a) => {
    const key = name + '/' + a
    if (!mats[key]) {
      const color =
        {
          oak: 0xbb976d,
          metal: 0x98a6b4,
          snow: 0xd1deeb,
          cobble: 0xbeb3a2,
          sand: 0xddbb86,
          concrete: 0xa3a8ab,
          carpet: 0xb58b80,
          dark: 0x1b2027,
          light: 0xf8e6cc,
          glass: 0x96ccdf,
          water: 0x275b6a,
        }[name] ?? 0xffffff
      const options = {
        color,
        roughness: 0.88,
        lightMap: image('light_' + a + '.png', true),
        lightMapIntensity: 1.35,
        side: T.DoubleSide,
      }
      if (name.endsWith('.png')) {
        options.map = image(name)
        options.alphaTest = 0.45
      } else if (names[name]) options.map = tile(names[name])
      if (name === 'glass' || name === 'water')
        Object.assign(options, {
          transparent: true,
          opacity: name === 'glass' ? 0.46 : 0.62,
          depthWrite: false,
        })
      if (name === 'light') Object.assign(options, { emissive: 0x7d6c45, emissiveIntensity: 0.5 })
      mats[key] = new T.MeshStandardMaterial(options)
    }
    return mats[key]
  }
  for (const g of map.render) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(g.p, 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(g.uv, 2))
    geometry.setAttribute('uv1', new T.Float32BufferAttribute(g.uv2, 2))
    geometry.setIndex(g.i)
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    const m = new T.Mesh(geometry, surface(g.m, g.a))
    m.receiveShadow = true
    // Baked lighting handles the full level; movable geometry only casts dynamic shadows.
    m.castShadow = !!g.k
    if (g.k) {
      if (!panels[g.k]) {
        panels[g.k] = new T.Group()
        scene.add(panels[g.k])
      }
      panels[g.k].add(m)
    } else scene.add(m)
  }
  for (const b of [...map.boxes, ...map.decor]) {
    if (map.boxes.includes(b))
      blocks.push([
        new T.Box3(
          new T.Vector3(b.x - b.w / 2, b.y - b.h / 2, b.z - b.d / 2),
          new T.Vector3(b.x + b.w / 2, b.y + b.h / 2, b.z + b.d / 2),
        ),
        b.k,
      ])
    if (b.k) {
      const m = new T.Mesh(geom(b), mats[b.m])
      m.castShadow = m.receiveShadow = true
      panels[b.k] = m
      scene.add(m)
    } else (groups[b.m] ??= []).push(geom(b))
  }
  for (const [k, geos] of Object.entries(groups)) {
    const m = new T.Mesh(mergeGeometries(geos), mats[k])
    m.castShadow = m.receiveShadow = true
    scene.add(m)
    for (const g of geos) g.dispose()
  }
  for (const label of map.labels) scene.add(sign(label))
  const sky = tileSky()
  function tileSky() {
    const cv = document.createElement('canvas')
    cv.width = 16
    cv.height = 256
    const c = cv.getContext('2d'),
      g = c.createLinearGradient(0, 0, 0, 256)
    const cold = map.theme === 1
    g.addColorStop(0, cold ? '#607d99' : '#447ba6')
    g.addColorStop(0.45, cold ? '#c9dce7' : '#c2d7df')
    g.addColorStop(0.58, '#d9cbb0')
    g.addColorStop(1, '#636b70')
    c.fillStyle = g
    c.fillRect(0, 0, 16, 256)
    const t = new T.CanvasTexture(cv)
    t.mapping = T.EquirectangularReflectionMapping
    t.colorSpace = T.SRGBColorSpace
    return t
  }
  scene.background = sky
  const sun = new T.DirectionalLight(0xffe9cf, 0.75)
  sun.position.set(25, 55, 18)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 0.5, far: 160 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.00025
  scene.add(sun, new T.HemisphereLight(0xe1edff, 0x9b8d78, 1.5))
  const specks = new T.Group()
  scene.add(specks)
  const tree = new TriangleTree(map.collision),
    dynamic = map.panels.map((q) => [q.k, new TriangleTree(q)])
  const cast = (a, d, length, open) => {
    let best = tree.cast(a, d, length) ?? length
    for (const [key, bvh] of dynamic) if (!open[key]) best = bvh.cast(a, d, best) ?? best
    return best < length ? best : null
  }
  return { mats, blocks, panels, sky, sun, specks, bulbs: [], textures, cast }
}
